import {statueRoutes} from './statues/service.mjs';
import {statueReviewPage} from './statues/review-page.mjs';
import {printkkGet} from './printkk.mjs';
import {createSandboxCheckout} from './sandbox.mjs';
import {sandboxPage} from './sandbox-page.mjs';
// Merchandise integration is deliberately held. No production-order API exists here.
const collections = ['Kintsugi', 'Crest', 'Statue'];
const types = ['Bookmark', 'Hardcover journal', 'Spiral notebook', 'Desk mat', 'Black T-shirt', 'Black mug'];
export const catalog = collections.flatMap(collection => types.map((type, i) => ({
  sku: `${collection.toLowerCase()}-${['bookmark','journal','notebook','desk-mat','tshirt','mug'][i]}`,
  collection, type, supplier: 'Printify', status: 'draft', purchasable: false,
  printifyProductId: null, approvedArtwork: null,
  note: i === 0 ? 'Gold tassel availability requires supplier verification.' : 'Production artwork and variant mapping pending.'
})));
const supplierMapping = {"verifiedAt":"2026-12-02","supplier":"Printify","salesEnabled":false,"productionEnabled":false,"products":[{"type":"journal","blueprintId":485,"providerId":28,"provider":"District Photo","title":"Hardcover Journal Matte (Lined)","variants":[{"id":65223,"title":"Journal","options":{"size":"Journal"},"placeholders":[{"position":"front","decoration_method":"digital-printing","width":4065,"height":2850}],"decoration_methods":["digital-printing"]}]},{"type":"notebook","blueprintId":74,"providerId":1,"provider":"SPOKE Custom Products","title":"Spiral Notebook - Ruled Line","variants":[{"id":34240,"title":"One Size","options":{"size":"One Size"},"placeholders":[{"position":"front","decoration_method":"digital-printing","width":1810,"height":2534}],"decoration_methods":["digital-printing"]}]},{"type":"desk-mat","blueprintId":488,"providerId":1,"provider":"SPOKE Custom Products","title":"Desk Mat","variants":[{"id":65240,"title":"12\" × 18\"","options":{"size":"12\" × 18\""},"placeholders":[{"position":"front","decoration_method":"dye-sublimation","width":5610,"height":3839}],"decoration_methods":["dye-sublimation"]},{"id":65241,"title":"12\" × 22\"","options":{"size":"12\" × 22\""},"placeholders":[{"position":"front","decoration_method":"dye-sublimation","width":6791,"height":3839}],"decoration_methods":["dye-sublimation"]},{"id":72580,"title":"16\" × 32\"","options":{"size":"16\" × 32\""},"placeholders":[{"position":"front","decoration_method":"dye-sublimation","width":9921,"height":5197}],"decoration_methods":["dye-sublimation"]}]},{"type":"tshirt","blueprintId":12,"providerId":29,"provider":"Monster Digital","title":"Unisex Jersey Short Sleeve Tee","variants":[{"id":18100,"title":"Black / S","options":{"color":"Black","size":"S"},"placeholders":[{"position":"front","decoration_method":"dtg","width":3319,"height":3761},{"position":"back","decoration_method":"dtg","width":3319,"height":3761},{"position":"neck","decoration_method":"dtf","width":750,"height":750}],"decoration_methods":["dtg"]},{"id":18101,"title":"Black / M","options":{"color":"Black","size":"M"},"placeholders":[{"position":"front","decoration_method":"dtg","width":3909,"height":4431},{"position":"back","decoration_method":"dtg","width":3909,"height":4431},{"position":"neck","decoration_method":"dtf","width":750,"height":750}],"decoration_methods":["dtg"]},{"id":18102,"title":"Black / L","options":{"color":"Black","size":"L"},"placeholders":[{"position":"front","decoration_method":"dtg","width":4500,"height":5100},{"position":"back","decoration_method":"dtg","width":4500,"height":5100},{"position":"neck","decoration_method":"dtf","width":750,"height":750}],"decoration_methods":["dtg"]},{"id":18103,"title":"Black / XL","options":{"color":"Black","size":"XL"},"placeholders":[{"position":"front","decoration_method":"dtg","width":4500,"height":5100},{"position":"back","decoration_method":"dtg","width":4500,"height":5100},{"position":"neck","decoration_method":"dtf","width":750,"height":750}],"decoration_methods":["dtg"]},{"id":18104,"title":"Black / 2XL","options":{"color":"Black","size":"2XL"},"placeholders":[{"position":"front","decoration_method":"dtg","width":4500,"height":5100},{"position":"back","decoration_method":"dtg","width":4500,"height":5100},{"position":"neck","decoration_method":"dtf","width":750,"height":750}],"decoration_methods":["dtg"]},{"id":18105,"title":"Black / 3XL","options":{"color":"Black","size":"3XL"},"placeholders":[{"position":"front","decoration_method":"dtg","width":4500,"height":5100},{"position":"back","decoration_method":"dtg","width":4500,"height":5100},{"position":"neck","decoration_method":"dtf","width":750,"height":750}],"decoration_methods":["dtg"]}]},{"type":"mug","blueprintId":479,"providerId":94,"provider":"Harrier","title":"Black Mug (11oz, 15oz)","variants":[{"id":65217,"title":"11oz","options":{"size":"11oz"},"placeholders":[{"position":"front","decoration_method":"dye-sublimation","width":2327,"height":1086}],"decoration_methods":["dye-sublimation"]},{"id":104470,"title":"15oz","options":{"size":"15oz"},"placeholders":[{"position":"front","decoration_method":"dye-sublimation","width":2448,"height":1266}],"decoration_methods":["dye-sublimation"]}]}],"bookmark":{"status":"sourcing","reason":"Approved gold tassel not matched by blueprint 765"}};
for (const item of catalog) {
 const key=item.sku.replace(item.collection.toLowerCase()+'-','');
 const match=supplierMapping.products.find(p=>p.type===key);
 if(match){item.blueprintId=match.blueprintId;item.printProviderId=match.providerId;item.variants=match.variants;item.status='artwork_pending';}
 item.designApproved=true;
}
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
export default { async fetch(request,env){
  const url=new URL(request.url);
  const origin=request.headers.get('Origin');
  const cors=['https://kintsugiaurelius.com','https://www.kintsugiaurelius.com'].includes(origin)?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{};
  try {
    const statueResponse=await statueRoutes(request,env);
    if(statueResponse)return statueResponse;
    if(url.pathname==='/admin/statues/review' && request.method==='GET'){
      if(!await admin(request,env))return json({error:'Unauthorized'},401);
      return new Response(statueReviewPage({turnstileSiteKey:env.STATUE_TURNSTILE_SITE_KEY||''}),{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','X-Frame-Options':'DENY'}});
    }
    if(env.SANDBOX_REVIEW_TOKEN && url.pathname==='/sandbox-review/'+env.SANDBOX_REVIEW_TOKEN){
      if(request.method==='GET')return new Response(sandboxPage(env.STRIPE_SANDBOX_PUBLISHABLE_KEY),{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','X-Frame-Options':'DENY'}});
      if(request.method==='POST')return json(await createSandboxCheckout(env));
      return json({error:'Method not allowed'},405);
    }
    if(url.pathname==='/admin/sandbox/checkout' && request.method==='POST'){
      if(!await admin(request,env))return json({error:'Unauthorized'},401);
      return json(await createSandboxCheckout(env));
    }
    if(url.pathname==='/admin/printkk/verify' && request.method==='GET'){
      if(!await admin(request,env))return json({error:'Unauthorized'},401);
      const result=await printkkGet('/api/v1/general/ping',{},env);
      return json({connected:result.success===true,provider:'PrintKK',salesEnabled:false,productionEnabled:false});
    }
    if(url.pathname==='/admin/printkk/products' && request.method==='GET'){
      if(!await admin(request,env))return json({error:'Unauthorized'},401);
      const name=(url.searchParams.get('name')||'').slice(0,120);
      return json(await printkkGet('/api/v1/product/page',{productName:name,size:50},env));
    }
    if(url.pathname==='/health' && request.method==='GET')return json({service:'Kintsugi Aurelius merchandise',mode:'hold',salesEnabled:false,productionEnabled:false,designs:catalog.length,credentialConfigured:!!env.PRINTIFY_API_TOKEN,printkkCredentialsConfigured:!!env.PRINTKK_API_KEY&&!!env.PRINTKK_SECRET_KEY,preferredSupplier:'PrintKK',printkkAuthenticationVerified:false},200,cors);
    if(url.pathname==='/catalog' && request.method==='GET')return json({collections,products:catalog,salesEnabled:false},200,cors);
    if(url.pathname==='/checkout')return json({error:'MERCHANDISE_SALES_NOT_APPROVED',message:'Merchandise is not available for purchase yet.'},403,cors);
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
