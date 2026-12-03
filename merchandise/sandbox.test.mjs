import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSandboxCheckout} from './sandbox.mjs';
test('missing or live keys fail before any network request',async()=>{
 for(const key of [undefined,'sk_live_fixture','rk_live_fixture'])await assert.rejects(createSandboxCheckout({STRIPE_SANDBOX_KEY:key},()=>{throw Error('network must not run');}),/SANDBOX_KEY_REQUIRED/);
});
test('sandbox checkout fixes price, enables tax and disables fulfillment',async()=>{
 const result=await createSandboxCheckout({STRIPE_SANDBOX_KEY:'rk_test_fixture'},async(url,init)=>{
  assert.equal(url,'https://api.stripe.com/v1/checkout/sessions');
  assert.equal(init.body.get('line_items[0][price_data][unit_amount]'),'599');
  assert.equal(init.body.get('automatic_tax[enabled]'),'true');
  assert.equal(init.body.get('metadata[fulfillment]'),'disabled');
  return Response.json({id:'cs_test_fixture',client_secret:'fixture',livemode:false});
 });assert.equal(result.fulfillmentEnabled,false);
});
test('unexpected live response is rejected',async()=>{
 await assert.rejects(createSandboxCheckout({STRIPE_SANDBOX_KEY:'rk_test_fixture'},async()=>Response.json({id:'cs_live_fixture',client_secret:'fixture',livemode:true})),/SANDBOX_RESPONSE_REJECTED/);
});
