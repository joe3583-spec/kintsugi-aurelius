import {fileURLToPath} from 'node:url';import {test} from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {recolorProduct,COLORS} from './render.mjs';
const sharp=createRequire(import.meta.url)('sharp');
for(const collection of ['Kintsugi','Crest','Statue'])for(const type of ['notebook','desk-mat','mug','tshirt','hoodie','sweatshirt'])test(`${collection} ${type}: native product surface changes, gold and studio backdrop remain unchanged`,async()=>{
 const sku=collection.toLowerCase()+'-'+type;
 const source=collection==='Statue'?`${sku}-marble.webp`:sku==='crest-sweatshirt'?'crest-sweatshirt-base.webp':`../previews/${sku}-1254.webp`;
 const {data,info}=await sharp(fileURLToPath(new URL(source,import.meta.url))).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const asset={rgba:data,width:info.width,height:info.height,collection,type};assert.ok(info.width>=1254);assert.deepEqual(recolorProduct(asset,'black'),new Uint8ClampedArray(data));
 for(const color of Object.keys(COLORS).filter(x=>x!=='black')){const out=recolorProduct(asset,color);let changed=0;
 for(let p=0;p<data.length;p+=4){const same=out[p]===data[p]&&out[p+1]===data[p+1]&&out[p+2]===data[p+2];if(!same)changed++;if(data[p]-data[p+2]>9)assert.ok(same,'warm backdrop/gold pixel changed');assert.equal(out[p+3],data[p+3]);}
 assert.ok(changed>20000,'product must visibly change, not a page box');assert.deepEqual([...out.slice(0,4)],[...data.slice(0,4)]);}
});
