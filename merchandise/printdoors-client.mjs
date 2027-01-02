// Official PrintDoors Open API (read-only integration).
// https://doc.printdoors.com/web/#/637765744/264741693
// The technical team issues app_key and app_secret offline; no placeholder keys.
// Only the fixed token and catalog endpoints are available. No order or payment writes.
const BASE='https://openapi.printdoors.com/open/v1/';
const require=(condition,code)=>{if(!condition)throw new Error(code)};
const credential=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=4096;
export const printdoorsConfigured=env=>credential(env.PRINTDOORS_APP_KEY)&&credential(env.PRINTDOORS_APP_SECRET);
const safeCode=e=>/^PRINTDOORS_[A-Z0-9_]{1,64}$/.test(e?.message||'')?e.message:'PRINTDOORS_UNAVAILABLE';
async function boundedJson(response,max=1024*1024){
  const reader=response.body?.getReader();require(reader,'PRINTDOORS_RESPONSE_INVALID');
  const dec=new TextDecoder();let size=0,s='';
  try{
    while(true){
      const {value,done}=await reader.read();if(done)break;
      size+=value.byteLength;
      if(size>max){await reader.cancel();throw new Error('PRINTDOORS_RESPONSE_TOO_LARGE')}
      s+=dec.decode(value,{stream:true});
    }
    s+=dec.decode();
    try{return JSON.parse(s)}catch{throw new Error('PRINTDOORS_RESPONSE_INVALID')}
  }finally{reader.releaseLock()}
}
export function printdoorsClient(env,{fetcher=(...args)=>fetch(...args),now=()=>Date.now()}={}){
  require(printdoorsConfigured(env),'PRINTDOORS_CREDENTIALS_MISSING');
  // Request-local cache only. Never store the token in frontend, logs, or module-global state.
  let token,expires=0;
  async function request(path,{body,bearer}={}){
    const opt={method:body?'POST':'GET',headers:{Accept:'application/json',
      ...(body?{'Content-Type':'application/json'}:{}),...(bearer?{Authorization:'Bearer '+bearer}:{})},
      ...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(15000)};
    let r;try{r=await fetcher(BASE+path,opt)}catch{throw new Error('PRINTDOORS_NETWORK_ERROR')}
    require(r.ok,'PRINTDOORS_HTTP_'+r.status);
    const d=await boundedJson(r);
    require(d?.status_code===200&&d?.status==='success'&&d?.data&&typeof d.data==='object',
      'PRINTDOORS_API_REJECTED');
    return d.data;
  }
  async function authorization(){
    if(token&&expires>now()/1000+60)return token;
    const data=await request('accessToken',{body:{app_key:env.PRINTDOORS_APP_KEY,app_secret:env.PRINTDOORS_APP_SECRET}});
    require(typeof data.token==='string'&&/^[A-Za-z0-9._~+/-]{1,2048}$/.test(data.token)&&Number.isSafeInteger(data.access_token_expire)&&data.access_token_expire>now()/1000,
      'PRINTDOORS_TOKEN_INVALID');
    token=data.token;expires=data.access_token_expire;
    return token;
  }
  async function catalog({page=1,perPage=10,keyword='',country=''}={}){
    require(Number.isSafeInteger(page)&&page>=1&&page<=500&&Number.isSafeInteger(perPage)&&perPage>=1&&perPage<=20,'PRINTDOORS_INVALID_PAGINATION');
    require(typeof keyword==='string'&&keyword.length<=80&&!/[\x00-\x1f\x7f]/.test(keyword)&&typeof country==='string'&&(!country||/^[A-Z]{2}$/.test(country)),'PRINTDOORS_INVALID_FILTER');
    const params=new URLSearchParams({page:String(page),per_page:String(perPage)});
    if(keyword)params.set('keyword',keyword);
    if(country)params.set('produce_country',country);
    const result=await request('basicProduct?'+params,{bearer:await authorization()});
    require(Array.isArray(result.data)&&result.data.length<=perPage&&Number.isSafeInteger(result.current_page)&&result.current_page===page&&Number.isSafeInteger(result.total)&&result.total>=0,
      'PRINTDOORS_CATALOG_INVALID');
    // Return only documented catalog fields. The token and upstream error bodies never escape.
    const products=result.data.map(p=>{
      require(p&&Number.isSafeInteger(p.id)&&p.id>0&&typeof p.code==='string'&&typeof p.en_name==='string','PRINTDOORS_PRODUCT_INVALID');
      return {id:p.id,code:p.code,name:p.en_name,purchasePrice:p.purchase_price,country:p.produce_country,
        views:Array.isArray(p.views)?p.views.map(v=>({id:v.id,name:v.en_name})):[],
        colors:Array.isArray(p.colors)?p.colors.map(v=>({id:v.id,name:v.en_name,tone:v.tone})):[],
        sizes:Array.isArray(p.sizes)?p.sizes.map(v=>({id:v.id,name:v.en_name})):[]};
    });
    return {page,total:result.total,products};
  }
  return {catalog};
}
export async function printdoorsReadiness(env,{factory=printdoorsClient}={}){
  const base={supplier:'PrintDoors',credentialsConfigured:printdoorsConfigured(env),authenticated:false,productionEnabled:false};
  if(!base.credentialsConfigured)return {...base,error:'PRINTDOORS_CREDENTIALS_MISSING'};
  try{const result=await factory(env).catalog({page:1,perPage:1});return {...base,authenticated:true,catalogReachable:true,catalogTotal:result.total}}
  catch(e){return {...base,error:safeCode(e)}}
}
