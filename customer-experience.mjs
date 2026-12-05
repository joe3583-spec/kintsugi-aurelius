const menus=[...document.querySelectorAll('.ka-mobile')];
const close=()=>menus.forEach(m=>m.open=false);
menus.forEach(m=>m.querySelectorAll('a').forEach(a=>a.addEventListener('click',close)));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){const open=menus.find(m=>m.open);if(open){close();open.querySelector('summary').focus();}}});
function section(){if(!['/','/index.html'].includes(location.pathname))return;const key=['#story','#author','#contact'].includes(location.hash)?'About Us':'Bookstore';document.querySelectorAll('.ka-header nav a').forEach(a=>{if(a.textContent===key)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');});}
addEventListener('hashchange',section);section();

import './paperback-cart.mjs?v=withdrawal-20261205';
