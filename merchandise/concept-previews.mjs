import {COLORS,recolorProduct} from './product-colors/render.mjs?display-1';

const TYPES=['notebook','desk-mat','mug','tshirt','sweatshirt','hoodie'];
const COLLECTIONS=['kintsugi','crest','statue'];

export function conceptSource(sku){
  const [collection,...parts]=String(sku).split('-'),type=parts.join('-');
  if(!COLLECTIONS.includes(collection)||!TYPES.includes(type))throw Error('Unknown product concept');
  const overlay=sku==='crest-sweatshirt';
  return {
    collection:collection[0].toUpperCase()+collection.slice(1),type,
    path:overlay?'product-colors/crest-sweatshirt-base.webp':collection==='statue'?`product-colors/${sku}-marble.webp`:`previews/${sku}-1254.webp`,
    overlay:overlay?'artwork-previews/crest-layer.webp':null
  };
}
const loadImage=async(path)=>{
  const image=new Image();
  image.decoding='async';image.src=path;
  await image.decode();
  return image;
};
export async function renderConcept(sku,color){
  const ref=conceptSource(sku),colorId=color.toLowerCase().replace(/\s/g,'');
  if(!COLORS[colorId])throw Error('Unknown preview color');
  const image=await loadImage(ref.path);
  if(colorId==='black'&&!ref.overlay)return image;
  const canvas=document.createElement('canvas');
  canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
  const context=canvas.getContext('2d',{willReadFrequently:true});
  context.drawImage(image,0,0);
  let protectedMask;
  if(ref.overlay){
    const overlay=await loadImage(ref.overlay),layer=document.createElement('canvas');
    layer.width=canvas.width;layer.height=canvas.height;
    const lc=layer.getContext('2d'),w=canvas.width*.45,h=w*overlay.naturalHeight/overlay.naturalWidth;
    lc.drawImage(overlay,canvas.width*.275,canvas.height*.17,w,h);
    const alpha=lc.getImageData(0,0,canvas.width,canvas.height).data;
    protectedMask=new Uint8Array(canvas.width*canvas.height);
    for(let i=0;i<protectedMask.length;i++)protectedMask[i]=alpha[i*4+3];
    context.drawImage(layer,0,0);
  }
  if(colorId!=='black'){
    const original=context.getImageData(0,0,canvas.width,canvas.height);
    const pixels=recolorProduct({rgba:original.data,width:canvas.width,height:canvas.height,
      collection:ref.collection,type:ref.type,protectedMask},colorId);
    context.putImageData(new ImageData(pixels,canvas.width,canvas.height),0,0);
  }
  return canvas;
}
