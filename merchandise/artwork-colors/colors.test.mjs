import test from 'node:test';import assert from 'node:assert/strict';import {inflateSync} from 'node:zlib';
import {PALETTE,recolorArtwork,requiredProtectedElements} from './core.mjs';
import {buildPrintArtifact,fulfillmentColorImage,requireMatchingPreview} from './production.mjs';
import fs from 'node:fs';
const categories=['journal','notebook','desk-mat','mug','tshirt','hoodie','sweatshirt'];
function fixture(collection='Kintsugi',category='notebook'){
 const asset={sourceId:'approved-master',version:'v1',kind:'flat-production-artwork',width:2,height:2,rgba:new Uint8Array([9,7,6,255,212,175,55,255,90,65,40,255,224,202,140,255]),backgroundMask:new Uint8Array([255,0,0,0]),protectedMask:new Uint8Array([0,255,255,255]),maskReviewed:true,foregroundReviewed:true,collection,protectedElements:requiredProtectedElements(collection)};
 if(collection==='Personalized')Object.assign(asset,{ownerId:'owner-1',approvedArtworkId:'statue-1',engravedName:'Steven'});
 const product={category,verified:true,supplier:'PrintKK',productCode:category,variantCode:'variant-1',templateVersion:'t1',printWidth:2,printHeight:2,dpi:300,fullBleedValidated:true,safeAreasValidated:true,colorCapability:{verified:true,fullColorPrint:true,supportedArtworkColors:Object.keys(PALETTE)}};
 return {asset,product};
}
function pixels(png){const v=new DataView(png.buffer,png.byteOffset,png.byteLength);let at=8,parts=[];for(;at<png.length;){const n=v.getUint32(at),name=new TextDecoder().decode(png.subarray(at+4,at+8));if(name==='IDAT')parts.push(png.subarray(at+8,at+8+n));at+=12+n;}const raw=inflateSync(Buffer.concat(parts));return [...raw.subarray(1,9),...raw.subarray(10,18)];}
for(const collection of ['Kintsugi','Crest','Statue','Personalized'])for(const category of categories)test(`${collection}: ${category} colors preserve gold, lettering and protected artwork in the exported PNG`,async()=>{
 const {asset,product}=fixture(collection,category),before=new Uint8Array(asset.rgba);
 for(const colorId of Object.keys(PALETTE)){
  const image=recolorArtwork(asset,colorId,product.colorCapability);assert.deepEqual([...image.rgba.subarray(4)],[...before.subarray(4)]);assert.deepEqual([...asset.rgba],[...before]);
  if(colorId==='black')assert.deepEqual([...image.rgba],[...before]);else assert.deepEqual([...image.rgba.subarray(0,3)],PALETTE[colorId].rgb);
  const out=await buildPrintArtifact({asset,colorId,product});assert.deepEqual(pixels(out.png),[...image.rgba]);assert.equal(out.width,asset.width);assert.equal(out.height,asset.height);assert.equal(out.colorId,colorId);
 }
});
test('every requested category and future products are represented; no print approval is fabricated',()=>{const c=JSON.parse(fs.readFileSync(new URL('./compatibility.json',import.meta.url)));for(const category of [...categories,'personalized','future'])assert.ok(c.categories.some(x=>x.category===category));assert.equal(c.productionApproved,false);const f=fixture();f.product.category='future-product';assert.doesNotThrow(()=>recolorArtwork(f.asset,'navy',f.product.colorCapability));});
test('flattened product photos, unreviewed masks and overlapping protected areas are rejected',()=>{const {asset,product}=fixture('Crest');const run=a=>recolorArtwork(a,'navy',product.colorCapability);assert.throws(()=>run({...asset,kind:'product-photo'}),/PRODUCT_PHOTO/);assert.throws(()=>run({...asset,maskReviewed:false}),/NOT_APPROVED/);assert.throws(()=>run({...asset,backgroundMask:new Uint8Array([255,255,0,0])}),/PROTECTED_ART/);assert.throws(()=>run({...asset,protectedElements:['gold-fractures','gold-lettering']}),/PROTECTED_ELEMENT_MISSING/);});
test('unsupported colors and unverified print capabilities are never silently substituted',()=>{const {asset,product}=fixture();assert.throws(()=>recolorArtwork(asset,'purple',product.colorCapability),/UNKNOWN_ARTWORK_COLOR/);assert.throws(()=>recolorArtwork(asset,'navy',{...product.colorCapability,supportedArtworkColors:['black']}),/NOT_SUPPORTED/);assert.throws(()=>recolorArtwork(asset,'navy',{...product.colorCapability,verified:false}),/UNVERIFIED/);});
test('print export rejects unverified geometry, upscaling, missing bleed and transparent substrate dependence',async()=>{const {asset,product}=fixture();for(const bad of [{...product,verified:false},{...product,printWidth:3},{...product,fullBleedValidated:false},{...product,safeAreasValidated:false},{...product,dpi:72}])await assert.rejects(()=>buildPrintArtifact({asset,colorId:'navy',product:bad}));const rgba=new Uint8Array(asset.rgba);rgba[3]=0;await assert.rejects(()=>buildPrintArtifact({asset:{...asset,rgba},colorId:'navy',product}),/OPAQUE_PRINT_ART_REQUIRED/);});
test('fulfillment must reference the exact recolored PNG approved in the product preview',async()=>{
 const {asset,product}=fixture();const artifact=await buildPrintArtifact({asset,colorId:'navy',product}),black=await buildPrintArtifact({asset,colorId:'black',product});
 const preview={...artifact,customerApproved:true,supplierMockupVerified:true};delete preview.png;
 const upload={verified:true,sha256:artifact.sha256,imageId:'uploaded-navy-png'};
 assert.equal(fulfillmentColorImage({artifact,preview,upload}).imageId,'uploaded-navy-png');
 assert.throws(()=>fulfillmentColorImage({artifact,preview,upload:{...upload,sha256:black.sha256}}),/HASH_MISMATCH/);
 for(const key of ['sha256','colorId','sourceId','sourceVersion','scope','productCode','variantCode','templateVersion'])assert.throws(()=>requireMatchingPreview(artifact,{...preview,[key]:'stale'}),/MISMATCH/);
 assert.throws(()=>requireMatchingPreview(artifact,{...preview,supplierMockupVerified:false}),/NOT_APPROVED/);
});
test('personalized statue and engraved-name protection binds approval to the owner and original statue',async()=>{
 const {asset,product}=fixture('Personalized');await assert.rejects(()=>buildPrintArtifact({asset:{...asset,engravedName:''},colorId:'navy',product}),/PERSONALIZED_ARTWORK_APPROVAL_REQUIRED/);
 const artifact=await buildPrintArtifact({asset,colorId:'navy',product});const preview={...artifact,customerApproved:true,supplierMockupVerified:true};assert.throws(()=>requireMatchingPreview(artifact,preview,{ownerId:'different'}),/OWNER_MISMATCH/);assert.equal(requireMatchingPreview(artifact,preview,{ownerId:'owner-1'}),true);assert.equal(artifact.approvedArtworkId,'statue-1');
});

test('streaming exporter matches preview pixels and immutable source hashes',async()=>{
 const {streamPrintArtifact}=await import('./streaming-production.mjs');const {asset,product}=fixture('Personalized');const expected=await buildPrintArtifact({asset,colorId:'navy',product});const rows={async readRow(y){return {rgba:asset.rgba.subarray(y*8,y*8+8),backgroundMask:asset.backgroundMask.subarray(y*2,y*2+2),protectedMask:asset.protectedMask.subarray(y*2,y*2+2)};}};
 const job=streamPrintArtifact({asset,rowSource:rows,colorId:'navy',product});const png=new Uint8Array(await new Response(job.stream).arrayBuffer());const result=await job.metadata;assert.deepEqual(pixels(png),pixels(expected.png));for(const key of ['pixelSha256','sourceSha256','maskSha256','protectedSha256','scope'])assert.equal(result[key],expected[key]);assert.equal(result.approvedArtworkId,'statue-1');
});
test('native-resolution desk-mat export is processed one row at a time without upscaling',async()=>{
 const {streamPrintArtifact}=await import('./streaming-production.mjs');const f=fixture();const width=5310,height=2355;const asset={...f.asset,width,height};delete asset.rgba;delete asset.backgroundMask;delete asset.protectedMask;const product={...f.product,category:'desk-mat',printWidth:width,printHeight:height,dpi:150};let rows=0;
 const job=streamPrintArtifact({asset,colorId:'forest',product,rowSource:{async readRow(y){assert.equal(y,rows++);const rgba=new Uint8Array(width*4);for(let i=3;i<rgba.length;i+=4)rgba[i]=255;return {rgba,backgroundMask:new Uint8Array(width).fill(255),protectedMask:new Uint8Array(width)};}}});
 let bytes=0;const reader=job.stream.getReader();for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.length;}const result=await job.metadata;assert.equal(rows,height);assert.equal(result.width,5310);assert.equal(result.height,2355);assert.ok(bytes>1000);assert.equal(result.colorId,'forest');
});
