import {printkkGet} from './printkk.mjs';
import {createSandboxCheckout} from './sandbox.mjs';
import {sandboxPage} from './sandbox-page.mjs';
// Merchandise integration is deliberately held. No production-order API exists here.
import {collections, productOptions, quoteCart, fulfillmentDryRun} from './customization.mjs';
const types=['notebook','desk-mat','mug','tshirt','sweatshirt','hoodie'];
export const catalog=collections.flatMap(collection=>types.map(type=>({sku:collection.toLowerCase()+'-'+type,collection,type,supplier:'PrintKK',status:'verification_pending',purchasable:false,printifyProductId:null,approvedArtwork:null})));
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
    if(url.pathname==='/admin/printkk/verify' && request.method==='GET'){
      if(!await admin(request,env))return json({error:'Unauthorized'},401);
      const result=await printkkGet('/api/v1/product/MGXHAJ',{},env);
      return json({connected:result.success===true,provider:'PrintKK',salesEnabled:false,productionEnabled:false});
    }
    if(url.pathname==='/admin/printkk/products' && request.method==='GET'){
      if(!await admin(request,env))return json({error:'Unauthorized'},401);
      const name=(url.searchParams.get('name')||'').slice(0,120);
      return json(await printkkGet('/api/v1/product/page',{productName:name,size:50},env));
    }
    if(url.pathname==='/health' && request.method==='GET')return json({service:'Kintsugi Aurelius merchandise',mode:'hold',salesEnabled:false,productionEnabled:false,designs:catalog.length,credentialConfigured:!!env.PRINTIFY_API_TOKEN,printkkCredentialsConfigured:!!env.PRINTKK_API_KEY&&!!env.PRINTKK_SECRET_KEY,preferredSupplier:'PrintKK',printkkAuthenticationVerified:true,ownerSalesApproved:true,fulfillmentReady:false},200,cors);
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
    return json({error:/^(PRINTIFY|PRINTKK)_(HTTP_\d+|TOKEN_MISSING|CREDENTIALS_MISSING|API_REJECTED)$/.test(error.message)?error.message:'INTEGRATION_UNAVAILABLE'},503);
  }
}};

import { WorkerEntrypoint } from 'cloudflare:workers';
import { supplierReadiness } from './stage-supplier.mjs';
// Internal-only fixed read-only supplier QA. Existing secrets stay in this Worker.
export class PrintKKCatalogQA extends WorkerEntrypoint {
  async fetch(){ return new Response(null,{status:404}); }
  async catalogReadiness(){ return await supplierReadiness(this.env); }
}


import {createCommerceHandler} from './commerce.mjs';
const commerceV1=createCommerceHandler();
export default {async fetch(request,env,ctx){if(new URL(request.url).pathname.startsWith('/merch-v1/'))return commerceV1.fetch(request,env);return legacy.fetch(request,env,ctx);}};


import {catalog as productionCatalog} from './production-qa.mjs';
export class MerchProductionQA extends WorkerEntrypoint {async fetch(){return new Response(null,{status:404});}async catalog(batch){return productionCatalog(this.env,batch);}}
