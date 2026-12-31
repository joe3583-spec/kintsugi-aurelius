import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {serialize,canonicalParams,parseLossless,printkkClient} from './printkk-client.mjs';
const env={PRINTKK_API_KEY:'fixture-key',PRINTKK_SECRET_KEY:'fixture-secret'};
const clock=()=>1798750000000;
const success=data=>Response.json({success:true,code:0,data});
const reference='ka-merch:order-reference-0123456789';
const order={orderProducts:[{designSpecificationCode:'DESIGN-1',quantity:2}],shippingAddress:{fullName:'Example',addressLine1:'Example',city:'Example',region:'MD',zipCode:'00000',countryCode:'US'},shippingType:['economy','standard','express'],remark:reference,isAutoApplyCoupons:0};
test('canonical nested serialization',()=>{
  assert.equal(serialize({city:'Los Angeles',zipCode:'90001',options:['standard','express']}),'{city=Los Angeles, zipCode=90001, options=[standard, express]}');
  assert.equal(canonicalParams({signature:'not included',file:'omit',a:'',z:1,b:['economy','standard','express']}),'b=[economy, standard, express]&z=1');
});
test('unsafe JSON integers stay exact; quoted text and prices unchanged',()=>{
  const raw='{"id":1892120731133849602,"numericString":"12345678901234567890","description":"text 1892120731133849602","negative":-9007199254740993,"price":17.99,"safe":3}';
  const x=parseLossless(raw);assert.equal(x.id,'1892120731133849602');assert.equal(x.negative,'-9007199254740993');assert.equal(x.description,'text 1892120731133849602');assert.equal(x.numericString,'12345678901234567890');assert.equal(x.price,17.99);assert.equal(x.safe,3);
});
test('signed read: exact IDs and secret never in URL',async()=>{
  const client=printkkClient(env,{clock,fetcher:async(url,init)=>{
    assert.equal(init.headers['api-key'],'fixture-key');assert.ok(!url.includes('fixture-secret'));assert.ok(!url.includes('fixture-key'));
    const u=new URL(url);assert.equal(u.pathname,'/api/v1/design/page');const sig=u.searchParams.get('signature');u.searchParams.delete('signature');
    const canonical=[...u.searchParams].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('&');
    assert.equal(sig,createHmac('sha256','fixture-secret').update('GET\n/api/v1/design/page\n'+canonical).digest('hex'));
    return new Response('{"success":true,"data":{"id":1892120731133849602}}');
  }});
  assert.equal((await client.listDesigns({size:50})).id,'1892120731133849602');
});
test('all mutation routes default closed, no outbound request',()=>{
  let calls=0;const c=printkkClient(env,{clock,fetcher:async()=>{calls++;return success({});}});
  assert.throws(()=>c.uploadArtwork(new Blob(['x']),'a.png'),/DESIGN_WRITES_DISABLED/);
  assert.throws(()=>c.createDesign({}),/DESIGN_WRITES_DISABLED/);
  assert.throws(()=>c.createPendingOrder(order),/ORDERS_DISABLED/);
  assert.throws(()=>c.cancelPendingOrder('1'),/ORDERS_DISABLED/);
  assert.throws(()=>c.payExistingOrder('1'),/WALLET_PAYMENT_DISABLED/);
  assert.equal(calls,0);
});
test('pending order POST signs nested fields and does not pay supplier',async()=>{
  const seen=[];const c=printkkClient({...env,PRINTKK_ORDER_WRITES_ENABLED:'true'},{clock,fetcher:async(url,init)=>{
    seen.push(url);assert.equal(init.method,'POST');assert.equal(init.headers['Content-Type'],'application/json');assert.equal(new URL(url).pathname,'/api/v1/order');
    const body=JSON.parse(init.body);const sig=body.signature;delete body.signature;
    const expected=createHmac('sha256','fixture-secret').update('POST\n/api/v1/order\n'+canonicalParams(body)).digest('hex');assert.equal(sig,expected);
    assert.deepEqual(body.orderProducts,order.orderProducts);assert.equal(body.remark,reference);
    return new Response('{"success":true,"data":{"orderId":1892120731133849602}}');
  }});
  assert.equal((await c.createPendingOrder(order)).orderId,'1892120731133849602');
  assert.throws(()=>c.payExistingOrder('1892120731133849602'),/WALLET_PAYMENT_DISABLED/);assert.equal(seen.length,1);
});
test('invalid pending orders fail before contacting supplier',()=>{
  const c=printkkClient({...env,PRINTKK_ORDER_WRITES_ENABLED:'true'},{clock,fetcher:()=>{throw Error('unexpected fetch');}});
  assert.throws(()=>c.createPendingOrder({...order,orderProducts:[{designSpecificationCode:null,quantity:1}]}),/UNVERIFIED_ORDER_ITEMS/);
  assert.throws(()=>c.createPendingOrder({...order,remark:'foo'}),/ORDER_REFERENCE_REQUIRED/);
  assert.throws(()=>c.createPendingOrder({...order,shippingType:['standard']}),/INVALID_SHIPPING/);
  assert.throws(()=>c.getOrder(1892120731133849602),/INVALID_ID/);
});
test('design and artwork writes are independently gated and signed',async()=>{
  const seen=[];const c=printkkClient({...env,PRINTKK_DESIGN_WRITES_ENABLED:'true'},{clock,fetcher:async(url,init)=>{
    const path=new URL(url).pathname;seen.push(path);
    if(path==='/api/v1/image'){
      assert.ok(init.body instanceof FormData);assert.equal(init.body.get('fileName'),'master.png');
      const data=Object.fromEntries(init.body);const sig=data.signature;delete data.signature;delete data.file;
      assert.equal(sig,createHmac('sha256','fixture-secret').update('POST\n/api/v1/image\n'+canonicalParams(data)).digest('hex'));
      assert.equal(init.body.get('file').size,3);
    }else{
      const body=JSON.parse(init.body);assert.equal(body.productPrintAreas[0].imageId,'12345678901234567890');
    }return success({ok:true});
  }});
  await c.uploadArtwork(new Blob(['png'],{type:'image/png'}),'master.png','12345678901234567890');
  await c.createDesign({productCode:'CJVMJK',isWhole:1,productPrintAreas:[{imageId:'12345678901234567890',printAreaCode:'123',imageFillingMode:'contain'}]});
  assert.deepEqual(seen,['/api/v1/image','/api/v1/design']);
});
test('ambiguous create failure is not automatically retried',async()=>{
  let calls=0;const c=printkkClient({...env,PRINTKK_ORDER_WRITES_ENABLED:'true'},{clock,fetcher:async()=>{calls++;throw Error('timeout');}});
  await assert.rejects(c.createPendingOrder(order),/TRANSPORT_OUTCOME_UNKNOWN/);assert.equal(calls,1);
});
test('wallet payment requires both gates; exact existing order ID',async()=>{
  const c=printkkClient({...env,PRINTKK_ORDER_WRITES_ENABLED:'true',PRINTKK_WALLET_PAYMENT_ENABLED:'true'},{clock,fetcher:async(url,init)=>{
    assert.equal(new URL(url).pathname,'/api/v1/pay/wallet');assert.equal(JSON.parse(init.body).orderId,'1892120731133849602');return success({success:true});
  }});
  assert.deepEqual(await c.payExistingOrder('1892120731133849602'),{success:true});
});
