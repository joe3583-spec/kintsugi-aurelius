import {day,decisions,score,totals,                                 } from './folio.mjs';
import {gradeDraft} from './folioGrade.mjs';
export class Fault extends Error {status       ;constructor(msg       ,status=400){super(msg);this.status=status}}
export function check(test        ,msg       ,status=400)             {if(!test)throw new Fault(msg,status)}
export function field(x        ,max       ,required=true){
 check(typeof x==='string'&&x.length<=max&&(!required||x.trim())&&!x.includes('\0'),'Check required fields and lengths.');
 return x.trim()
}
export const normalize=(s       )=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export async function digest(bytes           ){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(bytes)))).map(x=>x.toString(16).padStart(2,'0')).join('')
}
// Use the lowest hashes so comparisons stay bounded on long books.
export function signature(words         ){
 const set=new Set        ();
 const size=Math.min(words.length,5);
 for(let i=0;i<=words.length-size;i++){
  let h=2166136261;for(const c of words.slice(i,i+size).join(' ')) h=Math.imul(h^c.charCodeAt(0),16777619);
  h^=h>>>16;h=Math.imul(h,0x85ebca6b);set.add((h^(h>>>13))>>>0)
 }
 return Array.from(set).sort((a,b)=>a-b).slice(0,4096)
}
export function similarity(a         ,b         ){
 const limit=Math.min(a.length<4096?Infinity:a[a.length-1],b.length<4096?Infinity:b[b.length-1]);
 const A=new Set(a.filter(x=>x<=limit)),B=b.filter(x=>x<=limit);
 const same=B.filter(x=>A.has(x)).length;
 return same/Math.max(1,Math.min(A.size,B.length))
}
export function inspect(pages         ){
 const seen=new Map               (), flags        =[], signals         =[];
 let previous=0;
 pages.forEach((text,i)=>{
  const page=i+1;
  function flag(excerpt       ,problem       ,impact       ,guidance       ){
   flags.push({page,excerpt:excerpt.slice(0,420),problem,impact,guidance})
  }
  const twice=/\b([a-z]{2,})\s+\1\b/i.exec(text);
  if(twice){
   const start=Math.max(0,twice.index-90,1+Math.max(...['.','?','!'].map(ch=>text.lastIndexOf(ch,twice.index))));
   const end=twice.index+twice[0].length;
   const rest=text.slice(end,end+160).search(/[.!?]/);
   flag(text.slice(start,rest<0?end+160:end+rest+1).trim(),'A word appears twice in succession.','An unintended repeat can interrupt the sentence.','Read this line aloud. Remove one occurrence unless the repetition is deliberate.');
  }
  let duplicate=false,long=false;
  for(const m of text.matchAll(/[^.!?。！？]+[.!?。！？]+/gu)){
   const s=m[0].trim(), k=normalize(s);
   if(!long&&k.split(' ').length>65){flag(s,'This sentence runs beyond 65 words.','The central action may get lost among the clauses.','Find the main action and consider a break where the focus changes.');long=true}
   if(k.length<55)continue;
   if(!duplicate&&seen.has(k)){flag(s,'This wording repeats a sentence on page '+seen.get(k)+'.','Repeated information can slow the pace.','Check whether the repetition adds meaning. If it does not, keep the stronger placement.');duplicate=true}
   if(!seen.has(k))seen.set(k,page)
  }
  for(const m of text.matchAll(/\bchapter\s+(\d{1,4})\b/ig)){
   const num=Number(m[1]);
   if(previous&&num>previous+1)flag(m[0],'The previous numbered chapter reference was '+previous+'.','A missing transition can leave readers disoriented.','Check the sequence against your chapter list and confirm no pages are missing.');
   previous=num;
  }
  const rights=text.match(/.{0,40}(?:©|all rights reserved|reprinted (?:from|by)|excerpt(?:ed)? from|lyrics by|used (?:by|with) permission).{0,90}/i);
  if(rights)signals.push('Page '+page+' · '+rights[0]+' — verify attribution or permissions. This may be the author’s own notice.');
 });
 return {flags,signals}
}
export async function prepare(meta    ,pages         ,bytes           ,owner       ,now     )               {
 const words=normalize(pages.join(' ')).split(' ');
 check(words.length>=8,'Please upload a complete, readable PDF with selectable text.');
 const id=crypto.randomUUID();
 const e      ={id,cover:meta.cover===true,owner,work:id,version:1,submitted:now.toISOString(),title:field(meta.title,180),author:field(meta.author,150),genre:field(meta.genre,100),synopsis:field(meta.synopsis,5000),file:field(meta.file,255),hash:await digest(bytes),key:await digest(new TextEncoder().encode(words.join(' '))),sign:signature(words),pages,words:words.length,...inspect(pages),state:'In review',links:[],eligible:'',decision:'',released:'',seq:1,report:{marks:Array(20).fill(null),issues:[],note:'',rights:'',read:false}}
 gradeDraft(e);
 return e
}
export function intake(e      ,history        ,previous       ,now     ){
 const rows=history.filter(x=>x.owner===e.owner);
 const latest=rows.filter(x=>!rows.some(y=>x.work===y.work&&y.version>x.version));
 const parent=previous?latest.find(x=>x.id===previous):undefined;
 if(previous)check(parent&&parent.eligible&&parent.eligible<=day(now)&&!!parent.released,'Choose an eligible revision from your history.',409);
 const matches=new Set        ();
 for(const x of rows){
  if(x.state==='Duplicate held')continue;
  const last=latest.find(y=>y.work===x.work) ;
  const same=e.hash===x.hash||e.key===x.key;
  const ratio=similarity(e.sign,x.sign);
  if(same&&!last.released)throw new Fault('This manuscript is already under review.',409);
  if(same&&last.eligible&&day(now)<last.eligible)throw new Fault('This manuscript is eligible on '+last.eligible+'. The waiting period follows the text, even under a new title.',409);

  if(parent&&parent.work===x.work)continue;
  if(same||ratio>=0.18||normalize(e.title)===normalize(x.title))matches.add(last.id)
 }
 if(parent){e.work=parent.work;e.version=parent.version+1}
 if(matches.size){e.links=[...matches];e.state='Check similarity'}
 return e
}
export function resolveMatch(e      ,rows        ,match       ,now     ){
 check(e.state==='Check similarity','Match already reviewed.',409);
 if(match!=='distinct'){
  const x=rows.find(x=>x.owner===e.owner&&e.links.includes(x.id)&&x.id===match);
  check(x,'Choose a linked manuscript.');
  check(!rows.some(r=>r.work===x.work&&r.version>x.version),'Review the latest version before resolving.',409);
  if(!x.eligible||!x.released||day(new Date(e.submitted))<x.eligible){
   e.state='Duplicate held';e.eligible=x.released?x.eligible:'';e.links=[x.id];return
  }
  e.work=x.work;e.version=x.version+1;
 }
 e.state='In review';e.links=[]
}
export function validateReport(e      ,r       ,final        ,negative        ){
 check(r&&Array.isArray(r.marks)&&r.marks.length===20&&r.marks.every(x=>x===null||Number.isInteger(x)&&x>=0&&x<=5),'Choose ratings from 0 to 5.');
 check(Array.isArray(r.issues)&&r.issues.length<=200,'Check the list of issues.');
 const issues=r.issues.map(i=>{
  check(i&&Number.isInteger(i.page)&&!!e.pages[i.page-1],'Choose a valid page.');
  const excerpt=field(i.excerpt,1200,final);
  check(!excerpt||e.pages[i.page-1].includes(excerpt),'Copy the exact excerpt from the indicated page.');
  return {page:i.page,excerpt,problem:field(i.problem,1200,final),impact:field(i.impact,1200,final),guidance:field(i.guidance,1600,final)}
 });
 if(final){
  check(r.read===true&&score(r)!==null,'Read the whole manuscript and finish all six categories before deciding.');
  check(!negative||issues.length,'Include a specific passage, its impact and revision guidance.');
 }
 return {marks:r.marks,issues,read:r.read===true,rights:field(r.rights,5000,false),note:field(r.note,6000,final)}
}
export function edit(e      ,rows        ,data    ,now     ){
 check(e.seq===data.seq&&!e.released,'This review has changed or is already released. Refresh your queue.',409);
 if(data.action==='resolve'){resolveMatch(e,rows,data.match,now)}
 else {
  check(e.state==='In review'||!!e.decision,'Resolve the similarity check first.');
  if(data.action==='decide'){
   check(!e.decision&&decisions.includes(data.choice),'Select a decision.');
   e.report=validateReport(e,data.report,true,data.choice!=='Approved');
   e.state=data.choice;e.decision=now.toISOString();e.eligible=e.state==='Approved'?'':day(now,30)
  }else if(data.action==='release'){
   check(e.decision&&data.confirm===true,'Record your decision and authorize release first.');
   e.report=validateReport(e,data.report,true,e.state!=='Approved');e.released=now.toISOString()
  }else{
   check(data.action==='save','Unknown action.');
   e.report=validateReport(e,data.report,false,false)
  }
 }
 e.seq++;
 return e
}
export function view(e      ,admin        ,detail=false){
 const visible=admin||!!e.released;
 const {id,work,version,title,author,genre,submitted,file,words}=e;
 const state=visible?e.state:e.state==='Duplicate held'?'Duplicate held':e.state==='Check similarity'?'Checking submission':'In review';
 const basic={id,cover:e.cover===true,work,version,title,author,genre,submitted,file,words,count:e.pages.length,state,
 eligible:visible||state==='Duplicate held'?e.eligible:'',decision:visible?e.decision:'',released:e.released,
 total:visible?score(e.report):null};
 if(!detail)return basic;
 const {rights,...report}=e.report;
 return {...basic,synopsis:e.synopsis,...visible?{report,totals:totals(e.report)}:{},
 ...admin?{estimate:e.estimate,report:e.report,seq:e.seq,pages:e.pages,flags:e.flags,signals:e.signals,links:e.links,hash:e.hash}:{}}
}

export async function operate(actor      ,rows        ,data    ,now     ,upload       ){
 check(actor&&actor.id,'Sign in with an active account.',401);
 const list=rows.filter(x=>actor.admin||x.owner===actor.id);
 if(data.action==='list')return {rows:list.map(x=>view(x,actor.admin)),today:day(now)};
 if(data.action==='upload'){
  check(!actor.admin&&upload&&upload.owner===actor.id,'Active creators only.',403);
  const saved=intake(upload,list,data.previous,now);
  return {saved,result:view(saved,false,true)}
 }
 const item=list.find(x=>x.id===data.id);
 check(item,'Submission unavailable.',404);
 if(data.action==='get')return {result:view(item,actor.admin,true)};
 if(data.action==='pdf')return {pdf:item.id};
 check(actor.admin,'Owner access required.',403);
 const saved=edit(structuredClone(item),list,data,now);
 return {saved,result:view(saved,true,true)}
}
