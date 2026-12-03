// Legacy garment-color preferences are intentionally retired.
// Artwork background colors require reviewed layers and supplier-verified print files.
// Black/gold remains the exact approved master; do not simulate recoloring a product photograph.
for(const select of document.querySelectorAll('[data-artwork-background]')){
 select.value='black';select.disabled=true;
 const card=select.closest('[data-sku]'),note=card.querySelector('[data-color-note]');
 if(note)note.textContent='Black & Gold is shown. Printed artwork background colors are being verified; color previews and matching print files are not available yet.';
}
