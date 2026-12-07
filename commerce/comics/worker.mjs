import { inflateRawSync } from 'node:zlib';
import { COMICS } from './pages.mjs';
const items = [{"id":"1","name":"DUMPERS_S1E1_Business_as_Usual_Digital_Book.epub","key":"comics/dumpers/s1e1/business-as-usual.epub","size":11176899,"sha256":"ce120ad7261e65e2d910472ae0dcbbddf046349e11c0e923c87e3ee89557a2c1","type":"application/epub+zip"},{"id":"2","name":"DUMPERS_S1E2_Cold_Start_Digital_Book.epub","key":"comics/dumpers/s1e2/cold-start.epub","size":9620136,"sha256":"195b051b0b65850ee1cd0a5c33edc89fefd546406f54dcec3ad684219c635c2b","type":"application/epub+zip"},{"name":"dumpers-s1e1-cover.jpg","key":"comics/dumpers/s1e1/cover.jpg","size":349097,"sha256":"8da1c22f75d71d650a628ed5b00af688e3cffd8231916dd67a024a417444ba96","type":"image/jpeg"},{"name":"dumpers-s1e2-cover.jpg","key":"comics/dumpers/s1e2/cover.jpg","size":376851,"sha256":"a5a3ec27d55c572959f49d24109ffa83f12e0c3383742271a30d22c356279e5c","type":"image/jpeg"}];
const ORIGIN = 'https://kintsugiaurelius.com';
function reply(body, type, extra = {}, status = 200) {
 return new Response(body, {status, headers: {'content-type':type,'access-control-allow-origin':ORIGIN,'cache-control':'public, max-age=3600','x-content-type-options':'nosniff',...extra}});
}
export default {async fetch(req,env) {
 const u=new URL(req.url);
 if(!['GET','HEAD'].includes(req.method)) return reply('Not found','text/plain',{},404);
 const manifest=u.pathname.match(/^\/read\/([12])\/manifest\.json$/);
 if(manifest){
  const book=COMICS[manifest[1]];
  const pages=book.pages.map((p,i)=>({label:p.label,alt:p.alt,copyright:!!p.copyright,...(!p.copyright?{image:`/read/${manifest[1]}/page/${i}.jpg`}:{})}));
  return reply(req.method==='HEAD'?null:JSON.stringify({title:book.title,episode:Number(manifest[1]),pages}),'application/json');
 }
 const pageRoute=u.pathname.match(/^\/read\/([12])\/page\/(0|[1-9]\d*)\.jpg$/);
 if(pageRoute){
  const book=COMICS[pageRoute[1]], page=book.pages[Number(pageRoute[2])];
  if(!page||page.copyright) return reply('Not found','text/plain',{},404);
  const etag='"'+page.sha256+'"';
  if(req.headers.get('if-none-match')===etag) return reply(null,'image/jpeg',{etag},304);
  if(req.method==='HEAD') return reply(null,'image/jpeg',{'content-length':String(page.size),etag});
  const object=await env.FILES.get(book.key,{range:{offset:page.offset,length:page.length}});
  if(!object)return reply('Unavailable','text/plain',{},404);
  const compressed=new Uint8Array(await object.arrayBuffer());
  const bytes=page.method===0?compressed:inflateRawSync(compressed);
  if(bytes.byteLength!==page.size)return reply('Page unavailable','text/plain',{'cache-control':'no-store'},502);
  return reply(bytes,'image/jpeg',{'content-length':String(bytes.length),etag});
 }
 const item=items.find(x=>u.pathname==='/'+x.name);
 if(!item)return reply('Not found','text/plain',{},404);
 const object=await env.FILES.get(item.key);
 if(!object)return reply('Unavailable','text/plain',{},404);
 return reply(req.method==='HEAD'?null:object.body,item.type,{'content-length':String(object.size),etag:object.httpEtag,...(item.type==='application/epub+zip'?{'content-disposition':'attachment; filename="'+item.name+'"'}:{})});
}};
