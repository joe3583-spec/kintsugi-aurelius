import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
const url='https://example.invalid/admin/printkk/design-inventory?productCode=CJVMJK';
const env={ADMIN_TOKEN:'test-admin',PRINTKK_API_KEY:'test-key',PRINTKK_SECRET_KEY:'test-secret'};
test('read-only inventory requires valid admin authentication',async()=>{
  const request=new Request(url);
  const response=await worker.fetch(request,env);
  assert.equal(response.status,401);assert.deepEqual(await response.json(),{error:'Unauthorized'});
  const invalid=await worker.fetch(new Request(url,{headers:{Authorization:'Bearer wrong'}}),env);
  assert.equal(invalid.status,401);
});
test('authorized inventory fetches only a signed GET and exposes matching product records',async()=>{
  const oldFetch=globalThis.fetch;
  let count=0;
  globalThis.fetch=async (address,opts)=>{
    count++;
    const u=new URL(address);assert.equal(u.origin,'https://api.printkk.com');assert.equal(u.pathname,'/api/v1/design/page');assert.equal(u.searchParams.get('productCode'),'CJVMJK');assert.equal(opts.method,'GET');
    return Response.json({success:true,data:{current:1,size:50,total:1,records:[{designCode:'design1',designSpecifications:[{designSpecificationCode:'spec1',designSpecificationName:'Black / S'}]}]}});
  };
  try{
    const response=await worker.fetch(new Request(url,{headers:{Authorization:'Bearer test-admin'}}),env);
    const body=await response.json();assert.equal(response.status,200);assert.equal(body.designs[0].specifications[0].code,'spec1');assert.equal(body.salesEnabled,false);
    assert.equal(count,1);assert.ok(!JSON.stringify(body).includes('test-secret'));
  }finally{globalThis.fetch=oldFetch;}
});
test('unknown supplier products fail before requesting the API',async()=>{
  const response=await worker.fetch(new Request(url.replace('CJVMJK','wrong'),{headers:{Authorization:'Bearer test-admin'}}),env);
  assert.equal(response.status,400);
});
test('merchandise checkout still refuses payment and all 18 listings remain non-purchasable',async()=>{
  const checkout=await worker.fetch(new Request('https://example.invalid/checkout',{method:'POST'}),env);
  assert.equal(checkout.status,403);
  const catalog=await worker.fetch(new Request('https://example.invalid/catalog'),env);
  const body=await catalog.json();assert.equal(body.products.length,18);assert.equal(body.salesEnabled,false);assert.ok(body.products.every(x=>!x.purchasable));
});
