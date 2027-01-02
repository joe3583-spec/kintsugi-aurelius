import {acceptEvent,createCheckout,stripeClient,verifyPaid,verifyWebhook} from './commerce.mjs';
import {dreamshipClient,verifyDreamshipSignature} from './dreamship-client.mjs';
import {MUGS,MUG_SELECTION,MUG_PRICE,MUG_SHIPPING,mugQuote,checkMugQuote,dreamshipReference,verifyMappedOrder,supplierCostCents,ensure} from './dreamship-mugs.mjs';
const origins=new Set(['https://kintsugiaurelius.com','https://www.kintsugiaurelius.com']);
const q=(db,sql,...p)=>db.prepare(sql).bind(...p), first=(db,sql,...p)=>q(db,sql,...p).first(), run=(db,sql,...p)=>q(db,sql,...p).run();
const row=(db,id)=>first(db,'SELECT * FROM ka_merch_v1_orders WHERE order_id=?',id);
const pending=['checkout.session.completed','checkout.session.async_payment_succeeded'];
const validOrderId=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
const available=db=>first(db,"SELECT COALESCE((SELECT budget_cents FROM ka_merch_dreamship_funding WHERE id=1),0)-COALESCE((SELECT SUM(r.amount_cents) FROM ka_merch_v1_reservations r JOIN ka_merch_v1_orders o ON o.order_id=r.order_id WHERE r.state IN ('held','consumed') AND json_extract(o.quote_json,'$.provider')='dreamship'),0) AS cents");
export function dreamshipLaunchReady(e){return ['MERCH_DREAMSHIP_CHECKOUT_ENABLED','MERCH_DREAMSHIP_FULFILLMENT_ENABLED','MERCH_DREAMSHIP_FUNDING_AUTHORIZED','MERCH_DREAMSHIP_SHIPPING_VERIFIED','MERCH_DREAMSHIP_TAX_VERIFIED','MERCH_DREAMSHIP_NOTIFICATIONS_VERIFIED'].every(k=>e[k]==='true')&&/^(rk|sk)_live_/.test(e.STRIPE_MERCH_LIVE_KEY||'')&&!!e.STRIPE_MERCH_WEBHOOK_SECRET&&!!e.DREAMSHIP_API_KEY&&/^txcd_\d{8}$/.test(e.MERCH_DREAMSHIP_TAX_CODE||'')&&Number.isSafeInteger(Number(e.MERCH_DREAMSHIP_DAILY_CAP_CENTS))&&Number(e.MERCH_DREAMSHIP_DAILY_CAP_CENTS)>0}
async function bounded(req,max=262144){const r=req.body?.getReader();if(!r)return '';let size=0,body='';const d=new TextDecoder();try{for(;;){const {value,done}=await r.read();if(done)break;size+=value.byteLength;ensure(size<=max,'BODY_TOO_LARGE');body+=d.decode(value,{stream:true});}return body+d.decode();}finally{r.releaseLock();}}
function quoteFor(o){return checkMugQuote(JSON.parse(o.quote_json));}
async function review(db,id,from,code){await run(db,"UPDATE ka_merch_v1_orders SET status='supplier_review',failure_code=?,updated_at=unixepoch() WHERE order_id=? AND status=?",code,id,from);return {status:'supplier_review'};}
// The supplier reference is deterministic; an ambiguous write is never retried automatically.
export async function dispatchMugs(db,stripe,supplier,orderId,{enabled=false,dailyCap=0}={}){
 ensure(enabled&&Number.isSafeInteger(dailyCap)&&dailyCap>0,'DREAMSHIP_PRODUCTION_DISABLED');
 const o=await row(db,orderId);ensure(o,'DREAMSHIP_ORDER_NOT_FOUND');const quote=quoteFor(o);
 if(o.status!=='paid_verified'||o.refund_or_dispute)return {status:o.status,held:!!o.refund_or_dispute};
 const v=await verifyPaid(stripe,o,o.stripe_session_id,{live:true});ensure(v.paid,'PAYMENT_NOT_VERIFIED');
 const reference=dreamshipReference(orderId),reservation=await first(db,'SELECT amount_cents,state FROM ka_merch_v1_reservations WHERE order_id=?',orderId);
 if(reservation?.state!=='held'||reservation.amount_cents!==quote.maxLanded)return review(db,orderId,'paid_verified','DREAMSHIP_RESERVATION_REQUIRED');
 // Estimate current supplier cost before claiming the order. No order write occurs here.
 let cost;try{const e=await supplier.estimate({items:quote.lines.map(l=>({variantId:10969,quantity:l.quantity,printAreas:[{key:'11oz'}]})),state:v.address.region,method:'economy'});cost=supplierCostCents(e.total_cost);ensure(cost<=quote.maxLanded,'DREAMSHIP_COST_CAP');}catch{return review(db,orderId,'paid_verified','DREAMSHIP_ESTIMATE_REVIEW');}
 // Atomic per-order compare-and-set plus a daily maximum charge cap. Historical claims
 // reduce capacity conservatively; they never grant Dreamship funding.
 const day=new Date().toISOString().slice(0,10);
 await run(db,"INSERT OR IGNORE INTO ka_merch_v1_wallet_claims(order_id,day,amount_cents) SELECT ?,?,? WHERE ?+COALESCE((SELECT SUM(amount_cents) FROM ka_merch_v1_wallet_claims WHERE day=?),0)<=?",orderId,day,quote.maxLanded,quote.maxLanded,day,dailyCap);
 const claim=await first(db,'SELECT amount_cents FROM ka_merch_v1_wallet_claims WHERE order_id=?',orderId);
 if(claim?.amount_cents!==quote.maxLanded)return review(db,orderId,'paid_verified','DREAMSHIP_DAILY_CAP');
 const claimed=await first(db,"UPDATE ka_merch_v1_orders SET status='dreamship_submitting',updated_at=unixepoch() WHERE order_id=? AND status='paid_verified' AND refund_or_dispute=0 RETURNING *",orderId);
 if(!claimed)return {status:'already_claimed_or_refund'};
 try{
  const existing=await supplier.ordersByReference(reference);
  ensure(Array.isArray(existing.data)&&existing.data.length<=1&&!existing.paging?.next&&existing.paging?.count===existing.data.length,'DREAMSHIP_LOOKUP_INVALID');
  let result;
  if(existing.data.length){result=existing.data[0];}
  else{
   const current=await row(db,orderId);ensure(current?.status==='dreamship_submitting'&&!current.refund_or_dispute,'PAYMENT_NOT_VERIFIED');
   const again=await verifyPaid(stripe,current,current.stripe_session_id,{live:true});ensure(again.paid,'PAYMENT_NOT_VERIFIED');
   ensure(!(await row(db,orderId)).refund_or_dispute,'PAYMENT_NOT_VERIFIED');
   result=await supplier.submitMappedMugs({orderId,quote,address:again.address});
  }
  const checked=verifyMappedOrder(result,orderId,quote);
  ensure(['submitted','accepted','partially_fulfilled','fulfilled'].includes(checked.status),'DREAMSHIP_ORDER_REVIEW');
  await db.batch([q(db,"UPDATE ka_merch_v1_orders SET status='dreamship_submitted',supplier_order_id=?,supplier_total_cents=?,updated_at=unixepoch() WHERE order_id=? AND status='dreamship_submitting'",checked.id,checked.cost,orderId),q(db,"UPDATE ka_merch_v1_reservations SET state='consumed',amount_cents=? WHERE order_id=? AND state='held' AND EXISTS(SELECT 1 FROM ka_merch_v1_orders WHERE order_id=? AND status='dreamship_submitted')",checked.cost,orderId,orderId)]);
  return {status:'dreamship_submitted'};
 }catch{
  // Even a network timeout may have created a billed order. Freeze for read-only reconciliation.
  await run(db,"UPDATE ka_merch_v1_orders SET status='dreamship_unknown',failure_code='DREAMSHIP_RECONCILE_REQUIRED',updated_at=unixepoch() WHERE order_id=? AND status='dreamship_submitting'",orderId);return {status:'dreamship_unknown'};
 }
}
export function createDreamshipCommerce({stripeFactory=stripeClient,supplierFactory=dreamshipClient}={}){return {async fetch(req,e){
 const p=new URL(req.url).pathname,origin=req.headers.get('Origin'),cors=origins.has(origin)?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{};
 const reply=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...cors}});
 try{
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...cors,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'}});
  const ready=dreamshipLaunchReady(e),funds=async()=>ready&&(await available(e.DB)).cents>=1148;
  if(p==='/merch-v1/health'&&req.method==='GET')return reply({checkoutEnabled:await funds(),verifiedVariants:2,fulfillmentConfigured:ready,liveKeyConfigured:/^(rk|sk)_live_/.test(e.STRIPE_MERCH_LIVE_KEY||''),webhookConfigured:!!e.STRIPE_MERCH_WEBHOOK_SECRET,dreamshipCredentialsConfigured:!!e.DREAMSHIP_API_KEY,supplier:'Dreamship',legacyMappingsRetired:true,fundingAuthorized:e.MERCH_DREAMSHIP_FUNDING_AUTHORIZED==='true',shippingVerified:e.MERCH_DREAMSHIP_SHIPPING_VERIFIED==='true',taxVerified:e.MERCH_DREAMSHIP_TAX_VERIFIED==='true',notificationVerified:e.MERCH_DREAMSHIP_NOTIFICATIONS_VERIFIED==='true'});
  if(p==='/merch-v1/catalog'&&req.method==='GET'){const open=await funds();return reply({checkoutEnabled:open,variants:open?MUGS.map(({sku,title})=>({sku,title,...MUG_SELECTION,retailCents:MUG_PRICE,shippingCents:MUG_SHIPPING,maxQuantity:2})):[]});}
  if(p==='/merch-v1/quote'&&req.method==='POST'||p==='/merch-v1/checkout'&&req.method==='POST'){
   if(!origins.has(origin))return reply({error:'ORIGIN_REQUIRED'},403);if(!ready)return reply({error:'MERCHANDISE_NOT_READY'},503);
   const input=JSON.parse(await bounded(req,16000));const quote=mugQuote(input.items,e.MERCH_DREAMSHIP_TAX_CODE);
   if(p.endsWith('/quote')){ensure((await available(e.DB)).cents>=quote.maxLanded,'DREAMSHIP_CAPACITY_UNAVAILABLE');return reply({subtotal:quote.subtotal,shipping:quote.shipping,currency:quote.currency,lines:quote.lines.map(({sku,title,finish,color,size,quantity,retailCents,shippingCents})=>({sku,title,finish,color,size,quantity,retailCents,shippingCents}))});}
   return reply(await createCheckout(e.DB,stripeFactory(e.STRIPE_MERCH_LIVE_KEY),input,{live:true,dreamship:true,resolver:async(_db,items)=>mugQuote(items,e.MERCH_DREAMSHIP_TAX_CODE)}));
  }
  if(p==='/merch-v1/webhook'&&req.method==='POST'){
   const raw=await bounded(req);if(!await verifyWebhook(raw,req.headers.get('Stripe-Signature'),e.STRIPE_MERCH_WEBHOOK_SECRET))return reply({error:'SIGNATURE_INVALID'},400);
   const event=JSON.parse(raw),obj=event.data?.object;ensure(event.livemode===true,'WEBHOOK_MODE_INVALID');
   if(obj?.metadata?.ka_merch_version!=='1'&&!['charge.refunded','charge.dispute.created'].includes(event.type))return reply({ignored:true});
   if(['charge.refunded','charge.dispute.created'].includes(event.type))return reply(await acceptEvent(e.DB,null,event,{live:true}));
   if(!validOrderId(obj?.metadata?.ka_merch_order))return reply({ignored:true});
   const order=await row(e.DB,obj.metadata.ka_merch_order);ensure(order,'ORDER_NOT_READY');
   if(JSON.parse(order.quote_json).provider!=='dreamship')return reply({ignored:true,retired:true});
   const stripe=stripeFactory(e.STRIPE_MERCH_LIVE_KEY),accepted=await acceptEvent(e.DB,stripe,event,{live:true});
   if(ready&&pending.includes(event.type)&&(accepted.accepted||accepted.duplicate))return reply({...accepted,...await dispatchMugs(e.DB,stripe,supplierFactory(e),order.order_id,{enabled:true,dailyCap:Number(e.MERCH_DREAMSHIP_DAILY_CAP_CENTS)})});
   return reply({...accepted,productionSubmitted:false});
  }
  if(p==='/merch-v1/dreamship-webhook'&&req.method==='POST'){
   const raw=await bounded(req);if(!await verifyDreamshipSignature(raw,req.headers.get('X-Dreamship-Signature'),e.DREAMSHIP_API_KEY))return reply({error:'SIGNATURE_INVALID'},400);
   const event=JSON.parse(raw),o=event.order??event.data?.order??event.data??event;const ref=o.reference_id;
   if(typeof ref!=='string'||!ref.startsWith('ka-merch-')||!validOrderId(ref.slice(9)))return reply({ignored:true});
   const id=ref.slice(9),order=await row(e.DB,id);if(!order||JSON.parse(order.quote_json).provider!=='dreamship')return reply({ignored:true});
   ensure(order.supplier_order_id&&String(o.id)===order.supplier_order_id,'DREAMSHIP_ORDER_NOT_READY');
   const fresh=await supplierFactory(e).order(Number(order.supplier_order_id)),checked=verifyMappedOrder(fresh,id,quoteFor(order));
   // Read the latest supplier state rather than applying possibly stale event content.
   await run(e.DB,'INSERT INTO ka_merch_dreamship_tracking(order_id,supplier_status,tracking_json) VALUES (?,?,?) ON CONFLICT(order_id) DO UPDATE SET supplier_status=excluded.supplier_status,tracking_json=excluded.tracking_json,updated_at=unixepoch()',id,checked.status,JSON.stringify(checked.trackings));
   for(const t of checked.trackings)await run(e.DB,"INSERT OR IGNORE INTO ka_merch_dreamship_notification_outbox(order_id,tracking_number,carrier,status) VALUES (?,?,?,'pending')",id,t.number,t.carrier);
   return reply({received:true,trackingRecorded:true,notificationQueued:checked.trackings.length>0});
  }
  return reply({error:'NOT_FOUND'},404);
 }catch(err){return reply({error:/^[A-Z_]{1,80}$/.test(err.message||'')?err.message:'MERCHANDISE_UNAVAILABLE'},503);}
}}}
