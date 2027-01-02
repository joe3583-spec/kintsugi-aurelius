import {COLORS} from './product-colors/render.mjs?colors-4';
import {renderConcept} from './concept-previews.mjs?hardcover-20270102';

for(const card of document.querySelectorAll('[data-sku]:not([data-static-preview])')){
 const select=card.querySelector('[data-artwork-background]'),sku=card.dataset.sku,collection=card.dataset.collection,type=sku.slice(collection.length+1);
 // Accessories retain background previews. All Crest cards use the same exact artwork as their detail page.
 if(!select&&collection!=='Crest')continue;
 const visual=card.querySelector('.visual'),title=card.querySelector('h3').textContent;
 let current=null,requested=0;
 const note=card.querySelector('[data-color-note]');
 if(select){
  select.replaceChildren(...Object.entries(COLORS).filter(([id])=>['black','blue','burgundy','purple','ivory','yellow','pink','red'].includes(id)).map(([id,color])=>new Option(color.name,id)));
  select.disabled=false;select.value='black';
 }
 if(note)note.setAttribute('aria-live','polite');
 const enlarge=document.createElement('button');enlarge.type='button';enlarge.className='concept-toggle';enlarge.textContent='Enlarge product preview';enlarge.disabled=true;
 visual.after(enlarge);
 enlarge.addEventListener('click',()=>{
  if(!current)return;
  const dialog=document.createElement('dialog');dialog.className='product-preview-dialog';
  const close=document.createElement('button');close.type='button';close.textContent='Close preview';
  const full=new Image();full.alt=current.getAttribute('aria-label')||current.alt;full.src=current instanceof HTMLCanvasElement?current.toDataURL('image/png'):current.src;
  dialog.append(close,full);document.body.append(dialog);close.addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>{dialog.remove();enlarge.focus();});dialog.showModal();
 });
 async function render(){
  const version=++requested,id=select?.value||'black',color=COLORS[id];
  card.dataset.previewStatus='rendering';card.dataset.artworkColor=id;enlarge.disabled=true;
  if(note)note.textContent=id==='black'?'Signature black with gold details.':`${color.name} selected. Updating product preview…`;
  try{
   const image=await renderConcept(sku,id,{assetPrefix:'merchandise/'});
   if(version!==requested)return;
   image.setAttribute('role','img');image.setAttribute('aria-label',`${title} in ${color.name}`);
   if(image instanceof HTMLImageElement)image.alt=`${title} in ${color.name}`;else image.className='product-color-preview';
   visual.replaceChildren(image);current=image;enlarge.disabled=false;card.dataset.previewStatus='ready';
   if(note&&id!=='black')note.textContent=type==='mug'?`${color.name} printed mug body concept. Handle and interior remain black.`:`${color.name} printed background concept.`;
  }catch{
   if(version!==requested)return;
   card.dataset.previewStatus='error';enlarge.disabled=!current;
   if(note)note.textContent='Selected-color preview unavailable. Please try again.';
  }
 }
 if(select)select.addEventListener('change',render);
 render();
}
