import test from 'node:test';
import assert from 'node:assert/strict';
import {expectedSkus,makeRegistry,buildVerifiedOrderLines} from './printkk-production-registry.mjs';
const selection={sku:'crest-tshirt',finish:'dtf',color:'Black',size:'M',quantity:1};
const row={...selection,productCode:'CJVMJK',designCode:'design1',designSpecificationCode:'spec1',designSpecificationName:'Black / M',
  variantId:'1892120731133849602',retailCents:1799,productionCostCents:990,artworkSha256:'a'.repeat(64),supplierPreviewSha256:'b'.repeat(64),
  templateRevision:'fixture-template',approvalReference:'fixture-review',artworkApproved:true,placementVerified:true,retailApproved:true,supplierSpecificationVerified:true};
test('all 18 SKUs, including accessories, fail closed with no approved variant mappings',()=>{
  const r=makeRegistry([]);assert.equal(expectedSkus.length,18);assert.equal(r.readiness().missingSkus.length,18);assert.throws(()=>r.get(selection),/MAPPING_MISSING/);
});
test('exact artwork, collection, finish, size and color, not just base product, must match',()=>{
  const r=makeRegistry([row]);assert.equal(r.get(selection).designSpecificationCode,'spec1');
  for(const changed of [{sku:'statue-tshirt'},{color:'White'},{size:'L'},{finish:'dtg'}])assert.throws(()=>r.get({...selection,...changed}),/MAPPING_MISSING/);
});
test('reject incomplete, unapproved, underpriced and mismatched mappings',()=>{
  for(const changed of [{designSpecificationCode:null},{artworkApproved:false},{placementVerified:false},{retailApproved:false},{supplierSpecificationVerified:false},{productCode:'MGXHAJ'},{artworkSha256:'x'},{retailCents:981},{variantId:1892120731133849602}])
    assert.throws(()=>makeRegistry([{...row,...changed}]),/UNVERIFIED_PRODUCTION_MAPPING/);
});
test('no specification codes can be reassigned or duplicated across variants',()=>{
  assert.throws(()=>makeRegistry([row,row]),/DUPLICATE_PRODUCTION_MAPPING/);
  assert.throws(()=>makeRegistry([row,{...row,sku:'statue-tshirt'}]),/REUSED_PRODUCTION_SPECIFICATION/);
});
test('cart ignores customer prices and codes, uses registry only and never submits',()=>{
  const result=buildVerifiedOrderLines(makeRegistry([row]),[{...selection,quantity:2,retailCents:1,designSpecificationCode:'wrong'},{...selection,quantity:1}]);
  assert.equal(result.subtotalCents,5397);assert.deepEqual(result.orderProducts,[{designSpecificationCode:'spec1',quantity:3}]);assert.equal(result.productionSubmitted,false);
  assert.equal(result.shippingCents,null);assert.equal(result.taxCents,null);
  assert.throws(()=>buildVerifiedOrderLines(makeRegistry([row]),[{...selection,quantity:99},{...selection,quantity:1}]),/INVALID_QUANTITY/);
});
