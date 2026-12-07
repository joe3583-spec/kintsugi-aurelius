const service='https://ka-comics-downloads.joe3583.workers.dev';
const episode=new URLSearchParams(location.search).get('episode');
const $=id=>document.getElementById(id);
const picker=$('page-picker'),previous=$('previous'),next=$('next'),image=$('comic-page'),sheet=$('reader-sheet'),status=$('reader-status'),error=$('reader-error'),viewport=$('reader-viewport');
const titles={'1':'Business as Usual','2':'Cold Start'};
const files={'1':'DUMPERS_S1E1_Business_as_Usual_Digital_Book.epub','2':'DUMPERS_S1E2_Cold_Start_Digital_Book.epub'};
let book,index=0,revision=0,touch;
const key=`dumpers-reader-s1e${episode}`;
function fail(message){error.hidden=false;status.textContent=message;}
function save(){try{localStorage.setItem(key,String(index));}catch{}}
function requestedPage(){
 const hash=Number(new URLSearchParams(location.hash.slice(1)).get('page'));
 if(Number.isInteger(hash)&&hash>=1&&hash<=book.pages.length)return hash-1;
 try{const saved=Number(localStorage.getItem(key));if(Number.isInteger(saved)&&saved>=0&&saved<book.pages.length)return saved;}catch{}
 return 0;
}
function showPage(page){
 index=Math.max(0,Math.min(book.pages.length-1,page));const current=book.pages[index],token=++revision;
 picker.value=String(index);previous.disabled=index===0;next.disabled=index===book.pages.length-1;
 error.hidden=true;sheet.hidden=false;image.hidden=!!current.copyright;$('copyright-page').hidden=!current.copyright;
 $('page-label').textContent=current.label;status.textContent=`${current.label} · ${index+1} of ${book.pages.length}`;
 history.replaceState(null,'',`#page=${index+1}`);save();viewport.scrollLeft=0;
 if(current.copyright){image.removeAttribute('src');return;}
 image.alt=current.alt||`${book.title}, ${current.label}`;
 image.onload=()=>{if(token!==revision)return;status.textContent=`${current.label} · ${index+1} of ${book.pages.length}`;};
 image.onerror=()=>{if(token===revision)fail('This page could not load. Try again below.');};
 image.src=service+current.image;
 const upcoming=book.pages[index+1];if(upcoming?.image){const preload=new Image();preload.src=service+upcoming.image;}
}
function turn(page){showPage(page);viewport.scrollIntoView({block:'start',behavior:'instant'});}
async function load(){
 if(!titles[episode]){status.textContent='Choose an episode from the Comics page.';error.hidden=true;return;}
 const download=service+'/'+files[episode];$('download-book').href=download;$('fallback-download').href=download;
 $('comic-title').textContent=`DUMPERS — S1E${episode}: ${titles[episode]}`;document.title=`${titles[episode]} | DUMPERS reader`;
 $('copyright-title').textContent=titles[episode];$('copyright-episode').textContent=`SEASON 1 · EPISODE ${episode}`;
 try{
  error.hidden=true;status.textContent='Loading your comic…';
  const response=await fetch(`${service}/read/${episode}/manifest.json`);
  if(!response.ok)throw Error('Comic unavailable');
  book=await response.json();if(!Array.isArray(book.pages)||!book.pages.length)throw Error('Empty comic');
  picker.replaceChildren(...book.pages.map((p,i)=>{const option=document.createElement('option');option.value=String(i);option.textContent=p.label;return option;}));picker.disabled=false;showPage(requestedPage());
 }catch{fail('The comic could not load. Please try again.');}
}
previous.addEventListener('click',()=>turn(index-1));next.addEventListener('click',()=>turn(index+1));picker.addEventListener('change',()=>turn(Number(picker.value)));
$('retry').addEventListener('click',()=>book?showPage(index):load());
$('zoom').addEventListener('change',event=>{sheet.style.width=`${event.target.value}%`;sheet.style.maxWidth=event.target.value==='100'?'900px':'none';});
document.addEventListener('keydown',event=>{if(!book||event.altKey||event.metaKey||event.ctrlKey||/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(event.target.tagName))return;if(event.key==='ArrowRight'){event.preventDefault();turn(index+1);}if(event.key==='ArrowLeft'){event.preventDefault();turn(index-1);}});
viewport.addEventListener('touchstart',event=>{if(event.touches.length===1)touch={x:event.touches[0].clientX,y:event.touches[0].clientY};},{passive:true});
viewport.addEventListener('touchend',event=>{if(!touch||!book||$('zoom').value!=='100')return;const point=event.changedTouches[0],dx=point.clientX-touch.x,dy=point.clientY-touch.y;touch=null;if(Math.abs(dx)>65&&Math.abs(dx)>Math.abs(dy)*1.7)turn(index+(dx<0?1:-1));},{passive:true});
load();

const header=document.querySelector('.ka-header');
if(header){const toolbar=document.querySelector('.reader-tools');const measure=()=>{document.documentElement.style.setProperty('--reader-header-height',`${header.getBoundingClientRect().height}px`);document.documentElement.style.setProperty('--reader-controls-height',`${toolbar.getBoundingClientRect().height}px`);};measure();if('ResizeObserver' in window){const observer=new ResizeObserver(measure);observer.observe(header);observer.observe(toolbar);}}
