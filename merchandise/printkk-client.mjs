// Server-side PrintKK connector. Never import this module into storefront JS.
// Upstream API: https://api-docs.printkk.com/business
// Signature: https://api-docs.printkk.com/custom/signature.html
// No automatic retries: order creation and wallet payment have side effects and
// PrintKK does not document an idempotency key for these endpoints.
const BASE = 'https://api.printkk.com';
const enc = new TextEncoder();
const valid = x => x !== undefined && x !== null && x !== '' && x !== 'null';
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
export function serialize(value) {
  if(Array.isArray(value)) return '[' + value.map(serialize).join(', ') + ']';
  if(isObject(value)) return '{' + Object.entries(value).filter(([,v])=>v!==undefined).map(([k,v])=>k+'='+serialize(v)).join(', ') + '}';
  return String(value);
}
export function canonicalParams(params) {
  return Object.entries(params).filter(([k,v])=>k!=='signature'&&k!=='file'&&valid(v))
    .sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+serialize(v)).join('&');
}
export async function sign(secret, method, path, params) {
  const key = await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const sig = await crypto.subtle.sign('HMAC',key,enc.encode(method+'\n'+path+'\n'+canonicalParams(params)));
  return [...new Uint8Array(sig)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
// JSON.parse would round PrintKK's documented int64 IDs before the caller could
// convert them back to strings. Preserve unsafe integer tokens as strings, while
// leaving quoted text, decimal prices and normal-sized numbers unchanged.
export function parseLossless(text) {
  return JSON.parse(text.replace(/"(?:\\.|[^"\\])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/g, token=>{
    if(!/^-?\d+$/.test(token)) return token;
    const n=BigInt(token);
    return n>BigInt(Number.MAX_SAFE_INTEGER)||n<BigInt(Number.MIN_SAFE_INTEGER)?JSON.stringify(token):token;
  }));
}
function exactIdentifier(id) {
  if(typeof id === 'number' && !Number.isSafeInteger(id)) throw Error('PRINTKK_INVALID_ID');
  const out = String(id);
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(out)) throw Error('PRINTKK_INVALID_ID');
  return out;
}
function validateOrder(body) {
  if(!body || !Array.isArray(body.orderProducts) || !body.orderProducts.length ||
     body.orderProducts.some(p=>typeof p.designSpecificationCode!=='string'||!p.designSpecificationCode||
       !Number.isInteger(p.quantity)||p.quantity<1||p.quantity>99)) throw Error('PRINTKK_UNVERIFIED_ORDER_ITEMS');
  if(!body.shippingAddress || ['addressLine1','city','countryCode','fullName','region','zipCode'].some(k=>!body.shippingAddress[k])) throw Error('PRINTKK_INVALID_ADDRESS');
  if(!Array.isArray(body.shippingType)||body.shippingType.length!==3||
     new Set(body.shippingType).size!==3||body.shippingType.some(x=>!['economy','standard','express'].includes(x))) throw Error('PRINTKK_INVALID_SHIPPING');
  // A stable, non-PII merchant reference is essential for reconciling ambiguous
  // supplier creates. Never issue a second create without checking the first.
  if(typeof body.remark!=='string'||!/^ka-merch:[A-Za-z0-9_-]{16,100}$/.test(body.remark)) throw Error('PRINTKK_ORDER_REFERENCE_REQUIRED');
}
export function printkkClient(env,{fetcher=fetch,clock=Date.now}={}) {
  async function request(method,path,params={},file) {
    if(!env.PRINTKK_API_KEY||!env.PRINTKK_SECRET_KEY) throw Error('PRINTKK_CREDENTIALS_MISSING');
    if(!/^\/api\/v1\/[A-Za-z0-9_/-]+$/.test(path)) throw Error('PRINTKK_INVALID_PATH');
    const data={...params,timestamp:clock(),recvWindow:60000};
    delete data.signature; delete data.file;
    const signature=await sign(env.PRINTKK_SECRET_KEY,method,path,data);
    let url=BASE+path, body;
    const headers={'api-key':env.PRINTKK_API_KEY,Accept:'application/json'};
    if(method==='GET'||method==='DELETE') {
      const query=new URLSearchParams();
      for(const [k,v] of Object.entries(data)) if(valid(v)) query.set(k,serialize(v));
      query.set('signature',signature);url+='?'+query;
    } else if(file) {
      body=new FormData();
      for(const [k,v] of Object.entries(data)) if(valid(v)) body.append(k,serialize(v));
      body.append('signature',signature);
      body.append('file',file,params.fileName);
    } else {
      headers['Content-Type']='application/json';
      body=JSON.stringify({...data,signature});
    }
    let response;
    try{response=await fetcher(url,{method,headers,body,signal:AbortSignal.timeout(45000)});}
    catch{throw Error('PRINTKK_TRANSPORT_OUTCOME_UNKNOWN');}
    if(!response.ok) throw Error('PRINTKK_HTTP_'+response.status);
    let result;
    try{result=parseLossless(await response.text());}catch{throw Error('PRINTKK_INVALID_RESPONSE');}
    if(result?.success!==true) throw Error('PRINTKK_API_REJECTED');
    return result.data;
  }
  return {
    listDesigns:(params={})=>request('GET','/api/v1/design/page',params),
    getDesign:code=>request('GET','/api/v1/design/'+exactIdentifier(code)),
    getProduct:code=>request('GET','/api/v1/product/'+exactIdentifier(code)),
    listImages:(params={})=>request('GET','/api/v1/image/page',params),
    uploadArtwork:(file,fileName,folderId)=>{
      if(env.PRINTKK_DESIGN_WRITES_ENABLED!=='true') throw Error('PRINTKK_DESIGN_WRITES_DISABLED');
      if(!(file instanceof Blob)||file.size<=0||typeof fileName!=='string'||!/^[A-Za-z0-9_.-]{1,160}$/.test(fileName)) throw Error('PRINTKK_INVALID_ARTWORK');
      return request('POST','/api/v1/image',{fileName,...(folderId?{folderId:exactIdentifier(folderId)}:{})},file);
    },
    createDesign:body=>{
      if(env.PRINTKK_DESIGN_WRITES_ENABLED!=='true') throw Error('PRINTKK_DESIGN_WRITES_DISABLED');
      if(!body || typeof body.productCode!=='string'||![0,1].includes(body.isWhole)||!Array.isArray(body.productPrintAreas)||!body.productPrintAreas.length||body.productPrintAreas.some(p=>typeof p.imageId!=='string'||!p.imageId||typeof p.printAreaCode!=='string'||!p.printAreaCode||!['cover','contain','fill'].includes(p.imageFillingMode))) throw Error('PRINTKK_INVALID_DESIGN');
      return request('POST','/api/v1/design',body);
    },
    getDesignTask:id=>request('GET','/api/v1/design/task/'+exactIdentifier(id)),
    // Only creates pending-payment orders. Never calls /pay/wallet automatically.
    // The application must persist its unique merchant reference BEFORE this call.
    createPendingOrder:body=>{
      if(env.PRINTKK_ORDER_WRITES_ENABLED!=='true') throw Error('PRINTKK_ORDERS_DISABLED');
      validateOrder(body);return request('POST','/api/v1/order',body);
    },
    getOrder:id=>request('GET','/api/v1/order/'+exactIdentifier(id)),
    listOrders:(params={})=>request('GET','/api/v1/order/page',params),
    cancelPendingOrder:id=>{
      if(env.PRINTKK_ORDER_WRITES_ENABLED!=='true') throw Error('PRINTKK_ORDERS_DISABLED');
      return request('PUT','/api/v1/order/cancel/'+exactIdentifier(id));
    },
    getPayment:id=>request('GET','/api/v1/pay/'+exactIdentifier(id)),
    getShipments:ids=>{
      if(!Array.isArray(ids)||ids.length<1||ids.length>20)throw Error('PRINTKK_INVALID_ID');
      return request('GET','/api/v1/order/shipments',{orderIds:ids.map(exactIdentifier)});
    },
    // A separate gate deliberately prevents order creation from charging the
    // wallet. Fulfillment must first confirm paid Stripe session, item/price/
    // shipping reconciliation, status and durable per-order payment claims.
    payExistingOrder:id=>{
      if(env.PRINTKK_ORDER_WRITES_ENABLED!=='true'||env.PRINTKK_WALLET_PAYMENT_ENABLED!=='true') throw Error('PRINTKK_WALLET_PAYMENT_DISABLED');
      return request('POST','/api/v1/pay/wallet',{orderId:exactIdentifier(id)});
    }
  };
}
