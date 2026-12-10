import {check,Fault} from './folioRules.mjs';
const message='Upload a complete, readable PDF with selectable text. Remove password protection and use OCR for scanned pages.';
export async function extract(file     ,open                ,coverConfirmed=false){
 check(file&&/\.pdf$/i.test(file.name)&&(!file.type||file.type==='application/pdf'),message);
 check(file.size>32&&file.size<=12*1024*1024,'Choose a readable PDF up to 12 MB.');
 const bytes=new Uint8Array(await file.arrayBuffer());
 const str=(x           )=>new TextDecoder('latin1').decode(x);
 check(/^%PDF-\d\.\d/.test(str(bytes.slice(0,12)))&&/startxref\s+\d+\s+%%EOF\s*$/.test(str(bytes.slice(-2048))),message);
 let task    ;
 try{
  task=open({data:bytes.slice(),stopAtErrors:true,isEvalSupported:false,useSystemFonts:true,disableFontFace:true,verbosity:0});
  const doc=await task.promise;
  check(doc.numPages>=1&&doc.numPages<=1200,'Use a PDF with 1 to 1,200 pages.');
  const pages         =[];let length=0,cover=false;
  for(let n=1;n<=doc.numPages;n++){
   const page=await doc.getPage(n);
   const content=await page.getTextContent();
   const s=content.items.map((x    )=>x.str||'').join(' ').replace(/\s+/g,' ').trim();
   const readable=s.replace(/[^\p{L}\p{N}]/gu,'').length;
   if(readable<12||/^\d+$/.test(s)){
    const ops=await page.getOperatorList();
    if(ops.fnArray.some((op       )=>[83,84,85,86,87,88,89,90].includes(op))){
     if(n===1&&doc.numPages>1)cover=true;
     else throw new Fault('Page '+n+' has an image without enough selectable text. '+message)
    }
   }
   check(!/\uFFFD{2,}/.test(s)&&!s.includes('\0'),'Page '+n+' is unreadable. '+message);
   length+=s.length;
   check(length<=3500000,'Text exceeds the preview limit of 3.5 million characters.');
   pages.push(s);page.cleanup()
  }
  const body=pages.slice(cover?1:0).join(' ').trim();
  check(/\p{L}/u.test(body)&&body.length>=32,message);
  if(cover&&!coverConfirmed)throw new Fault('Is page 1 only a cover? Check “Page 1 is cover art only” below the PDF and submit again. If it contains manuscript text, upload a searchable PDF.');
  return {pages,bytes,cover}
 }catch(err){if(err instanceof Fault)throw err;throw new Fault(message)}
 finally{if(task)await task.destroy().catch(()=>{})}
}
