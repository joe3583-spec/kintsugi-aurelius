import {stage,author,admin,makePdf} from './runtime.mjs';
import {PDFDocument} from 'pdf-lib';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
const s=await stage();
try{
 const owner=await s.token('owner'),m=await s.token('member');
 await s.db.prepare("INSERT INTO applications VALUES('a','author-a@example.invalid','Author A','author','Bio','','',1,'approved',1,1)").run();
 await s.db.prepare("INSERT INTO creators VALUES('creator1','author-a','a','active',1)").run();
 const doc=await PDFDocument.load(await makePdf(220));
 for(const [i,p] of doc.getPages().entries()){
  const label=randomBytes(7).toString('hex');
  p.drawText(Array.from({length:22},(_,j)=>'Nina watched the waves from the dock, counting the last boats before sundown. The wind lifted a page of her notebook near marker '+label+' and slip '+j+'.').join(' '),{x:24,y:480,size:6,lineHeight:8,maxWidth:375})
 }
 doc.setSubject(randomBytes(1100000).toString('hex'));
 const pdf=Buffer.from(await doc.save());
 const res=await s.call('/creator-invite',m,{title:'Large multi-part sample',author:'Pilot',genre:'Mystery',synopsis:'Synthetic upload.',action:'upload'},pdf);
 const body=await res.json();assert.equal(res.status,200,body.error);
 assert(body.result.count===220&&body.result.words>90000);
 const file=await s.call(admin,owner,{id:body.result.id,action:'pdf'});
 assert.deepEqual(Buffer.from(await file.arrayBuffer()),pdf);
 const review=await s.call(admin,owner,{id:body.result.id,action:'get'});
 const item=(await review.json()).result;assert.equal(item.pages.length,220);
 assert(item.flags.find(f=>f.page===220&&f.excerpt.includes('The the bell')));
 console.log('PASS large PDF. Original bytes',pdf.length,'words',item.words,'pages',item.pages.length,'flags',item.flags.length);
}finally{await s.close()}
