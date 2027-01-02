// Storefront wiring for the server-verified merchandise catalog. Concept previews
// and saved garment designs remain separate from actual paid merchandise orders.
const API='https://ka-merchandise.joe3583.workers.dev/merch-v1';
const KEY='ka-merch-live-cart-v1', REQUEST='ka-merch-live-checkout-v1';
const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
const key=x=>JSON.stringify([x.sku,x.finish,x.color,x.size]);
const selectItem=x=>({sku:x.sku,finish:x.finish,color:x.color,size:x.size,quantity:x.quantity});
export const previewSelectionMatches=(preview,orderColor)=>!preview||String(preview).trim().toLowerCase()===String(orderColor).trim().toLowerCase();
const finishes={dtg:'Natural Cotton Finish — DTG',sublimation:'Seamless Finish — Sublimation',standard:'Standard Finish'};
function read(){try{const x=JSON.parse(localStorage.getItem(KEY)||'[]');return Array.isArray(x)?x.filter(v=>v&&['dtg','sublimation','standard'].includes(v.finish)&&Number.isInteger(v.quantity)&&v.quantity>0&&v.quantity<=10).map(selectItem):[]}catch{return []}}
function write(items){localStorage.setItem(KEY,JSON.stringify(items));localStorage.removeItem(REQUEST);}
function requestKey(items){const canon=JSON.stringify(items.map(selectItem));let old;try{old=JSON.parse(localStorage.getItem(REQUEST)||'null')}catch{}if(old?.canon===canon&&/^[a-f0-9]{64}$/.test(old.key))return old.key;const k=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');localStorage.setItem(REQUEST,JSON.stringify({canon,key:k}));return k}
async function post(path,body){let res=await fetch(API+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(40000)});const d=await res.json();if(!res.ok)throw Error(d.error||'MERCHANDISE_UNAVAILABLE');return d}
const labels={WALLET_CAPACITY_UNAVAILABLE:'There is not enough fulfillment capacity for this cart right now. Reduce the quantity or try again later.',VARIANT_NOT_READY:'An item is no longer available. Remove it to continue.',MERCHANDISE_NOT_READY:'Merchandise checkout is not open yet.',CHECKOUT_NOT_OPEN:'This checkout has ended. Change your cart or start another checkout.',SHIPPING_COMBINATION_NOT_READY:'Please check out one mug design at a time so the verified shipping rate can be applied.',SHIPPING_QUANTITY_NOT_READY:'Please limit this design to two mugs per order.',REQUEST_KEY_CONFLICT:'Your cart changed. Please refresh and try again.'};
const el=(tag,t)=>{const x=document.createElement(tag);if(t!==undefined)x.textContent=t;return x};
function replaceOptions(node,values,prev){node.replaceChildren(...values.map(v=>new Option(v.label??v.value??v,v.value??v)));if([...node.options].some(o=>o.value===prev))node.value=prev}
function selectionPanel(host,variants){
 const preview=host.querySelector('[data-artwork-background]');
 const panel=el('form');panel.className='ka-copy-note ka-merch-live-options';
 const title=el('h3','Available to order');panel.append(title);
 const finish=el('select'),color=el('select'),size=el('select'),qty=el('input'),price=el('p'),status=el('p'),button=el('button','Add to merchandise cart');
 qty.type='number';qty.min='1';qty.max='10';qty.value='1';qty.required=true;button.type='submit';button.className='customize-garment';button.style.cursor='pointer';status.setAttribute('role','status');
 const add=(name,node)=>{let l=el('label',name);l.append(node);panel.append(l)};
 add('Printing finish',finish);add('Color',color);add('Size',size);add('Quantity',qty);panel.append(price,button,status);
 const opts=[...new Set(variants.map(v=>v.finish))].map(v=>({value:v,label:finishes[v]}));replaceOptions(finish,opts);
 const current=()=>variants.find(v=>v.finish===finish.value&&v.color===color.value&&v.size===size.value);
 function updatePrice(){const v=current();qty.max=String(v?.maxQuantity||10);if(Number(qty.value)>Number(qty.max))qty.value=qty.max;price.textContent=v?money(v.retailCents)+' each · shipping and applicable tax additional'+(v.shippingMode==='verified-quantity-table'?' · Up to two of this design per order':''):'';const exact=!!v&&previewSelectionMatches(preview?.value,v.color);button.disabled=!exact;status.textContent=exact?'':v?'The displayed color is a design preview only. Choose '+v.color+' in the preview to order this verified product.':'Choose a verified product option.'}
 function updateSizes(){replaceOptions(size,[...new Set(variants.filter(v=>v.finish===finish.value&&v.color===color.value).map(v=>v.size))],size.value);updatePrice()}
 function updateColors(){replaceOptions(color,[...new Set(variants.filter(v=>v.finish===finish.value).map(v=>v.color))],color.value);updateSizes()}
 finish.addEventListener('change',updateColors);color.addEventListener('change',updateSizes);size.addEventListener('change',updatePrice);preview?.addEventListener('change',updatePrice);updateColors();
 panel.addEventListener('submit',e=>{e.preventDefault();const v=current();const quantity=Number(qty.value);if(!v||!previewSelectionMatches(preview?.value,v.color)||!Number.isInteger(quantity)||quantity<1||quantity>(v.maxQuantity||10))return;try{const cart=read();const old=cart.find(x=>key(x)===key(v));if(v.shippingMode==='verified-quantity-table'&&cart.some(x=>key(x)!==key(v)))throw Error('Please complete or remove the current merchandise cart before ordering a different mug design.');if((old?.quantity||0)+quantity>(v.maxQuantity||10))throw Error('Please limit this design to '+(v.maxQuantity||10)+' mugs per order.');if(cart.reduce((n,x)=>n+x.quantity,0)+quantity>10)throw Error('The merchandise cart supports up to 10 items per order.');if(old)old.quantity+=quantity;else cart.push(selectItem({...v,quantity}));write(cart);status.replaceChildren('Added to cart. ',Object.assign(el('a','View merchandise cart'),{href:'/merchandise/bag.html#live-merch-cart'}));}catch(e){status.textContent=e.message}});
 host.append(panel);
}
async function renderCart(root,catalog){
 root.replaceChildren();const title=el('h2','Merchandise cart');root.append(title);const cart=read();
 if(!cart.length){root.append(el('p','Your merchandise cart is empty.'));return}
 const index=new Map(catalog.variants.map(x=>[key(x),x]));
 let missing=false;for(const item of cart){const v=index.get(key(item));if(!v)missing=true;const line=el('article');line.className='bag-item';const body=el('div');body.append(el('h3',v?.title||item.sku),el('p',[finishes[item.finish],item.color,item.size].join(' · ')),el('p',v?money(v.retailCents*item.quantity):'Unavailable'));const controls=el('div');const l=el('label','Quantity '),qty=el('input');qty.type='number';qty.min='1';qty.max=String(v?.maxQuantity||10);qty.value=String(item.quantity);l.append(qty);qty.onchange=()=>{const value=Number(qty.value);if(!Number.isInteger(value)||value<1||value>(v?.maxQuantity||10)||cart.reduce((n,x)=>n+x.quantity,0)-item.quantity+value>10){qty.value=String(item.quantity);return;}item.quantity=value;write(cart);renderCart(root,catalog)};const remove=el('button','Remove');remove.type='button';remove.onclick=()=>{write(cart.filter(i=>key(i)!==key(item)));renderCart(root,catalog)};controls.append(l,remove);line.append(body,controls);root.append(line)}
 const message=el('p');message.setAttribute('role','status');root.append(message);
 const btn=el('button','Checkout securely with Stripe');btn.className='primary';btn.type='button';btn.disabled=true;root.append(btn);
 if(!catalog.checkoutEnabled||missing){message.textContent='Remove unavailable merchandise. Orders cannot be placed until the selected variants are verified.';return}
 try{const q=await post('/quote',{items:cart});if(JSON.stringify(read())!==JSON.stringify(cart))return;let sum=el('div');sum.append(el('p','Merchandise: '+money(q.subtotal)),el('p','Shipping: '+money(q.shipping)),el('p','Subtotal before applicable tax: '+money(q.subtotal+q.shipping)),el('p','Stripe calculates applicable taxes before you pay.'));root.insertBefore(sum,btn);btn.disabled=false;btn.onclick=async()=>{btn.disabled=true;message.textContent='Preparing secure checkout…';try{const s=await post('/checkout',{items:cart,requestKey:requestKey(cart)});const url=new URL(s.url);if(url.protocol!=='https:'||url.hostname!=='checkout.stripe.com')throw Error('MERCHANDISE_UNAVAILABLE');location.assign(url.href)}catch(e){message.textContent=labels[e.message]||'Could not start checkout. Please try again.';if(e.message==='CHECKOUT_NOT_OPEN')localStorage.removeItem(REQUEST);btn.disabled=false}}}catch(e){message.textContent=labels[e.message]||'Checkout is temporarily unavailable.'}
}
async function init(){
 const outcome=new URL(location.href).searchParams.get('checkout');if(['received','canceled'].includes(outcome)){const notice=el('p',outcome==='received'?'You returned from Stripe. Payment and order acceptance are confirmed separately; this page does not verify your payment. Retain your Stripe confirmation.':'Checkout was canceled. No order is confirmed by this page. Your merchandise cart is retained.');notice.className='notice';notice.setAttribute('role','status');document.querySelector('main')?.prepend(notice);}
 try{
  const r=await fetch(API+'/catalog',{cache:'no-store',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error();const c=await r.json();if(!Array.isArray(c.variants))throw Error();c.variants=c.variants.filter(v=>v&&finishes[v.finish]&&Number.isInteger(v.retailCents)&&v.retailCents>0);
  const root=document.querySelector('#live-merch-cart');if(root&&(c.checkoutEnabled||read().length)){root.hidden=false;await renderCart(root,c);}
  if(!c.checkoutEnabled||!c.variants.length)return;
  const cartLink=el('a','Merchandise cart');cartLink.href='/merchandise/bag.html#live-merch-cart';document.querySelector('main .collection-nav')?.append(cartLink);
  for(const card of document.querySelectorAll('article[data-sku]')){const variants=c.variants.filter(v=>v.sku===card.dataset.sku);if(!variants.length)continue;const details=card.querySelector('.details');if(!details)continue;const soon=details.querySelector('.coming-soon');if(soon)soon.hidden=true;const badge=details.querySelector('.badge');if(badge)badge.textContent='Verified options available';const price=details.querySelector('.product-price');if(price){const amounts=variants.map(v=>v.retailCents),min=Math.min(...amounts),max=Math.max(...amounts);price.replaceChildren(min===max?money(min):'From '+money(min),el('span','USD · Available product price'));}selectionPanel(details,variants)}
  const sku=new URL(location.href).searchParams.get('sku');const item=document.querySelector('#product');if(sku&&item){const variants=c.variants.filter(v=>v.sku===sku);if(variants.length)selectionPanel(item,variants)}
  const intro=document.querySelector('.hero .notice');if(intro)intro.textContent='Available products can be purchased now. Remaining designs are shown for preview. Shipping and applicable tax are shown before payment.';
 }catch{const root=document.querySelector('#live-merch-cart');if(root&&read().length){root.hidden=false;await renderCart(root,{variants:[],checkoutEnabled:false})}}
}
if(typeof document!=='undefined')init();

