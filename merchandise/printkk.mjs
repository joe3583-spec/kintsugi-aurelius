export function serializePrintkk(value) {
 if(Array.isArray(value))return '['+value.map(serializePrintkk).join(', ')+']';
 if(typeof value==='object'&&value!==null)return '{'+Object.entries(value).filter(([,v])=>v!==undefined).map(([k,v])=>k+'='+serializePrintkk(v)).join(', ')+'}';
 return String(value);
}
export async function printkkGet(path,params,env){
 if(!env.PRINTKK_API_KEY||!env.PRINTKK_SECRET_KEY)throw Error('PRINTKK_CREDENTIALS_MISSING');
 const data={...params,timestamp:Date.now(),recvWindow:60000};
 const canonical=Object.entries(data).filter(([k,v])=>k!=='signature'&&v!==null&&v!==undefined&&v!==''&&v!=='null').sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+serializePrintkk(v)).join('&');
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.PRINTKK_SECRET_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('GET\n'+path+'\n'+canonical));
 const signature=Array.from(new Uint8Array(sig),b=>b.toString(16).padStart(2,'0')).join('');
 const query=new URLSearchParams(Object.entries(data).map(([k,v])=>[k,String(v)]));query.set('signature',signature);
 const response=await fetch('https://api.printkk.com'+path+'?'+query,{headers:{'api-key':env.PRINTKK_API_KEY,'Accept':'application/json'},signal:AbortSignal.timeout(45000)});
 if(!response.ok)throw Error('PRINTKK_HTTP_'+response.status);
 const result=await response.json();
 if(result.success===false)throw Error('PRINTKK_API_REJECTED');
 return result;
}
