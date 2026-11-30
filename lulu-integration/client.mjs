// Server-side only. This module intentionally cannot submit print orders.
export function makeLuluClient({tokenUrl, apiBase, clientKey, clientSecret, fetcher=fetch}) {
  const tokenEndpoint=new URL(tokenUrl), base=new URL(apiBase);
  const allowed=['api.lulu.com','api.sandbox.lulu.com'];
  for (const u of [tokenEndpoint,base]) {
    if(u.protocol!=='https:' || !allowed.includes(u.hostname) || u.username || u.password || u.port || u.search || u.hash) throw Error('Invalid Lulu endpoint');
  }
  if(tokenEndpoint.hostname!==base.hostname) throw Error('Do not mix sandbox and production');
  if(!clientKey || !clientSecret) throw Error('Missing server-side credentials');
  let token, expires=0;
  async function authenticate(){
    if(token && Date.now()<expires) return token;
    const response=await fetcher(tokenEndpoint,{method:'POST',redirect:'error',headers:{Authorization:'Basic '+Buffer.from(clientKey+':'+clientSecret).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials'});
    if(!response.ok) throw Error('Lulu authentication failed: '+response.status);
    const data=await response.json();
    if(!data.access_token || !Number.isFinite(Number(data.expires_in))) throw Error('Invalid Lulu token response');
    token=data.access_token; expires=Date.now()+Math.max(0,Number(data.expires_in)-30)*1000;
    return token;
  }
  return {async verifyCredentials(){await authenticate();return {authenticated:true,environment:base.hostname==='api.sandbox.lulu.com'?'sandbox':'production'};}};
}
