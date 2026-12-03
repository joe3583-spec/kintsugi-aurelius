import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker,{catalog,verifyStripe} from './worker.mjs';
const env={ADMIN_TOKEN:'fixture-admin',PRINTIFY_SHOP_ID:'29999878',STRIPE_WEBHOOK_SECRET:'fixture-webhook'};
async function signature(body,t=Math.floor(Date.now()/1000)){
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.STRIPE_WEBHOOK_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const bytes=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(`${t}.${body}`));
 return `t=${t},v1=${Buffer.from(bytes).toString('hex')}`;
}
const req=(path,init)=>new Request('https://example.test'+path,init);
test('18 unique drafts, six in each collection, all purchasing disabled',()=>{
 assert.equal(catalog.length,18);assert.equal(new Set(catalog.map(x=>x.sku)).size,18);
 for(const name of ['Kintsugi','Crest','Statue'])assert.equal(catalog.filter(x=>x.collection===name).length,6);
 assert.ok(catalog.every(x=>!x.purchasable&&!x.printifyProductId&&!x.approvedArtwork));
});
test('checkout fails closed for all methods, even forged approval flags',async()=>{
 for(const method of ['GET','POST','PUT'])assert.equal((await worker.fetch(req('/checkout',{method}),{...env,SALES_ENABLED:'true',PRODUCTION_ENABLED:'true'})).status,403);
});
test('admin access rejects missing and incorrect credentials',async()=>{
 for(const path of ['/admin/verify','/admin/blueprints','/admin/printkk/verify','/admin/printkk/products']){
  assert.equal((await worker.fetch(req(path),env)).status,401);
  assert.equal((await worker.fetch(req(path,{headers:{Authorization:'Bearer wrong'}}),env)).status,401);
 }
});
test('Stripe signature accepts valid body, rejects tampering and stale delivery',async()=>{
 const body='{"id":"evt_fixture"}';const sig=await signature(body);
 assert.equal(await verifyStripe(body,sig,env.STRIPE_WEBHOOK_SECRET),true);
 assert.equal(await verifyStripe(body+' ',sig,env.STRIPE_WEBHOOK_SECRET),false);
 assert.equal(await verifyStripe(body,await signature(body,Math.floor(Date.now()/1000)-600),env.STRIPE_WEBHOOK_SECRET),false);
});
test('unsigned payment cannot cause fulfillment or persistence',async()=>{
 const r=await worker.fetch(req('/webhooks/stripe',{method:'POST',body:'{}'}),env);assert.equal(r.status,400);
});
test('sandbox webhook uses isolated signing secret and rejects live events',async()=>{
 const body=JSON.stringify({id:'evt_live',livemode:true,data:{object:{}}});
 const headers={'Stripe-Signature':await signature(body)};
 let r=await worker.fetch(req('/webhooks/stripe-sandbox',{method:'POST',body,headers}),env);
 assert.equal(r.status,400);
 r=await worker.fetch(req('/webhooks/stripe-sandbox',{method:'POST',body,headers}),{...env,STRIPE_SANDBOX_WEBHOOK_SECRET:env.STRIPE_WEBHOOK_SECRET});
 assert.equal(r.status,400);assert.equal((await r.json()).error,'Sandbox events only');
});
test('book payments are ignored without database or supplier calls',async()=>{
 const body=JSON.stringify({id:'evt_book',type:'checkout.session.completed',data:{object:{metadata:{book:'the-house'},payment_status:'paid'}}});
 const r=await worker.fetch(req('/webhooks/stripe',{method:'POST',body,headers:{'Stripe-Signature':await signature(body)}}),env);
 assert.equal((await r.json()).ignored,true);
});
test('paid merchandise stays held; no production calls; event insert is idempotent',async()=>{
 const records=new Map();let calls=0;const original=globalThis.fetch;
 globalThis.fetch=async()=>{calls++;throw Error('No supplier writes allowed');};
 const DB={prepare(sql){assert.match(sql,/INSERT OR IGNORE/);return{bind(id,session,live,status){return{async run(){if(!records.has(id))records.set(id,{session,live,status});}};}};}};
 try{
 for(const provider of ['printify','printkk']){
 const body=JSON.stringify({id:'evt_merch_'+provider,livemode:false,type:'checkout.session.completed',data:{object:{id:'cs_fixture_'+provider,metadata:{fulfillment_provider:provider},payment_status:'paid'}}});
 for(let i=0;i<2;i++){
  const r=await worker.fetch(req('/webhooks/stripe',{method:'POST',body,headers:{'Stripe-Signature':await signature(body)}}),{...env,DB});
  assert.equal((await r.json()).productionSubmitted,false);
 }
 }
 assert.equal(records.size,2);assert.equal(calls,0);
 }finally{globalThis.fetch=original;}
});
