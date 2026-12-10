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
sql.exec(readFileSync(new URL('../migrations/002-pilot.sql',import.meta.url),'utf8'));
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

const inviteConfig={INVITE_AUD:'fixture-creator',INVITE_SEAT_BUDGET:'49'};
const inviteOwner='/admin/invitations';
const inviteRecipient='/creator-invite';
const readInvite=(path,token=valid)=>run(request(path,token),inviteConfig);
async function inviteFields(path,token=valid) {
  const r=await readInvite(path,token);
  assert.equal(r.status,200);
  const body=await r.text();
  return Object.fromEntries([...body.matchAll(/type="hidden" name="([^"]+)" value="([^"]*)"/g)].map(m=>[m[1],m[2]]));
}
function invitePost(path,fields,token=valid,origin=host,config=inviteConfig) {
  return run(new Request(host+path,{method:'POST',headers:{
    Origin:origin,'Cf-Access-Jwt-Assertion':token
  },body:new URLSearchParams(fields)}),config);
}
async function makeInvite(email) {
  const fields=await inviteFields(inviteOwner);
  const res=await invitePost(inviteOwner+'?manage=1',{...fields,email});
  assert.equal(res.status,200);
  const html=await res.text();
  const code=html.match(/<code>([\w-]{43})<\/code>/)[1];
  return {id:fields.id,code,fields,email};
}
const profile={experience:'Professional',goals:'Develop my next creative project.',name:'Example Composer',category:'music',bio:'Original work.',portfolio:'https://example.invalid/portfolio',sample:'https://example.invalid/sample',rights:'yes'};
const creatorToken=email=>sign({aud:inviteConfig.INVITE_AUD,email,sub:'creator-'+email});
test('invite is single-use, hashed at rest, email-bound, and commits membership and audit together',async()=>{
  const inv=await makeInvite('new@example.invalid');
  const t=await creatorToken(inv.email), other=await creatorToken('other@example.invalid');
  assert.equal((await readInvite(inviteOwner,t)).status,403);
  assert.equal((await readInvite(inviteRecipient,valid)).status,403);
  assert.equal((await readInvite(inviteRecipient,other)).status,403);
  const form={...await inviteFields(inviteRecipient,t),...profile,code:inv.code};
  assert.equal((await invitePost(inviteRecipient,form,t,'https://other.invalid')).status,403);
  assert.equal((await invitePost(inviteRecipient,form,other)).status,403);
  assert.equal((await invitePost(inviteRecipient,{...form,code:'z'.repeat(43)},t)).status,409);
  assert.equal((await invitePost(inviteRecipient,{...form,rights:'no'},t)).status,400);
  assert.equal((await invitePost(inviteRecipient,{...form,sample:'javascript:alert(1)'},t)).status,400);
  const results=await Promise.all([invitePost(inviteRecipient,form,t),invitePost(inviteRecipient,form,t)]);
  assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
  const row=sql.prepare('SELECT * FROM invitations WHERE id=?').get(inv.id);
  assert.notEqual(row.token_hash,inv.code);
  assert.ok(row.redeemed_at);
  assert.equal(sql.prepare('SELECT status FROM creators WHERE application_id=?').get(row.application_id).status,'active');
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM audit_events WHERE entity_id=? AND action='invitation.accepted'").get(inv.id).n,1);
  assert.doesNotMatch(await (await readInvite(inviteOwner)).text(),new RegExp(inv.code));
});
test('duplicate issuance, expiry, revocation and capacity are enforced in the write transaction',async()=>{
  const inv=await makeInvite('closing@example.invalid');
  const t=await creatorToken(inv.email);
  const f={...await inviteFields(inviteRecipient,t),...profile,code:inv.code};
  assert.equal((await invitePost(inviteOwner+'?manage=1',{...inv.fields,email:inv.email})).status,409);
  const revoke=await inviteFields(inviteOwner+'?revoke='+inv.id);
  assert.equal((await invitePost(inviteOwner+'?manage=1',revoke)).status,400);
  assert.equal((await invitePost(inviteOwner+'?manage=1',{...revoke,confirm:'yes'})).status,303);
  assert.equal((await invitePost(inviteRecipient,f,t)).status,409);
  const replaced=await makeInvite(inv.email);
  sql.prepare('UPDATE invitations SET expires_at=0 WHERE id=?').run(replaced.id);
  assert.equal((await readInvite(inviteRecipient,t)).status,403);
  const create={...await inviteFields(inviteOwner),email:'over-budget@example.invalid'};
  assert.equal((await invitePost(inviteOwner+'?manage=1',create,valid,host,{...inviteConfig,INVITE_SEAT_BUDGET:1})).status,409);
});
test('accepted invitation links an existing approved application and never reactivates suspended membership',async()=>{
  seed('prior-app','approved');
  sql.prepare("UPDATE applications SET email='prior@example.invalid' WHERE id='prior-app'").run();
  const inv=await makeInvite('prior@example.invalid');
  const t=await creatorToken(inv.email);
  const form={...await inviteFields(inviteRecipient,t),...profile,code:inv.code};
  assert.equal((await invitePost(inviteRecipient,form,t)).status,200);
  assert.equal(sql.prepare('SELECT application_id FROM invitations WHERE id=?').get(inv.id).application_id,'prior-app');
  sql.prepare("UPDATE creators SET status='suspended' WHERE application_id='prior-app'").run();
  const newForm={...await inviteFields(inviteOwner),email:inv.email};
  assert.equal((await invitePost(inviteOwner+'?manage=1',newForm)).status,409);
});
test('Access evaluation only admits open invite addresses and publishes public signing material',async()=>{
  sql.exec(readFileSync(new URL('../migrations/001-invitation-policy.sql',import.meta.url),'utf8'));
  const inv=await makeInvite('policy@example.invalid');
  const {createLocalJWKSet,jwtVerify}=await import('jose');
  const keys=await (await readInvite('/creator-invite-policy/keys',null)).json();
  assert.equal(keys.keys.length,1); assert.equal(keys.keys[0].d,undefined);
  const check=async token=>run(new Request(host+'/creator-invite-policy/evaluate',{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({token})}),inviteConfig);
  for (const email of [inv.email,'nobody@example.invalid']) {
    const nonce=crypto.randomUUID();
    const token=await sign({nonce,identity:{email}});
    const reply=await (await check(token)).json();
    const {payload}=await jwtVerify(reply.token,createLocalJWKSet(keys));
    assert.equal(payload.nonce,nonce);assert.equal(payload.success,email===inv.email);
  }
  assert.equal((await check('invalid')).status,403);
});

test('owner reviews each paid edition and only its exact page grant can read the file',async()=>{
  const {serveFiles}=await import('./comic-files.mjs');
  const {fetchReviewImage,reviewSelection,filesOrigin}=await import('./comic-review.mjs');
  const {exportJWK}=await import('jose');
  const {privateKey:signer,publicKey:verifier}=await generateKeyPair('RS256',{extractable:true});
  const dbKey=JSON.stringify(await exportJWK(signer));
  const ownerDb={prepare:()=>({first:async()=>({private_jwk:dbKey})})};
  const catalog=await run(request('/admin/comics'));
  const text=await catalog.text();
  for(const [id,count] of [[3,29],[4,18],[5,29],[6,29]]) {
    assert.match(text,new RegExp('episode='+id));
    for(let n=1;n<=count;n++){
      const path='/admin/comics?episode='+id+'&page='+n;
      const html=await (await run(request(path))).text();
      assert.ok(html.includes('Page '+n+' of '+count));
      assert.ok(html.includes('&amp;image=1'));
      assert.ok(html.includes('data-step="1" href=')===(n<count));
      assert.ok(html.includes('data-step="-1" href=')===(n>1));
    }
    assert.equal((await run(request('/admin/comics?episode='+id+'&page='+(count+1)))).status,404);
  }
  for(const token of [null,await sign({email:'reader@example.invalid'}),await sign({aud:'invite-app'})]){
    for(const suffix of ['','&image=1']){
      assert.ok([401,403].includes((await run(request('/admin/comics?episode=3'+suffix,token))).status));
    }
  }
  const selection=reviewSelection(new URLSearchParams('episode=4&page=18'));
  const pageBytes=new Uint8Array([255,216,255,217]);
  let fileReads=0;
  let actualGrant;
  const storage={FILES:{get:async(key,{range})=>{
    assert.equal(key,selection.book.key);
    assert.deepEqual([range.offset,range.length],selection.book.pages[17]);
    fileReads++;
    return {size:5539187,body:pageBytes};
  }}};
  const img=await fetchReviewImage(selection,ownerDb,'GET',async(url,options)=>{
    assert.equal(options.redirect,'manual');
    actualGrant=options.headers.Authorization;
    return serveFiles(new Request(url,options),storage,verifier);
  });
  assert.equal(img.status,200);
  assert.match(img.headers.get('Cache-Control'),/no-store/);
  assert.deepEqual(new Uint8Array(await img.arrayBuffer()),pageBytes);
  for(const [path,auth] of [['/pages/4/17',actualGrant],['/pages/4/18',''],['/pages/4/18','Bearer '+valid],['/pages/4/19',actualGrant]]){
    assert.ok([401,403,404].includes((await serveFiles(new Request(filesOrigin+path,{headers:{Authorization:auth}}),storage,verifier)).status));
  }
  await assert.rejects(fetchReviewImage(selection,ownerDb,'GET',async()=>new Response(null,{
    status:302,headers:{Location:'https://example.invalid/'}
  })),/Page unavailable/);
  assert.equal(fileReads,1);
});

const applyConfig={...inviteConfig,APPLICANT_AUD:'pilot-application'};
test('pilot application, information request, approval, account and profile publication',async()=>{
  for(const [i,level] of ['Aspiring','Emerging','Established','Professional'].entries()){
    const email='pilot-'+i+'@example.invalid',sub='test-'+i;
    const applicant=await sign({email,sub,aud:applyConfig.APPLICANT_AUD});
    const account=await sign({email,sub,aud:inviteConfig.INVITE_AUD});
    const app='/creator-apply';
    const get=(path,token)=>run(request(path,token),applyConfig);
    const put=(path,data,token)=>invitePost(path,data,token,host,applyConfig);
    const fields=async(path,t,operation)=>{
      const page=await get(path,t); assert.equal(page.status,200);
      const html=await page.text();
      const form=html.split('<form ').find(x=>x.includes('value="'+operation+'"'));
      assert.ok(form,'missing form '+operation);
      return Object.fromEntries([...form.split('</form>')[0].matchAll(/type="hidden" name="([^"]+)" value="([^"]*)"/g)].map(m=>[m[1],m[2]]));
    };
    assert.equal((await get(app,null)).status,401);
    assert.equal((await get(app,valid)).status,403);
    const data={...await fields(app,applicant,'apply'),...profile,experience:level};
    if(i<2){delete data.portfolio;delete data.sample;if(i===0)data.no_portfolio='yes';}
    for(const invalid of [{experience:'Other'},{goals:'   '},{sample:'file:///work'}])
      assert.equal((await put(app,{...data,...invalid},applicant)).status,400);
    assert.equal((await put(app,data,applicant)).status,303);
    assert.equal((await get(inviteRecipient,account)).status,403);
    const detail=applicationPath(data.id);
    const html=await (await get(detail,valid)).text();
    assert.ok(html.includes(level));assert.ok(html.includes(['No portfolio yet','Not supplied','Provided','Provided'][i]));
    const decision=async act=>put(detail,{csrf:await csrf(detail),decision:act,confirm:'yes',note:'What will you create first?'},valid);
    if(i===1){assert.equal((await decision('declined')).status,303);assert.match(await (await get(app,applicant)).text(),/declined/);continue;}
    if(i===0){
      assert.equal((await decision('needs_information')).status,303);
      assert.match(await (await get(app,applicant)).text(),/What will you create first/);
      assert.equal((await put(app,{...data,...await fields(app,applicant,'revise'),goals:'Write a pilot'},applicant)).status,303);
    }
    assert.equal((await decision('approved')).status,303);
    assert.equal((await put(app,await fields(app,applicant,'activate'),applicant)).status,303);
    const profileForm=await fields(inviteRecipient,account,'profile');
    const studio=inviteRecipient;
    const studioHtml=await (await get(studio,account)).text();
    const targets=[...studioHtml.matchAll(/<form method="post" action="([^"]+)"/g)].map(match=>match[1]);
    assert.deepEqual(targets,[inviteRecipient,inviteRecipient,inviteRecipient],'All three forms must POST to the exact deployed Worker route');
    const path=(await (await get(inviteRecipient,account)).text()).match(/https:\/\/kintsugiaurelius\.com(\/creators\/[\w-]+)/)[1];
    assert.equal((await get(path,null)).status,404);
    assert.equal((await put(studio,{...profileForm,title:'Pen Name',body:'Private draft',mode:'draft'},account)).status,303);
    assert.equal((await get(path,null)).status,404);
    const revision=await fields(inviteRecipient,account,'profile');
    assert.equal((await put(studio,{...revision,title:'Pen Name',body:'Approved biography',mode:'submit'},account)).status,303);
    assert.equal((await get(path,null)).status,404);
    const directory=async()=>(await get('/creators/',null)).text();
    assert.ok(!(await directory()).includes(path));
    const work=await fields(inviteRecipient,account,'work');
    assert.equal((await put(studio,{...work,title:'First chapter',body:'Private manuscript.',mode:'submit',rights:'yes'},account)).status,303);
    const queue='/admin/creator-reviews';
    assert.equal((await get(queue,account)).status,403);
    for(const rev of [revision,work]){
      const record=queue+'?record='+rev.id;
      assert.equal((await put(record,{...await fields(record,valid,'moderate'),decision:'approved'},valid)).status,303);
    }
    assert.ok((await directory()).includes(path));
    assert.match(await directory(),/Approved biography/);
    assert.doesNotMatch(await directory(),/Private manuscript/);
    assert.match(await (await get(path,null)).text(),/Approved biography/);
    assert.doesNotMatch(await (await get(path,null)).text(),/Private manuscript/);
    const newer=await fields(inviteRecipient,account,'profile');
    assert.equal((await put(studio,{...newer,title:'Changed',body:'Unapproved revision',mode:'submit'},account)).status,303);
    assert.doesNotMatch(await (await get(path,null)).text(),/Unapproved revision/);
    assert.doesNotMatch(await directory(),/Unapproved revision/);
    const creator=sql.prepare('SELECT id FROM creators WHERE identity_subject=?').get(sub);
    const member='/admin/creators?record='+creator.id;
    assert.equal((await put(member,{csrf:await csrf(member),decision:'suspended',confirm:'yes'},valid)).status,303);
    assert.ok(!(await directory()).includes(path));
    assert.equal((await get(path,null)).status,404);assert.equal((await get(inviteRecipient,account)).status,403);
  }
});

test('personal invitation accepts an aspiring artist with neither optional link',async()=>{
  const invite=await makeInvite('invited-beginner@example.invalid');
  const token=await creatorToken(invite.email);
  const f={...await inviteFields(inviteRecipient,token),...profile,experience:'Aspiring',portfolio:'',sample:'',no_portfolio:'yes',code:invite.code};
  const html=await (await readInvite(inviteRecipient,token)).text();
  for(const name of ['portfolio','sample']) assert.doesNotMatch(html.match(new RegExp('<input name="'+name+'"[^>]*>'))[0],/required/);
  assert.equal((await invitePost(inviteRecipient,{...f,goals:''},token)).status,400);
  assert.equal((await invitePost(inviteRecipient,f,token)).status,200);
  assert.match(await (await readInvite(inviteRecipient,token)).text(),/your personal link/);
});
