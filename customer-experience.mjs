// Keep navigation consistent on older static pages without duplicating links.
for (const nav of document.querySelectorAll('.ka-header nav.ka-nav')) {
  const merchandise=[...nav.querySelectorAll('a')].find(a=>a.textContent.trim()==='Merchandise');
  if(merchandise&&!nav.querySelector('a[href*="kintsugi-yourself.html"]')){
    const link=document.createElement('a');link.href='https://kintsugiaurelius.com/kintsugi-yourself.html';link.textContent='Kintsugi Yourself';merchandise.after(link);
  }
  if(location.pathname==='/kintsugi-yourself.html'){
    nav.querySelectorAll('[aria-current]').forEach(a=>a.removeAttribute('aria-current'));
    nav.querySelector('a[href*="kintsugi-yourself.html"]')?.setAttribute('aria-current','page');
  }
}
const menus=[...document.querySelectorAll('.ka-mobile')];
const close=()=>menus.forEach(m=>m.open=false);
menus.forEach(m=>m.querySelectorAll('a').forEach(a=>a.addEventListener('click',close)));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){const open=menus.find(m=>m.open);if(open){close();open.querySelector('summary').focus();}}});
function section(){if(!['/','/index.html'].includes(location.pathname))return;const key=['#story','#author','#contact'].includes(location.hash)?'About Us':'Bookstore';document.querySelectorAll('.ka-header nav a').forEach(a=>{if(a.textContent===key)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');});}
addEventListener('hashchange',section);section();

import './paperback-cart.mjs?v=withdrawal-20261205';
