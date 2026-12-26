const approvedAmounts={"dumpers-sick-to-my-stomach/ebook":599,"dumpers-d-day/ebook":599,"when-i-was-light/ebook":499,"when-i-was-light/audiobook":999,"when-i-was-light/bundle":1299,"the-house/ebook":499,"the-house/audiobook":1299,"the-house/bundle":1499,"a-preachers-promise/ebook":499,"red-bottoms/ebook":499,"dumpers-no-way-out/ebook":599,"dumpers-take-that/ebook":599};
const origin='https://ka-digital-store.joe3583.workers.dev';
export function purchaseURL(product,sku){
 if(product?.sku!==sku||product.available!==true||product.currency!=='usd'||product.amount!==approvedAmounts[sku])return null;
 try{const url=new URL(product.url);return url.origin===origin&&url.pathname==='/buy/'+sku&&!url.search&&!url.hash?url.href:null;}catch{return null;}
}
if(typeof document!=='undefined'){
 const controls=[...document.querySelectorAll('[data-digital-sku]')];
 if(controls.length)fetch(origin+'/api/catalog',{credentials:'omit'}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(data=>{
  if(!Array.isArray(data.products))return;
  for(const control of controls){const sku=control.dataset.digitalSku;const product=data.products.find(p=>p.sku===sku);const url=purchaseURL(product,sku);if(!url)continue;
   const link=document.createElement('a');link.className='buy-paperback';link.href=url;link.textContent=sku.startsWith('dumpers-')?'Buy and read':sku.endsWith('/bundle')?'Buy Ebook + Audiobook':sku.endsWith('/ebook')?'Buy Ebook':'Buy Audiobook';control.replaceWith(link);
  }
 }).catch(()=>{});
}
