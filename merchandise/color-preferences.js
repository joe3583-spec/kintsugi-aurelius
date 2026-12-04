import {COLORS,recolorProduct} from './product-colors/render.mjs';
const marbleTypes=new Set(['notebook','desk-mat','mug','tshirt','hoodie','sweatshirt']);
for(const select of document.querySelectorAll('[data-artwork-background]')){
 const card=select.closest('[data-sku]'),collection=card.dataset.collection,sku=card.dataset.sku,type=sku.slice(collection.length+1);
 const visual=card.querySelector('.visual'),old=visual.firstElementChild;
 const source=(collection==='Statue'&&marbleTypes.has(type))?`merchandise/product-colors/${sku}-marble.webp`:`merchandise/previews/${sku}-1254.webp`;
 const overlay=sku==='crest-sweatshirt'?new Image():null;if(overlay)overlay.src='merchandise/artwork-previews/crest-layer.webp';
 const image=new Image();image.alt=`${card.querySelector('h3').textContent} in Black & Gold`;image.loading='lazy';image.decoding='async';image.width=1254;image.height=1254;image.src=overlay?'merchandise/product-colors/crest-sweatshirt-base.webp':source;visual.replaceChildren(image);
 const canvas=document.createElement('canvas');canvas.className='product-color-preview';canvas.hidden=true;canvas.setAttribute('role','img');visual.append(canvas);
 select.replaceChildren(...Object.entries(COLORS).filter(([id])=>['black','navy','burgundy','forest','ivory'].includes(id)).map(([id,color])=>new Option(color.name,id)));select.disabled=false;
 const note=card.querySelector('[data-color-note]');note.setAttribute('aria-live','polite');
 const label=document.createElement('p');label.className='artwork-caption';label.textContent='Product color preview';visual.after(label);
 let requested=0;
 async function render(){card.dataset.previewStatus='rendering';const version=++requested,id=select.value,color=COLORS[id];card.dataset.artworkColor=id;
 note.textContent=id==='black'?'Signature black with gold details.':`${color.name} selected. Updating product preview…`;
 if(id==='black'&&!overlay){canvas.hidden=true;image.hidden=false;image.alt=`${card.querySelector('h3').textContent} in ${color.name}`;card.dataset.previewStatus='ready';return;}
 try{image.loading='eager';await image.decode();if(version!==requested)return;canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(image,0,0);let protectedMask;if(overlay){await overlay.decode();if(version!==requested)return;const layer=document.createElement('canvas');layer.width=canvas.width;layer.height=canvas.height;const lc=layer.getContext('2d');const w=canvas.width*.45,h=w*overlay.naturalHeight/overlay.naturalWidth;lc.drawImage(overlay,canvas.width*.275,canvas.height*.17,w,h);const alpha=lc.getImageData(0,0,canvas.width,canvas.height).data;protectedMask=new Uint8Array(canvas.width*canvas.height);for(let i=0;i<protectedMask.length;i++)protectedMask[i]=alpha[i*4+3];context.drawImage(layer,0,0);}
 const original=context.getImageData(0,0,canvas.width,canvas.height);const rendered=recolorProduct({rgba:original.data,width:canvas.width,height:canvas.height,collection,type,protectedMask},id);context.putImageData(new ImageData(rendered,canvas.width,canvas.height),0,0);canvas.setAttribute('aria-label',`${card.querySelector('h3').textContent} in ${color.name}`);image.hidden=true;canvas.hidden=false;card.dataset.previewStatus='ready';
 note.textContent=type==='mug'?`${color.name} printed mug body. Handle and interior remain black; matching stock colors are not yet verified.`:`${color.name} on the product’s printed surface. Final supplier placement and color availability are being verified.`;
 }catch{card.dataset.previewStatus='error';canvas.hidden=true;image.hidden=false;note.textContent='Selected-color preview could not load. Black signature product shown. Please try again.';}}
 const enlarge=document.createElement('button');enlarge.type='button';enlarge.className='concept-toggle';enlarge.textContent='Enlarge product preview';label.after(enlarge);enlarge.addEventListener('click',()=>{const dialog=document.createElement('dialog');dialog.className='product-preview-dialog';const close=document.createElement('button');close.type='button';close.textContent='Close preview';const full=new Image();full.alt=canvas.hidden?image.alt:canvas.getAttribute('aria-label');full.src=canvas.hidden?image.src:canvas.toDataURL('image/png');dialog.append(close,full);document.body.append(dialog);close.addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>{dialog.remove();enlarge.focus();});dialog.showModal();});
 select.value='black';select.addEventListener('change',render);render();
}
