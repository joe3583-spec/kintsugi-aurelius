import test from 'node:test';
import assert from 'node:assert/strict';
import {makeLuluClient} from './client.mjs';
const opts={tokenUrl:'https://api.lulu.com/token-placeholder',apiBase:'https://api.lulu.com/',clientKey:'fake',clientSecret:'fake'};
test('credentials verification only uses authentication endpoint',async()=>{
 let calls=0;
 const c=makeLuluClient({...opts,fetcher:async(url,request)=>{calls++;assert.equal(request.method,'POST');assert.equal(url.pathname,'/token-placeholder');assert.equal(request.redirect,'error');return {ok:true,json:async()=>({access_token:'fake-token',expires_in:300})};}});
 assert.deepEqual(await c.verifyCredentials(),{authenticated:true,environment:'production'});await c.verifyCredentials();assert.equal(calls,1);
});
test('rejects mixed environments and non-Lulu hosts',()=>{
 assert.throws(()=>makeLuluClient({...opts,apiBase:'https://api.sandbox.lulu.com/'}));
 assert.throws(()=>makeLuluClient({...opts,tokenUrl:'https://example.com/token'}));
});
