import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {acceptEvent} from './commerce.mjs';

function setup(paymentStatus='unpaid',intentStatus='requires_payment_method',orderStatus='checkout_open') {
  const sql=new DatabaseSync(':memory:');
  sql.exec(`CREATE TABLE ka_merch_v1_orders(order_id TEXT PRIMARY KEY,status TEXT, stripe_session_id TEXT,stripe_payment_intent_id TEXT,failure_code TEXT,updated_at INTEGER,quote_json TEXT); CREATE TABLE ka_merch_v1_reservations(order_id TEXT PRIMARY KEY,amount_cents INTEGER,state TEXT); CREATE TABLE ka_merch_v1_events(event_id TEXT PRIMARY KEY,order_id TEXT,event_type TEXT);`);
  const quote={subtotal:599,shipping:814,lines:[{retailCents:599,quantity:1}]};
  sql.prepare('INSERT INTO ka_merch_v1_orders(order_id,status,stripe_session_id,quote_json) VALUES (?,?,?,?)').run('order1',orderStatus,'cs_live_fixture',JSON.stringify(quote));
  sql.prepare('INSERT INTO ka_merch_v1_reservations VALUES (?,?,?)').run('order1',1086,'held');
  const db={prepare(q){return {bind(...p){return {first:async()=>sql.prepare(q).get(...p),run:async()=>sql.prepare(q).run(...p)}}}},async batch(qs){sql.exec('BEGIN');try{for(const q of qs)await q.run();sql.exec('COMMIT')}catch(e){sql.exec('ROLLBACK');throw e}}};
  const metadata={ka_merch_version:'1',ka_merch_order:'order1'};
  const obj={id:'cs_live_fixture',metadata};
  const event={id:'evt_fail',livemode:true,type:'checkout.session.async_payment_failed',data:{object:obj}};
  const session={...obj,livemode:true,mode:'payment',client_reference_id:'order1',status:'complete',payment_status:paymentStatus,payment_intent:'pi_fixture'};
  const intent={id:'pi_fixture',livemode:true,metadata,status:intentStatus,amount_received:0};
  const stripe={session:async()=>session,intent:async()=>intent};
  return {db,sql,stripe,event,session,intent,reservation:()=>sql.prepare('SELECT state FROM ka_merch_v1_reservations').get().state,order:()=>sql.prepare('SELECT * FROM ka_merch_v1_orders').get()};
}

test('verified final delayed failure releases the hold exactly once', async()=>{const f=setup();assert.deepEqual(await acceptEvent(f.db,f.stripe,f.event),{accepted:true});assert.equal(f.reservation(),'released');assert.equal(f.order().status,'checkout_failed');assert.deepEqual(await acceptEvent(f.db,f.stripe,f.event),{duplicate:true});});
test('processing intent never releases wallet capacity',async()=>{const f=setup('unpaid','processing');await assert.rejects(acceptEvent(f.db,f.stripe,f.event),/STRIPE_PAYMENT_NOT_SAFE/);assert.equal(f.reservation(),'held');});
test('stale failure for paid session is ignored',async()=>{const f=setup('paid','succeeded');assert.deepEqual(await acceptEvent(f.db,f.stripe,f.event),{ignored:true});assert.equal(f.reservation(),'held');});
test('a failure cannot release funds for a durably verified paid order',async()=>{const f=setup('unpaid','requires_payment_method','paid_verified');assert.deepEqual(await acceptEvent(f.db,f.stripe,f.event),{ignored:true});assert.equal(f.reservation(),'held');assert.equal(f.order().status,'paid_verified');});
test('unrelated intent cannot release funds', async()=>{const f=setup();f.intent.metadata={ka_merch_version:'1',ka_merch_order:'other'};await assert.rejects(acceptEvent(f.db,f.stripe,f.event),/STRIPE_PAYMENT_NOT_SAFE/);assert.equal(f.reservation(),'held');});
test('unusual later payment after released reserve enters review, never automatic fulfillment',async()=>{const f=setup();await acceptEvent(f.db,f.stripe,f.event);Object.assign(f.session,{payment_status:'paid',currency:'usd',amount_subtotal:599,shipping_cost:{amount_subtotal:814},automatic_tax:{enabled:true,status:'complete'},total_details:{amount_discount:0,amount_tax:36},amount_total:1449,collected_information:{shipping_details:{name:'Fixture Name',address:{line1:'Fixture Street',city:'Test',state:'MD',postal_code:'20000',country:'US'}}},customer_details:{email:'fixture@example.test',phone:'5550100'}});Object.assign(f.intent,{status:'succeeded',amount_received:1449,currency:'usd',latest_charge:{paid:true,refunded:false,amount_refunded:0,disputed:false}});f.stripe.lines=async()=>({has_more:false,data:[{price:{product:{metadata:{ka_line:'0',ka_merch_order:'order1'}},unit_amount:599},quantity:1,currency:'usd',amount_subtotal:599}]});assert.deepEqual(await acceptEvent(f.db,f.stripe,{...f.event,id:'evt_late',type:'checkout.session.async_payment_succeeded'}),{accepted:true});assert.equal(f.order().status,'supplier_review');assert.equal(f.reservation(),'released');});
