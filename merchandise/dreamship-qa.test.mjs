import test from 'node:test';
import assert from 'node:assert/strict';
import {qaLine,dreamshipQA,verifyDreamshipSignature,dispatchSandboxPaidOrder} from './dreamship-qa.mjs';
const mug={sku:'kintsugi-mug',finish:'sublimation',color:'Black',size:'One Size',quantity:1,retailCents:1299,printAreas:[{key:'11oz',url:'https://kintsugiaurelius.com/fixture.png'}]};
const hoodie={sku:'crest-hoodie',finish:'dtg',color:'Black',size:'M',quantity:1,retailCents:3799,printAreas:[{key:'front',url:'https://kintsugiaurelius.com/fixture.png'}]};
function harness(){const calls=[];const client=dreamshipQA({DREAMSHIP_API_KEY:'qa-fake'},{fetcher:async(url,init)=>{calls.push({url,method:init.method,body:init.body?JSON.parse(init.body):null});return Response.json({id:123,test_order:true});}});return {client,calls};}
test('verified SKU IDs and print key',()=>{assert.equal(qaLine(mug).item_variant,10969);assert.equal(qaLine(hoodie).item_variant,13100);});
test('rejects prohibited method and all-over substitution',()=>{assert.throws(()=>qaLine({...hoodie,finish:'dtf'}),/VARIANT/);assert.throws(()=>qaLine({...hoodie,sku:'ink-sleeve-hoodie'}),/SKU/);assert.throws(()=>qaLine({...hoodie,finish:'sublimation'}),/VARIANT/);});
test('rejects unverified color, wrong template and unapproved artwork domain',()=>{assert.throws(()=>qaLine({...mug,color:'White'}),/VARIANT/);assert.throws(()=>qaLine({...mug,printAreas:[{key:'front',url:mug.printAreas[0].url}]}),/PRINT_AREA/);assert.throws(()=>qaLine({...mug,printAreas:[{key:'11oz',url:'https://example.org/a.png'}]}),/ARTWORK/);});
test('no-spend estimate supplies no artwork or customer address',async()=>{const {client,calls}=harness();await client.estimate([mug,hoodie],'MD');assert.equal(calls[0].url,'https://api.dreamship.com/v1/orders/estimate/');assert.deepEqual(calls[0].body.address,{country:'US',state:'MD'});assert.deepEqual(calls[0].body.line_items[0].print_areas,[{key:'11oz'}]);});
test('every order is test-only, even with caller-supplied false',async()=>{const {client,calls}=harness();await client.createTestOrder({referenceId:'ka-ds-qa-fixture',lines:[mug,hoodie],test_order:false});assert.equal(calls[0].body.test_order,true);assert.equal(calls[0].body.line_items[1].item_variant,13100);assert.equal(calls[0].body.address.first_name,'Jane');assert.throws(()=>client.createTestOrder({referenceId:'live-1',lines:[mug]}),/REFERENCE/);});
test('missing API key is fail-closed',()=>assert.throws(()=>dreamshipQA({}),/CREDENTIAL/));
test('valid signature accepted, modified body rejected',async()=>{const key='fixture',raw='{"type":"test"}';const e=new TextEncoder();const k=await crypto.subtle.importKey('raw',e.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);const sig=Buffer.from(await crypto.subtle.sign('HMAC',k,e.encode(raw))).toString('hex');assert.equal(await verifyDreamshipSignature(raw,sig,key),true);assert.equal(await verifyDreamshipSignature(raw+' ',sig,key),false);});
test('paid sandbox session only; pricing and quantity mismatch fail closed',async()=>{const {client,calls}=harness();const base={stripe:{},order:{order_id:'order-fixture'},sessionId:'cs_test_fixture',verifiedCatalogLines:[mug,hoodie],client,verifyPaid:async(_s,_o,_id,opts)=>{assert.equal(opts.live,false);return {paid:true,quote:{lines:[mug,hoodie]}};}};await dispatchSandboxPaidOrder(base);assert.equal(calls.length,1);await assert.rejects(dispatchSandboxPaidOrder({...base,sessionId:'cs_live_fixture'}),/SANDBOX/);await assert.rejects(dispatchSandboxPaidOrder({...base,verifyPaid:async()=>({paid:false})}),/PAYMENT/);await assert.rejects(dispatchSandboxPaidOrder({...base,verifiedCatalogLines:[{...mug,retailCents:1300},hoodie]}),/QUOTE/);assert.equal(calls.length,1);});
import {verifyPaid} from './commerce.mjs';
test('existing Stripe verifier: paid sandbox fixture dispatches and a mismatched total does not',async()=>{
 const {client,calls}=harness(),id='qa-order',sessionId='cs_test_fixture',paymentId='pi_fixture';
 const quote={lines:[mug,hoodie],subtotal:5098,shipping:1268};
 const order={order_id:id,stripe_session_id:sessionId,quote_json:JSON.stringify(quote)};
 const metadata={ka_merch_order:id,ka_merch_version:'1'};
 const total=quote.subtotal+quote.shipping+100;
 const session={id:sessionId,livemode:false,mode:'payment',client_reference_id:id,metadata,payment_status:'paid',status:'complete',currency:'usd',amount_subtotal:quote.subtotal,shipping_cost:{amount_subtotal:quote.shipping},total_details:{amount_discount:0,amount_tax:100},automatic_tax:{enabled:true,status:'complete'},amount_total:total,payment_intent:paymentId,collected_information:{shipping_details:{name:'QA Example',address:{line1:'123 Market St',city:'San Francisco',state:'CA',postal_code:'94105',country:'US'}}},customer_details:{email:'test@example.com',phone:'5550100000'}};
 const stripe={session:async()=>session,lines:async()=>({has_more:false,data:quote.lines.map((l,i)=>({price:{product:{metadata:{ka_merch_order:id,ka_line:String(i)}},unit_amount:l.retailCents},quantity:l.quantity,currency:'usd',amount_subtotal:l.retailCents*l.quantity}))}),intent:async()=>({id:paymentId,livemode:false,status:'succeeded',amount_received:total,currency:'usd',metadata,latest_charge:{paid:true,refunded:false,amount_refunded:0,disputed:false}})};
 const args={stripe,order,sessionId,verifiedCatalogLines:[mug,hoodie],verifyPaid,client};
 await dispatchSandboxPaidOrder(args);assert.equal(calls.length,1);
 await assert.rejects(dispatchSandboxPaidOrder({...args,stripe:{...stripe,session:async()=>({...session,amount_total:total-1})}}),/STRIPE_AMOUNT_MISMATCH/);
 assert.equal(calls.length,1);
});
test('rejects an old retail price even when the mock paid quote matches',async()=>{
 const stale={...mug,retailCents:999}, {client,calls}=harness();
 await assert.rejects(dispatchSandboxPaidOrder({stripe:{},order:{order_id:'stale-price'},sessionId:'cs_test_stale',verifiedCatalogLines:[stale],verifyPaid:async()=>({paid:true,quote:{lines:[stale]}}),client}),/RETAIL_PRICE_NOT_APPROVED/);
 assert.equal(calls.length,0);
});
