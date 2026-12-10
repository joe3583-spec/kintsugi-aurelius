import {DatabaseSync} from 'node:sqlite';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {manuscriptRoute} from '../manuscripts/manuscripts.mjs';
import {day,rubric} from '../manuscripts/folio.mjs';
import {extract} from '../manuscripts/folioPdf.mjs';
import {digest} from '../manuscripts/folioRules.mjs';
const require=createRequire(import.meta.url);
const {PDFDocument}=require('pdf-lib');
const {getDocument}=await (await import('unpdf')).getResolvedPDFJS();
const sqlite=new DatabaseSync(':memory:');
sqlite.exec(readFileSync('../../migrations/003-manuscripts.sql','utf8'));
const db={prepare(sql){
 const q=sqlite.prepare(sql);let params=[];
 return {bind(...args){params=args.map(x=>x instanceof ArrayBuffer?new Uint8Array(x):x);return this},
 first:()=>q.get(...params),all:()=>({results:q.all(...params)}),run:()=>q.run(...params)}
},batch(arr){sqlite.exec('BEGIN');try{arr.forEach(x=>x.run());sqlite.exec('COMMIT')}catch(e){sqlite.exec('ROLLBACK');throw e}}};
const admin={id:'owner',admin:true},a={id:'a',active:true,admin:false},b={id:'b',active:true,admin:false};
const origin='https://kintsugiaurelius.com';
let now=new Date('2026-02-21T23:55:00-05:00');
const log=[];function pass(name){log.push(name);console.log('PASS',name)}
const path=who=>origin+(who?.admin?'/admin/manuscripts':'/creator-invite?desk=manuscripts');
async function api(actor,action,fields={},file,status=200,from=origin){
 const form=new FormData();form.append('payload',JSON.stringify({action,...fields}));
 if(file)form.append('file',file);
 const request=new Request(path(actor),{method:'POST',headers:{Origin:from,'X-KA-Review':'1'},body:form});
 const res=await manuscriptRoute(request,db,actor,{parser:getDocument,now:()=>now});
 const body=action==='pdf'&&res.ok?new Uint8Array(await res.arrayBuffer()):await res.json();
 assert.equal(res.status,status,action+' '+JSON.stringify(body).slice(0,250));return body.result??body
}
const pdf=bytes=>new File([bytes],'book.pdf',{type:'application/pdf'});
const original=readFileSync('example0.pdf'),second=readFileSync('example1.pdf');
const meta={title:'Test',genre:'Mystery',author:'A',synopsis:'An island mystery.'};
async function book(pages){
 const doc=await PDFDocument.create();
 for(const s of pages){const p=doc.addPage();if(typeof s==='string')p.drawText(s,{x:30,y:650,size:10,maxWidth:520});else if(s)p.drawImage(await doc.embedPng(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+XKOiWQAAAABJRU5ErkJggg==','base64')),{x:20,y:50,width:400,height:620})}
 return pdf(await doc.save())
}
for(const actor of [null,{id:'a',active:false}])await api(actor,'list',{},null,403);
await api(a,'list',{},null,403,'https://invalid.example');
await api(a,'advance',{},null,400);
await api(admin,'upload',meta,pdf(original),403);
pass('Inactive, anonymous, cross-origin, clock and owner upload requests blocked');
for(const file of [new File([original],'fake.doc'),pdf(Buffer.from('bad')),pdf(original.subarray(0,-40)),await book([null]),await book([true]),await book(['A readable first page with a sentence introducing the main character.',true])]){
 const r=await api(a,'upload',meta,file,400);assert.match(r.error,/PDF/)
}
pass('Wrong extension, junk, truncated, blank, image-only and mixed scanned PDFs refused');
const first=await api(a,'upload',meta,pdf(original));
const id=first.id;
assert.equal(first.count,2);assert(!first.report&&!first.pages);
const data=await api(admin,'get',{id});assert(data.flags.some(x=>x.page===2&&data.pages[1].includes(x.excerpt)));assert.equal(data.flags.length,2);
assert.equal(await digest(await api(a,'pdf',{id})),await digest(original));
pass('Two-page PDF preserved byte for byte with a verified final-page finding');
assert.equal((await api(b,'list')).rows.length,0);
for(const action of ['pdf','get','decide'])await api(b,action,{id,role:'Owner'},null,404);
await api(a,'release',{id,role:'Owner'},null,403);
pass('Second creator cannot list, read, download or decide another creator’s work');
const report={...data.report,issues:data.flags,note:'Remove the extra word and check the repeated sentence.',rights:'private-only',read:true,marks:Array(20).fill(0)};
assert.deepEqual(rubric.map(x=>x[1].length*5),[25,20,25,15,10,5]);
await api(admin,'save',{id,seq:1,report});
assert.equal((await api(admin,'list')).rows[0].total,0);
assert.equal((await api(admin,'list')).rows[0].state,'In review');
assert.equal((await api(a,'list')).rows[0].total,null);
pass('0/100 visible in owner queue only, no automatic decision');
await api(admin,'release',{id,seq:2,report,confirm:true},null,400);
await api(admin,'decide',{id,seq:2,report:{...report,issues:[]},choice:'Rejected'},null,400);
await api(admin,'decide',{id,seq:2,report:{...report,read:false},choice:'Rejected'},null,400);
await api(admin,'decide',{id,seq:2,report:{...report,issues:[{...data.flags[0],excerpt:'not here'}]},choice:'Rejected'},null,400);
pass('Release before decision, missing reasons, unread work and invented quotations refused');
const decided=await api(admin,'decide',{id,seq:2,report,choice:'Rejected'});assert.equal(decided.eligible,'2026-03-23');
assert.equal((await api(a,'get',{id})).state,'In review');
assert(!(await api(a,'get',{id})).report);
await api(admin,'release',{id,seq:3,report},null,400);
now=new Date('2026-02-23T08:30:00-05:00');
await api(admin,'release',{id,seq:3,report:{...report,note:'Edited feedback'},confirm:true});
const author=await api(a,'get',{id});assert.equal(author.report.note,'Edited feedback');assert.equal(author.eligible,'2026-03-23');assert(!JSON.stringify(author).includes('private-only'));
await api(admin,'save',{id,seq:3,report},null,409);
pass('Delayed release preserves original date, edited note shared, private notes withheld');
const renamed={...meta,title:'A new title'};
await api(a,'upload',renamed,new File([original],'other.pdf',{type:'application/pdf'}),409);
const altered=await book([...data.pages,'A gull brushed the rail.']);
const held=await api(a,'upload',renamed,altered);
assert.equal(held.state,'Checking submission');
await api(admin,'decide',{id:held.id,seq:1,report,choice:'Approved'},null,400);
const resolved=await api(admin,'resolve',{id:held.id,seq:1,match:id});assert.equal(resolved.state,'Duplicate held');
pass('Renaming blocked and edited near match held for owner determination');
const other=await api(a,'upload',{...meta,title:'Orchard'},pdf(second));
assert.equal(other.state,'In review');
const otherData=await api(admin,'get',{id:other.id});
const high={...report,issues:otherData.flags,marks:Array(20).fill(5)};
await api(admin,'decide',{id:other.id,seq:1,report:high,choice:'Not Approved Yet'});
const highResult=await api(admin,'release',{id:other.id,seq:2,report:high,confirm:true});assert.equal(highResult.total,100);assert.equal(highResult.eligible,'2026-03-25');
pass('Unrelated work accepted during wait, 100/100 can receive Not Approved Yet');
now=new Date('2026-03-22T23:59:59-04:00');
await api(a,'upload',{...meta,previous:id},altered,409);
now=new Date('2026-03-23T00:00:00-04:00');
const v2=await api(a,'upload',{...meta,previous:id},await book(data.pages.map(x=>x.replace('the the','the'))));
assert.equal(v2.version,2);assert.equal(v2.work,first.work);assert.equal(v2.state,'In review');
pass('Day 29 blocked and day 30 allowed at Eastern midnight across daylight saving');
const clean={...report,issues:[],note:'Approved for the next editorial step.'};
await api(admin,'decide',{id:v2.id,seq:1,report:clean,choice:'Approved'});
const ok=await api(admin,'release',{id:v2.id,seq:2,report:clean,confirm:true});assert.equal(ok.eligible,'');assert.equal(ok.state,'Approved');assert.equal(ok.total,0);
assert.deepEqual(await api(admin,'pdf',{id}),new Uint8Array(original));
pass('Manual approval with zero points, both versions retained, no publication operation');
const long=await book(Array.from({length:140},(_,i)=>'Page '+(i+1)+' On the eastern road a bicycle appeared beneath an old tree. '+(i===139?'He he stopped. Excerpt from another volume.':'')));
const scan=await extract(long,getDocument);
assert.equal(scan.pages.length,140);const lf=await api(b,'upload',meta,long);
const review=await api(admin,'get',{id:lf.id});assert(review.flags.some(x=>x.page===140)&&review.signals.some(x=>x.includes('140')));
pass('140-page fixture processed through final-page repetition and separate attribution signal');
for(const actor of [admin,a]){
 const html=await (await manuscriptRoute(new Request(path(actor)),db,actor)).text();
 const code=html.match(/<script[^>]*>([\s\S]+)<\/script>/)[1];new Function(code);
 assert(!code.includes('trialApi('));assert(!code.includes('indexedDB'));
}
pass('Site client parses with no demo storage or preview API');
const unrelated=await api(b,'upload',{...meta},pdf(second));
assert.equal(unrelated.state,'Checking submission');
const distinct=await api(admin,'resolve',{id:unrelated.id,seq:1,match:'distinct'});
assert.equal(distinct.state,'In review');
pass('Owner clears an unrelated same-title submission');
const stale=await api(admin,'get',{id:unrelated.id});
const writes=await Promise.allSettled([1,2].map(i=>api(admin,'save',{id:unrelated.id,seq:stale.seq,report:{...stale.report,note:'Draft '+i}})));
assert.equal(writes.filter(r=>r.status==='fulfilled').length,1);
assert.match(writes.find(r=>r.status==='rejected').reason.message,/queue changed|review has changed/i);
pass('Concurrent draft saves preserve one accepted revision and reject stale updates');
const coverPdf=await book([true,'The the inn was empty. Only a single notebook remained on the wooden desk.']);
const reader={id:'cover-writer',admin:false,active:true};
const warning=await api(reader,'upload',meta,coverPdf,400);
assert.match(warning.error,/Page 1 is cover art only/);
const uploaded=await api(reader,'upload',{...meta,coverOnly:'yes'},coverPdf);
const reviewed=await api(admin,'get',{id:uploaded.id});
assert.equal(reviewed.cover,true);assert.equal(reviewed.count,2);
assert.equal(reviewed.flags[0].page,2);
assert.deepEqual(await api(reader,'pdf',{id:uploaded.id}),new Uint8Array(await coverPdf.arrayBuffer()));
pass('Confirmed cover art accepted with original file and page 2 findings preserved');
await api(reader,'upload',{...meta,coverOnly:'yes'},await book([true]),400);
await api(reader,'upload',{...meta,coverOnly:'yes'},await book([true,true]),400);
await api(reader,'upload',{...meta,coverOnly:'yes'},await book([true,'This second page is completely readable and the third page has only an image.',true]),400);
await api(reader,'upload',{...meta,coverOnly:'yes'},await book([true,null]),400);
pass('Cover option cannot exempt single scans, empty books or scanned story pages');
const {estimate,gradeDraft}=await import('../manuscripts/folioGrade.mjs');
assert.equal(data.estimate.marks.length,20);assert(data.estimate.marks.every(m=>Number.isInteger(m)&&m>=0&&m<=5));
assert.equal(data.estimate.reasons.length,20);
assert.equal(data.totals.length,6);
assert.equal(data.total,data.estimate.marks.reduce((sum,x)=>sum+x,0));
assert.equal(data.total,data.totals.reduce((sum,x)=>sum+x.value,0));
assert(!data.report.read&&!first.estimate&&first.total===null&&data.state==='In review');
assert(data.report.note.length>10&&data.report.issues.length>=2);
assert(data.report.issues.every(x=>data.pages[x.page-1].includes(x.excerpt)&&x.impact&&x.guidance));
pass('Automatic score on receipt, six subtotals, 20 reasons and exact passage feedback');
assert.equal(review.estimate.reviewed,140);
assert(review.flags.some(x=>x.page===140));
assert(!author.estimate&&!author.report.rights&&author.total===0);
assert.equal(ok.total,0);assert.notEqual(ok.estimate.marks.reduce((a,b)=>a+b,0),0);
pass('Whole-document scan, private estimate, manual override and controlled release');
const old={...structuredClone(data),estimate:undefined,report:{marks:Array(20).fill(null),issues:[],read:false,note:'',rights:''}};
assert(gradeDraft(old));assert.deepEqual(old.report.marks,data.estimate.marks);assert(!gradeDraft(old));
const manual={...structuredClone(data),estimate:undefined,report:{...report,note:'Keep this private note'}};
gradeDraft(manual);assert.equal(manual.report.note,'Keep this private note');assert.deepEqual(manual.report.marks,Array(20).fill(0));
assert(!gradeDraft({...manual,estimate:undefined,released:'2026-04-20'}));
pass('Ungrated drafts receive an estimate without overwriting prior notes or final reports');
const stronger=estimate(['At noon the boy ran to the harbor. “What if we never come back?” he asked. A bell rang. He had to choose between the last boat and home.'],[]);
const weaker=estimate(['The the boy ran away. '.repeat(25)],[]);
assert(stronger.marks.reduce((s,v)=>s+v,0)>weaker.marks.reduce((s,v)=>s+v,0));
const speech=estimate(['“As you already know, the library closes at noon.” His hand stopped on the door.'],[]);
assert(speech.highlights[0].guidance&&speech.highlights[0].page===1);
assert.equal(speech.marks.length,20);
pass('Repetition affects the grade and dialogue exposition triggers targeted guidance');
