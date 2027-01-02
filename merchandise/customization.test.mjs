import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PRODUCTS,GARMENT_SWATCHES} from './selected-supplier-catalog.mjs';
import {productOptions,colorsFor,variantsFor,previewColorFor,resolveSelection,quoteCart,fulfillmentDryRun} from './customization.mjs';
import {COLORS,recolorProduct} from './product-colors/render.mjs';
import {addToBag,readBag,writeBag} from './bag.mjs';
const select={sku:'statue-tshirt',finish:'dtg',color:'Black',size:'S',quantity:1};
test('all collection garment selectors use selected suppliers; only DTG and sublimation concepts, sales held',()=>{
 for(const c of ['kintsugi','crest','statue'])for(const g of ['tshirt','hoodie','sweatshirt']){
 const a=productOptions(c+'-'+g);assert.equal(a.products.length,2);assert.equal(a.salesEnabled,false);assert.ok(a.products.every(p=>['PrintDoors','Dreamship'].includes(p.supplier)&&['dtg','sublimation'].includes(p.finish)));
 }
});
test('exact catalog color counts and all size combinations are available for preview',()=>{
 for(const [g,count,sizes] of [['tshirt',14,7],['hoodie',24,8],['sweatshirt',8,7]]){
 const p=productOptions('crest-'+g).products.find(x=>x.finish==='dtg');
 assert.equal(colorsFor(p).length,count);assert.equal(p.variants.length,count*sizes);
 for(const color of colorsFor(p)){assert.equal(variantsFor(p,color).length,sizes);assert.ok(COLORS[previewColorFor(p,color)]);for(const v of variantsFor(p,color)){const q=resolveSelection({sku:'crest-'+g,finish:'dtg',color,size:v.size,quantity:2});assert.equal(q.supplier,p.supplier);assert.equal(q.supplierColor,v.supplierColor);assert.equal(q.variantId,null);assert.equal(q.purchasable,false);assert.equal(q.subtotalCents,v.proposedRetailCents*2);}}
 }
});
test('all-over printed colors are distinct from the verified white blank',()=>{
 for(const g of ['tshirt','hoodie','sweatshirt']){
 const p=productOptions('kintsugi-'+g).products.find(x=>x.finish==='sublimation');assert.equal(colorsFor(p).length,9);assert.equal(p.methodVerified,false);
 for(const color of colorsFor(p)){assert.ok(COLORS[previewColorFor(p,color)]);const q=resolveSelection({...select,sku:'kintsugi-'+g,finish:'sublimation',color});assert.equal(q.supplierColor,'White');assert.ok(q.blockers.includes('PRINT_METHOD_CONFIRMATION_PENDING'));}
 }
});
test('Dreamship hoodie DTG-only method remains pending and no supplier order payload is produced',()=>{
 const p=productOptions('crest-hoodie').products.find(x=>x.finish==='dtg');assert.equal(p.methodVerified,false);
 const dry=fulfillmentDryRun([{...select,sku:'crest-hoodie',finish:'dtg',color:'Navy Blue',size:'2XL'}]);assert.equal(dry.readyForProduction,false);assert.equal(dry.productionSubmitted,false);assert.equal(dry.orderPayload,null);assert.ok(dry.blockers.includes('PRINT_METHOD_CONFIRMATION_PENDING'));
});
test('reject unlisted colors, unsupported prints and invalid quantities',()=>{
 for(const change of [{color:'Camouflage'},{color:'Navy Blue'},{size:'6XL'},{finish:'embroidery'},{finish:'dtf'},{quantity:0},{quantity:1.5},{quantity:100},{quantity:'2'}])assert.throws(()=>resolveSelection({...select,...change}));
 assert.throws(()=>resolveSelection({...select,sku:'statue-mug'}));
});
test('preserves original approved base prices and DTG tee size price without trusting client prices',()=>{
 assert.equal(resolveSelection({...select,unitPriceCents:1}).unitPriceCents,2099);
 assert.equal(resolveSelection({...select,size:'3XL',quantity:3}).subtotalCents,6897);
 assert.equal(quoteCart([select,{...select,sku:'crest-hoodie',finish:'sublimation',quantity:2}]).subtotalCents,9697);
 assert.equal(resolveSelection({...select,sku:'crest-sweatshirt',finish:'dtg'}).unitPriceCents,3599);
});
test('review bag stores new colors, merges identical choices and does not order',()=>{
 const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
 addToBag(select,storage);addToBag({...select,quantity:2},storage);addToBag({...select,color:'Royal Blue'},storage);assert.deepEqual(readBag(storage).map(i=>i.quantity),[3,1]);writeBag([],storage);assert.equal(readBag(storage).length,0);assert.throws(()=>addToBag({...select,color:'Camouflage'},storage));
});
test('each supplier swatch renders on fabric while preserving gold pixels',()=>{
 const w=100,h=100,rgba=new Uint8ClampedArray(w*h*4);
 for(let i=0;i<rgba.length;i+=4){rgba[i]=rgba[i+1]=rgba[i+2]=25;rgba[i+3]=255;}const gold=(50*w+50)*4;rgba.set([230,155,20,255],gold);
 for(const key of Object.keys(GARMENT_SWATCHES)){const out=recolorProduct({rgba,width:w,height:h,collection:'Kintsugi',type:'hoodie'},key);assert.deepEqual([...out.slice(gold,gold+4)],[230,155,20,255]);assert.notDeepEqual([...out.slice(12200,12204)],[25,25,25,255]);}
});

import {conceptSource} from './concept-previews.mjs';
test('All-Over Ink uses original approved mockups and full coverage only, with nine preview colors and verified catalog sizes',()=>{
 for(const [sku,garment,cents,sizes] of [['ink-sleeve-hoodie','hoodie',3799,7],['ink-sleeve-crewneck','sweatshirt',3599,9]]){
 const opts=productOptions(sku);assert.equal(opts.collection,'All-Over Ink');assert.equal(opts.garment,garment);assert.equal(opts.products.length,1);const p=opts.products[0];assert.equal(p.finish,'sublimation');assert.equal(p.methodVerified,false);assert.equal(colorsFor(p).length,9);assert.equal(variantsFor(p,'Burgundy').length,sizes);assert.equal(conceptSource(sku).path,'previews/'+sku+'.webp');assert.equal(conceptSource(sku).overlay,null);
 for(const color of colorsFor(p)){const q=resolveSelection({sku,finish:'sublimation',color,size:'S',quantity:1});assert.equal(q.unitPriceCents,cents);assert.equal(q.purchasable,false);assert.match(q.artworkPlacement.printArea,/KINTSUGI and AURELIUS/);assert.ok(COLORS[previewColorFor(p,color)]);assert.equal(fulfillmentDryRun([q.selection]).orderPayload,null);}
 assert.throws(()=>resolveSelection({sku,finish:'dtg',color:'Black',size:'S',quantity:1}));
 }
});
