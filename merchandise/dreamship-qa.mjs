// Dreamship isolated QA adapter. This module cannot create a billable order.
// Do not mount it on the existing live merchandise Worker until go-live gates pass.
const BASE='https://api.dreamship.com/v1';
const SITE=new Set(['https://kintsugiaurelius.com','https://www.kintsugiaurelius.com']);
const BLACK_HOODIE=Object.freeze({S:13113,M:13100,L:13085,XL:13058,'2XL':13115,'3XL':13029,'4XL':13191,'5XL':13133});
export const DREAMSHIP_CANDIDATES=Object.freeze({
 mug:Object.freeze({itemId:718,variant:10969,finish:'sublimation',color:'Black Accent',size:'11oz',printAreas:Object.freeze(['11oz']),baseCents:579,shippingFirstCents:519,shippingAdditionalCents:319}),
 hoodie:Object.freeze({itemId:823,variants:BLACK_HOODIE,finish:'dtg',color:'Black',printAreas:Object.freeze(['front','back','left_sleeve','right_sleeve']),baseCents:Object.freeze({S:2099,M:2099,L:2099,XL:2099,'2XL':2339,'3XL':2459,'4XL':2579,'5XL':2699}),shippingFirstCents:749,shippingAdditionalCents:419})
});
const check=(x,code)=>{if(!x)throw new Error(code)};
const isId=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,92}$/.test(x);
const artworkURL=x=>{try {const u=new URL(x);return SITE.has(u.origin)&&!u.username&&!u.password&&!u.search&&!u.hash&&/\.(png|jpe?g)$/i.test(u.pathname);}catch{return false;}};
export function qaLine(line,{withArtwork=true}={}){
 check(line&&typeof line==='object'&&/^(kintsugi|crest|statue)-(mug|hoodie)$/.test(line.sku||''),'DREAMSHIP_SKU_NOT_APPROVED');
 check(Number.isSafeInteger(line.quantity)&&line.quantity>=1&&line.quantity<=10,'DREAMSHIP_QUANTITY_INVALID');
 const type=line.sku.split('-').at(-1),p=DREAMSHIP_CANDIDATES[type];
 // The all-over, unverified colors, and personalized storefront routes are deliberately excluded.
 // Additional variants must be registered only when their exact IDs, print coverage, stock and artwork are verified.
 const finish=line.finish;
 // Existing storefront calls the black-accent 11oz mug Black / One Size.
 const colorMatches=type==='mug'?line.color==='Black':line.color===p.color;
 check(finish===p.finish&&colorMatches,'DREAMSHIP_VARIANT_NOT_VERIFIED');
 const variant=type==='mug'?(line.size==='One Size'?p.variant:null):p.variants[line.size];
 check(Number.isSafeInteger(variant)&&variant>0,'DREAMSHIP_VARIANT_NOT_VERIFIED');
 check(Array.isArray(line.printAreas)&&line.printAreas.length>=1&&line.printAreas.length<=p.printAreas.length,'DREAMSHIP_PRINT_AREAS_INVALID');
 const keys=new Set();
 const print_areas=line.printAreas.map(a=>{
  check(a&&p.printAreas.includes(a.key)&&!keys.has(a.key),'DREAMSHIP_PRINT_AREA_NOT_VERIFIED');
  keys.add(a.key);
  if(withArtwork){check(artworkURL(a.url),'DREAMSHIP_ARTWORK_URL_NOT_APPROVED');return {key:a.key,url:a.url};}
  return {key:a.key};
 });
 if(type==='mug')check(keys.size===1&&keys.has('11oz'),'DREAMSHIP_PRINT_AREA_NOT_VERIFIED');
 return {item_variant:variant,quantity:line.quantity,print_areas};
}
const validStates=new Set('AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(' '));
const lineItems=(lines,withArtwork)=>{check(Array.isArray(lines)&&lines.length>0&&lines.length<=10&&lines.reduce((n,x)=>n+(x?.quantity||0),0)<=10,'DREAMSHIP_LINES_INVALID');return lines.map(x=>qaLine(x,{withArtwork}));};
export function dreamshipQA(env,{fetcher=fetch}={}){
 const apiKey=env.DREAMSHIP_API_KEY;
 check(typeof apiKey==='string'&&apiKey.length>0,'DREAMSHIP_CREDENTIAL_MISSING');
 async function call(method,path,body){
  const res=await fetcher(BASE+path,{method,headers:{Authorization:'Bearer '+apiKey,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
  // Do not log upstream error bodies, credentials, or customer data.
  check(res.ok,'DREAMSHIP_HTTP_'+res.status);return res.json();
 }
 return Object.freeze({
  getCandidate:type=>{check(Object.hasOwn(DREAMSHIP_CANDIDATES,type),'DREAMSHIP_SKU_NOT_APPROVED');return call('GET','/items/'+DREAMSHIP_CANDIDATES[type].itemId+'/');},
  estimate:(lines,state)=>{check(validStates.has(state),'DREAMSHIP_STATE_INVALID');return call('POST','/orders/estimate/',{line_items:lineItems(lines,false),address:{country:'US',state},shipping_method:'economy',forty_eight_hour_fulfillment:false});},
  createTestOrder:({referenceId,lines})=>{
   check(isId(referenceId)&&referenceId.startsWith('ka-ds-qa-'),'DREAMSHIP_TEST_REFERENCE_REQUIRED');
   // Synthetic address from Dreamship's public example; no real customer information is transmitted.
   return call('POST','/orders/',{reference_id:referenceId,test_order:true,shipping_method:'economy',address:{first_name:'Jane',last_name:'Doe',street1:'123 Market St',city:'San Francisco',state:'CA',zip:'94105',country:'US'},line_items:lineItems(lines,true)});
  }
 });
}
export async function verifyDreamshipSignature(raw,signature,key){
 if(typeof raw!=='string'||raw.length>262144||typeof signature!=='string'||!/^[a-f0-9]{64}$/i.test(signature)||!key)return false;
 const encoder=new TextEncoder();
 const secret=await crypto.subtle.importKey('raw',encoder.encode(key),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 return crypto.subtle.verify('HMAC',secret,Uint8Array.from(signature.match(/../g),x=>parseInt(x,16)),encoder.encode(raw));
}
// The actual host must use the existing commerce.mjs verifyPaid implementation.
// This QA bridge never dispatches an order based on an unverified webhook or a live session.
export async function dispatchSandboxPaidOrder({stripe,order,sessionId,verifiedCatalogLines,verifyPaid,client}){
 check(typeof sessionId==='string'&&sessionId.startsWith('cs_test_'),'DREAMSHIP_SANDBOX_SESSION_REQUIRED');
 check(isId(order?.order_id),'DREAMSHIP_ORDER_ID_INVALID');
 const verified=await verifyPaid(stripe,order,sessionId,{live:false});
 check(verified?.paid===true&&Array.isArray(verified.quote?.lines),'DREAMSHIP_PAYMENT_NOT_VERIFIED');
 // Compare server-side catalog selections, quantities and retail cents against Stripe-verified quote.
 const key=x=>JSON.stringify([x.sku,x.finish,x.color,x.size,x.quantity,x.retailCents]);
 check(Array.isArray(verifiedCatalogLines)&&verifiedCatalogLines.length===verified.quote.lines.length&&verifiedCatalogLines.every((x,i)=>key(x)===key(verified.quote.lines[i])),'DREAMSHIP_QUOTE_MISMATCH');
 // Owner confirmed current standard mug and regular hoodie prices on 2027-01-02.
 check(verifiedCatalogLines.every(x=>x.retailCents===(x.sku.endsWith('-mug')?1299:3799)),'DREAMSHIP_RETAIL_PRICE_NOT_APPROVED');
 return client.createTestOrder({referenceId:'ka-ds-qa-'+order.order_id,lines:verifiedCatalogLines});
}
