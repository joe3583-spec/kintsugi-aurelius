// Dreamship API adapter: documented v1 endpoints. This release deliberately exposes only
// authenticated catalog reads, non-billable estimates and explicitly flagged test orders.
// No production write or payment operation is implemented; fail closed.
import {mappedOrderPayload} from './dreamship-mugs.mjs';
const BASE='https://api.dreamship.com/v1/';
const reject=(condition,code)=>{if(!condition)throw Error(code)};
const id=v=>{reject(Number.isSafeInteger(v)&&v>0,'DREAMSHIP_INVALID_ID');return v};
const code=v=>{reject(typeof v==='string'&&/^[a-z0-9_-]{1,40}$/i.test(v),'DREAMSHIP_INVALID_PRINT_AREA');return v};
const methods=new Set(['economy','economy_untracked','ground','ground_advantage','express','two_day']);
function shipping(s){reject(methods.has(s),'DREAMSHIP_INVALID_SHIPPING');return s}
function lines(items,test=false){
 reject(Array.isArray(items)&&items.length>0&&items.length<=10,'DREAMSHIP_INVALID_LINES');
 return items.map(x=>{
  reject(Number.isSafeInteger(x.quantity)&&x.quantity>=1&&x.quantity<=10,'DREAMSHIP_INVALID_QUANTITY');
  reject(Array.isArray(x.printAreas)&&x.printAreas.length>=1&&x.printAreas.length<=6,'DREAMSHIP_INVALID_PRINT_AREA');
  const keys=new Set();const print_areas=x.printAreas.map(a=>{
   const key=code(a.key);reject(!keys.has(key),'DREAMSHIP_DUPLICATE_PRINT_AREA');keys.add(key);
   if(!test)return {key};
   // Only an explicit owned, public, non-personal test fixture. Never accept customer URLs.
   const fixture='https://kintsugiaurelius.com/merchandise/supplier-drafts/KA-Kintsugi-mug-layout-draft.png';
   reject(a.url===fixture,'DREAMSHIP_TEST_ARTWORK_NOT_ALLOWED');return {key,url:fixture};
  });
  return {item_variant:id(x.variantId),quantity:x.quantity,print_areas};
 });
}
export function dreamshipClient(env,{fetcher=(...args)=>fetch(...args)}={}){
 const key=env.DREAMSHIP_API_KEY;reject(typeof key==='string'&&key.length>10,'DREAMSHIP_KEY_MISSING');
 async function request(path,body){
  const requestUrl=BASE+path;const options={method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+key,Accept:'application/json',...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'manual',signal:AbortSignal.timeout(15000)};let r;try{r=await fetcher(requestUrl,options);if([301,302,303,307,308].includes(r.status)){const loc=r.headers.get('Location');if(!loc)throw Error('DREAMSHIP_REDIRECT_NO_LOCATION');const target=new URL(loc,requestUrl);if(target.origin!==new URL(BASE).origin||!target.pathname.startsWith('/v1/')||target.username||target.password)throw Error('DREAMSHIP_REDIRECT_EXTERNAL_'+r.status);if(body!==undefined)throw Error('DREAMSHIP_REDIRECT_POST_'+r.status);if(target.href===requestUrl)throw Error('DREAMSHIP_REDIRECT_LOOP');r=await fetcher(target.href,options);}}catch(e){if(/^DREAMSHIP_[A-Z0-9_]+$/.test(e.message))throw e;const m=String(e?.message||'');throw Error(e?.name==='TimeoutError'||e?.name==='AbortError'?'DREAMSHIP_TIMEOUT':/illegal invocation/i.test(m)?'DREAMSHIP_RUNTIME_INVOCATION':/redirect/i.test(m)?'DREAMSHIP_REDIRECT':/header|byte|character/i.test(m)?'DREAMSHIP_HEADER_INVALID':'DREAMSHIP_NETWORK_ERROR');}
  reject(r.ok,'DREAMSHIP_HTTP_'+r.status);try{return await r.json()}catch{throw Error('DREAMSHIP_RESPONSE_INVALID')}
 }
 return {
  items(){return request('items/?limit=1')},
  product(productId){return request('products/'+id(productId)+'/')},
  ordersByReference(reference){reject(typeof reference==='string'&&/^ka-[a-z0-9-]{10,90}$/.test(reference),'DREAMSHIP_INVALID_REFERENCE');return request('orders/?reference_id='+encodeURIComponent(reference)+'&limit=10')},
  testMappedMugs(){
   reject(env.DREAMSHIP_NONBILLABLE_TEST_ENABLED==='true','DREAMSHIP_TEST_DISABLED');
   // Fixed supplier-saved products; no customer data, artwork override, or paid order path.
   return request('orders/',{reference_id:'ka-test-mugs20270102',test_order:true,shipping_method:'economy',forty_eight_hour_fulfillment:false,address:{first_name:'QA',last_name:'Test',street1:'123 Market St',city:'San Francisco',state:'CA',zip:'94105',country:'US',force_verified_delivery:true},line_items:[{product_variant:46478761,quantity:1,reference_id:'ka-test-mugs20270102-kintsugi'},{product_variant:46478762,quantity:1,reference_id:'ka-test-mugs20270102-crest'}]});
  },
  submitMappedMugs(input){
   // The handler must first verify Stripe payment, reserve an authorized Dreamship budget,
   // and atomically claim the order. This second gate remains off until verified funding.
   reject(env.MERCH_DREAMSHIP_FULFILLMENT_ENABLED==='true'&&env.MERCH_DREAMSHIP_FUNDING_AUTHORIZED==='true'&&env.MERCH_DREAMSHIP_SHIPPING_VERIFIED==='true','DREAMSHIP_PRODUCTION_DISABLED');
   return request('orders/',mappedOrderPayload(input));
  },
  item(itemId){return request('items/'+id(itemId)+'/')},
  estimate({items,state,method='economy'}){
   reject(typeof state==='string'&&/^[A-Z]{2}$/.test(state),'DREAMSHIP_INVALID_STATE');
   return request('orders/estimate/',{line_items:lines(items),address:{country:'US',state},shipping_method:shipping(method),forty_eight_hour_fulfillment:false});
  },
  testOrder({reference,address,items,method='economy'}){
   reject(env.DREAMSHIP_NONBILLABLE_TEST_ENABLED==='true','DREAMSHIP_TEST_DISABLED');
   reject(typeof reference==='string'&&/^ka-test-[a-z0-9]{12,48}$/.test(reference),'DREAMSHIP_TEST_REFERENCE_REQUIRED');
   // Never copy a caller's test_order field or pass an arbitrary body. Every submission is a test.
   const a={};for(const k of ['first_name','last_name','street1','city','state','zip','country']){
    reject(typeof address?.[k]==='string'&&address[k].length>0&&address[k].length<=100,'DREAMSHIP_INVALID_TEST_ADDRESS');a[k]=address[k];
   }
   reject(a.country==='US'&&/^[A-Z]{2}$/.test(a.state),'DREAMSHIP_INVALID_TEST_ADDRESS');
   return request('orders/',{reference_id:reference,test_order:true,shipping_method:shipping(method),address:a,line_items:lines(items,true)});
  },
  order(orderId){return request('orders/'+id(orderId)+'/')}
 };
}
export async function verifyDreamshipSignature(raw,signature,key){
 if(typeof raw!=='string'||raw.length>262144||typeof signature!=='string'||!/^[a-f0-9]{64}$/i.test(signature)||!key)return false;
 const enc=new TextEncoder(),k=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 return crypto.subtle.verify('HMAC',k,Uint8Array.from(signature.match(/../g),n=>parseInt(n,16)),enc.encode(raw));
}
export async function dreamshipReadiness(env,{factory=dreamshipClient}={}){
 if(!env.DREAMSHIP_API_KEY)return {supplier:'Dreamship',credentialsConfigured:false,authenticated:false,productionEnabled:false};
 try{const d=await factory(env).items();return {supplier:'Dreamship',credentialsConfigured:true,authenticated:!!d&&typeof d==='object',productionEnabled:false};}
 catch(e){return {supplier:'Dreamship',credentialsConfigured:true,authenticated:false,error:/^DREAMSHIP_[A-Z0-9_]+$/.test(e.message)?e.message:'DREAMSHIP_UNAVAILABLE',productionEnabled:false};}
}

