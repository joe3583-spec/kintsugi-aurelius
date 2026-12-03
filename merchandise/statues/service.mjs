import {invariant,nameValue,acceptInspection,POLICY_VERSION,MAX_ATTEMPTS,correctionOptions} from './policy.mjs';
import {cleanPng,digest,boundedBytes} from './png.mjs';
const response=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const now=()=>Math.floor(Date.now()/1000);
export function readiness(env) {
 const missing=[];
 for(const [key,label] of [['STATUE_DB','isolated database'],['STATUE_IMAGES','private image storage'],['STATUE_GENERATOR','approved image API adapter'],['STATUE_INSPECTOR','artwork inspection adapter'],['TURNSTILE_SECRET_KEY','abuse protection']])if(!env[key])missing.push(label);
 if(env.STATUE_SPENDING_APPROVED!=='true')missing.push('generation spending approval');
 if(env.STATUE_PRIVACY_APPROVED!=='true')missing.push('provider privacy configuration');
 if(env.STATUE_PROVIDER_BUDGET_VERIFIED!=='true')missing.push('provider account spending cap');
 if(env.STATUE_RETENTION_VERIFIED!=='true')missing.push('verified deletion schedule and lifecycle');
 if(!(Number(env.STATUE_ATTEMPT_RESERVE_MICROUSD)>0 && Number(env.STATUE_DAILY_BUDGET_MICROUSD)>=Number(env.STATUE_ATTEMPT_RESERVE_MICROUSD)))missing.push('approved generation budget');
 return {ready:missing.length===0&&env.STATUE_REVIEW_ENABLED==='true',livePurchases:false,fee:{amount:499,currency:'usd',approved:false},missing};
}
async function smallJson(request){const b=await boundedBytes(request,8192);try{return JSON.parse(new TextDecoder().decode(b));}catch{throw Object.assign(Error('INVALID_JSON'),{status:400});}}
async function owner(request){const token=request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];invariant(token,'UNAUTHORIZED',401);return digest(token);}
async function getSession(db,id,hash){const s=await db.prepare('SELECT * FROM ka_statue_sessions WHERE id=? AND owner_hash=? AND state!=? AND expires_at>?').bind(id,hash,'deleted',now()).first();invariant(s,'NOT_FOUND',404);return s;}
async function sameOrigin(request,env){const o=request.headers.get('Origin');invariant(o===(env.STATUE_ORIGIN||'https://kintsugiaurelius.com'),'ORIGIN_REJECTED',403);}
export async function reserveAttempt(db,s,requestKey,env){
 invariant(/^[a-zA-Z0-9_-]{16,80}$/.test(requestKey||''),'IDEMPOTENCY_KEY_REQUIRED');
 const previous=await db.prepare('SELECT * FROM ka_statue_attempts WHERE session_id=? AND request_key=?').bind(s.id,requestKey).first();
 if(previous)return {duplicate:true,...previous};
 const id=crypto.randomUUID(),day=new Date().toISOString().slice(0,10),reserve=Number(env.STATUE_ATTEMPT_RESERVE_MICROUSD),budget=Number(env.STATUE_DAILY_BUDGET_MICROUSD);
 invariant(Number.isSafeInteger(reserve)&&reserve>0&&Number.isSafeInteger(budget)&&budget>=reserve,'BUDGET_NOT_CONFIGURED',503);
 const q=[
  db.prepare('INSERT OR IGNORE INTO ka_statue_daily_budget (day) VALUES (?)').bind(day),
  db.prepare(`UPDATE ka_statue_sessions SET attempts=attempts+1,reserved_microusd=reserved_microusd+?,state='generating',approved_artwork=NULL WHERE id=? AND owner_hash=? AND state IN ('uploaded','review','rejected') AND attempts<? AND expires_at>? AND photo_key IS NOT NULL AND consent_at>? AND NOT EXISTS(SELECT 1 FROM ka_statue_attempts WHERE session_id=? AND request_key=?) AND EXISTS(SELECT 1 FROM ka_statue_daily_budget WHERE day=? AND reserved_microusd+?<=?)`).bind(reserve,s.id,s.owner_hash,MAX_ATTEMPTS,now(),now()-86400,s.id,requestKey,day,reserve,budget),
  db.prepare("INSERT INTO ka_statue_attempts (id,session_id,request_key,state,reserved_microusd,created_at) SELECT ?,?,?,'generating',?,? WHERE changes()=1").bind(id,s.id,requestKey,reserve,now()),
  db.prepare('UPDATE ka_statue_daily_budget SET attempts=attempts+1,reserved_microusd=reserved_microusd+? WHERE day=? AND EXISTS(SELECT 1 FROM ka_statue_attempts WHERE id=?)').bind(reserve,day,id)
 ];
 await db.batch(q);
 const result=await db.prepare('SELECT * FROM ka_statue_attempts WHERE session_id=? AND request_key=?').bind(s.id,requestKey).first();
 invariant(result,'GENERATION_LIMIT_OR_BUSY',409);return {...result,duplicate:result.id!==id};
}
async function challenge(token,request,env){
 invariant(typeof token==='string'&&token.length<=2048,'CHALLENGE_REQUIRED',403);
 const body=new URLSearchParams({secret:env.TURNSTILE_SECRET_KEY,response:token});
 const ip=request.headers.get('CF-Connecting-IP');if(ip)body.set('remoteip',ip);
 const r=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body,signal:AbortSignal.timeout(10000)});
 const v=await r.json();invariant(v.success===true&&v.hostname===new URL(env.STATUE_ORIGIN||'https://kintsugiaurelius.com').hostname&&v.action==='statue-session','CHALLENGE_FAILED',403);
}
export async function statueRoutes(request,env){
 const path=new URL(request.url).pathname;
 if(!path.startsWith('/statues/'))return null;
 try{
  if(path==='/statues/status'&&request.method==='GET')return response(readiness(env));
  // Neither feature flags nor credentials alone authorize expenses or public upload collection.
  invariant(readiness(env).ready,'STATUE_SETUP_INCOMPLETE',503);
  if(request.method!=='GET')await sameOrigin(request,env);
  const db=env.STATUE_DB;
  if(path==='/statues/sessions'&&request.method==='POST'){
   const data=await smallJson(request);const name=nameValue(data.name);
   invariant(data.permission===true&&data.processingConsent===true&&data.adult===true&&data.policyVersion===POLICY_VERSION,'CONSENT_REQUIRED');
   await challenge(data.challenge,request,env);
   const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
   const id=crypto.randomUUID();
   await db.prepare('INSERT INTO ka_statue_sessions (id,owner_hash,name,policy_version,consent_at,expires_at) VALUES (?,?,?,?,?,?)').bind(id,await digest(token),name,POLICY_VERSION,now(),now()+30*86400).run();
   return response({id,token,photoRetentionHours:24,artworkRetentionDays:30},201);
  }
  const match=path.match(/^\/statues\/sessions\/([a-f0-9-]{36})(?:\/(photo|generate|artwork|approve))?$/);
  invariant(match,'NOT_FOUND',404);const [,id,action]=match,hash=await owner(request),s=await getSession(db,id,hash);
  if(request.method==='DELETE'&&!action){
   // Revoke access first. Concurrent generation cannot publish after this transition.
   await db.prepare("UPDATE ka_statue_sessions SET state='deleted',photo_key=NULL,current_artwork=NULL,approved_artwork=NULL,name='' WHERE id=?").bind(id).run();
   let cursor;do{const list=await env.STATUE_IMAGES.list({prefix:id+'/',cursor});for(const o of list.objects)await env.STATUE_IMAGES.delete(o.key);cursor=list.truncated?list.cursor:undefined;}while(cursor);
   await db.batch(['ka_statue_previews','ka_statue_artwork','ka_statue_attempts'].map(t=>db.prepare(`DELETE FROM ${t} WHERE session_id=?`).bind(id)));
   return response({deleted:true});
  }
  if(request.method==='GET'&&!action)return response({id:s.id,name:s.name,state:s.state,attempts:s.attempts,attemptsRemaining:MAX_ATTEMPTS-s.attempts,artworkId:s.current_artwork,approvedArtwork:s.approved_artwork,expiresAt:s.expires_at});
  if(action==='photo'&&request.method==='PUT'){
   invariant(s.state==='created','PHOTO_ALREADY_SET',409);
   invariant(request.headers.get('Content-Type')==='image/png','PNG_REQUIRED');
   const image=cleanPng(await boundedBytes(request,12*1024*1024));const key=id+'/photo-'+crypto.randomUUID()+'.png';
   await env.STATUE_IMAGES.put(key,image.bytes,{httpMetadata:{contentType:'image/png'}});
   const update=await db.prepare("UPDATE ka_statue_sessions SET photo_key=?,state='uploaded' WHERE id=? AND state='created'").bind(key,id).run();
   if(update.meta.changes!==1){await env.STATUE_IMAGES.delete(key);invariant(false,'SESSION_CHANGED',409);}return response({uploaded:true});
  }
  if(action==='generate'&&request.method==='POST'){
   const data=await smallJson(request);
   invariant(data.correction===undefined||correctionOptions.includes(data.correction),'INVALID_CORRECTION');
   const previous=await db.prepare('SELECT * FROM ka_statue_attempts WHERE session_id=? AND request_key=?').bind(s.id,request.headers.get('Idempotency-Key')||'').first();
   if(previous)return response({attemptId:previous.id,state:previous.state,replayed:true},202);
   invariant(s.attempts===0?!data.correction:!!data.correction,'CORRECTION_SELECTION_REQUIRED');
   const attempt=await reserveAttempt(db,s,request.headers.get('Idempotency-Key'),env);
   if(attempt.duplicate)return response({attemptId:attempt.id,state:attempt.state,replayed:true},202);
   let storedKey;
   try{
    const photo=await env.STATUE_IMAGES.get(s.photo_key);invariant(photo,'PHOTO_EXPIRED',410);
    // Service binding receives private bytes; no public photo URL is issued.
    const generated=await env.STATUE_GENERATOR.fetch(new Request('https://internal/generate',{method:'POST',headers:{'Content-Type':'image/png','X-Statue-Name':encodeURIComponent(s.name),'X-Statue-Correction':data.correction||'','X-Statue-Attempt':attempt.id},body:photo.body}));
    invariant(generated.ok,'GENERATION_FAILED',503);
    const image=cleanPng(await boundedBytes(generated,24*1024*1024),{minEdge:1024});
    const imageHash=await digest(image.bytes);
    const inspect=await env.STATUE_INSPECTOR.fetch(new Request('https://internal/inspect',{method:'POST',headers:{'Content-Type':'image/png','X-Expected-Name':encodeURIComponent(s.name)},body:image.bytes}));
    invariant(inspect.ok,'INSPECTION_FAILED',503);const inspection=JSON.parse(new TextDecoder().decode(await boundedBytes(inspect,8192)));acceptInspection(inspection,s.name);
    const artworkId=crypto.randomUUID();storedKey=id+'/'+artworkId+'.png';
    await env.STATUE_IMAGES.put(storedKey,image.bytes,{httpMetadata:{contentType:'image/png'}});
    const result=await db.batch([
     db.prepare("UPDATE ka_statue_sessions SET current_artwork=?,state='review' WHERE id=? AND state='generating' AND expires_at>?").bind(artworkId,id,now()),
     db.prepare('INSERT INTO ka_statue_artwork (id,session_id,object_key,sha256,width,height,inspection_json,created_at) SELECT ?,?,?,?,?,?,?,? WHERE changes()=1').bind(artworkId,id,storedKey,imageHash,image.width,image.height,JSON.stringify(inspection),now()),
     db.prepare("UPDATE ka_statue_attempts SET state='completed',completed_at=? WHERE id=?").bind(now(),attempt.id)
    ]);
    invariant(result[0].meta.changes===1,'SESSION_REVOKED',410);
    return response({artworkId,width:image.width,height:image.height,state:'review'});
   }catch(error){
    if(storedKey)await env.STATUE_IMAGES.delete(storedKey);
    await db.batch([db.prepare("UPDATE ka_statue_sessions SET state='rejected',current_artwork=NULL WHERE id=? AND state='generating'").bind(id),db.prepare("UPDATE ka_statue_attempts SET state='failed',completed_at=? WHERE id=?").bind(now(),attempt.id)]);
    throw error;
   }
  }
  if(action==='artwork'&&request.method==='GET'){
   invariant(s.current_artwork,'ARTWORK_UNAVAILABLE',404);
   const art=await db.prepare('SELECT * FROM ka_statue_artwork WHERE id=? AND session_id=?').bind(s.current_artwork,id).first();
   invariant(art,'ARTWORK_UNAVAILABLE',404);const image=await env.STATUE_IMAGES.get(art.object_key);invariant(image,'ARTWORK_UNAVAILABLE',404);
   return new Response(image.body,{headers:{'Content-Type':'image/png','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'inline; filename="personalized-statue.png"'}});
  }
  if(action==='approve'&&request.method==='POST'){
   const d=await smallJson(request);invariant(d.artworkId===s.current_artwork&&d.approved===true&&d.likenessApproved===true,'CURRENT_ARTWORK_APPROVAL_REQUIRED');
   const result=await db.prepare("UPDATE ka_statue_sessions SET state='approved',approved_artwork=current_artwork WHERE id=? AND state='review' AND current_artwork=?").bind(id,d.artworkId).run();invariant(result.meta.changes===1,'ARTWORK_CHANGED',409);
   return response({approved:true,artworkId:d.artworkId,purchasesEnabled:false});
  }
  return response({error:'METHOD_NOT_ALLOWED'},405);
 }catch(e){return response({error:e.status?e.message:'STATUE_SERVICE_UNAVAILABLE'},e.status||503);}
}
export async function purgeExpired(env){
 if(!env.STATUE_DB||!env.STATUE_IMAGES)return;
 const rows=(await env.STATUE_DB.prepare("SELECT * FROM ka_statue_sessions WHERE (photo_key IS NOT NULL AND consent_at<?) OR expires_at<? OR state='deleted' LIMIT 100").bind(now()-86400,now()).all()).results;
 for(const s of rows){
  if(s.expires_at<now()||s.state==='deleted'){
   await env.STATUE_DB.prepare("UPDATE ka_statue_sessions SET state='deleted',name='',photo_key=NULL,current_artwork=NULL,approved_artwork=NULL WHERE id=?").bind(s.id).run();
   let cursor;do{const list=await env.STATUE_IMAGES.list({prefix:s.id+'/',cursor});for(const o of list.objects)await env.STATUE_IMAGES.delete(o.key);cursor=list.truncated?list.cursor:undefined;}while(cursor);
   await env.STATUE_DB.batch(['ka_statue_previews','ka_statue_artwork','ka_statue_attempts'].map(t=>env.STATUE_DB.prepare(`DELETE FROM ${t} WHERE session_id=?`).bind(s.id)));
   await env.STATUE_DB.prepare('DELETE FROM ka_statue_sessions WHERE id=?').bind(s.id).run();
  }else if(s.photo_key){await env.STATUE_IMAGES.delete(s.photo_key);await env.STATUE_DB.prepare('UPDATE ka_statue_sessions SET photo_key=NULL WHERE id=?').bind(s.id).run();}
 }
}
