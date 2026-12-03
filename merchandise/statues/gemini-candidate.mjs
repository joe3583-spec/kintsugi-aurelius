// Candidate generator, inactive until explicit provider, privacy and spending configuration.
import {invariant,nameValue,statuePrompt} from './policy.mjs';
import {boundedBytes,cleanPng} from './png.mjs';
export default {async fetch(request,env){
 try{
  invariant(env.STATUE_PROVIDER==='gemini'&&env.STATUE_SPENDING_APPROVED==='true'&&env.STATUE_PRIVACY_APPROVED==='true'&&env.GEMINI_API_KEY,'PROVIDER_NOT_APPROVED',503);
  invariant(request.method==='POST'&&new URL(request.url).pathname==='/generate','NOT_FOUND',404);
  invariant(['gemini-nano-banana-2.1','gemini-3-pro-image'].includes(env.STATUE_IMAGE_MODEL),'MODEL_NOT_CONFIGURED',503);
  const bytes=await boundedBytes(request,12*1024*1024);cleanPng(bytes);
  let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  const name=nameValue(decodeURIComponent(request.headers.get('X-Statue-Name')||''));
  const body={model:env.STATUE_IMAGE_MODEL,store:false,input:[{type:'text',text:statuePrompt(name,request.headers.get('X-Statue-Correction')||undefined)},{type:'image',mime_type:'image/png',data:btoa(binary)}],response_format:{type:'image',mime_type:'image/png',aspect_ratio:'2:3',image_size:'4K'}};
  const r=await fetch('https://generativelanguage.googleapis.com/v1beta/interactions',{method:'POST',headers:{'x-goog-api-key':env.GEMINI_API_KEY,'Content-Type':'application/json','Api-Revision':'2026-05-20'},body:JSON.stringify(body),signal:AbortSignal.timeout(240000)});
  invariant(r.ok,'GENERATION_FAILED',503);const result=await r.json();
  const encoded=result.output_image?.data;invariant(typeof encoded==='string'&&encoded.length<34*1024*1024,'INVALID_IMAGE_RESPONSE',503);
  const output=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));cleanPng(output,{minEdge:1024});
  return new Response(output,{headers:{'Content-Type':'image/png','Cache-Control':'no-store'}});
 }catch(e){return Response.json({error:e.status?e.message:'PROVIDER_UNAVAILABLE'},{status:e.status||503});}
}};
