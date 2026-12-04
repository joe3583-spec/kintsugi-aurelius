import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
import {taxReady,completedTax} from './tax-policy.mjs';
import {purchaseURL} from '../../digital-purchases.mjs';
test('missing live registration cannot expose a purchase link, even with sales approved',async()=>{
 const env={SALES_ENABLED:'true',STRIPE_WEBHOOK_SECRET:'fixture',DB:{},FILES:{},READY_BOOKS:'the-house',PAYMENT_LINKS:JSON.stringify({'the-house/ebook':{id:'plink_fixture',url:'https://buy.stripe.com/fixture',automaticTax:true,taxBehavior:'exclusive'}})};
 assert.equal(taxReady(env),false);
 const catalog=await(await worker.fetch(new Request('https://example.test/api/catalog'),env)).json();
 assert.equal(catalog.products.find(x=>x.sku==='the-house/ebook').available,false);
 assert.equal((await worker.fetch(new Request('https://example.test/buy/the-house/ebook'),env)).status,503);
 const ready={...env,TAX_SETUP_VERIFIED:'true',TAX_MD_REGISTRATION_ID:'taxreg_fixture'};
 const response=await worker.fetch(new Request('https://example.test/buy/the-house/ebook'),ready);
 assert.equal(response.status,303);assert.equal(response.headers.get('Location'),'https://buy.stripe.com/fixture');
});
test('signed payment data must contain completed automatic tax and reconcile exactly',()=>{
 const session={amount_subtotal:499,amount_total:529,automatic_tax:{enabled:true,status:'complete'},total_details:{amount_tax:30,amount_shipping:0}};
 assert.equal(completedTax(session),true);
 for(const bad of [{automatic_tax:{enabled:false,status:'complete'}},{automatic_tax:{enabled:true,status:'requires_location_inputs'}},{amount_total:530},{total_details:{amount_tax:-1}},{total_details:{amount_tax:30,amount_shipping:100}}])assert.equal(completedTax({...session,...bad}),false);
});
test('book controls activate only matching available products at the existing store origin',()=>{
 const p={sku:'the-house/ebook',amount:499,currency:'usd',available:true,url:'https://ka-digital-store.joe3583.workers.dev/buy/the-house/ebook'};
 assert.equal(purchaseURL(p,p.sku),p.url);
 for(const change of [{amount:1},{currency:'eur'},{available:false},{sku:'the-house/bundle'},{url:'https://evil.example/buy/the-house/ebook'},{url:p.url+'?price=1'}])assert.equal(purchaseURL({...p,...change},p.sku),null);
});
