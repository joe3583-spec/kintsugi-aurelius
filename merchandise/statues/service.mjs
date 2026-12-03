import {invariant,nameValue,acceptInspection,POLICY_VERSION,MAX_ATTEMPTS,correctionOptions} from './policy.mjs';
import {validatePng,digest,boundedBytes} from './png.mjs';
const now=()=>Math.floor(Date.now()/1000);
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
export function readiness(env) {
 const storageMissing=[];
 for(const [key,label] of [['STATUE_DB','isolated database'],['STATUE_IMAGES','private image storage'],['TURNSTILE_SECRET_KEY','abuse protection']])if(!env[key])storageMissing.push(label);
 if(env.STATUE_RETENTION_VERIFIED!=='true')storageMissing.push('verified deletion schedule and lifecycle');
 const missing=[...storageMissing];
 for(const [key,label] of [['STATUE_GENERATOR','approved image API adapter'],['STATUE_INSPECTOR','artwork inspection adapter']])if(!env[key])missing.push(label);
 if(env.STATUE_SPENDING_APPROVED!=='true')missing.push('generation spending approval');
 if(env.STATUE_PRIVACY_APPROVED!=='true')missing.push('provider privacy configuration');
 if(env.STATUE_PROVIDER_BUDGET_VERIFIED!=='true')missing.push('provider account spending cap');
 if(!env.STATUE_JOBS&&env.STATUE_SYNC_GENERATION!=='true')missing.push('durable generation workflow');
 if(!(Number(env.STATUE_ATTEMPT_RESERVE_MICROUSD)>0&&Number(env.STATUE_DAILY_BUDGET_MICROUSD)>=Number(env.STATUE_ATTEMPT_RESERVE_MICROUSD)))missing.push('approved generation budget');
 const enabled=env.STATUE_REVIEW_ENABLED==='true';
 return {ready:enabled&&missing.length===0,uploadsReady:enabled&&storageMissing.length===0,livePurchases:false,fee:{amount:499,currency:'usd',approved:false},missing,policyVersion:POLICY_VERSION,attemptLimit:MAX_ATTEMPTS,photoRetentionHours:24,artworkRetentionDays:30};
}
function allowedOrigins(request,env){const origins=[env.STATUE_ORIGIN||'https://kintsugiaurelius.com',...(env.STATUE_ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean)];return origins;}
function corsResponse(request,env,response){const headers=new Headers(response.headers),origin=request.headers.get('Origin');if(allowedOrigins(request,env).includes(origin)){headers.set('Access-Control-Allow-Origin',origin);headers.set('Vary','Origin');headers.set('Access-Control-Allow-Methods','GET, POST, PUT, DELETE, OPTIONS');headers.set('Access-Control-Allow-Headers','Authorization, Content-Type, Idempotency-Key, X-Statue-Review-Token');headers.set('Access-Control-Expose-Headers','Content-Type');headers.set('Access-Control-Max-Age','600');}return new Response(response.body,{status:response.status,headers});}
async function smallJson(request){const b=await boundedBytes(request,8192);try{return JSON.parse(new TextDecoder().decode(b));}catch{throw Object.assign(Error('INVALID_JSON'),{status:400});}}
async function owner(request){const token=request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];invariant(token,'UNAUTHORIZED',401);return digest(token);}
async function getSession(db,id,hash){const s=await db.prepare('SELECT * FROM ka_statue_sessions WHERE id=? AND owner_hash=? AND state!=? AND expires_at>?').bind(id,hash,'deleted',now()).first();invariant(s,'NOT_FOUND',404);return s;}
function sameOrigin(request,env){invariant(allowedOrigins(request,env).includes(request.headers.get('Origin')),'ORIGIN_REJECTED',403);}
function safeError(e){return e.status?e.message:'STATUE_SERVICE_UNAVAILABLE';}
export async function reserveAttempt(db,s,requestKey,env,requestHash){
 invariant(/^[a-zA-Z0-9_-]{16,80}$/.test(requestKey||''),'IDEMPOTENCY_KEY_REQUIRED');
 const previous=await db.prepare('SELECT * FROM ka_statue_attempts WHERE session_id=? AND request_key=?').bind(s.id,requestKey).first();
 if(previous){invariant(!requestHash||previous.request_hash===requestHash,'IDEMPOTENCY_CONFLICT',409);return {duplicate:true,...previous};}
 const id=crypto.randomUUID(),day=new Date().toISOString().slice(0,10),reserve=Number(env.STATUE_ATTEMPT_RESERVE_MICROUSD),budget=Number(env.STATUE_DAILY_BUDGET_MICROUSD);
 invariant(Number.isSafeInteger(reserve)&&reserve>0&&Number.isSafeInteger(budget)&&budget>=reserve,'BUDGET_NOT_CONFIGURED',503);
 await db.batch([
  db.prepare('INSERT OR IGNORE INTO ka_statue_daily_budget (day) VALUES (?)').bind(day),
  db.prepare(`UPDATE ka_statue_sessions SET attempts=attempts+1,reserved_microusd=reserved_microusd+?,state='generating',approved_artwork=NULL WHERE id=? AND owner_hash=? AND state IN ('uploaded','review','rejected') AND attempts<? AND expires_at>? AND photo_key IS NOT NULL AND consent_at>? AND NOT EXISTS(SELECT 1 FROM ka_statue_attempts WHERE session_id=? AND request_key=?) AND EXISTS(SELECT 1 FROM ka_statue_daily_budget WHERE day=? AND reserved_microusd+?<=?)`).bind(reserve,s.id,s.owner_hash,MAX_ATTEMPTS,now(),now()-86400,s.id,requestKey,day,reserve,budget),
  db.prepare("INSERT INTO ka_statue_attempts (id,session_id,request_key,state,reserved_microusd,created_at,request_hash,parent_artwork) SELECT ?,?,?,'generating',?,?,?,? WHERE changes()=1").bind(id,s.id,requestKey,reserve,now(),requestHash||null,s.current_artwork||null),
  db.prepare('UPDATE ka_statue_daily_budget SET attempts=attempts+1,reserved_microusd=reserved_microusd+? WHERE day=? AND EXISTS(SELECT 1 FROM ka_statue_attempts WHERE id=?)').bind(reserve,day,id)
 ]);
 const result=await db.prepare('SELECT * FROM ka_statue_attempts WHERE session_id=? AND request_key=?').bind(s.id,requestKey).first();
 invariant(result,'GENERATION_LIMIT_OR_BUSY',409);return {...result,duplicate:result.id!==id};
}
async function challenge(token,request,env){
 invariant(typeof token==='string'&&token.length<=2048,'CHALLENGE_REQUIRED',403);
 const body=new URLSearchParams({secret:env.TURNSTILE_SECRET_KEY,response:token}),ip=request.headers.get('CF-Connecting-IP');if(ip)body.set('remoteip',ip);
 const r=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body,signal:AbortSignal.timeout(10000)}),v=await r.json();
 invariant(v.success===true&&allowedOrigins(request,env).some(o=>new URL(o).hostname===v.hostname)&&v.action==='statue-session','CHALLENGE_FAILED',403);
}
async function readArtwork(db,images,id,sessionId){const art=await db.prepare('SELECT * FROM ka_statue_artwork WHERE id=? AND session_id=?').bind(id,sessionId).first();invariant(art,'ARTWORK_UNAVAILABLE',404);const image=await images.get(art.object_key);invariant(image,'ARTWORK_UNAVAILABLE',404);return {art,image};}
async function deleteObjects(bucket,id){let cursor;do{const list=await bucket.list({prefix:id+'/',cursor});for(const o of list.objects)await bucket.delete(o.key);cursor=list.truncated?list.cursor:undefined;}while(cursor);}
async function eraseSession(db,bucket,id){
 await db.prepare("UPDATE ka_statue_sessions SET state='deleted',photo_key=NULL,current_artwork=NULL,approved_artwork=NULL,name='' WHERE id=?").bind(id).run();
 await deleteObjects(bucket,id);
 await db.batch(['ka_statue_previews','ka_statue_artwork','ka_statue_attempts'].map(t=>db.prepare(`DELETE FROM ${t} WHERE session_id=?`).bind(id)));
}
export async function runGeneration(env,{sessionId,attemptId,correction}){
 const db=env.STATUE_DB;let storedKey;
 const s=await db.prepare("SELECT * FROM ka_statue_sessions WHERE id=? AND state='generating' AND expires_at>?").bind(sessionId,now()).first();
 invariant(s,'SESSION_REVOKED',410);
 const attempt=await db.prepare("SELECT * FROM ka_statue_attempts WHERE id=? AND session_id=? AND state='generating'").bind(attemptId,sessionId).first();invariant(attempt,'ATTEMPT_UNAVAILABLE',409);
 try{
  invariant(readiness(env).ready,'STATUE_SETUP_INCOMPLETE',503);
  invariant(s.consent_at>now()-86400&&s.photo_key,'PHOTO_EXPIRED',410);
  const photo=await env.STATUE_IMAGES.get(s.photo_key);invariant(photo,'PHOTO_EXPIRED',410);
  // A correction receives the original photograph AND the previous approved-by-inspection result.
  const form=new FormData();form.set('photo',new Blob([await photo.arrayBuffer?.()||await new Response(photo.body).arrayBuffer()],{type:'image/png'}),'photo.png');
  if(correction&&attempt.parent_artwork){const {image}=await readArtwork(db,env.STATUE_IMAGES,attempt.parent_artwork,sessionId);form.set('previous',new Blob([await image.arrayBuffer?.()||await new Response(image.body).arrayBuffer()],{type:'image/png'}),'previous.png');}
  form.set('name',s.name);if(correction)form.set('correction',correction);
  const generated=await env.STATUE_GENERATOR.fetch(new Request('https://internal/generate',{method:'POST',headers:{'X-Statue-Attempt':attemptId},body:form}));
  invariant(generated.ok,'GENERATION_FAILED',503);
  const usage=generated.headers.get('X-Statue-Usage');
  const image=await validatePng(await boundedBytes(generated,24*1024*1024),{minEdge:1024});
  const imageHash=await digest(image.bytes);
  const inspect=await env.STATUE_INSPECTOR.fetch(new Request('https://internal/inspect',{method:'POST',headers:{'Content-Type':'image/png','X-Expected-Name':encodeURIComponent(s.name)},body:image.bytes}));
  invariant(inspect.ok,'INSPECTION_FAILED',503);const inspection=JSON.parse(new TextDecoder().decode(await boundedBytes(inspect,8192)));acceptInspection(inspection,s.name);
  const artworkId=crypto.randomUUID();storedKey=sessionId+'/'+artworkId+'.png';
  await env.STATUE_IMAGES.put(storedKey,image.bytes,{httpMetadata:{contentType:'image/png'}});
  const result=await db.batch([
   db.prepare("UPDATE ka_statue_sessions SET current_artwork=?,state='review' WHERE id=? AND state='generating' AND expires_at>?").bind(artworkId,sessionId,now()),
   db.prepare('INSERT INTO ka_statue_artwork (id,session_id,object_key,sha256,width,height,inspection_json,created_at) SELECT ?,?,?,?,?,?,?,? WHERE changes()=1').bind(artworkId,sessionId,storedKey,imageHash,image.width,image.height,JSON.stringify(inspection),now()),
   db.prepare("UPDATE ka_statue_attempts SET state='completed',completed_at=?,usage_json=? WHERE id=?").bind(now(),usage&&usage.length<=4000?usage:null,attemptId)
  ]);
  invariant(result[0].meta.changes===1,'SESSION_REVOKED',410);
  return {artworkId,width:image.width,height:image.height,state:'review'};
 }catch(error){
  if(storedKey)await env.STATUE_IMAGES.delete(storedKey);
  await db.batch([db.prepare("UPDATE ka_statue_sessions SET state=CASE WHEN current_artwork IS NULL THEN 'rejected' ELSE 'review' END WHERE id=? AND state='generating'").bind(sessionId),db.prepare("UPDATE ka_statue_attempts SET state='failed',completed_at=?,error_code=? WHERE id=?").bind(now(),safeError(error),attemptId)]);
  throw error;
 }
}
function snapshot(s,latest){return {id:s.id,name:s.name,state:s.state,attempts:s.attempts,attemptsRemaining:MAX_ATTEMPTS-s.attempts,artworkId:s.current_artwork,approvedArtwork:s.approved_artwork,expiresAt:s.expires_at,latestAttempt:latest?{id:latest.id,state:latest.state,error:latest.error_code}:null};}
async function handle(request,env){
 const path=new URL(request.url).pathname;
 if(request.method==='OPTIONS'){sameOrigin(request,env);return new Response(null,{status:204});}
 if(path==='/statues/status'&&request.method==='GET')return json(readiness(env));
 invariant(env.STATUE_DB&&env.STATUE_IMAGES,'STATUE_SETUP_INCOMPLETE',503);
 if(request.method!=='GET')sameOrigin(request,env);
 const db=env.STATUE_DB;
 if(path==='/statues/sessions'&&request.method==='POST'){
  invariant(readiness(env).uploadsReady,'STATUE_SETUP_INCOMPLETE',503);
  const data=await smallJson(request),name=nameValue(data.name);
  invariant(data.permission===true&&data.processingConsent===true&&data.adult===true&&data.policyVersion===POLICY_VERSION,'CONSENT_REQUIRED');
  if(env.STATUE_PUBLIC_UPLOADS_APPROVED!=='true'){
   const supplied=request.headers.get('X-Statue-Review-Token');invariant(env.STATUE_REVIEW_TOKEN&&supplied&&await digest(supplied)===await digest(env.STATUE_REVIEW_TOKEN),'PRIVATE_REVIEW_ONLY',403);
  }
  await challenge(data.challenge,request,env);
  const ip=request.headers.get('CF-Connecting-IP');invariant(ip,'CLIENT_IDENTITY_UNAVAILABLE',503);
  const day=new Date().toISOString().slice(0,10),identity=await digest(ip+':'+day+':'+env.TURNSTILE_SECRET_KEY);
  const count=await db.prepare('INSERT INTO ka_statue_session_limits (identity_hash,day,sessions) VALUES (?,?,1) ON CONFLICT(identity_hash) DO UPDATE SET sessions=sessions+1 WHERE sessions<3 RETURNING sessions').bind(identity,day).first();invariant(count,'SESSION_LIMIT_REACHED',429);
  const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join(''),id=crypto.randomUUID();
  await db.prepare('INSERT INTO ka_statue_sessions (id,owner_hash,name,policy_version,consent_at,expires_at) VALUES (?,?,?,?,?,?)').bind(id,await digest(token),name,POLICY_VERSION,now(),now()+30*86400).run();
  return json({id,token,photoRetentionHours:24,artworkRetentionDays:30},201);
 }
 const match=path.match(/^\/statues\/sessions\/([a-f0-9-]{36})(?:\/(photo|generate|artwork|approve|attempts)(?:\/([a-f0-9-]{36}))?)?$/);
 invariant(match,'NOT_FOUND',404);const [,id,action,attemptId]=match,hash=await owner(request),s=await getSession(db,id,hash);
 if(request.method==='DELETE'&&!action){await eraseSession(db,env.STATUE_IMAGES,id);return json({deleted:true});}
 if(request.method==='GET'&&!action){const latest=await db.prepare('SELECT * FROM ka_statue_attempts WHERE session_id=? ORDER BY created_at DESC,rowid DESC LIMIT 1').bind(id).first();return json(snapshot(s,latest));}
 if(action==='attempts'&&request.method==='GET'&&attemptId){const a=await db.prepare('SELECT * FROM ka_statue_attempts WHERE session_id=? AND id=?').bind(id,attemptId).first();invariant(a,'NOT_FOUND',404);return json({id:a.id,state:a.state,error:a.error_code,artworkId:s.current_artwork});}
 if(action==='photo'&&request.method==='PUT'){
  invariant(readiness(env).uploadsReady,'STATUE_SETUP_INCOMPLETE',503);invariant(s.state==='created','PHOTO_ALREADY_SET',409);
  invariant(request.headers.get('Content-Type')==='image/png','PNG_REQUIRED');
  const image=await validatePng(await boundedBytes(request,12*1024*1024)),key=id+'/photo-'+crypto.randomUUID()+'.png';
  await env.STATUE_IMAGES.put(key,image.bytes,{httpMetadata:{contentType:'image/png'}});
  try{const update=await db.prepare("UPDATE ka_statue_sessions SET photo_key=?,state='uploaded' WHERE id=? AND state='created' AND expires_at>?").bind(key,id,now()).run();invariant(update.meta.changes===1,'SESSION_CHANGED',409);}catch(e){await env.STATUE_IMAGES.delete(key);throw e;}
  return json({uploaded:true});
 }
 if(action==='generate'&&request.method==='POST'){
  invariant(readiness(env).ready,'GENERATION_NOT_AVAILABLE',503);
  const data=await smallJson(request);invariant(data.correction===undefined||correctionOptions.includes(data.correction),'INVALID_CORRECTION');
  const requestHash=await digest(JSON.stringify({correction:data.correction||null,name:s.name}));
  const prior=await db.prepare('SELECT * FROM ka_statue_attempts WHERE session_id=? AND request_key=?').bind(s.id,request.headers.get('Idempotency-Key')||'').first();
  if(prior){invariant(prior.request_hash===requestHash,'IDEMPOTENCY_CONFLICT',409);return json({attemptId:prior.id,state:prior.state,replayed:true},202);}
  invariant(s.attempts===0?!data.correction:!!data.correction,'CORRECTION_SELECTION_REQUIRED');
  const attempt=await reserveAttempt(db,s,request.headers.get('Idempotency-Key'),env,requestHash);
  if(attempt.duplicate)return json({attemptId:attempt.id,state:attempt.state,replayed:true},202);
  const params={sessionId:id,attemptId:attempt.id,correction:data.correction};
  if(env.STATUE_JOBS){
   // Ambiguous job-creation failures remain reserved. Never retry a paid call blindly.
   await env.STATUE_JOBS.create({id:attempt.id,params});return json({attemptId:attempt.id,state:'generating'},202);
  }
  return json(await runGeneration(env,params));
 }
 if(action==='artwork'&&request.method==='GET'){
  invariant(s.current_artwork,'ARTWORK_UNAVAILABLE',404);const {image}=await readArtwork(db,env.STATUE_IMAGES,s.current_artwork,id);
  return new Response(image.body,{headers:{'Content-Type':'image/png','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'inline; filename="personalized-statue.png"'}});
 }
 if(action==='approve'&&request.method==='POST'){
  const d=await smallJson(request);invariant(d.artworkId===s.current_artwork&&d.approved===true&&d.likenessApproved===true,'CURRENT_ARTWORK_APPROVAL_REQUIRED');
  const {art}=await readArtwork(db,env.STATUE_IMAGES,s.current_artwork,id);acceptInspection(JSON.parse(art.inspection_json),s.name);
  const result=await db.prepare("UPDATE ka_statue_sessions SET state='approved',approved_artwork=current_artwork WHERE id=? AND state='review' AND current_artwork=?").bind(id,d.artworkId).run();invariant(result.meta.changes===1,'ARTWORK_CHANGED',409);
  return json({approved:true,artworkId:d.artworkId,purchasesEnabled:false});
 }
 return json({error:'METHOD_NOT_ALLOWED'},405);
}
export async function statueRoutes(request,env){
 if(!new URL(request.url).pathname.startsWith('/statues/'))return null;
 let result;try{result=await handle(request,env);}catch(e){result=json({error:safeError(e)},e.status||503);}return corsResponse(request,env,result);
}
export async function purgeExpired(env){
 if(!env.STATUE_DB||!env.STATUE_IMAGES)return;
 const db=env.STATUE_DB,rows=(await db.prepare("SELECT * FROM ka_statue_sessions WHERE (photo_key IS NOT NULL AND consent_at<?) OR expires_at<? OR state='deleted' LIMIT 100").bind(now()-86400,now()).all()).results;
 for(const s of rows){
  if(s.expires_at<now()||s.state==='deleted'){await eraseSession(db,env.STATUE_IMAGES,s.id);await db.prepare('DELETE FROM ka_statue_sessions WHERE id=?').bind(s.id).run();}
  else if(s.photo_key){await env.STATUE_IMAGES.delete(s.photo_key);await db.prepare('UPDATE ka_statue_sessions SET photo_key=NULL WHERE id=?').bind(s.id).run();}
 }
 await db.prepare('DELETE FROM ka_statue_session_limits WHERE day<?').bind(new Date().toISOString().slice(0,10)).run();
 // A timed-out durable job is ambiguous, so do not automatically regenerate it.
 await db.prepare("UPDATE ka_statue_attempts SET state='uncertain',error_code='GENERATION_STATUS_UNCERTAIN' WHERE state='generating' AND created_at<?").bind(now()-3600).run();
}
