import {productOptions,FINISHES,colorsFor,variantsFor,resolveSelection} from './customization.mjs?apparel-price-20270101';
import {addToBag,readBag} from './bag.mjs?apparel-price-20270101';
import {renderConcept} from './concept-previews.mjs?crest-original-1';
import references from './supplier-references.mjs';
const $=id=>document.getElementById(id);
const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
const names={tshirt:'T-Shirt',hoodie:'Hoodie',sweatshirt:'Crewneck Sweatshirt'};
let config,p,current,renderVersion=0,source,renderedColor,pendingColor;
function options(select,values,preferred){select.replaceChildren(...values.map(v=>new Option(v.label||v,v.value||v)));select.value=values.some(v=>(v.value||v)===preferred)?preferred:(values[0]?.value||values[0]||'');}
function updateColors(){p=config.products.find(p=>p.finish===$('finish').value);options($('color'),colorsFor(p),$('color').value||'Black');$('color-label').textContent=p.variants[0]?.color==='Custom print background'?'Printed garment background':'Garment color';updateSizes();}
function updateSizes(){options($('size'),variantsFor(p,$('color').value).map(v=>v.size),$('size').value);update();}
async function renderPreview(color){
 const selected=p.variants[0]?.color==='Custom print background'?'printed background':'garment color';
 const title=`${config.collection} ${names[config.garment]}`;
 $('preview-note').textContent=`${color} ${selected} illustration · Collection design concept. The selected printing finish and exact artwork placement require a final supplier proof.`;
 const ref=references[p.productCode];
 const supplierLink=$('supplier-link');
 if(ref?.source){supplierLink.href=ref.source;supplierLink.hidden=false;}else{supplierLink.hidden=true;}
 // Keep the selected product design, not the supplier's generic sample print.
 // Quantity, size and finish changes do not reload identical concept artwork.
 if(pendingColor===color)return;
 const version=++renderVersion;
 if(renderedColor===color&&source){pendingColor=null;$('preview').dataset.status='ready';$('enlarge').disabled=false;return;}
 pendingColor=color;
 $('preview').dataset.status='rendering';$('enlarge').disabled=true;
 try{
  const visual=await renderConcept(config.sku,color);
  if(version!==renderVersion)return;
  visual.setAttribute('role','img');visual.setAttribute('aria-label',`${title} design concept in ${color}`);
  if(visual instanceof HTMLImageElement)visual.alt=`${title} design concept in ${color}`;
  $('preview').replaceChildren(visual);
  source=visual;renderedColor=color;pendingColor=null;
  $('preview').dataset.status='ready';$('enlarge').disabled=false;
 }catch{
  if(version!==renderVersion)return;
  pendingColor=null;$('preview').dataset.status='error';
  if(source){
   $('preview-note').textContent=`The ${color} illustration could not load. The previous collection concept is shown instead; selected garment options are unchanged.`;
   $('enlarge').disabled=false;
  }else{
   $('preview').textContent='The collection design preview is temporarily unavailable.';
   $('preview-note').textContent='Return to the collections for the original design. No supplier placeholder is used.';
  }
 }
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
 options($('finish'),config.products.map(p=>({value:p.finish,label:`${FINISHES[p.finish].name} — ${FINISHES[p.finish].method}`})),'dtg');
 $('finish').addEventListener('change',updateColors);$('color').addEventListener('change',updateSizes);$('size').addEventListener('change',update);$('quantity').addEventListener('input',update);
 $('options').addEventListener('submit',e=>{
  e.preventDefault();if(!current){$('selection-error').textContent='Choose valid garment options before saving.';return;}
  try{const saved=addToBag(current.selection);$('saved').textContent='Design saved on this device. Saving does not place an order or reserve stock.';document.querySelector('[data-bag-count]').textContent=`(${saved.reduce((n,i)=>n+i.quantity,0)})`;}
  catch(e){$('selection-error').textContent=e.message;}
 });
 for(const [id,f]of Object.entries(FINISHES)){
  if(!['dtg','sublimation'].includes(id))continue;
  const article=document.createElement('article'),h=document.createElement('h3'),desc=document.createElement('p'),status=document.createElement('p');
  h.textContent=f.name+' — '+f.method;desc.textContent=f.description;status.textContent=config.products.some(p=>p.finish===id)?'Supported for this garment; collection product mockup pending.':'Unavailable for this garment.';
  article.append(h,desc,status);$('comparison').append(article);
 }
 $('enlarge').addEventListener('click',()=>{if(!source)return;const dialog=document.createElement('dialog');dialog.className='product-preview-dialog';const close=document.createElement('button');close.type='button';close.textContent='Close preview';const full=new Image();full.src=source instanceof HTMLCanvasElement?source.toDataURL('image/png'):source.src;full.alt=source.getAttribute('aria-label')||source.alt;dialog.append(close,full);document.body.append(dialog);close.addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>{dialog.remove();$('enlarge').focus();});dialog.showModal();});
 $('product').hidden=false;$('loading').hidden=true;document.querySelector('[data-bag-count]').textContent=`(${readBag().reduce((n,i)=>n+i.quantity,0)})`;updateColors();
}catch{$('loading').textContent='This garment is not available. Return to the collections to choose a product.';}

