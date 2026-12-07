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
  return {first:()=>statement.get(), bind:(...args)=>({all:()=>({results:statement.all(...args)})})};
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
