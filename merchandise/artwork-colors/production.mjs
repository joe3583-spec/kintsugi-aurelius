import {deflateSync,inflateSync,crc32} from 'node:zlib';
import {assert,recolorArtwork,scopeKey} from './core.mjs';
const encoder=new TextEncoder();
export async function sha256(bytes){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');}
const concatenate=parts=>{const b=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));let at=0;for(const p of parts){b.set(p,at);at+=p.length;}return b;};
function chunk(name,data){const b=new Uint8Array(12+data.length),v=new DataView(b.buffer);v.setUint32(0,data.length);b.set(encoder.encode(name),4);b.set(data,8);v.setUint32(8+data.length,crc32(b.subarray(4,8+data.length)));return b;}
export function encodePrintPng(image,dpi){
 const {width,height,rgba}=image;assert(rgba.length===width*height*4,'INVALID_PIXELS');
 assert(Number.isInteger(dpi)&&dpi>=150&&dpi<=1200,'INVALID_PRINT_DPI');
 const header=new Uint8Array(13),view=new DataView(header.buffer);view.setUint32(0,width);view.setUint32(4,height);header[8]=8;header[9]=6;
 const raw=new Uint8Array((width*4+1)*height);for(let y=0;y<height;y++)raw.set(rgba.subarray(y*width*4,(y+1)*width*4),y*(width*4+1)+1);
 const phys=new Uint8Array(9),pv=new DataView(phys.buffer);pv.setUint32(0,Math.round(dpi/0.0254));pv.setUint32(4,Math.round(dpi/0.0254));phys[8]=1;
 return concatenate([new Uint8Array([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('sRGB',new Uint8Array([0])),chunk('pHYs',phys),chunk('IDAT',new Uint8Array(deflateSync(raw))),chunk('IEND',new Uint8Array())]);
}
export async function buildPrintArtifact({asset,colorId,product}){
 assert(product?.verified===true&&product.supplier==='PrintKK'&&product.productCode&&product.variantCode&&product.templateVersion,'SUPPLIER_TEMPLATE_UNVERIFIED');
 assert(product.printWidth===asset.width&&product.printHeight===asset.height,'PRINT_DIMENSIONS_MISMATCH');
 assert(product.fullBleedValidated===true&&product.safeAreasValidated===true,'PRINT_BLEED_OR_SAFE_AREA_UNVERIFIED');
 const rendered=recolorArtwork(asset,colorId,product.colorCapability);
 // Fully opaque printable layers prevent an unprinted black substrate from changing the chosen color.
 for(let p=3;p<rendered.rgba.length;p+=4)assert(rendered.rgba[p]===255,'OPAQUE_PRINT_ART_REQUIRED');
 const png=encodePrintPng(rendered,product.dpi),sha=await sha256(png);
 return {png,sha256:sha,pixelSha256:await sha256(rendered.rgba),sourceSha256:await sha256(asset.rgba),maskSha256:await sha256(asset.backgroundMask),protectedSha256:await sha256(asset.protectedMask),colorId,sourceId:asset.sourceId,sourceVersion:asset.version,scope:scopeKey(asset,colorId,product),width:asset.width,height:asset.height,dpi:product.dpi,supplier:product.supplier,productCode:product.productCode,variantCode:product.variantCode,templateVersion:product.templateVersion,ownerId:asset.ownerId||null,approvedArtworkId:asset.approvedArtworkId||null};
}
export function requireMatchingPreview(artifact,preview,{ownerId}={}){
 assert(preview?.customerApproved===true&&preview.supplierMockupVerified===true,'PRODUCT_PREVIEW_NOT_APPROVED');
 for(const key of ['sha256','colorId','sourceId','sourceVersion','scope','productCode','variantCode','templateVersion'])assert(preview[key]===artifact[key],'PREVIEW_PRODUCTION_MISMATCH');
 if(artifact.ownerId)assert(ownerId===artifact.ownerId&&preview.ownerId===ownerId&&preview.approvedArtworkId===artifact.approvedArtworkId,'PERSONALIZED_OWNER_MISMATCH');
 return true;
}
export function fulfillmentColorImage({artifact,preview,upload,ownerId}){
 requireMatchingPreview(artifact,preview,{ownerId});
 assert(upload?.verified===true&&upload.sha256===artifact.sha256&&upload.imageId,'SUPPLIER_IMAGE_HASH_MISMATCH');
 // Only the uploaded recolored PNG can be referenced. Never fall back to the black master image.
 return {imageId:upload.imageId,productionSha256:artifact.sha256,artworkColor:artifact.colorId,productCode:artifact.productCode,variantCode:artifact.variantCode,sourceArtworkId:artifact.approvedArtworkId||artifact.sourceId,productionEnabled:false};
}
