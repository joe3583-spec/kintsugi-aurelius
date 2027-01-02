// Supplier-saved artwork mappings; never accept variant IDs or artwork from clients.
export const MUGS=Object.freeze([
 Object.freeze({sku:'kintsugi-mug',title:'Kintsugi Mug',productId:10270940,productVariantId:46478761}),
 Object.freeze({sku:'crest-mug',title:'Crest Mug',productId:10270941,productVariantId:46478762})
]);
export const MUG_PRICE=1599, MUG_SHIPPING=519, MUG_MAX_LANDED=1148;
export const MUG_SELECTION={finish:'sublimation',color:'Black Accent',size:'11oz'};
export const ensure=(ok,code)=>{if(!ok)throw Error(code)};
export function mugQuote(items,taxCode){
 ensure(/^txcd_\d{8}$/.test(taxCode||''),'DREAMSHIP_TAX_UNVERIFIED');
 ensure(Array.isArray(items)&&items.length>=1&&items.length<=2,'DREAMSHIP_CART_UNSUPPORTED');
 const seen=new Set(),lines=[];let quantity=0;
 for(const x of items){
  const m=MUGS.find(y=>y.sku===x?.sku);
  ensure(m&&Object.keys(x).every(k=>['sku','finish','color','size','quantity'].includes(k))&&!seen.has(x.sku)&&Object.entries(MUG_SELECTION).every(([k,v])=>x[k]===v)&&Number.isInteger(x.quantity)&&x.quantity>=1&&x.quantity<=2,'DREAMSHIP_CART_UNSUPPORTED');
  seen.add(x.sku);quantity+=x.quantity;
  lines.push({...m,...MUG_SELECTION,quantity:x.quantity,retailCents:MUG_PRICE,shippingCents:MUG_SHIPPING,maxLandedCents:MUG_MAX_LANDED,taxCode,provider:'dreamship'});
 }
 ensure(quantity<=2,'DREAMSHIP_CART_UNSUPPORTED');
 return {provider:'dreamship',items:items.map(x=>({...x})),lines,subtotal:quantity*MUG_PRICE,shipping:quantity*MUG_SHIPPING,maxLanded:quantity*MUG_MAX_LANDED,currency:'usd'};
}
export function checkMugQuote(q){
 ensure(q?.provider==='dreamship'&&q.lines?.length>0,'DREAMSHIP_QUOTE_MISMATCH');
 const rebuilt=mugQuote(q.items,q.lines[0].taxCode);
 ensure(JSON.stringify(rebuilt)===JSON.stringify(q),'DREAMSHIP_QUOTE_MISMATCH');return rebuilt;
}
export const dreamshipReference=id=>{ensure(typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id),'DREAMSHIP_ORDER_ID_INVALID');return 'ka-merch-'+id};
export function mappedOrderPayload({orderId,quote,address}){
 const q=checkMugQuote(quote),reference=dreamshipReference(orderId);
 ensure(address?.countryCode==='US'&&/^[A-Z]{2}$/.test(address.region)&&/^\d{5}(-\d{4})?$/.test(address.zipCode),'DREAMSHIP_ADDRESS_INVALID');
 const name=address.fullName?.trim().split(/\s+/);ensure(name?.length>=2,'DREAMSHIP_ADDRESS_INVALID');
 for(const v of [address.addressLine1,address.city,address.phone])ensure(typeof v==='string'&&v.length>0&&v.length<=150,'DREAMSHIP_ADDRESS_INVALID');
 return {reference_id:reference,test_order:false,shipping_method:'economy',forty_eight_hour_fulfillment:false,webhook_url:'https://ka-merchandise.joe3583.workers.dev/merch-v1/dreamship-webhook',address:{first_name:name.shift(),last_name:name.join(' '),street1:address.addressLine1,...(address.addressLine2?{street2:address.addressLine2}:{}),city:address.city,state:address.region,zip:address.zipCode,country:'US',phone:address.phone},line_items:q.lines.map(l=>({product_variant:l.productVariantId,quantity:l.quantity,reference_id:reference+'-'+l.sku}))};
}
export function supplierCostCents(value){
 ensure((typeof value==='number'||typeof value==='string'&&/^\d+(\.\d{1,2})?$/.test(value))&&Number.isFinite(Number(value))&&Number(value)>0&&Math.abs(Number(value)*100-Math.round(Number(value)*100))<1e-6,'DREAMSHIP_COST_UNVERIFIED');return Math.round(Number(value)*100);
}
export function verifyMappedOrder(o,orderId,quote,{test=false,reference=dreamshipReference(orderId)}={}){
 const q=checkMugQuote(quote);ensure(o?.reference_id===reference&&o.test_order===test&&Number.isSafeInteger(o.id)&&o.id>0&&Array.isArray(o.line_items)&&o.line_items.length===q.lines.length,'DREAMSHIP_ORDER_MISMATCH');
 for(const l of q.lines){const matches=o.line_items.filter(x=>(typeof x.product_variant==='object'?x.product_variant?.id:x.product_variant)===l.productVariantId&&x.quantity===l.quantity);ensure(matches.length===1,'DREAMSHIP_ORDER_MISMATCH');}
 const cost=supplierCostCents(o.total_cost);ensure(cost<=q.maxLanded,'DREAMSHIP_COST_CAP');
 return {id:String(o.id),cost,status:o.status,trackings:(o.fulfillments||[]).flatMap(f=>(f.trackings||[]).map(t=>({number:t.tracking_number,carrier:t.carrier,status:t.status}))).filter(t=>typeof t.number==='string'&&t.number.length>0&&t.number.length<=100&&typeof t.carrier==='string'&&t.carrier.length<=80)};
}
