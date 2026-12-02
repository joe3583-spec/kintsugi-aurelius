// Merchandise integration is deliberately held. No production-order API exists here.
const collections = ['Kintsugi', 'Crest', 'Statue'];
const types = ['Bookmark', 'Hardcover journal', 'Spiral notebook', 'Desk mat', 'Black T-shirt', 'Black mug'];
export const catalog = collections.flatMap(collection => types.map((type, i) => ({
  sku: `${collection.toLowerCase()}-${['bookmark','journal','notebook','desk-mat','tshirt','mug'][i]}`,
  collection, type, supplier: 'Printify', status: 'draft', purchasable: false,
  printifyProductId: null, approvedArtwork: null,
  note: i === 0 ? 'Gold tassel availability requires supplier verification.' : 'Production artwork and variant mapping pending.'
})));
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
    if(url.pathname==='/health' && request.method==='GET')return json({service:'Kintsugi Aurelius merchandise',mode:'hold',salesEnabled:false,productionEnabled:false,designs:catalog.length,credentialConfigured:!!env.PRINTIFY_API_TOKEN},200,cors);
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
    if(url.pathname==='/webhooks/stripe' && request.method==='POST'){
      if(Number(request.headers.get('Content-Length')||0)>262144)return json({error:'Too large'},413);
      const body=await request.text();
      if(body.length>262144)return json({error:'Too large'},413);
      if(!await verifyStripe(body,request.headers.get('Stripe-Signature'),env.STRIPE_WEBHOOK_SECRET))return json({error:'Invalid signature'},400);
      let event;try{event=JSON.parse(body);}catch{return json({error:'Invalid JSON'},400);}
      const session=event.data?.object;
      // Unrelated book events are acknowledged and never modified.
      if(session?.metadata?.fulfillment_provider!=='printify')return json({received:true,ignored:true});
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
    return json({error:/^PRINTIFY_(HTTP_\d+|TOKEN_MISSING)$/.test(error.message)?error.message:'INTEGRATION_UNAVAILABLE'},503);
  }
}};
