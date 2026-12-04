// Artwork previews use separate foreground layers; never tint a product photograph.
const COLORS={black:{name:'Black & Gold',hex:'#090706'},navy:{name:'Navy & Gold',hex:'#152b45'},burgundy:{name:'Burgundy & Gold',hex:'#5c192b'},forest:{name:'Forest Green & Gold',hex:'#18412f'},ivory:{name:'Ivory & Gold',hex:'#f4f0e7'}};
for(const select of document.querySelectorAll('[data-artwork-background]')){
 const card=select.closest('[data-sku]'),collection=card.dataset.collection.toLowerCase(),sku=card.dataset.sku;
 select.replaceChildren(...Object.entries(COLORS).map(([value,color])=>new Option(color.name,value)));
 select.disabled=false;
 let choice='black';try{const saved=localStorage.getItem(`ka-artwork-${sku}`);if(Object.hasOwn(COLORS,saved))choice=saved;}catch{}
 select.value=choice;
 const visual=card.querySelector('.visual');
 const original=visual.firstElementChild;original.hidden=true;
 const stage=document.createElement('div');stage.className='artwork-stage';
 const art=document.createElement('img');art.src=`merchandise/artwork-previews/${collection}-layer.webp`;art.alt=`${collection} artwork preview`;art.loading='lazy';stage.append(art);visual.append(stage);
 const note=card.querySelector('[data-color-note]');note.setAttribute('aria-live','polite');
 const caption=document.createElement('p');caption.className='artwork-caption';caption.textContent='Artwork preview · Product placement pending';visual.after(caption);
 const toggle=document.createElement('button');toggle.type='button';toggle.className='concept-toggle';toggle.textContent='View original product concept';toggle.setAttribute('aria-pressed','false');caption.after(toggle);
 toggle.addEventListener('click',()=>{const showConcept=toggle.getAttribute('aria-pressed')!=='true';toggle.setAttribute('aria-pressed',String(showConcept));original.hidden=!showConcept;stage.hidden=showConcept;toggle.textContent=showConcept?'Return to selected artwork':'View original product concept';caption.textContent=showConcept?'Original black-and-gold product concept · Selected color is shown in artwork view':'Artwork preview · Product placement pending';});
 function render(){const color=COLORS[select.value];stage.style.backgroundColor=color.hex;card.dataset.artworkColor=select.value;art.alt=`${collection} artwork on ${color.name} background`;note.textContent=`${color.name} artwork selected. Final product placement and print compatibility must be verified before ordering.`;if(toggle.getAttribute('aria-pressed')==='true')toggle.click();try{localStorage.setItem(`ka-artwork-${sku}`,select.value);}catch{}}
 select.addEventListener('change',render);render();
}
