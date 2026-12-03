// Shared by the browser preview and server print exporter. Never apply a whole-image hue filter.
export const SIGNATURE_COLOR='black';
export const PALETTE=Object.freeze({black:{name:'Black & Gold',rgb:[9,7,6]},navy:{name:'Navy & Gold',rgb:[21,43,69]},burgundy:{name:'Burgundy & Gold',rgb:[92,25,43]},forest:{name:'Forest Green & Gold',rgb:[24,65,47]},white:{name:'White & Gold',rgb:[244,240,231]}});
const fail=code=>{throw Object.assign(Error(code),{code});};
export function assert(ok,code){if(!ok)fail(code);}
export function colorValue(id,capability){
 assert(typeof id==='string'&&Object.hasOwn(PALETTE,id),'UNKNOWN_ARTWORK_COLOR');
 assert(capability?.verified===true&&capability?.fullColorPrint===true,'PRINT_COLOR_CAPABILITY_UNVERIFIED');
 assert(capability.supportedArtworkColors?.includes(id),'ARTWORK_COLOR_NOT_SUPPORTED');
 return PALETTE[id];
}
export function requiredProtectedElements(collection){
 const names=['gold-fractures','gold-lettering'];
 if(collection==='Crest')names.push('official-crest');
 else if(collection==='Statue')names.push('official-statue');
 else if(collection==='Personalized')names.push('personalized-statue','engraved-name');
 else assert(collection==='Kintsugi','UNKNOWN_COLLECTION');
 return names;
}
export function validateLayers(asset){
 const {width,height,rgba,backgroundMask,protectedMask}=asset||{};
 assert(Number.isInteger(width)&&width>0&&Number.isInteger(height)&&height>0&&width*height<=24000000,'INVALID_ARTWORK_DIMENSIONS');
 assert(rgba instanceof Uint8Array||rgba instanceof Uint8ClampedArray,'RGBA_REQUIRED');
 assert(rgba.length===width*height*4&&backgroundMask instanceof Uint8Array&&backgroundMask.length===width*height&&protectedMask instanceof Uint8Array&&protectedMask.length===width*height,'INVALID_LAYER_DIMENSIONS');
 assert(asset.kind==='flat-production-artwork','PRODUCT_PHOTO_NOT_PRINT_ARTWORK');
 assert(asset.maskReviewed===true&&asset.foregroundReviewed===true,'ARTWORK_LAYERS_NOT_APPROVED');
 assert(requiredProtectedElements(asset.collection).every(x=>asset.protectedElements?.includes(x)),'PROTECTED_ELEMENT_MISSING');
 for(let i=0;i<backgroundMask.length;i++)assert(!(backgroundMask[i]&&protectedMask[i]),'BACKGROUND_MASK_TOUCHES_PROTECTED_ART');
 assert(backgroundMask.some(x=>x>0),'EMPTY_BACKGROUND_MASK');
 assert(typeof asset.sourceId==='string'&&asset.sourceId.length>0&&typeof asset.version==='string'&&asset.version.length>0,'SOURCE_VERSION_REQUIRED');
 if(asset.collection==='Personalized')assert(asset.ownerId&&asset.approvedArtworkId&&typeof asset.engravedName==='string'&&asset.engravedName.length>0,'PERSONALIZED_ARTWORK_APPROVAL_REQUIRED');
 return asset;
}
export function recolorArtwork(asset,colorId,capability){
 validateLayers(asset);const color=colorValue(colorId,capability),output=new Uint8Array(asset.rgba);
 // Black is an exact identity operation, preserving the approved signature artwork byte for byte.
 if(colorId!==SIGNATURE_COLOR)for(let p=0;p<asset.backgroundMask.length;p++){
  const alpha=asset.backgroundMask[p]/255;if(!alpha)continue;
  const at=p*4;
  for(let c=0;c<3;c++)output[at+c]=Math.round(asset.rgba[at+c]*(1-alpha)+color.rgb[c]*alpha);
 }
 return {width:asset.width,height:asset.height,rgba:output,colorId,sourceId:asset.sourceId,version:asset.version,collection:asset.collection,approvedArtworkId:asset.approvedArtworkId||null};
}
export function scopeKey(asset,colorId,product){return [asset.sourceId,asset.version,asset.approvedArtworkId||'',colorId,product.supplier,product.productCode,product.variantCode,product.templateVersion].join('|');}
