// Color preferences only. Purchases remain disabled until exact variants and previews are verified.
for(const select of document.querySelectorAll('[data-product-color]')){
 const card=select.closest('[data-sku]'),key='ka-merch-color:'+card.dataset.sku,note=card.querySelector('[data-color-note]');
 try{const saved=localStorage.getItem(key);if([...select.options].some(x=>x.value===saved))select.value=saved;}catch{}
 function update(){const selected=select.value;card.dataset.selectedColor=selected;note.textContent=card.dataset.previewKind==='artwork-only'?'Selected: '+selected+'. Crest artwork is shown; the sweatshirt preview is still being prepared. Ordering remains closed.':selected==='Black'?'Design concept shown in Black. Final product preview and availability are confirmed before ordering.':'Selected: '+selected+'. The design concept pictured is Black; a matching '+selected+' product preview is not available yet. Ordering remains closed.';try{localStorage.setItem(key,selected);}catch{}}
 select.addEventListener('change',update);update();
}
