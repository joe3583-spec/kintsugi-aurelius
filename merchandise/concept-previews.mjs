import {COLORS,recolorProduct} from './product-colors/render.mjs?supplier-colors-20270102';

const TYPES=['notebook','desk-mat','mug','tshirt','sweatshirt','hoodie'];
const COLLECTIONS=['kintsugi','crest','statue'];
// Place the original repository crest artwork, never an AI approximation.
const CREST_PLACEMENT={
  notebook:{x:.25,y:.115,w:.51},
  'desk-mat':{x:.305,y:.28,w:.40,foreshorten:.77,rotation:-.09},
  mug:{x:.195,y:.22,w:.48},
  tshirt:{x:.265,y:.15,w:.47},
  sweatshirt:{x:.275,y:.17,w:.45},
  hoodie:{x:.30,y:.23,w:.40}
};

export function conceptSource(sku){
  if(sku==='ink-sleeve-hoodie'||sku==='ink-sleeve-crewneck')return {collection:'All-Over Ink',type:sku==='ink-sleeve-hoodie'?'hoodie':'sweatshirt',path:`previews/${sku}.webp`,overlay:null,placement:null};
  const [collection,...parts]=String(sku).split('-'),type=parts.join('-');
  if(!COLLECTIONS.includes(collection)||!TYPES.includes(type))throw Error('Unknown product concept');
  const overlay=collection==='crest';
  return {
    collection:collection[0].toUpperCase()+collection.slice(1),type,
    path:type==='notebook'?(collection==='statue'?'previews/statue-hardcover-1254.webp':'previews/kintsugi-hardcover-1254.webp'):overlay?(type==='sweatshirt'?'product-colors/crest-sweatshirt-base.webp':`previews/kintsugi-${type}-1254.webp`):collection==='statue'?`product-colors/${sku}-marble.webp`:`previews/${sku}-1254.webp`,
    overlay:overlay?'artwork-previews/crest-layer.webp':null,placement:overlay?CREST_PLACEMENT[type]:null
  };
}
const loadImage=async(path)=>{
  const image=new Image();
  image.decoding='async';image.src=path;
  await image.decode();
  return image;
};
export async function renderConcept(sku,color,{assetPrefix=''}={}){
  const ref=conceptSource(sku),colorId=color.toLowerCase().replace(/\s/g,'');
  if(!COLORS[colorId])throw Error('Unknown preview color');
  const image=await loadImage(assetPrefix+ref.path);
  if(colorId==='black'&&!ref.overlay)return image;
  const canvas=document.createElement('canvas');
  canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
  const context=canvas.getContext('2d',{willReadFrequently:true});
  context.drawImage(image,0,0);
  let protectedMask;
  if(ref.overlay){
    const overlay=await loadImage(assetPrefix+ref.overlay),layer=document.createElement('canvas');
    layer.width=canvas.width;layer.height=canvas.height;
    const lc=layer.getContext('2d'),w=canvas.width*ref.placement.w,h=w*overlay.naturalHeight/overlay.naturalWidth*(ref.placement.foreshorten||1);
    lc.save();lc.translate(canvas.width*ref.placement.x+w/2,canvas.height*ref.placement.y+h/2);
    lc.rotate(ref.placement.rotation||0);lc.drawImage(overlay,-w/2,-h/2,w,h);lc.restore();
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
