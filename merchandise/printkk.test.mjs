import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {serializePrintkk,printkkGet} from './printkk.mjs';
test('PrintKK canonical serialization preserves nested map order and Java list spacing',()=>{
 assert.equal(serializePrintkk({city:'Los Angeles',zipCode:'90001',options:['standard','express']}),'{city=Los Angeles, zipCode=90001, options=[standard, express]}');
});
test('PrintKK signed GET matches independent HMAC and keeps credentials out of the URL',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async(url,init)=>{
  const u=new URL(url);assert.equal(init.headers['api-key'],'fixture-key');assert.equal(init.headers.Accept,'application/json');
  assert.equal(u.searchParams.get('productName'),'Cotton T-Shirt');
  assert.ok(!url.includes('fixture-key'));assert.ok(!url.includes('fixture-secret'));
  const signature=u.searchParams.get('signature');u.searchParams.delete('signature');
  const params=[...u.searchParams].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('&');
  assert.equal(signature,createHmac('sha256','fixture-secret').update('GET\n/api/v1/product/page\n'+params).digest('hex'));
  return Response.json({success:true,code:0,data:{records:[]}});
 };
 try{assert.equal((await printkkGet('/api/v1/product/page',{productName:'Cotton T-Shirt',size:50},{PRINTKK_API_KEY:'fixture-key',PRINTKK_SECRET_KEY:'fixture-secret'})).success,true);}finally{globalThis.fetch=original;}
});
test('PrintKK rejects missing credentials, HTTP failures and application-level failures',async()=>{
 await assert.rejects(()=>printkkGet('/api/v1/general/ping',{},{}),/CREDENTIALS_MISSING/);
 const original=globalThis.fetch,env={PRINTKK_API_KEY:'fixture-key',PRINTKK_SECRET_KEY:'fixture-secret'};
 try{
  globalThis.fetch=async()=>new Response('private upstream body',{status:406});
  await assert.rejects(()=>printkkGet('/api/v1/general/ping',{},env),/^Error: PRINTKK_HTTP_406$/);
  globalThis.fetch=async()=>Response.json({success:false,code:401,msg:'private upstream body'});
  await assert.rejects(()=>printkkGet('/api/v1/general/ping',{},env),/^Error: PRINTKK_API_REJECTED$/);
 }finally{globalThis.fetch=original;}
});
