import {productOptions,FINISHES,colorsFor,variantsFor,resolveSelection} from './customization.mjs?shopping-3';
import {addToBag,readBag} from './bag.mjs?shopping-3';
import references from './supplier-references.mjs';
const $=id=>document.getElementById(id);
const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
const names={tshirt:'T-Shirt',hoodie:'Hoodie',sweatshirt:'Crewneck Sweatshirt'};
const swatches={Black:'#171717',White:'#ffffff',Blue:'#245ea9',Burgundy:'#632638',Purple:'#754a9d',Ivory:'#e9dfcb',Yellow:'#f0cf43',Pink:'#e9a0b7',Red:'#bb3434'};
let config,p,current,renderVersion=0,source;
function options(select,values,preferred){select.replaceChildren(...values.map(v=>new Option(v.label||v,v.value||v)));select.value=values.some(v=>(v.value||v)===preferred)?preferred:(values[0]?.value||values[0]||'');}
function updateColors(){p=config.products.find(p=>p.finish===$('finish').value);options($('color'),colorsFor(p),$('color').value||'Black');$('color-label').textContent=p.variants[0]?.color==='Custom print background'?'Printed garment background':'Garment color';updateSizes();}
function updateSizes(){options($('size'),variantsFor(p,$('color').value).map(v=>v.size),$('size').value);update();}
async function renderPreview(color){
 const version=++renderVersion,ref=references[p.productCode],custom=p.variants[0].color==='Custom print background';
 const imageKey=custom?'DEFAULT':p.productCode==='40N8V1'?{Black:'black0',White:'white0'}[color]:color;
 const url=ref?.images[imageKey];
 $('preview').dataset.status='rendering';$('preview').replaceChildren();$('enlarge').disabled=true;
 const image=new Image();image.alt=`PrintKK ${p.name}${custom?' sample garment':' in '+color} — supplier sample print, not the ${config.collection} design`;
 const artworkCard=document.createElement('div');artworkCard.className='collection-artwork';artworkCard.style.backgroundColor=swatches[color];
 const artwork=new Image();artwork.src=`artwork-previews/${config.collection.toLowerCase()}-layer.webp`;artwork.alt=`Approved ${config.collection} artwork — placement on the garment is not yet verified`;
 artworkCard.append(artwork);
 const caption=document.createElement('p');caption.className='caption';caption.textContent=custom?`${color} printed-background concept. Final garment color and panel coverage require a supplier proof.`:`Approved artwork for a bounded ${FINISHES[p.finish].method} print. Position and scale require a supplier proof.`;
 $('preview').append(image);$('artwork-reference').replaceChildren(artworkCard,caption);
 $('preview-note').textContent=`Supplier garment reference · ${p.printArea}. The supplier's sample print is not our collection design. Our product mockup is pending.`;
 if(!url){image.remove();$('preview').dataset.status='error';$('preview-note').textContent='A matching supplier garment reference is not available. The collection artwork is shown separately; the product mockup is pending.';return;}
 image.src=url;
 try{await Promise.all([image.decode(),artwork.decode()]);if(version!==renderVersion)return;source=image;$('preview').dataset.status='ready';$('enlarge').disabled=false;}
 catch{if(version!==renderVersion)return;image.remove();$('preview').dataset.status='error';$('preview-note').textContent='Supplier garment reference could not load. The product mockup remains pending.';}
}
function update(){
 $('saved').textContent='';
 try{
  current=resolveSelection({sku:config.sku,finish:$('finish').value,color:$('color').value,size:$('size').value,quantity:Number($('quantity').value)});
  $('selection-error').textContent='';$('price').textContent=money(current.subtotalCents);
  const small=document.createElement('small');small.textContent=`${money(current.unitPriceCents)} each · USD · proposed price`;$('price').append(small);
  $('finish-description').textContent=FINISHES[p.finish].description;$('fabric').textContent=current.fabric+(current.fabricWeightGsm?` · ${current.fabricWeightGsm} gsm`:'');
  const days=current.production90Days;$('production').textContent=`Usually ${days} production ${days===1?'day':'days'}, according to the supplier. Shipping time is additional; estimates may vary.`;
  $('shipping').textContent='Shown for your delivery address before payment when purchasing opens.';
  renderPreview(current.selection.color);
 }catch{current=null;$('selection-error').textContent='Choose a supported size, color and whole quantity from 1 to 99.';}
}
try{
 config=productOptions(new URL(location.href).searchParams.get('sku'));
 $('collection').textContent=`The ${config.collection} Collection`;$('title').textContent=`${config.collection} ${names[config.garment]}`;document.title=$('title').textContent+' | Kintsugi Aurelius';
 const artReference=document.createElement('div');artReference.id='artwork-reference';$('preview-note').after(artReference);
 options($('finish'),config.products.map(p=>({value:p.finish,label:`${FINISHES[p.finish].name} — ${FINISHES[p.finish].method}`})),'dtf');
 $('finish').addEventListener('change',updateColors);$('color').addEventListener('change',updateSizes);$('size').addEventListener('change',update);$('quantity').addEventListener('input',update);
 $('options').addEventListener('submit',e=>{
  e.preventDefault();if(!current){$('selection-error').textContent='Choose valid garment options before saving.';return;}
  try{const saved=addToBag(current.selection);$('saved').textContent='Design saved on this device. Saving does not place an order or reserve stock.';document.querySelector('[data-bag-count]').textContent=`(${saved.reduce((n,i)=>n+i.quantity,0)})`;}
  catch(e){$('selection-error').textContent=e.message;}
 });
 for(const [id,f]of Object.entries(FINISHES)){
  if(id==='embroidery')continue;
  const article=document.createElement('article'),h=document.createElement('h3'),desc=document.createElement('p'),status=document.createElement('p');
  h.textContent=f.name+' — '+f.method;desc.textContent=f.description;status.textContent=config.products.some(p=>p.finish===id)?'Supported for this garment; collection product mockup pending.':'Unavailable for this garment.';
  article.append(h,desc,status);$('comparison').append(article);
 }
 $('enlarge').addEventListener('click',()=>{if(!source)return;const dialog=document.createElement('dialog');dialog.className='product-preview-dialog';const close=document.createElement('button');close.textContent='Close reference';const full=new Image();full.src=source.src;full.alt=source.alt;dialog.append(close,full);document.body.append(dialog);close.addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>{dialog.remove();$('enlarge').focus();});dialog.showModal();});
 $('product').hidden=false;$('loading').hidden=true;document.querySelector('[data-bag-count]').textContent=`(${readBag().reduce((n,i)=>n+i.quantity,0)})`;updateColors();
}catch{$('loading').textContent='This garment is not available. Return to the collections to choose a product.';}
