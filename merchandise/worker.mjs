import {dreamshipClient,dreamshipReadiness} from './dreamship-client.mjs';
import {printdoorsClient,printdoorsReadiness,printdoorsConfigured} from './printdoors-client.mjs';
import {createSandboxCheckout} from './sandbox.mjs';
import {sandboxPage} from './sandbox-page.mjs';
// Merchandise integration is deliberately held. No production-order API exists here.
import {productOptions, quoteCart, fulfillmentDryRun} from './customization.mjs';
const collections=['All-Over Ink Edition','Kintsugi Collection','Crest Collection','Kintsugi Yourself Collection'];
const baseTypes=['notebook','mug','tshirt','sweatshirt','hoodie'];
const group=(prefix,collection,types)=>types.map(type=>({sku:prefix+'-'+type,collection,type,supplier:['mug','hoodie'].includes(type)?'Dreamship':'PrintDoors',status:'verification_pending',purchasable:false,approvedArtwork:null,...(type==='mug'?{retailCents:prefix==='statue'?1999:1599,priceStatus:'planned',shippingAdditional:true}:{})}));
export const catalog=[...group('kintsugi',collections[1],baseTypes),...group('crest',collections[2],baseTypes),...group('statue',collections[3],baseTypes),...['crest-fitted-cap','crest-wordmark-fitted-cap','crest-ka-fitted-cap'].map(sku=>({sku,collection:collections[2],type:'fitted-cap',supplier:'PrintDoors',status:'verification_pending',purchasable:false})),...['ink-sleeve-hoodie','ink-sleeve-crewneck'].map(sku=>({sku,collection:collections[0],type:sku.endsWith('hoodie')?'hoodie':'sweatshirt',supplier:'PrintDoors',status:'verification_pending',purchasable:false}))];
const headers = {'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json = (data, status=200, extra={}) => new Response(JSON.stringify(data),{status,headers:{...headers,...extra}});
const encoder = new TextEncoder();
export async function verifyStripe(body, signature, secret, now=Date.now()) {
  if (!secret || !signature) return false;
  const parts=signature.split(',').map(s=>s.trim().split('='));
  const t=parts.find(([k])=>k==='t')?.[1];
  if (!/^\d+$/.test(t||'') || Math.abs(now/1000-Number(t))>300) return false;
  const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  for(const [name,value] of parts){
    if(name!=='v1'|| !/^[a-f0-9]{64}$/i.test(value||''))continue;
    const bytes=Uint8Array.from(value.match(/../g),s=>parseInt(s,16));
    if(await crypto.subtle.verify('HMAC',key,bytes,encoder.encode(`${t}.${body}`)))return true;
  }
  return false;
}
async function admin(request,env){
  const value=request.headers.get('Authorization')||'';
  if(!env.ADMIN_TOKEN || value!==`Bearer ${env.ADMIN_TOKEN}`)return false;
  return true;
}
async function printify(path,env){
  if(!env.PRINTIFY_API_TOKEN)throw Error('PRINTIFY_TOKEN_MISSING');
  const response=await fetch(`https://api.printify.com/v1/${path}`,{
    headers:{Authorization:`Bearer ${env.PRINTIFY_API_TOKEN}`,'User-Agent':'KintsugiAurelius/1.0'},
    signal:AbortSignal.timeout(15000)
  });
  if(!response.ok)throw Error(`PRINTIFY_HTTP_${response.status}`);
  return response.json();
}
const legacy = { async fetch(request,env){
  const url=new URL(request.url);
  const origin=request.headers.get('Origin');
  const cors=['https://kintsugiaurelius.com','https://www.kintsugiaurelius.com'].includes(origin)?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{};
  try {
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...cors,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'}});
    if(url.pathname==='/customization' && request.method==='GET'){
      try{return json(productOptions(url.searchParams.get('sku')),200,cors);}catch{return json({error:'INVALID_PRODUCT'},400,cors);}
    }
    if(['/cart/quote','/fulfillment/dry-run'].includes(url.pathname)&&request.method==='POST'){
      const text=await request.text();if(text.length>16000)return json({error:'CART_TOO_LARGE'},413,cors);
      try{const input=JSON.parse(text);return json(url.pathname==='/cart/quote'?quoteCart(input.items):fulfillmentDryRun(input.items),200,cors);}catch{return json({error:'INVALID_OR_UNSUPPORTED_SELECTION'},400,cors);}
    }
    if(env.SANDBOX_REVIEW_TOKEN && url.pathname==='/sandbox-review/'+env.SANDBOX_REVIEW_TOKEN){
      if(request.method==='GET')return new Response(sandboxPage(env.STRIPE_SANDBOX_PUBLISHABLE_KEY),{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','X-Frame-Options':'DENY'}});
      if(request.method==='POST'){const body=await request.json().catch(()=>({}));return json(await createSandboxCheckout(env,fetch,body.items||null));}
      return json({error:'Method not allowed'},405);
    }
    if(url.pathname==='/admin/sandbox/checkout' && request.method==='POST'){
      if(!await admin(request,env))return json({error:'Unauthorized'},401);
      const body=await request.json().catch(()=>({}));return json(await createSandboxCheckout(env,fetch,body.items||null));
    }
    if(url.pathname.startsWith('/admin/printkk/'))return json({error:'SUPPLIER_RETIRED'},410);
    if(url.pathname.startsWith('/admin/printdoors/')){
      if(!await admin(request,env))return json({error:'Unauthorized'},401);
      if(url.pathname==='/admin/printdoors/verify'&&request.method==='GET')return json(await printdoorsReadiness(env));
      if(url.pathname==='/admin/printdoors/catalog'&&request.method==='GET'){
        return json(await printdoorsClient(env).catalog({page:Number(url.searchParams.get('page')||'1'),perPage:Number(url.searchParams.get('limit')||'10'),keyword:url.searchParams.get('keyword')||'',country:url.searchParams.get('country')||''}));
      }
      return json({error:'Not found'},404);
    }
    if(url.pathname.startsWith('/admin/dreamship/')){
      if(!await admin(request,env))return json({error:'Unauthorized'},401);
      if(url.pathname==='/admin/dreamship/verify'&&request.method==='GET')return json(await dreamshipReadiness(env));
      if(url.pathname==='/admin/dreamship/item'&&request.method==='GET')return json(await dreamshipClient(env).item(Number(url.searchParams.get('id'))));
      if(request.method==='POST'&&['/admin/dreamship/estimate','/admin/dreamship/test-order'].includes(url.pathname)){
        const raw=await request.text();if(raw.length>16000)return json({error:'REQUEST_TOO_LARGE'},413);
        const input=JSON.parse(raw),client=dreamshipClient(env);
        return json(url.pathname.endsWith('/estimate')?await client.estimate(input):await client.testOrder(input));
      }
      return json({error:'Not found'},404);
    }
    if(url.pathname==='/health'&&request.method==='GET')return json({service:'Kintsugi Aurelius merchandise',mode:'supplier_migration',salesEnabled:false,productionEnabled:false,designs:catalog.length,preferredSuppliers:['Dreamship','PrintDoors'],dreamshipCredentialsConfigured:!!env.DREAMSHIP_API_KEY,printdoorsCredentialsConfigured:printdoorsConfigured(env),printdoorsAdapterInstalled:true,retiredSuppliers:['PrintKK'],ownerSalesApproved:true,fulfillmentReady:false},200,cors);
    if(url.pathname==='/catalog' && request.method==='GET')return json({collections,products:catalog,salesEnabled:false},200,cors);
    if(url.pathname==='/checkout')return json({error:'MERCHANDISE_SETUP_INCOMPLETE',ownerSalesApproved:true,message:'Merchandise checkout is being prepared. Please check back soon.'},403,cors);
    if(url.pathname==='/admin/verify' && request.method==='GET'){
      if(!await admin(request,env))return json({error:'Unauthorized'},401);
      const shops=await printify('shops.json',env);
      const shop=shops.find(s=>String(s.id)===env.PRINTIFY_SHOP_ID);
      if(!shop)return json({error:'SHOP_NOT_FOUND'},409);
      const products=await printify(`shops/${env.PRINTIFY_SHOP_ID}/products.json?limit=1`,env);
      return json({connected:true,shop:{id:shop.id,title:shop.title,sales_channel:shop.sales_channel},products:products.total??products.data?.length??0,productionEnabled:false});
    }
    if(url.pathname==='/admin/blueprints' && request.method==='GET'){
      if(!await admin(request,env))return json({error:'Unauthorized'},401);
      const data=await printify('catalog/blueprints.json',env);
      return json(data.filter(x=>/bookmark|journal|notebook|desk mat|mouse pad|mug|tee|t-shirt/i.test(x.title)).map(x=>({id:x.id,title:x.title,brand:x.brand,model:x.model})));
    }
    if(['/webhooks/stripe','/webhooks/stripe-sandbox'].includes(url.pathname) && request.method==='POST'){
      const sandbox=url.pathname==='/webhooks/stripe-sandbox';
      if(Number(request.headers.get('Content-Length')||0)>262144)return json({error:'Too large'},413);
      const body=await request.text();
      if(body.length>262144)return json({error:'Too large'},413);
      if(!await verifyStripe(body,request.headers.get('Stripe-Signature'),sandbox?env.STRIPE_SANDBOX_WEBHOOK_SECRET:env.STRIPE_WEBHOOK_SECRET))return json({error:'Invalid signature'},400);
      let event;try{event=JSON.parse(body);}catch{return json({error:'Invalid JSON'},400);}
      if(sandbox && event.livemode!==false)return json({error:'Sandbox events only'},400);
      const session=event.data?.object;
      // Unrelated book events are acknowledged and never modified.
      if(!['printify','printkk'].includes(session?.metadata?.fulfillment_provider))return json({received:true,ignored:true});
      const paid=['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)&&session.payment_status==='paid';
      // Hold every merchandise payment; no Printify order or production call is made.
      if(paid && env.DB && typeof event.id==='string'){
        await env.DB.prepare('INSERT OR IGNORE INTO ka_merch_payment_holds (event_id, session_id, livemode, status) VALUES (?, ?, ?, ?)').bind(event.id,session.id,event.livemode?1:0,'held_sales_not_approved').run();
      }
      return json({received:true,held:paid,productionSubmitted:false});
    }
    return json({error:'Not found'},404);
  } catch(error){
    // Only controlled errors are exposed; never return upstream bodies or credentials.
    return json({error:/^(PRINTIFY|DREAMSHIP|PRINTDOORS)_[A-Z0-9_]{1,70}$/.test(error.message)?error.message:'INTEGRATION_UNAVAILABLE'},503);
  }
}};

import { WorkerEntrypoint } from 'cloudflare:workers';
// Keep the historical service entrypoint compatible while preventing calls to retired supplier.
export class PrintKKCatalogQA extends WorkerEntrypoint {
  async fetch(){ return new Response(null,{status:404}); }
  async catalogReadiness(){ return {provider:'PrintKK',retired:true,orderSubmitted:false,walletCharged:false,salesEnabled:false}; }
}


import {createCommerceHandler} from './commerce.mjs';
const commerceV1=createCommerceHandler();
export default {async fetch(request,env,ctx){const path=new URL(request.url).pathname;if(path==='/merch-v1/health'&&request.method==='GET')return json({checkoutEnabled:false,verifiedVariants:0,legacyMappingsRetired:true,liveKeyConfigured:/^(rk|sk)_live_/.test(env.STRIPE_MERCH_LIVE_KEY||''),webhookConfigured:!!env.STRIPE_MERCH_WEBHOOK_SECRET,fulfillmentConfigured:false,dreamshipCredentialsConfigured:!!env.DREAMSHIP_API_KEY,printdoorsCredentialsConfigured:printdoorsConfigured(env),printdoorsAdapterInstalled:true});if(path.startsWith('/merch-v1/'))return commerceV1.fetch(request,{...env,MERCH_LIVE_CHECKOUT_ENABLED:'false',MERCH_PRINTKK_FULFILLMENT_ENABLED:'false'});return legacy.fetch(request,env,ctx);}};


export class MerchProductionQA extends WorkerEntrypoint {
 async fetch(){return new Response(null,{status:404});}
 async testMugs(submit=false){
  const client=dreamshipClient({...this.env,DREAMSHIP_NONBILLABLE_TEST_ENABLED:'true'}),reference='ka-test-mugs20270102';
  const safe=o=>({id:o.id,reference_id:o.reference_id,test_order:o.test_order,status:o.status,total_cost:o.total_cost,line_items:(o.line_items||[]).map(l=>({id:l.id,product_variant:typeof l.product_variant==='object'?l.product_variant?.id:l.product_variant,quantity:l.quantity,status:l.status,reference_id:l.reference_id})),payment_status:o.payment_status,paid_amount:o.paid_amount,rejected_status:o.rejected_status,trackings:(o.fulfillments||[]).flatMap(f=>(f.trackings||[]).map(t=>({id:t.id,tracking_number:t.tracking_number,carrier:t.carrier,status:t.status})))});
  try{const existing=await client.ordersByReference(reference);if(!Array.isArray(existing.data)||existing.paging?.next||existing.paging?.count!==existing.data.length||existing.data.some(o=>o.reference_id!==reference||o.test_order!==true))throw Error('DREAMSHIP_LOOKUP_INVALID');if(existing.data.length>0)return {nonBillable:true,reused:true,orders:existing.data.map(safe)};if(!submit)return {nonBillable:true,orders:[]};const result=await client.testMappedMugs();return {nonBillable:true,submitted:true,order:safe(result)};}catch(e){return {nonBillable:true,error:/^DREAMSHIP_[A-Z0-9_]+$/.test(e.message)?e.message:'DREAMSHIP_UNAVAILABLE'};}
 }
 async catalog(batch=0){
  const [readiness,printdoors]=await Promise.all([dreamshipReadiness(this.env),printdoorsReadiness(this.env)]);
  const base={dreamship:readiness,printdoors,checkoutEnabled:false,productionEnabled:false};
  if(!readiness.authenticated||![1,2].includes(batch))return base;
  // Fixed, non-billable QA fixtures taken from the authenticated Dreamship catalog.
  const selected=batch===1?{itemId:718,variantId:10969,printArea:'11oz',name:'Black Accent Edge-to-Edge Mug, 11oz',retailCents:1599}:{itemId:9,variantId:380,printArea:'front',name:'Black Standard Hoodie, S',retailCents:3799};
  const client=dreamshipClient(this.env);
  let item,estimate,itemError,estimateError;
  try{const value=await client.item(selected.itemId);item={id:value.id??value.item_id??null,name:value.name??value.title??null,availableKeys:Object.keys(value),decoration_type:value.decoration_type??value.decoration_types??null,print_areas:value.print_areas??null};}catch(e){itemError=/^DREAMSHIP_[A-Z0-9_]+$/.test(e.message)?e.message:'DREAMSHIP_UNAVAILABLE';}
  try{estimate=await client.estimate({items:[{variantId:selected.variantId,quantity:1,printAreas:[{key:selected.printArea}]}],state:'MD',method:'economy'});}catch(e){estimateError=/^DREAMSHIP_[A-Z0-9_]+$/.test(e.message)?e.message:'DREAMSHIP_UNAVAILABLE';}
  return {...base,selected,item,itemError,estimate,estimateError,nonBillable:true,orderSubmitted:false};
 }
}
