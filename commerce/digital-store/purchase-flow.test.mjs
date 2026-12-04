import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker from './worker.mjs';
const secret='fixture-signing-secret';
function fixture(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(`CREATE TABLE orders(session_id TEXT PRIMARY KEY,book TEXT,format TEXT,amount INTEGER,currency TEXT,payment_intent TEXT,mode TEXT,paid_at INTEGER);
 CREATE TABLE revocations(payment_intent TEXT PRIMARY KEY,reason TEXT,created_at INTEGER);
 CREATE TABLE webhook_events(id TEXT PRIMARY KEY,processed_at INTEGER);
 CREATE TABLE sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER);
 CREATE TABLE grants(token_hash TEXT,session_id TEXT,PRIMARY KEY(token_hash,session_id));`);
 const DB={prepare(sql){return{bind(...args){return{sql,args,first:async()=>sqlite.prepare(sql).get(...args),all:async()=>({results:sqlite.prepare(sql).all(...args)})};}};},async batch(statements){sqlite.exec('BEGIN');try{for(const x of statements)sqlite.prepare(x.sql).run(...x.args);sqlite.exec('COMMIT');}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 const env={MODE:'test',DB,FILES:{async head(){return{size:100};},async get(){return{body:'purchased file'};}},STRIPE_WEBHOOK_SECRET:secret,PAYMENT_LINKS:JSON.stringify({'the-house/ebook':{id:'plink_fixture',url:'https://buy.stripe.com/fixture',automaticTax:true,taxBehavior:'exclusive'}})};
 return{sqlite,env};
}
async function event(env,id,type,object,tamper=false){
 const raw=JSON.stringify({id,type,livemode:false,data:{object}}),t=Math.floor(Date.now()/1000);
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(t+'.'+raw))).toString('hex');
 return worker.fetch(new Request('https://store.test/webhooks/stripe',{method:'POST',headers:{'Stripe-Signature':`t=${t},v1=${sig}`},body:tamper?raw+' ':raw}),env);
}
const sid='cs_test_abcdefghijklmnopqrstuv';
const paid={object:'checkout.session',id:sid,livemode:false,status:'complete',mode:'payment',payment_status:'paid',currency:'usd',payment_intent:'pi_fixture',payment_link:'plink_fixture',amount_subtotal:499,amount_total:529,total_details:{amount_tax:30,amount_discount:0,amount_shipping:0},automatic_tax:{enabled:true,status:'complete'}};
test('paid taxed purchase unlocks private ebook; duplicate event is idempotent; refund revokes it',async()=>{
 const{sqlite,env}=fixture();
 try{
  const endpoint='https://store.test/download/'+sid+'/ebook';
  assert.equal((await worker.fetch(new Request(endpoint),env)).status,403);
  for(let i=0;i<2;i++)assert.equal((await event(env,'evt_paid','checkout.session.completed',paid)).status,200);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM orders').get().n,1);
  const claim=await worker.fetch(new Request('https://store.test/api/claim',{method:'POST',headers:{Origin:'https://store.test'},body:JSON.stringify({session:sid})}),env);
  assert.equal(claim.status,200);const cookie=claim.headers.get('Set-Cookie').split(';')[0];assert.match(claim.headers.get('Set-Cookie'),/HttpOnly/);
  assert.equal((await worker.fetch(new Request(endpoint,{headers:{Cookie:cookie}}),env)).status,200);
  assert.equal((await worker.fetch(new Request(endpoint.replace('/ebook','/audio'),{headers:{Cookie:cookie}}),env)).status,404);
  await event(env,'evt_refund','charge.refunded',{payment_intent:'pi_fixture',amount_refunded:529});
  assert.equal((await worker.fetch(new Request(endpoint,{headers:{Cookie:cookie}}),env)).status,403);
 }finally{sqlite.close();}
});
test('forged, unpaid, wrong-price, wrong-mode and incomplete-tax events never grant access',async()=>{
 const{sqlite,env}=fixture();try{
  assert.equal((await event(env,'evt_tamper','checkout.session.completed',paid,true)).status,400);
  const invalid=[{payment_status:'unpaid'},{amount_subtotal:1},{livemode:true},{payment_link:'plink_unrelated'},{automatic_tax:{enabled:false,status:'complete'}},{automatic_tax:{enabled:true,status:'failed'}}];
  for(let i=0;i<invalid.length;i++)await event(env,'evt_invalid'+i,'checkout.session.completed',{...paid,...invalid[i]});
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM orders').get().n,0);
 }finally{sqlite.close();}
});
