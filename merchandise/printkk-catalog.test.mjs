import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectDesignPage,PRODUCT_CODES} from './printkk-catalog.mjs';
const spec=(code='DS1')=>({designSpecificationCode:code,designSpecificationName:'Black / S',designSpecificationMainImageUrl:'https://example.invalid/preview'});
const design=(code='D1')=>({designCode:code,designName:'Crest tee',designStatus:'mutable',designSpecifications:[spec()]});
const fixture={current:1,size:50,total:51,records:[design()]};
test('all nine garment and accessory supplier product codes are included',()=>assert.equal(PRODUCT_CODES.length,9));
test('returns the real supplier codes, but never declares a production mapping',async()=>{
  const client={listDesigns:async params=>{assert.deepEqual(params,{productCode:'CJVMJK',current:1,size:50});return fixture;}};
  const result=await inspectDesignPage(client,'CJVMJK');
  assert.equal(result.designs[0].specifications[0].code,'DS1');
  assert.equal(result.more,true);
  assert.equal(result.verifiedProductionMappings,0);
  assert.equal(result.productionEnabled,false);
});
test('reject unrecognized products and invalid page numbers before calling supplier',async()=>{
  const client={listDesigns:()=>{throw Error('unexpected call');}};
  await assert.rejects(inspectDesignPage(client,'unknown'),/INVALID_DESIGN_QUERY/);
  await assert.rejects(inspectDesignPage(client,'CJVMJK',0),/INVALID_DESIGN_QUERY/);
});
test('empty results are correctly reported and not treated as configured',async()=>{
  const r=await inspectDesignPage({listDesigns:async()=>({current:1,size:50,total:0,records:[]})},'WJMAB');
  assert.equal(r.totalDesigns,0); assert.deepEqual(r.designs,[]); assert.equal(r.more,false);
});
test('malformed and duplicated codes fail closed',async()=>{
  for(const records of [[{designCode:'D1'}],[{...design(),designSpecifications:[spec(),spec()]}],[design(),design()]]){
    await assert.rejects(inspectDesignPage({listDesigns:async()=>({...fixture,records})},'CJVMJK'),/PRINTKK_/);
  }
  await assert.rejects(inspectDesignPage({listDesigns:async()=>({...fixture,current:2})},'CJVMJK'),/INVALID_DESIGN_PAGE/);
});
