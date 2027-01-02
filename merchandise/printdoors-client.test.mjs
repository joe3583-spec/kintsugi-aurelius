import test from 'node:test';
import assert from 'node:assert/strict';
import {printdoorsClient,printdoorsReadiness,printdoorsConfigured} from './printdoors-client.mjs';
const env={PRINTDOORS_APP_KEY:'test-key',PRINTDOORS_APP_SECRET:'test-secret'};
const now=()=>1000000;
const ok=data=>Response.json({data,status:'success',status_code:200});
const fixture={current_page:1,total:1,data:[{id:7,code:'TEST',en_name:'Test base product',purchase_price:'5.00',produce_country:'US',views:[{id:1,en_name:'Front'}],colors:[{id:3,en_name:'Black',tone:'#000000'}],sizes:[{id:2,en_name:'M'}],private:'never returned'}]};
test('both issued credentials required; no requests when absent',async()=>{
  assert.equal(printdoorsConfigured({PRINTDOORS_APP_KEY:'key'}),false);
  assert.deepEqual(await printdoorsReadiness({},{factory:()=>{throw Error('unexpected')}}),{supplier:'PrintDoors',credentialsConfigured:false,authenticated:false,productionEnabled:false,error:'PRINTDOORS_CREDENTIALS_MISSING'});
  assert.throws(()=>printdoorsClient({}),/CREDENTIALS_MISSING/);
});
test('only official token and catalog endpoints, request-local token, no secret output',async()=>{
  const calls=[];
  const client=printdoorsClient(env,{now,fetcher:async(url,opt)=>{calls.push([url,opt]);return url.endsWith('accessToken')?ok({token:'fixture-token',access_token_expire:2000}):ok(fixture)}});
  const result=await client.catalog({page:1,perPage:1,keyword:'shirt & hat',country:'US'});
  assert.equal(result.products[0].id,7);
  assert.equal(result.products[0].private,undefined);
  assert.equal(result.products[0].colors[0].name,'Black');
  assert.equal(JSON.stringify(result).includes('fixture-token'),false);
  assert.equal(calls[0][0],'https://openapi.printdoors.com/open/v1/accessToken');
  assert.deepEqual(JSON.parse(calls[0][1].body),{app_key:'test-key',app_secret:'test-secret'});
  assert.equal(calls[0][1].redirect,'error');
  assert.equal(calls[1][0],'https://openapi.printdoors.com/open/v1/basicProduct?page=1&per_page=1&keyword=shirt+%26+hat&produce_country=US');
  assert.equal(calls[1][1].headers.Authorization,'Bearer fixture-token');
  assert.equal(calls[1][1].method,'GET');
  await client.catalog({perPage:1});assert.equal(calls.length,3);
  assert.deepEqual(Object.keys(client),['catalog']);
});
test('readiness confirms token and authenticated catalog, never production readiness',async()=>{
  const result=await printdoorsReadiness(env,{factory:()=>({catalog:async()=>({total:175})})});
  assert.deepEqual(result,{supplier:'PrintDoors',credentialsConfigured:true,authenticated:true,productionEnabled:false,catalogReachable:true,catalogTotal:175});
});
test('rejects expired token without requesting catalog',async()=>{
  let n=0;
  const client=printdoorsClient(env,{now,fetcher:async()=>{n++;return ok({token:'fixture-token',access_token_expire:999})}});
  await assert.rejects(client.catalog(),/TOKEN_INVALID/);assert.equal(n,1);
});
test('provider rejection and network error do not expose secrets or echo response',async()=>{
  const factory=()=>printdoorsClient(env,{now,fetcher:async()=>Response.json({status:'fail',status_code:400,msg:'test-secret'})});
  const result=await printdoorsReadiness(env,{factory});assert.equal(result.error,'PRINTDOORS_API_REJECTED');assert.equal(result.authenticated,false);assert.equal(JSON.stringify(result).includes('test-secret'),false);
  await assert.rejects(printdoorsClient(env,{fetcher:async()=>{throw Error('test-secret')}}).catalog(),/PRINTDOORS_NETWORK_ERROR/);
});
test('rejects unsupported filters and invalid supplier responses',async()=>{
  const client=printdoorsClient(env,{now,fetcher:async(url)=>url.endsWith('accessToken')?ok({token:'fixture-token',access_token_expire:2000}):ok({data:[],current_page:9,total:0})});
  await assert.rejects(client.catalog({page:0}),/INVALID_PAGINATION/);
  await assert.rejects(client.catalog({country:'https://other.example'}),/INVALID_FILTER/);
  await assert.rejects(client.catalog({perPage:1}),/CATALOG_INVALID/);
});
