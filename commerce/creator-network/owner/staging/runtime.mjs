// Local-only pilot. Access keys are generated in memory and discarded at shutdown.
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {PDFDocument} from 'pdf-lib';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
export const origin='https://kintsugiaurelius.com';
export const author='/creator-invite?desk=manuscripts',admin='/admin/manuscripts';
const issuer='https://fixture.cloudflareaccess.com';
export async function makePdf(pages=2) {
 const pdf=await PDFDocument.create();
 for(let i=1;i<=pages;i++){
  const p=pdf.addPage([432,648]);
  p.drawText('Chapter '+i+'. At dawn Nina saw the ferry leave the dock. She needed to find the logbook before the ferry returned. The wind lifted her scarf over the rail. '+(i===pages?'The the bell rang twice. She found the white book on the seat.':'A stranger stepped out of the ticket office and offered her a brass key.'),{x:30,y:590,size:12,lineHeight:18,maxWidth:370});
 }
 return Buffer.from(await pdf.save())
}
export async function stage(){
 const result=await build({absWorkingDir:fileURLToPath(new URL('../',import.meta.url)),entryPoints:['worker.mjs'],conditions:['workerd'],platform:'browser',bundle:true,format:'esm',minify:true,write:false});
 const {privateKey,publicKey}=await generateKeyPair('RS256');
 const jwk={...await exportJWK(publicKey),alg:'RS256',kid:'local-fixture',use:'sig'};
 const bindings={ACCESS_ISSUER:issuer,OWNER_EMAIL:'reviewer@example.invalid',ACCESS_AUD:'owner',APPLICANT_AUD:'apply',INVITE_AUD:'member',INVITE_SEAT_BUDGET:'3'};
 const mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',port:0,cf:false,modules:true,script:result.outputFiles[0].text,compatibilityDate:'2026-12-01',bindings,d1Databases:['CREATOR_DB'],outboundService:async req=>{
  if(req.url===issuer+'/cdn-cgi/access/certs')return Response.json({keys:[jwk]});
  throw Error('Outbound request blocked in local staging');
 }}));
 try{
  const db=await mf.getD1Database('CREATOR_DB');
  for(const name of ['schema.sql','migrations/001-invitation-policy.sql','migrations/002-pilot.sql','migrations/003-manuscripts.sql']){
   const src=await readFile(new URL('../../'+name,import.meta.url),'utf8');
   for(const sql of src.replace(/^--.*$/gm,'').split(/;\s*(?:\n|$)/).map(s=>s.trim()).filter(Boolean)){
    if(!sql.startsWith('PRAGMA'))await db.prepare(sql).run();
   }
  }
  async function token(role,subject='author-a',claims={}){
   if(role==='anonymous')return '';
   const owner=role==='owner';
   return new SignJWT({type:'app',email:owner?bindings.OWNER_EMAIL:subject+'@example.invalid',iss:issuer,sub:owner?'owner':subject,aud:role,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+1200,...claims}).setProtectedHeader({alg:'RS256',kid:jwk.kid}).sign(privateKey)
  }
  async function request(path,jwt='',options={}){
   if(!path.startsWith('/')||path.startsWith('//'))throw Error('Local paths only');
   const headers=new Headers(options.headers);
   headers.delete('Cf-Access-Jwt-Assertion');if(jwt)headers.set('Cf-Access-Jwt-Assertion',jwt);
   return mf.dispatchFetch(origin+path,{...options,headers,redirect:'manual'})
  }
  async function call(path,jwt,data,pdf,source=origin){
   const form=new FormData();form.set('payload',JSON.stringify(data));
   if(pdf)form.set('file',new Blob([pdf],{type:'application/pdf'}),'fixture.pdf');
   const r=new Request(origin+path,{method:'POST',body:form,headers:{Origin:source,'X-KA-Review':'1'}});
   return request(path,jwt,{method:'POST',headers:r.headers,body:Buffer.from(await r.arrayBuffer())})
  }
  return {mf,db,token,request,call,close:()=>mf.dispose()}
 }catch(e){await mf.dispose();throw e}
}
