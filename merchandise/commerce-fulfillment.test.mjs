import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createCheckout,acceptEvent,fulfillOne} from './commerce.mjs';
const mapping={sku:'kintsugi-mug',finish:'sublimation',color:'Black',size:'One Size',title:'Fixture Mug',productCode:'WJMAB',variantId:'fixture_variant',designCode:'fixture_design',designSpecificationCode:'fixture_spec',designSpecificationName:'One Size',artworkSha256:'a'.repeat(64),supplierPreviewSha256:'b'.repeat(64),templateRevision:'fixture',approvalReference:'fixture',artworkApproved:true,placementVerified:true,supplierSpecificationVerified:true,retailApproved:true,shippingApproved:true,retailCents:1299,productionCostCents:271,shippingCents:1181,maxLandedCents:1850,taxCode:'txcd_99999999',shippingCountry:'US',shippingMode:'verified-quantity-table',shippingRates:{1:1181,2:1771},landedCaps:{1:1850,2:2950},maxQuantity:2,preferredShipping:'standard'};
function fixture(){
 const sql=new DatabaseSync(':memory:');
 sql.exec(`CREATE TABLE ka_merch_v1_variants(selection_key TEXT PRIMARY KEY,sku TEXT,mapping_json TEXT,enabled INTEGER);
 CREATE TABLE ka_merch_v1_orders(order_id TEXT PRIMARY KEY,request_hash TEXT UNIQUE,request_json TEXT,quote_json TEXT,status TEXT,stripe_session_id TEXT UNIQUE,stripe_payment_intent_id TEXT UNIQUE,checkout_url TEXT,supplier_order_id TEXT UNIQUE,supplier_total_cents INTEGER,failure_code TEXT,refund_or_dispute INTEGER DEFAULT 0,created_at INTEGER DEFAULT(unixepoch()),updated_at INTEGER DEFAULT(unixepoch()));
 CREATE TABLE ka_merch_v1_events(event_id TEXT PRIMARY KEY,order_id TEXT,event_type TEXT);
 CREATE TABLE ka_merch_v1_wallet_claims(order_id TEXT PRIMARY KEY,day TEXT,amount_cents INTEGER);
 CREATE TABLE ka_merch_v1_funding(id INTEGER PRIMARY KEY,budget_cents INTEGER);
 CREATE TABLE ka_merch_v1_reservations(order_id TEXT PRIMARY KEY,amount_cents INTEGER,state TEXT);
 INSERT INTO ka_merch_v1_funding VALUES(1,5000);`);
 const item={sku:mapping.sku,finish:mapping.finish,color:mapping.color,size:mapping.size,quantity:1};
 sql.prepare('INSERT INTO ka_merch_v1_variants VALUES(?,?,?,1)').run(JSON.stringify([item.sku,item.finish,item.color,item.size]),item.sku,JSON.stringify(mapping));
 const stmt=(q,p=[])=>({q,p,bind(...p){return stmt(q,p)},async first(){return sql.prepare(q).get(...p)},async run(){return sql.prepare(q).run(...p)}});
 const db={prepare:q=>stmt(q),async batch(xs){sql.exec('BEGIN');try{for(const x of xs)sql.prepare(x.q).run(...x.p);sql.exec('COMMIT')}catch(e){sql.exec('ROLLBACK');throw e}}};
 let address={fullName:'Fixture Name',addressLine1:'Fixture Street',addressLine2:'',city:'Test',region:'MD',zipCode:'20000',countryCode:'US',email:'fixture@example.test',phone:'5550100'},calls={created:0,paid:0},sessions=new Map(),session;
 const stripe={async create(o,q){if(!sessions.has(o.order_id)){sessions.set(o.order_id,{id:'cs_test_fixture',livemode:false,client_reference_id:o.order_id,metadata:{ka_merch_order:o.order_id,ka_merch_version:'1'},url:'https://checkout.stripe.com/c/pay/fixture'});}session=sessions.get(o.order_id);return session;},
  async session(){return session},async lines(){return {has_more:false,data:[{price:{product:{metadata:{ka_line:'0',ka_merch_order:session.client_reference_id}},unit_amount:1299},quantity:1,currency:'usd',amount_subtotal:1299}]}},
  async intent(){return {id:'pi_fixture',livemode:false,status:'succeeded',amount_received:2480,currency:'usd',metadata:session.metadata,latest_charge:{paid:true,refunded:false,amount_refunded:0,disputed:false}}}};
 const supplier={async createPendingOrder(args){calls.created++;assert.equal(args.orderProducts[0].designSpecificationCode,mapping.designSpecificationCode);return 'fixture_order';},async getOrder(){return {orderId:'fixture_order',remark:'ka-merch:'+session.client_reference_id,orderStatus:'pendingPayment',orderProducts:[{code:mapping.productCode,designCode:mapping.designCode,designSpecificationName:mapping.designSpecificationName,quantity:1}],shippingAddress:address,orderPriceTotal:14.52}},async getPayment(){return {success:calls.paid>0,orderId:'fixture_order'}},async payExistingOrder(){calls.paid++}};
 const markPaid=()=>Object.assign(session,{mode:'payment',status:'complete',payment_status:'paid',currency:'usd',payment_intent:'pi_fixture',amount_subtotal:1299,shipping_cost:{amount_subtotal:1181},total_details:{amount_discount:0,amount_tax:0},amount_total:2480,automatic_tax:{enabled:true,status:'complete'},collected_information:{shipping_details:{name:address.fullName,address:{line1:address.addressLine1,city:address.city,state:address.region,postal_code:address.zipCode,country:address.countryCode}}},customer_details:{email:address.email,phone:address.phone}});
 return {sql,db,item,stripe,supplier,calls,sessions,markPaid};
}
test('non-billable complete order fixture: repeated checkout, duplicate payment event and concurrent fulfillment produce one order and one supplier payment',async()=>{
 const f=fixture();try{
 const input={items:[f.item],requestKey:'c'.repeat(64)};
 const results=await Promise.all([createCheckout(f.db,f.stripe,input,{live:false}),createCheckout(f.db,f.stripe,input,{live:false})]);
 assert.equal(results[0].orderId,results[1].orderId);assert.equal(f.sessions.size,1);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM ka_merch_v1_reservations').get().n,1);
 const session=f.markPaid(),event={id:'evt_fixture',livemode:false,type:'checkout.session.completed',data:{object:session}};
 assert.deepEqual(await acceptEvent(f.db,f.stripe,event,{live:false}),{accepted:true});
 assert.deepEqual(await acceptEvent(f.db,f.stripe,event,{live:false}),{duplicate:true});
 const id=results[0].orderId;await Promise.all([fulfillOne(f.db,f.stripe,f.supplier,id,{live:false,enabled:true,dailyCap:5000}),fulfillOne(f.db,f.stripe,f.supplier,id,{live:false,enabled:true,dailyCap:5000})]);
 assert.deepEqual(f.calls,{created:1,paid:1});assert.equal(f.sql.prepare('SELECT status FROM ka_merch_v1_orders').get().status,'supplier_paid');
 assert.equal(f.sql.prepare('SELECT state FROM ka_merch_v1_reservations').get().state,'consumed');
 assert.equal((await fulfillOne(f.db,f.stripe,f.supplier,id,{live:false,enabled:true,dailyCap:5000})).status,'supplier_paid');assert.deepEqual(f.calls,{created:1,paid:1});
 }finally{f.sql.close();}
});
test('uncertain supplier creation never retries automatically',async()=>{
 const f=fixture();try{const order=await createCheckout(f.db,f.stripe,{items:[f.item],requestKey:'d'.repeat(64)},{live:false});const session=f.markPaid();await acceptEvent(f.db,f.stripe,{id:'evt_fixture',livemode:false,type:'checkout.session.completed',data:{object:session}},{live:false});
 f.supplier.createPendingOrder=async()=>{f.calls.created++;throw Error('timeout')};
 for(let i=0;i<2;i++)assert.equal((await fulfillOne(f.db,f.stripe,f.supplier,order.orderId,{live:false,enabled:true,dailyCap:5000})).status,'supplier_create_unknown');
 assert.deepEqual(f.calls,{created:1,paid:0});
 }finally{f.sql.close();}
});
