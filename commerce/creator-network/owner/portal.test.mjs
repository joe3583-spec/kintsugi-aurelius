import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { generateKeyPair, SignJWT } from 'jose';
import { serve } from './worker.mjs';

const {publicKey, privateKey} = await generateKeyPair('RS256');
const issuer = 'https://example.cloudflareaccess.com';
const host = 'https://kintsugiaurelius.com';
const env = {ACCESS_ISSUER:issuer, ACCESS_AUD:'fixture-app', OWNER_EMAIL:'owner@example.invalid'};
const now = Math.floor(Date.now()/1000);
const claims = {iss:issuer,aud:env.ACCESS_AUD,email:env.OWNER_EMAIL,sub:'test-owner',type:'app',iat:now,exp:now+3600};
function sign(overrides={}, key=privateKey) {
  return new SignJWT({...claims,...overrides}).setProtectedHeader({alg:'RS256'}).sign(key);
}
const valid = await sign();
function request(path='/admin', token=valid, method='GET', origin=host) {
  return new Request(origin+path, {method, headers:token ? {'Cf-Access-Jwt-Assertion':token} : {}});
}
const sql = new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'));
const db = {prepare(query) {
  const statement = sql.prepare(query);
  return {first:()=>statement.get(), bind:(...args)=>({
    first:()=>statement.get(...args), all:()=>({results:statement.all(...args)}),
    run:()=>({meta:statement.run(...args)})
  })};
}, batch(statements) {
  sql.exec('BEGIN');
  try {
    const result = statements.map(statement => statement.run());
    sql.exec('COMMIT');
    return result;
  } catch(error) {
    sql.exec('ROLLBACK');
    throw error;
  }
}};
function run(req, overrides={}) {
  return serve(req, {...env,CREATOR_DB:db,...overrides}, ()=>publicKey);
}

for (const [label, token] of [
  ['missing token',null],['malformed token','invalid'],
  ['wrong audience',await sign({aud:'another-app'})],['wrong issuer',await sign({iss:'https://different.invalid'})],
  ['expired session',await sign({exp:now-5})],['future session',await sign({nbf:now+3600})],
  ['non-owner',await sign({email:'other@example.invalid'})],['service identity',await sign({type:'org'})],
  ['wrong key',await sign({},(await generateKeyPair('RS256')).privateKey)]
]) {
  test(label+' is denied before records are read', async()=>{
    let touched = false;
    const result = await run(request('/admin/activity',token),{CREATOR_DB:{prepare(){touched=true;}}});
    assert.ok([401,403].includes(result.status));assert.equal(touched,false);
    assert.match(result.headers.get('Cache-Control'),/no-store/);
  });
}
test('direct Worker host and missing configuration fail closed',async()=>{
  assert.equal((await run(request('/admin',valid,'GET','https://test.workers.dev'))).status,404);
  for (const key of ['ACCESS_ISSUER','ACCESS_AUD','OWNER_EMAIL']) {
    assert.equal((await run(request(),{[key]:''})).status,503);
  }
});
test('owner sees overview and records, with no mutations',async()=>{
  for (const path of ['/admin','/admin/','/admin/creators','/admin/activity','/admin/invitations','/admin/applications']) {
    const res = await run(request(path));assert.equal(res.status,200);assert.match(await res.text(),/Sign out/);
    assert.equal((await run(request(path,valid,'POST'))).status,405);
  }
  assert.equal((await run(request('/admin/api/payments'))).status,404);
  assert.equal((await run(request(),{CREATOR_DB:undefined})).status,503);
});
test('application data is escaped and rows paginate',async()=>{
  const insert=sql.prepare("INSERT INTO applications VALUES (?,?,?,'author','bio','portfolio','sample',1,'pending',1,1)");
  for(let n=0;n<26;n++) insert.run(String(n),'user@example.invalid','<Jane>');
  const first=await (await run(request('/admin/applications'))).text();
  assert.match(first,/Next page/);assert.doesNotMatch(first,/<Jane>/);assert.equal(first.match(/&lt;Jane&gt;/g).length,25);
  const second=await (await run(request('/admin/applications?page=2'))).text();
  assert.match(second,/Previous page/);assert.equal(second.match(/&lt;Jane&gt;/g).length,1);
});

const applicationPath = id => '/admin/applications?record='+id;
function seed(id, status='pending') {
  sql.prepare("INSERT INTO applications VALUES (?,?,'Fixture','author','bio','portfolio','sample',1,?,1,1)")
    .run(id,'test@example.invalid',status);
}
async function csrf(path) {
  const html = await (await run(request(path))).text();
  return html.match(/name="csrf" value="([a-f0-9]+)"/)[1];
}
function post(path, form, {origin=host, token=valid, site='same-origin'}={}) {
  return run(new Request(host+path,{method:'POST',headers:{
    Origin:origin,'Sec-Fetch-Site':site,'Cf-Access-Jwt-Assertion':token
  },body:new URLSearchParams(form)}));
}
for (const decision of ['needs_information','approved','declined']) {
  test('records application decision '+decision+' once',async()=>{
    const path = applicationPath(decision);
    seed(decision);
    const form = {csrf:await csrf(path),decision,confirm:'yes'};
    const replies = await Promise.all([post(path,form),post(path,form)]);
    assert.deepEqual(replies.map(r=>r.status).sort(),[303,409]);
    assert.equal(replies.find(r=>r.status===303).headers.get('Location'),path);
    assert.equal(replies[0].headers.get("Referrer-Policy"),"same-origin");
    assert.equal(sql.prepare('SELECT status FROM applications WHERE id=?').get(decision).status,decision);
    const audit = sql.prepare('SELECT actor,action FROM audit_events WHERE entity_id=?').all(decision);
    assert.equal(audit.length,1);
    assert.equal(audit[0].actor,'test-owner');
    assert.equal(audit[0].action,'application.'+decision);
    if (decision==='needs_information') {
      assert.equal((await post(path,{csrf:await csrf(path),decision:'approved',confirm:'yes'})).status,303);
    }
  });
}
test('review requires owner, matching session and record, allowed decision, origin and confirmation',async()=>{
  seed('guard'); seed('other');
  const path=applicationPath('guard');
  const form={csrf:await csrf(path),decision:'declined',confirm:'yes'};
  for (const [body,options,status] of [
    [form,{origin:'https://elsewhere.invalid'},403],[form,{site:'cross-site'},403],
    [form,{token:await sign({email:'other@example.invalid'})},403],[form,{token:''},401],
    [form,{token:await sign({iat:now-10})},409],[{...form,csrf:await csrf(applicationPath('other'))},{},409],
    [{...form,confirm:''},{},400],[{...form,decision:'suspended'},{},400]
  ]) assert.equal((await post(path,body,options)).status,status);
  assert.equal(sql.prepare("SELECT status FROM applications WHERE id='guard'").get().status,'pending');
  assert.equal(sql.prepare("SELECT count(*) n FROM audit_events WHERE entity_id='guard'").get().n,0);
});
test('suspend an active creator without changing the approved application',async()=>{
  seed('creator-app','approved');
  sql.prepare("INSERT INTO creators VALUES ('creator','fixture-sub','creator-app','active',1)").run();
  const path='/admin/creators?record=creator';
  assert.equal((await post(path,{csrf:await csrf(path),confirm:'yes',decision:'suspended'})).status,303);
  assert.equal(sql.prepare("SELECT status FROM creators WHERE id='creator'").get().status,'suspended');
  assert.equal(sql.prepare("SELECT status FROM applications WHERE id='creator-app'").get().status,'approved');
  assert.equal(sql.prepare("SELECT action FROM audit_events WHERE entity_id='creator'").get().action,'creator.suspended');
  assert.doesNotMatch(await (await run(request(path))).text(),/<form /);
});
test('database failure rolls back audit and status together',async()=>{
  seed('fail-write');
  const path=applicationPath('fail-write');
  sql.exec("CREATE TEMP TRIGGER break_update BEFORE UPDATE ON applications WHEN NEW.id='fail-write' BEGIN SELECT RAISE(ABORT,'fixture failure'); END");
  const res = await post(path,{csrf:await csrf(path),decision:'declined',confirm:'yes'});
  assert.equal(res.status,503);
  assert.equal(sql.prepare("SELECT status FROM applications WHERE id='fail-write'").get().status,'pending');
  assert.equal(sql.prepare("SELECT count(*) n FROM audit_events WHERE entity_id='fail-write'").get().n,0);
  sql.exec('DROP TRIGGER break_update');
});
