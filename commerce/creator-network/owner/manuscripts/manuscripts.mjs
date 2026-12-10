import {operate,prepare,Fault,check,digest,view} from './folioRules.mjs';
import {extract} from './folioPdf.mjs';
import {client} from './ui.mjs';
import {day} from './folio.mjs';
const origin='https://kintsugiaurelius.com';
const enc=new TextEncoder();
const common={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; sandbox"};
const json=(x,status=200)=>Response.json(x,{status,headers:common});
const unavailable=()=>new Fault('Submission unavailable.',404);
function shell(admin){
 const nonce=crypto.randomUUID().replaceAll('-','');
 // Browser has no role selector or test clock. The Worker derives both from the verified request.
 const script=client+'\n'+String.raw`
 async function api(data,file){
  delete data.role;
  const form=new FormData();
  form.append('payload',JSON.stringify(data));
  if(file)form.append('file',file);
  const res=await fetch(location.pathname+location.search,{method:'POST',credentials:'same-origin',headers:{'X-KA-Review':'1'},body:form,redirect:'error'});
  if(!res.ok){const problem=await res.json().catch(()=>({}));throw Error(problem.error||'Unable to finish the request. Check your submission history before trying again.')}
  return data.action==='pdf'?res.blob():res.json()
 }
 mount(document.getElementById('desk').attachShadow({mode:'open'}),api,${JSON.stringify(admin?'Owner':'Author')},false);
`;
 return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Manuscripts · Kintsugi Aurelius</title><body style="margin:0"><div id="desk"></div><script type="module" nonce="'+nonce+'">'+script+'</script></body></html>',{headers:{...common,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; base-uri 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; form-action 'self'"}})
}
function base64(bytes){
 let s='';
 for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(s)
}
function unpack(body){
 const raw=atob(body),bytes=new Uint8Array(raw.length);
 for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
 return bytes
}
function chunks(db,entry,kind,bytes){
 const queries=[];
 for(let i=0;i<bytes.length;i+=400000)queries.push(db.prepare('INSERT INTO ka_ms_parts(entry,kind,part,bytes) VALUES(?,?,?,?)').bind(entry,kind,i/400000,base64(bytes.subarray(i,i+400000))));
 return queries
}
async function bytesFor(db,id,kind){
 const {results}=await db.prepare('SELECT bytes FROM ka_ms_parts WHERE entry=? AND kind=? ORDER BY part').bind(id,kind).all();
 if(!results.length)throw unavailable();
 return new Uint8Array(await new Blob(results.map(r=>unpack(r.bytes))).arrayBuffer())
}
async function persist(db,actor,action,revision,item,bytes,now){
 const {pages,report,flags,signals,sign,synopsis,estimate,...summary}=item;
 const compact=JSON.stringify({author:view(item,false),admin:view(item,true)});
 const index=JSON.stringify({...summary,sign});
 // The unique key on owner + revision is an optimistic lock. Batch failures roll back all writes.
 const batch=[db.prepare('INSERT INTO ka_ms_events VALUES(?,?,?,?,?,?)').bind(item.owner,revision+1,actor.id,action,item.id,now.toISOString())];
 if(bytes){
  batch.push(db.prepare('INSERT INTO ka_ms VALUES(?,?,?,?,?,?,?,?)').bind(item.id,item.owner,item.submitted,compact,index,item.version,item.work,Math.ceil((bytes.length+enc.encode(JSON.stringify(item)).length)*1.4)+65536));
  batch.push(...chunks(db,item.id,'pdf',bytes))
 }else{
  batch.push(db.prepare('UPDATE ka_ms SET summary=?,fingerprint=?,version_no=?,work=? WHERE id=? AND owner=?').bind(compact,index,item.version,item.work,item.id,item.owner));
  batch.push(db.prepare("DELETE FROM ka_ms_parts WHERE entry=? AND kind='record'").bind(item.id))
 }
 batch.push(...chunks(db,item.id,'record',enc.encode(JSON.stringify(item))));
 try{await db.batch(batch)}catch(e){if(/unique constraint/i.test(e.message))throw new Fault('The queue changed. Refresh and try again.',409);throw e}
}
export async function manuscriptRoute(request,db,actor,options={}){
 try{
  check(actor?.id&&(actor.admin===true||actor.active===true),'Active account required.',403);
  const url=new URL(request.url);
  check(url.origin===origin&&url.pathname===(actor.admin?'/admin/manuscripts':'/creator-invite')&&(actor.admin||request.method==='POST'||url.searchParams.get('desk')==='manuscripts'),'Access denied.',403);
  if(request.method==='GET')return shell(actor.admin);
  check(request.method==='POST'&&request.headers.get('Origin')===origin&&request.headers.get('X-KA-Review')==='1','Reopen the review page.',403);
  check(Number(request.headers.get('Content-Length')||0)<14000000,'Choose a PDF up to 12 MB.',413);
  const f=await request.formData();
  const raw=f.get('payload');
  check(typeof raw==='string'&&raw.length<1300000,'Invalid review request.');
  const data=JSON.parse(raw);
  check(['upload','list','get','pdf','resolve','save','decide','release'].includes(data?.action),'Unknown operation.');
  const now=options.now?.()||new Date();
  if(data.action==='list'){
   const q=actor.admin?db.prepare('SELECT summary FROM ka_ms ORDER BY submitted DESC'):db.prepare('SELECT summary FROM ka_ms WHERE owner=? ORDER BY submitted DESC').bind(actor.id);
   const {results}=await q.all();
   return json({today:day(now),rows:results.map(r=>JSON.parse(r.summary)[actor.admin?'admin':'author'])})
  }
  let owner=actor.id,upload,bytes;
  if(data.action==='upload'){
   check(!actor.admin,'Creator access required.',403);
   const file=f.get('file');
   check(file&&typeof file!=='string'&&f.getAll('file').length===1,'Upload one readable PDF.');
   check(file.size<=12*1024*1024,'Choose a PDF up to 12 MB.',413);
   const budget=await db.prepare('SELECT coalesce(sum(stored),0) AS used FROM ka_ms').first();
   check(budget.used+file.size*2+24000000<3000000000,'Manuscript storage is near capacity. Contact the owner before uploading.',503);
   const open=options.parser|| (await (await import('unpdf')).getResolvedPDFJS()).getDocument;
   const source=await extract(file,open,data.coverOnly==='yes');
   bytes=source.bytes;
   upload=await prepare({...data,cover:source.cover,file:file.name},source.pages,bytes,actor.id,now);
  }else{
   check(typeof data.id==='string','Submission required.');
   const found=await db.prepare('SELECT owner FROM ka_ms WHERE id=?').bind(data.id).first();
   if(!found||!actor.admin&&found.owner!==actor.id)throw unavailable();
   owner=found.owner;
  }
  const revision=(await db.prepare('SELECT coalesce(max(revision),0) AS rev FROM ka_ms_events WHERE owner=?').bind(owner).first()).rev;
  const {results}=await db.prepare('SELECT fingerprint FROM ka_ms WHERE owner=?').bind(owner).all();
  const rows=results.map(r=>JSON.parse(r.fingerprint));
  if(!upload){
   const i=rows.findIndex(x=>x.id===data.id);if(i===-1)throw unavailable();
   if(data.action==='pdf'){
    const original=await bytesFor(db,data.id,'pdf');
    check(await digest(original)===rows[i].hash,'Original could not be verified.',503);
    return new Response(original,{headers:{...common,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="manuscript.pdf"'}})
   }
   rows[i]=JSON.parse(new TextDecoder().decode(await bytesFor(db,data.id,'record')));
  }
  const {saved,result}=await operate(actor,rows,data,now,upload);
  if(saved)await persist(db,actor,data.action,revision,saved,bytes,now);
  return json({result})
 }catch(e){
  if(e instanceof Fault)return json({error:e.message},e.status);
  if(e instanceof SyntaxError)return json({error:'Invalid request.'},400);
  return json({error:'The manuscript service is temporarily unavailable. No automatic decision was made.'},503)
 }
}
