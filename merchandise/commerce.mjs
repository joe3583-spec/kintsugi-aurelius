import {printkkClient} from './printkk-client.mjs';
const MAX=10, ID=/^[A-Za-z0-9_-]{1,150}$/, SHA=/^[a-f0-9]{64}$/;
const SKUS=new Set([...['kintsugi','crest','statue'].flatMap(c=>['tshirt','hoodie','sweatshirt','mug','notebook','desk-mat'].map(x=>c+'-'+x)), 'ink-sleeve-hoodie','ink-sleeve-crewneck']);
const cents=n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000;
const text=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=150;
const safeID=v=>typeof v==='string'&&ID.test(v);
const require=(x,code)=>{if(!x)throw Error(code)};
const fn=JSON.stringify;
const matches=(a,b)=>fn(a)===fn(b);
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const keyFor=x=>fn([x.sku,x.finish,x.color,x.size]);
const query=(db,sql,...p)=>db.prepare(sql).bind(...p);
const first=(db,sql,...p)=>query(db,sql,...p).first();
const run=(db,sql,...p)=>query(db,sql,...p).run();
const orderById=(db,id)=>first(db,'SELECT * FROM ka_merch_v1_orders WHERE order_id=?',id);
const change=async(db,id,from,to,fields={})=>{
 const allowed=new Set(['stripe_session_id','stripe_payment_intent_id','checkout_url','supplier_order_id','supplier_total_cents','failure_code','refund_or_dispute']);
 require(Object.keys(fields).every(k=>allowed.has(k)),'BAD_FIELD');
 return first(db,'UPDATE ka_merch_v1_orders SET status=?,updated_at=unixepoch()'+Object.keys(fields).map(k=>','+k+'=?').join('')+' WHERE order_id=? AND status=? RETURNING *',to,...Object.values(fields),id,from);
};
const safeStatus=x=>({orderId:x.order_id,status:x.status});
const origin='https://kintsugiaurelius.com';
const allowedOrigins=new Set([origin,'https://www.kintsugiaurelius.com']);
const str=(v,max=120)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max?v.trim():null;
export function validateMapping(x){
 require(x&&SKUS.has(x.sku)&&['dtg','sublimation','standard'].includes(x.finish) && (x.finish!=='standard'||/-(mug|notebook|desk-mat)$/.test(x.sku))&&text(x.color)&&text(x.size)&&text(x.title),'MAPPING_INVALID');
 require([x.productCode,x.variantId,x.designCode,x.designSpecificationCode].every(safeID)&&text(x.designSpecificationName),'MAPPING_INVALID');
 const previewHash=typeof x.supplierPreviewSha256==='string'&&SHA.test(x.supplierPreviewSha256);
 const verifiedEvidence=typeof x.supplierEvidenceSha256==='string'&&SHA.test(x.supplierEvidenceSha256)&&x.supplierEvidenceType==='supplier-api-spec-and-visual-review'&&typeof x.supplierPreviewUrl==='string'&&/^https:\/\/cdn\.printkk\.com\/imgs\/[A-Za-z0-9_./-]+$/.test(x.supplierPreviewUrl);
 require(typeof x.artworkSha256==='string'&&SHA.test(x.artworkSha256)&&(previewHash||verifiedEvidence)&&text(x.templateRevision)&&text(x.approvalReference),'MAPPING_PROOF_REQUIRED');
 require(x.artworkApproved===true&&x.placementVerified===true&&x.supplierSpecificationVerified===true&&x.retailApproved===true&&x.shippingApproved===true,'MAPPING_PROOF_REQUIRED');
 require([x.retailCents,x.productionCostCents,x.shippingCents,x.maxLandedCents].every(cents)&&x.retailCents>0&&x.productionCostCents>0&&x.maxLandedCents>=x.productionCostCents&&x.retailCents+x.shippingCents>x.maxLandedCents,'MAPPING_COST_INVALID');
 require(/^txcd_\d{8}$/.test(x.taxCode||'')&&x.shippingCountry==='US','MAPPING_TAX_SHIPPING_REQUIRED');
 if(x.shippingMode==='verified-quantity-table'){
  require(x.shippingRates&&x.landedCaps&&x.shippingRates['1']===x.shippingCents&&x.landedCaps['1']===x.maxLandedCents&&x.maxQuantity===2&&x.preferredShipping==='standard','MAPPING_SHIPPING_TABLE_INVALID');
  for(const k of [1,2])require(cents(x.shippingRates[k])&&cents(x.landedCaps[k])&&x.landedCaps[k]>=k*x.productionCostCents+x.shippingRates[k]&&x.landedCaps[k]<k*x.retailCents+x.shippingRates[k],'MAPPING_SHIPPING_TABLE_INVALID');
 }
 // No customer-authored products can pass this static catalog path.
 return x;
}
export async function resolveCart(db,items){
 require(Array.isArray(items)&&items.length>0&&items.length<=MAX,'INVALID_CART');
 const selections=[],lines=[],used=new Set();let totalQty=0;
 for(const a of items){
   require(a&&Object.keys(a).every(k=>['sku','finish','color','size','quantity'].includes(k))&&SKUS.has(a.sku)&&text(a.finish)&&text(a.color)&&text(a.size)&&Number.isSafeInteger(a.quantity)&&a.quantity>=1&&a.quantity<=MAX,'INVALID_CART');
   const k=keyFor(a);require(!used.has(k),'DUPLICATE_SELECTION');used.add(k);
   totalQty+=a.quantity;require(totalQty<=MAX,'INVALID_CART');
   const entry=await first(db,'SELECT mapping_json FROM ka_merch_v1_variants WHERE selection_key=? AND enabled=1',k);
   require(entry,'VARIANT_NOT_READY');
   const m=validateMapping(JSON.parse(entry.mapping_json));require(keyFor(m)===k,'MAPPING_MISMATCH');
   const selection={sku:a.sku,finish:a.finish,color:a.color,size:a.size,quantity:a.quantity};
   selections.push(selection);lines.push({...m,quantity:a.quantity});
 }
 const sum=field=>lines.reduce((n,l)=>n+l[field]*l.quantity,0);
 const subtotal=sum('retailCents');let shipping=sum('shippingCents'),maxLanded=sum('maxLandedCents');
 if(lines.some(l=>l.shippingMode==='verified-quantity-table')){
  require(lines.length===1&&lines[0].shippingMode==='verified-quantity-table','SHIPPING_COMBINATION_NOT_READY');
  const l=lines[0];require(l.quantity<=l.maxQuantity,'SHIPPING_QUANTITY_NOT_READY');shipping=l.shippingRates[l.quantity];maxLanded=l.landedCaps[l.quantity];
 }
 require(cents(subtotal+shipping)&&maxLanded<subtotal+shipping,'INVALID_TOTAL');
 return {items:selections,lines,subtotal,shipping,maxLanded,currency:'usd'};
}
export function stripeForm(order,quote){
 const form=new URLSearchParams({mode:'payment',ui_mode:'hosted_page','automatic_tax[enabled]':'true',
 'adaptive_pricing[enabled]':'false','shipping_address_collection[allowed_countries][0]':'US',
 'phone_number_collection[enabled]':'true',client_reference_id:order.order_id,
 success_url:origin+'/merchandise.html?checkout=received',cancel_url:origin+'/merchandise.html?checkout=canceled',
 'metadata[ka_merch_order]':order.order_id,'metadata[ka_merch_version]':'1',
 'payment_intent_data[metadata][ka_merch_order]':order.order_id,
 'payment_intent_data[metadata][ka_merch_version]':'1',
 'shipping_options[0][shipping_rate_data][type]':'fixed_amount',
 'shipping_options[0][shipping_rate_data][display_name]':'Standard delivery',
 'shipping_options[0][shipping_rate_data][fixed_amount][currency]':'usd',
 'shipping_options[0][shipping_rate_data][fixed_amount][amount]':String(quote.shipping),
 'shipping_options[0][shipping_rate_data][tax_behavior]':'exclusive',
 'shipping_options[0][shipping_rate_data][tax_code]':'txcd_92010001'});
 quote.lines.forEach((l,i)=>{
  const p='line_items['+i+']';form.set(p+'[quantity]',String(l.quantity));
  form.set(p+'[price_data][currency]','usd');form.set(p+'[price_data][unit_amount]',String(l.retailCents));
  form.set(p+'[price_data][tax_behavior]','exclusive');
  form.set(p+'[price_data][product_data][name]',l.title+' | '+l.color+' | '+l.size);
  form.set(p+'[price_data][product_data][tax_code]',l.taxCode);
  form.set(p+'[price_data][product_data][metadata][ka_line]',String(i));
  form.set(p+'[price_data][product_data][metadata][ka_merch_order]',order.order_id);
 });
 return form;
}
export function stripeClient(key,{fetcher=fetch,live=true}={}){
 require((live?/^(rk|sk)_live_/:/^(rk|sk)_test_/).test(key||''),'STRIPE_KEY_MISSING');
 async function api(method,path,body,idem){
  const r=await fetcher('https://api.stripe.com/v1'+path,{method,headers:{Authorization:'Bearer '+key,'Stripe-Version':'2026-11-18.endive',...(body?{'Content-Type':'application/x-www-form-urlencoded'}:{}),...(idem?{'Idempotency-Key':idem}:{})},body,signal:AbortSignal.timeout(25000)});
  require(r.ok,'STRIPE_REQUEST_FAILED');return r.json();
 }
 const id=x=>{require(safeID(x),'STRIPE_ID_INVALID');return x};
 return {create:(o,q)=>api('POST','/checkout/sessions',stripeForm(o,q),'ka-merch-v1:'+o.order_id),
 session:s=>api('GET','/checkout/sessions/'+id(s)),
 lines:s=>api('GET','/checkout/sessions/'+id(s)+'/line_items?limit=100&expand%5B%5D=data.price.product'),
 intent:p=>api('GET','/payment_intents/'+id(p)+'?expand%5B%5D=latest_charge')};
}
export async function createCheckout(db,stripe,input,{live=true,resolver=resolveCart,dreamship=false}={}){
 require(input&&typeof input.requestKey==='string'&&SHA.test(input.requestKey),'REQUEST_KEY_REQUIRED');
 const request_hash=await hash(input.requestKey);
 let existing=await first(db,'SELECT * FROM ka_merch_v1_orders WHERE request_hash=?',request_hash);
 let q;
 if(existing){
  require(matches(JSON.parse(existing.request_json),input.items),'REQUEST_KEY_CONFLICT');
  require(!['session_creating','session_unknown'].includes(existing.status)||Date.now()/1000-existing.created_at<22*3600,'CHECKOUT_RETRY_EXPIRED');
  require(!['checkout_expired','checkout_failed','supplier_paid','supplier_review','supplier_payment_unknown','supplier_create_unknown'].includes(existing.status),'CHECKOUT_NOT_OPEN');
  if(dreamship)require(JSON.parse(existing.quote_json).provider==='dreamship','REQUEST_KEY_CONFLICT');
  if(existing.checkout_url&&existing.stripe_session_id){require(existing.status==='checkout_open','CHECKOUT_NOT_OPEN');return {...safeStatus(existing),url:existing.checkout_url};}
  q=JSON.parse(existing.quote_json);
 }else{
  q=await resolver(db,input.items);
  const id=crypto.randomUUID();
  await run(db,'INSERT OR IGNORE INTO ka_merch_v1_orders (order_id,request_hash,request_json,quote_json,status) VALUES (?,?,?,?,?)',id,request_hash,fn(input.items),fn(q),'session_creating');
  existing=await first(db,'SELECT * FROM ka_merch_v1_orders WHERE request_hash=?',request_hash);
  require(existing&&matches(JSON.parse(existing.request_json),input.items),'REQUEST_KEY_CONFLICT');
  q=JSON.parse(existing.quote_json);
 }
 // Keep historical supplier funding distinct from Dreamship. Reject an old request key.
 if(dreamship)require(q.provider==='dreamship','REQUEST_KEY_CONFLICT');
 // Reserve the maximum supplier charge BEFORE allowing Stripe payment.
 await run(db,dreamship?"INSERT OR IGNORE INTO ka_merch_v1_reservations(order_id,amount_cents,state) SELECT ?,?,'held' WHERE ? + COALESCE((SELECT SUM(r.amount_cents) FROM ka_merch_v1_reservations r JOIN ka_merch_v1_orders o ON o.order_id=r.order_id WHERE r.state IN ('held','consumed') AND json_extract(o.quote_json,'$.provider')='dreamship'),0)<=COALESCE((SELECT budget_cents FROM ka_merch_dreamship_funding WHERE id=1),0)":"INSERT OR IGNORE INTO ka_merch_v1_reservations(order_id,amount_cents,state) SELECT ?,?,'held' WHERE ? + COALESCE((SELECT SUM(amount_cents) FROM ka_merch_v1_reservations WHERE state IN ('held','consumed')),0)<=COALESCE((SELECT budget_cents FROM ka_merch_v1_funding WHERE id=1),0)",existing.order_id,q.maxLanded,q.maxLanded);
 const reservation=await first(db,"SELECT amount_cents,state FROM ka_merch_v1_reservations WHERE order_id=?",existing.order_id);
 require(reservation?.state==='held'&&reservation.amount_cents===q.maxLanded,'WALLET_CAPACITY_UNAVAILABLE');
 const s=await stripe.create(existing,q);
 require(s.livemode===live&&typeof s.id==='string'&&s.id.startsWith(live?'cs_live_':'cs_test_')&&s.client_reference_id===existing.order_id&&s.metadata?.ka_merch_order===existing.order_id&&typeof s.url==='string'&&new URL(s.url).hostname==='checkout.stripe.com','STRIPE_SESSION_MISMATCH');
 // The signed webhook may have arrived first, so never reset the status.
 const saved=await first(db,'UPDATE ka_merch_v1_orders SET stripe_session_id=COALESCE(stripe_session_id,?),checkout_url=?,status=CASE WHEN status IN (\'session_creating\',\'session_unknown\') THEN \'checkout_open\' ELSE status END,updated_at=unixepoch() WHERE order_id=? AND (stripe_session_id IS NULL OR stripe_session_id=?) RETURNING *',s.id,s.url,existing.order_id,s.id);
 require(saved,'STRIPE_SESSION_MISMATCH');return {...safeStatus(saved),url:s.url};
}
function shippingAddress(s){
 const d=s.collected_information?.shipping_details??s.shipping_details,a=d?.address;
 const x={fullName:str(d?.name),addressLine1:str(a?.line1),addressLine2:str(a?.line2)||'',city:str(a?.city),region:str(a?.state),zipCode:str(a?.postal_code,20),countryCode:a?.country,email:str(s.customer_details?.email,150),phone:str(s.customer_details?.phone,30)};
 require(x.countryCode==='US'&&[x.fullName,x.addressLine1,x.city,x.region,x.zipCode,x.email,x.phone].every(Boolean),'SHIPPING_ADDRESS_INVALID');
 return x;
}
export async function verifyPaid(stripe,order,sessionId,{live=true}={}){
 const quote=JSON.parse(order.quote_json),s=await stripe.session(sessionId);
 require(s.id===sessionId&&s.livemode===live&&s.mode==='payment'&&s.client_reference_id===order.order_id&&s.metadata?.ka_merch_order===order.order_id&&s.metadata?.ka_merch_version==='1'&&(!order.stripe_session_id||order.stripe_session_id===s.id),'STRIPE_SESSION_MISMATCH');
 if(s.payment_status!=='paid'||s.status!=='complete')return {paid:false};
 require(s.currency==='usd'&&s.amount_subtotal===quote.subtotal&&s.shipping_cost?.amount_subtotal===quote.shipping&&s.total_details?.amount_discount===0&&s.automatic_tax?.enabled===true&&s.automatic_tax?.status==='complete'&&cents(s.total_details?.amount_tax)&&s.amount_total===quote.subtotal+quote.shipping+s.total_details.amount_tax,'STRIPE_AMOUNT_MISMATCH');
 const li=await stripe.lines(s.id);require(li?.has_more===false&&li.data?.length===quote.lines.length,'STRIPE_LINES_MISMATCH');
 const seen=new Set();for(const item of li.data){
   const m=item.price?.product?.metadata,i=Number(m?.ka_line),l=quote.lines[i];
   require(m?.ka_merch_order===order.order_id&&String(i)===m.ka_line&&l&&!seen.has(i)&&item.quantity===l.quantity&&item.price?.unit_amount===l.retailCents&&item.currency==='usd'&&item.amount_subtotal===l.retailCents*l.quantity,'STRIPE_LINES_MISMATCH');seen.add(i);
 }
 const p=await stripe.intent(s.payment_intent);require(p.id===s.payment_intent&&p.livemode===live&&p.status==='succeeded'&&p.amount_received===s.amount_total&&p.currency==='usd'&&p.metadata?.ka_merch_order===order.order_id&&p.latest_charge?.paid===true&&p.latest_charge?.refunded===false&&p.latest_charge?.amount_refunded===0&&p.latest_charge?.disputed===false,'STRIPE_PAYMENT_NOT_SAFE');
 return {paid:true,paymentIntentId:p.id,address:shippingAddress(s),quote};
}
export async function acceptEvent(db,stripe,event,{live=true}={}){
 require(event?.livemode===live&&safeID(event.id)&&typeof event.type==='string','WEBHOOK_INVALID');
 const prior=await first(db,'SELECT event_id FROM ka_merch_v1_events WHERE event_id=?',event.id);if(prior)return {duplicate:true};
 const obj=event.data?.object;
 if(event.type==='checkout.session.expired'&&obj?.metadata?.ka_merch_version==='1'){
  const o=await orderById(db,obj.metadata.ka_merch_order);if(!o)return {ignored:true};
  const s=await stripe.session(obj.id);require(s.id===obj.id&&s.livemode===live&&s.metadata?.ka_merch_order===o.order_id&&s.status==='expired'&&s.payment_status==='unpaid'&&(!o.stripe_session_id||o.stripe_session_id===s.id),'STRIPE_SESSION_MISMATCH');
  await db.batch([query(db,"UPDATE ka_merch_v1_orders SET status='checkout_expired',updated_at=unixepoch() WHERE order_id=? AND status IN ('session_creating','session_unknown','checkout_open')",o.order_id),query(db,"UPDATE ka_merch_v1_reservations SET state='released' WHERE order_id=? AND state='held' AND EXISTS(SELECT 1 FROM ka_merch_v1_orders WHERE order_id=? AND status='checkout_expired')",o.order_id,o.order_id),query(db,'INSERT OR IGNORE INTO ka_merch_v1_events(event_id,order_id,event_type) VALUES (?,?,?)',event.id,o.order_id,event.type)]);return {accepted:true};
 }
 if(event.type==='checkout.session.async_payment_failed'&&obj?.metadata?.ka_merch_version==='1'){
  const o=await orderById(db,obj.metadata.ka_merch_order);if(!o)return {ignored:true};
  const s=await stripe.session(obj.id);
  require(s.id===obj.id&&s.livemode===live&&s.mode==='payment'&&s.client_reference_id===o.order_id&&s.metadata?.ka_merch_version==='1'&&s.metadata?.ka_merch_order===o.order_id&&(!o.stripe_session_id||o.stripe_session_id===s.id),'STRIPE_SESSION_MISMATCH');
  // A success delivered before this stale failure must never lose its reserve.
  if(s.payment_status==='paid'||!['session_creating','session_unknown','checkout_open','checkout_failed'].includes(o.status))return {ignored:true};
  require(s.status==='complete'&&s.payment_status==='unpaid'&&safeID(s.payment_intent),'STRIPE_SESSION_MISMATCH');
  const p=await stripe.intent(s.payment_intent);
  require(p.id===s.payment_intent&&p.livemode===live&&p.metadata?.ka_merch_version==='1'&&p.metadata?.ka_merch_order===o.order_id&&p.amount_received===0&&['requires_payment_method','canceled'].includes(p.status)&&(!o.stripe_payment_intent_id||o.stripe_payment_intent_id===p.id),'STRIPE_PAYMENT_NOT_SAFE');
  await db.batch([query(db,"UPDATE ka_merch_v1_orders SET status='checkout_failed',stripe_session_id=COALESCE(stripe_session_id,?),stripe_payment_intent_id=COALESCE(stripe_payment_intent_id,?),failure_code='ASYNC_PAYMENT_FAILED',updated_at=unixepoch() WHERE order_id=? AND status IN ('session_creating','session_unknown','checkout_open') AND (stripe_session_id IS NULL OR stripe_session_id=?) AND (stripe_payment_intent_id IS NULL OR stripe_payment_intent_id=?)",s.id,p.id,o.order_id,s.id,p.id),query(db,"UPDATE ka_merch_v1_reservations SET state='released' WHERE order_id=? AND state='held' AND EXISTS(SELECT 1 FROM ka_merch_v1_orders WHERE order_id=? AND status='checkout_failed')",o.order_id,o.order_id),query(db,'INSERT OR IGNORE INTO ka_merch_v1_events(event_id,order_id,event_type) VALUES (?,?,?)',event.id,o.order_id,event.type)]);return {accepted:true};
 }
 if(['charge.refunded','charge.dispute.created'].includes(event.type)){
   const pi=obj?.payment_intent;if(!safeID(pi))return {ignored:true};
   if(!await first(db,'SELECT order_id FROM ka_merch_v1_orders WHERE stripe_payment_intent_id=?',pi))return {ignored:true};
   // Record disputes/refunds as a durable brake. A supplier already paid is retained for manual review.
   await db.batch([query(db,'UPDATE ka_merch_v1_orders SET refund_or_dispute=1,updated_at=unixepoch() WHERE stripe_payment_intent_id=?',pi),query(db,'INSERT OR IGNORE INTO ka_merch_v1_events(event_id,event_type) VALUES (?,?)',event.id,event.type)]);
   return {accepted:true};
 }
 if(!['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)||obj?.metadata?.ka_merch_version!=='1')return {ignored:true};
 const order=await orderById(db,obj.metadata.ka_merch_order);require(order,'ORDER_NOT_READY');
 const v=await verifyPaid(stripe,order,obj.id,{live});
 if(!v.paid)return {pending:true}; // async successful event will arrive later.
 await db.batch([
  query(db,'UPDATE ka_merch_v1_orders SET stripe_session_id=COALESCE(stripe_session_id,?),stripe_payment_intent_id=COALESCE(stripe_payment_intent_id,?),status=CASE WHEN status IN (\'session_creating\',\'session_unknown\',\'checkout_open\') THEN \'paid_verified\' WHEN status=\'checkout_failed\' THEN \'supplier_review\' ELSE status END,updated_at=unixepoch() WHERE order_id=? AND (stripe_session_id IS NULL OR stripe_session_id=?) AND (stripe_payment_intent_id IS NULL OR stripe_payment_intent_id=?)',obj.id,v.paymentIntentId,order.order_id,obj.id,v.paymentIntentId),
  query(db,'INSERT OR IGNORE INTO ka_merch_v1_events(event_id,order_id,event_type) VALUES (?,?,?)',event.id,order.order_id,event.type)
 ]);
 return {accepted:true};
}
const money=v=>{if(typeof v==='string'&&/^\d{1,7}(?:\.\d{1,2})?$/.test(v))v=Number(v);require(typeof v==='number'&&Number.isFinite(v)&&v>=0&&Math.abs(v*100-Math.round(v*100))<0.00001,'SUPPLIER_COST_INVALID');return Math.round(v*100)};
const supplierLines=q=>q.lines.map(l=>({designSpecificationCode:l.designSpecificationCode,quantity:l.quantity}));
function verifySupplierOrder(s,order,v){
 const q=v.quote;require(String(s.orderId)===order.supplier_order_id&&s.remark==='ka-merch:'+order.order_id&&s.orderStatus==='pendingPayment'&&!s.refundStatus&&!s.interceptStatus,'SUPPLIER_ORDER_MISMATCH');
 const expected=new Map();for(const l of q.lines){const k=fn([l.productCode,l.designCode,l.designSpecificationName]);expected.set(k,(expected.get(k)||0)+l.quantity);}
 for(const l of s.orderProducts||[]){const k=fn([l.code,l.designCode,l.designSpecificationName]);require(expected.has(k)&&Number.isInteger(l.quantity)&&l.quantity>0,'SUPPLIER_ITEMS_MISMATCH');expected.set(k,expected.get(k)-l.quantity);}
 require(expected.size>0&&[...expected.values()].every(n=>n===0),'SUPPLIER_ITEMS_MISMATCH');
 const a=s.shippingAddress;require(a&&['addressLine1','city','region','zipCode','countryCode','fullName'].every(k=>a[k]?.trim().toLowerCase()===v.address[k]?.trim().toLowerCase())&&(a.addressLine2||'').trim().toLowerCase()===(v.address.addressLine2||'').trim().toLowerCase(),'SUPPLIER_ADDRESS_MISMATCH');
 const total=money(s.orderPriceTotal);require(total>0&&total<=q.maxLanded&&total<q.subtotal+q.shipping,'SUPPLIER_COST_CAP');
 return total;
}
export async function fulfillOne(db,stripe,supplier,id,{live=true,enabled=false,dailyCap=0}={}){
 require(enabled&&Number.isSafeInteger(dailyCap)&&dailyCap>0,'FULFILLMENT_DISABLED');
 let row=await orderById(db,id);require(row,'ORDER_NOT_READY');
 if(row.refund_or_dispute)return {status:'review_required'};
 if(row.status==='paid_verified'){
  const paid=await verifyPaid(stripe,row,row.stripe_session_id,{live});require(paid.paid,'PAYMENT_NOT_VERIFIED');
  row=await change(db,id,'paid_verified','supplier_creating');if(!row)return {status:'already_claimed'};
  try{
    const orderId=String(await supplier.createPendingOrder({orderProducts:supplierLines(paid.quote),shippingAddress:paid.address,shippingType:paid.quote.lines.every(l=>l.preferredShipping==='standard')?['standard','economy','express']:['economy','standard','express'],isAutoApplyCoupons:0,remark:'ka-merch:'+id}));
    require(safeID(orderId),'SUPPLIER_ID_UNKNOWN');
    row=await change(db,id,'supplier_creating','supplier_created',{supplier_order_id:orderId});
    require(row,'SUPPLIER_PERSIST_FAILED');
  }catch{
    await change(db,id,'supplier_creating','supplier_create_unknown',{failure_code:'SUPPLIER_CREATE_RECONCILE'});
    return {status:'supplier_create_unknown'}; // NEVER auto-repeat a supplier create.
  }
 }
 if(row.status!=='supplier_created')return {status:row.status};
 let v,cost;
 try{v=await verifyPaid(stripe,row,row.stripe_session_id,{live});require(v.paid,'PAYMENT_NOT_VERIFIED');cost=verifySupplierOrder(await supplier.getOrder(row.supplier_order_id),row,v);}
 catch{await change(db,id,'supplier_created','supplier_review',{failure_code:'PAYMENT_OR_ORDER_RECONCILE'});return {status:'supplier_review'};}
 // The checkout must have reserved this order against wallet funding.
 const funding=await first(db,"SELECT amount_cents,state FROM ka_merch_v1_reservations WHERE order_id=?",id);
 if(funding?.state!=='held'||funding.amount_cents<cost){await change(db,id,'supplier_created','supplier_review',{failure_code:'FUNDING_RESERVATION_REQUIRED'});return {status:'supplier_review'};}
 // Atomic reservation protects the merchant wallet even with concurrent processors.
 const day=new Date().toISOString().slice(0,10);
 await run(db,'INSERT OR IGNORE INTO ka_merch_v1_wallet_claims(order_id,day,amount_cents) SELECT ?,?,? WHERE ? > 0 AND ? + COALESCE((SELECT SUM(amount_cents) FROM ka_merch_v1_wallet_claims WHERE day=?),0)<=?',id,day,cost,cost,cost,day,dailyCap);
 const reserved=await first(db,'SELECT amount_cents FROM ka_merch_v1_wallet_claims WHERE order_id=?',id);
 if(!reserved||reserved.amount_cents!==cost){await change(db,id,'supplier_created','supplier_review',{failure_code:'DAILY_BUDGET_CAP'});return {status:'supplier_review'};}
 // Fresh compare-and-set: a refund flag prevents wallet payment.
 const claimed=await first(db,"UPDATE ka_merch_v1_orders SET status='supplier_paying',supplier_total_cents=?,updated_at=unixepoch() WHERE order_id=? AND status='supplier_created' AND refund_or_dispute=0 RETURNING *",cost,id);
 if(!claimed)return {status:'already_claimed_or_refund'};
 try{
  const existingPayment=await supplier.getPayment(row.supplier_order_id);
  if(existingPayment?.success!==true){
   // Recheck Stripe just before the irreversible wallet call.
   require((await verifyPaid(stripe,claimed,claimed.stripe_session_id,{live})).paid,'PAYMENT_NOT_VERIFIED');
   require(!(await orderById(db,id)).refund_or_dispute,'PAYMENT_NOT_VERIFIED');
   await supplier.payExistingOrder(row.supplier_order_id);
  }
 }catch{/* Reconcile via read only; never repeat payment blindly. */}
 try{
  const p=await supplier.getPayment(row.supplier_order_id);
  if(p?.success===true&&String(p.orderId)===row.supplier_order_id){
   await db.batch([query(db,"UPDATE ka_merch_v1_orders SET status='supplier_paid',updated_at=unixepoch() WHERE order_id=? AND status='supplier_paying'",id),query(db,"UPDATE ka_merch_v1_reservations SET state='consumed',amount_cents=? WHERE order_id=? AND state='held'",cost,id)]);return {status:'supplier_paid'};
  }
 }catch{}
 await change(db,id,'supplier_paying','supplier_payment_unknown',{failure_code:'SUPPLIER_PAYMENT_RECONCILE'});
 return {status:'supplier_payment_unknown'};
}
async function bounded(req,max=320000){
 const reader=req.body?.getReader();if(!reader)return '';
 const dec=new TextDecoder();let length=0,out='';
 try{for(;;){const {value,done}=await reader.read();if(done)break;length+=value.byteLength;require(length<=max,'BODY_TOO_LARGE');out+=dec.decode(value,{stream:true});}return out+dec.decode();}finally{reader.releaseLock();}
}
export async function verifyWebhook(raw,sig,secret,now=Date.now()){
 if(!secret||typeof sig!=='string')return false;
 const params=sig.split(',').map(x=>x.split('=')),t=params.find(([k])=>k==='t')?.[1];
 if(!/^\d+$/.test(t||'')||Math.abs(now/1000-Number(t))>300)return false;
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 for(const [k,value] of params)if(k==='v1'&&/^[a-f0-9]{64}$/i.test(value)){
   if(await crypto.subtle.verify('HMAC',key,Uint8Array.from(value.match(/../g),x=>parseInt(x,16)),new TextEncoder().encode(t+'.'+raw)))return true;
 }return false;
}
export function launchReady(env){return env.MERCH_LIVE_CHECKOUT_ENABLED==='true'&&env.MERCH_PRINTKK_FULFILLMENT_ENABLED==='true'&&env.MERCH_WALLET_AUTHORIZED==='true'&&env.MERCH_TAX_VERIFIED==='true'&&/^(rk|sk)_live_/.test(env.STRIPE_MERCH_LIVE_KEY||'')&&!!env.STRIPE_MERCH_WEBHOOK_SECRET&&!!env.PRINTKK_API_KEY&&!!env.PRINTKK_SECRET_KEY&&Number.isSafeInteger(Number(env.MERCH_WALLET_DAILY_CAP_CENTS))&&Number(env.MERCH_WALLET_DAILY_CAP_CENTS)>0;}
export function createCommerceHandler({stripeFactory=stripeClient,supplierFactory=printkkClient}={}){
 return {async fetch(req,env){
   const p=new URL(req.url).pathname;if(!p.startsWith('/merch-v1/'))return null;
   const requestOrigin=req.headers.get('Origin');const cors=allowedOrigins.has(requestOrigin)?{'Access-Control-Allow-Origin':requestOrigin,'Vary':'Origin'}:{};
   const reply=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...cors}});
   try{
    if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...cors,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type'}});
    if(p==='/merch-v1/health'&&req.method==='GET'){
      const rows=await first(env.DB,'SELECT COUNT(*) AS n FROM ka_merch_v1_variants WHERE enabled=1');
      return reply({checkoutEnabled:launchReady(env)&&rows.n>0,verifiedVariants:rows.n,liveKeyConfigured:/^(rk|sk)_live_/.test(env.STRIPE_MERCH_LIVE_KEY||''),webhookConfigured:!!env.STRIPE_MERCH_WEBHOOK_SECRET,fulfillmentConfigured:env.MERCH_PRINTKK_FULFILLMENT_ENABLED==='true',walletAuthorized:env.MERCH_WALLET_AUTHORIZED==='true'});
    }
    if(p==='/merch-v1/webhook'&&req.method==='POST'){
      const raw=await bounded(req);if(!await verifyWebhook(raw,req.headers.get('Stripe-Signature'),env.STRIPE_MERCH_WEBHOOK_SECRET))return reply({error:'SIGNATURE_INVALID'},400);
      const event=JSON.parse(raw);
      // Ignore unrelated digital purchases without needing the live Stripe API key.
      if(event.data?.object?.metadata?.ka_merch_version!=='1'&&!['charge.refunded','charge.dispute.created'].includes(event.type))return reply({ignored:true});
      if(!/^(rk|sk)_live_/.test(env.STRIPE_MERCH_LIVE_KEY||'')){
       // Refund/dispute notifications with no key can still establish a protective hold.
       if(!['charge.refunded','charge.dispute.created'].includes(event.type))return reply({error:'LIVE_KEY_REQUIRED'},503);
       return reply(await acceptEvent(env.DB,null,event,{live:true}));
      }
      const stripe=stripeFactory(env.STRIPE_MERCH_LIVE_KEY);
      const accepted=await acceptEvent(env.DB,stripe,event,{live:true});
      // Event-driven fulfillment: no recurring polling or wallet spending.
      // Only a signed, verified, fully paid merchandise event may start work.
      const obj=event.data?.object;
      if(launchReady(env)&&['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)&&obj?.metadata?.ka_merch_version==='1'&&(accepted.accepted||accepted.duplicate)){
        const order=await orderById(env.DB,obj.metadata.ka_merch_order);
        if(order&&['paid_verified','supplier_created'].includes(order.status)&&!order.refund_or_dispute){
          const supplier=supplierFactory({...env,PRINTKK_ORDER_WRITES_ENABLED:'true',PRINTKK_WALLET_PAYMENT_ENABLED:'true'});
          const result=await fulfillOne(env.DB,stripe,supplier,order.order_id,{enabled:true,dailyCap:Number(env.MERCH_WALLET_DAILY_CAP_CENTS)});
          return reply({...accepted,fulfillment:result.status});
        }
      }
      return reply(accepted);
    }
    if(p==='/merch-v1/catalog'&&req.method==='GET'){
      const enabled=launchReady(env);const rows=await query(env.DB,'SELECT mapping_json FROM ka_merch_v1_variants WHERE enabled=1').all();
      const variants=[];if(enabled)for(const row of rows.results??[]){try{const m=validateMapping(JSON.parse(row.mapping_json));variants.push({sku:m.sku,finish:m.finish,color:m.color,size:m.size,title:m.title,retailCents:m.retailCents,shippingCents:m.shippingCents,...(m.shippingMode==='verified-quantity-table'?{shippingMode:m.shippingMode,maxQuantity:m.maxQuantity}:{})});}catch{}}
      return reply({checkoutEnabled:enabled&&variants.length>0,variants});
    }
    if(p==='/merch-v1/quote'&&req.method==='POST'){
      if(!allowedOrigins.has(requestOrigin))return reply({error:'ORIGIN_REQUIRED'},403);
      if(!launchReady(env))return reply({error:'MERCHANDISE_NOT_READY'},503);
      const body=JSON.parse(await bounded(req,16000));const quote=await resolveCart(env.DB,body.items);
      const available=await first(env.DB,"SELECT COALESCE((SELECT budget_cents FROM ka_merch_v1_funding WHERE id=1),0)-COALESCE((SELECT SUM(amount_cents) FROM ka_merch_v1_reservations WHERE state IN ('held','consumed')),0) AS cents");
      require(available.cents>=quote.maxLanded,'WALLET_CAPACITY_UNAVAILABLE');
      return reply({subtotal:quote.subtotal,shipping:quote.shipping,currency:quote.currency,lines:quote.lines.map(l=>({sku:l.sku,finish:l.finish,color:l.color,size:l.size,title:l.title,quantity:l.quantity,retailCents:l.retailCents,shippingCents:l.shippingCents}))});
    }
    if(p==='/merch-v1/checkout'&&req.method==='POST'){
      if(!allowedOrigins.has(requestOrigin))return reply({error:'ORIGIN_REQUIRED'},403);
      if(!launchReady(env))return reply({error:'MERCHANDISE_NOT_READY'},503);
      const input=JSON.parse(await bounded(req,16000));
      return reply(await createCheckout(env.DB,stripeFactory(env.STRIPE_MERCH_LIVE_KEY),input,{live:true}));
    }
    return reply({error:'NOT_FOUND'},404);
   }catch(e){return reply({error:/^[A-Z_]{1,80}$/.test(e.message||'')?e.message:'MERCHANDISE_UNAVAILABLE'},503);}
 }};
}


