import {validatePng,boundedBytes,digest} from './provider/png.mjs';
import {nameValue,correctionOptions,acceptInspection,POLICY_VERSION,invariant} from './provider/policy.mjs';
import {studioHTML,CLIENT} from './ui.mjs';
import {normalizeMerchandise,approvedArtworkForMerchandise} from './merchandise-intents.mjs';
import {previewConfig,previewClaim,previewVersion} from './merch-preview.mjs';
const COOKIE='__Host-ka_studio', enc=new TextEncoder(),week=7*86400, now=()=>Math.floor(Date.now()/1000),random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
const ids=/^[a-f0-9]{64}$/,sid=/^cs_(live|test)_[A-Za-z0-9_]{16,200}$/;
const headers={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=()', 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' blob: https://kintsugiaurelius.com; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"};
const reply=(v,status=200,h={})=>new Response(typeof v==='string'?v:JSON.stringify(v),{status,headers:{...headers,'Content-Type':typeof v==='string'?'text/html; charset=utf-8':'application/json; charset=utf-8',...h}});
const q=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
const run=(env,sql,...args)=>q(env,sql,...args).run();
const first=(env,sql,...args)=>q(env,sql,...args).first();
const cookie=token=>`${COOKIE}=${token}; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30*86400}`;
function origin(req){invariant(req.headers.get('Origin')===new URL(req.url).origin,'Please reload this page and try again.',403);}
async function data(req,max=2048){try{return JSON.parse(new TextDecoder().decode(await boundedBytes(req,max)));}catch(e){if(e.status)throw e;invariant(false,'Invalid request.',400);}}
async function limit(req,env,scope,max,period=86400){
 invariant(env.RATE_SALT,'Studio temporarily unavailable.',503);const time=now(),key=await digest(env.RATE_SALT+':'+scope+':'+(req.headers.get('CF-Connecting-IP')||'unknown')+':'+Math.floor(time/period));
 if(env.LIMITER)invariant((await env.LIMITER.limit({key})).success,'Please wait before trying again.',429);
 const row=await first(env,'INSERT INTO studio_limits(key,n,expires_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET n=n+1 WHERE n<? RETURNING n',key,time+period*2,max);
 invariant(row,'Too many requests. Please try again later.',429);
}
async function session(req,env){const t=(req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);if(!ids.test(t||''))return null;return first(env,'SELECT workspace_id FROM studio_sessions WHERE token_hash=? AND expires_at>?',await digest(t),now());}
async function auth(req,env){const s=await session(req,env);invariant(s,'Open or restore your private studio first.',401);return s.workspace_id;}
async function own(env,workspace,id){invariant(ids.test(id||''),'Project not found.',404);const a=await first(env,'SELECT * FROM studio_artworks WHERE id=? AND workspace_id=?',id,workspace);invariant(a,'Project not found.',404);return a;}
async function paid(env,id){return first(env,"SELECT p.session_id FROM studio_payments p WHERE p.artwork_id=? AND p.mode=? AND NOT EXISTS(SELECT 1 FROM studio_revocations r WHERE r.payment_intent=p.payment_intent) LIMIT 1",id,env.MODE==='test'?'test':'live');}
function photoPresent(a){return !!a.photo_key&&!a.photo_deleted_at&&a.photo_expires_at>now();}
// Legacy standalone artwork payments are sandbox-only. Live generation must use the future merchandise order flow.
export function ready(env){if(env.MODE!=='test')return false;try{const u=new URL(env.PAYMENT_LINK_URL);return env.PERSONALIZED_MERCHANDISE_READY==='true'&&env.GENERATION_ENABLED==='true'&&env.PROVIDER_VERIFIED==='true'&&env.TAX_SETUP_VERIFIED==='true'&&/^taxreg_[A-Za-z0-9]+$/.test(env.TAX_REGISTRATION_ID||'')&&/^plink_[A-Za-z0-9]+$/.test(env.PAYMENT_LINK_ID||'')&&!!env.STRIPE_WEBHOOK_SECRET&&!!env.JOBS&&!!env.PROVIDER&&u.origin==='https://buy.stripe.com'&&!u.search&&!u.hash&&(!u.pathname.startsWith('/test_')===(env.MODE!=='test'));}catch{return false;}}
async function readMerchandise(env,id){const row=await first(env,'SELECT products_json FROM studio_merchandise_selections WHERE artwork_id=?',id);return row?normalizeMerchandise(JSON.parse(row.products_json),{allowRetired:true}).filter(x=>x.product!=='desk-mat'):[];}
async function describe(env,a){
 const hasPhoto=photoPresent(a),p=!!await paid(env,a.id),items=await readMerchandise(env,a.id),claim=await previewClaim(env,a.id);
 const pre=!!claim,approved=!!(claim?.approved_at&&claim.approved_result_key===a.result_key&&claim.approved_sha256);
 return {merchandise:items,artworkReadyForMerchandise:approvedArtworkForMerchandise(a,p||approved),
 merchandisePurchasing:false,merchandisePreview:pre,canPreviewMerchandise:!p&&!pre&&hasPhoto&&previewConfig(env,items).enabled&&!a.revoked&&!a.approved_at&&a.attempts===0&&!a.checkout_policy_at&&!['queued','generating'].includes(a.state),
 id:a.id,name:a.name,state:a.state,attempts:a.attempts,paid:p,revoked:!!a.revoked,hasPhoto,
 photoExpiresAt:a.photo_expires_at,photo:hasPhoto?`/api/projects/${a.id}/photo?revision=${a.photo_revision}`:null,
 preview:a.result_key&&!a.revoked&&(p||pre)?`/api/projects/${a.id}/preview`:null,
 download:a.approved_at&&p&&!pre&&!a.revoked?`/api/projects/${a.id}/download`:null,
 approved:!!a.approved_at,inspectionPassed:!!a.inspection_pass,
 canGenerate:hasPhoto&&p&&!pre&&!a.revoked&&!a.approved_at&&a.attempts<3&&!['queued','generating'].includes(a.state)&&ready(env),
 canPay:hasPhoto&&!p&&!pre&&!a.revoked&&ready(env)};
}
async function upload(req,env,w,id){
 await limit(req,env,'upload',20);const day=Math.floor(now()/86400);invariant(await first(env,'INSERT INTO studio_limits(key,n,expires_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET n=n+1 WHERE n<100 RETURNING n','uploads-global-'+day,now()+172800),'Today’s upload capacity has been reached. Please try again tomorrow.',429);invariant(req.headers.get('Content-Type')==='image/png','Choose a PNG or JPEG photo through the upload form.',415);invariant(req.headers.get('X-Photo-Consent')===POLICY_VERSION,'Photo permission is required.',400);
 const name=nameValue(decodeURIComponent(req.headers.get('X-Pedestal-Name')||''));const a=id?await own(env,w,id):null;
 if(a)invariant(!a.approved_at&&!a.revoked&&!['queued','generating'].includes(a.state)&&!photoPresent(a),'Delete the existing photo before uploading a replacement.',409);
 const image=await validatePng(await boundedBytes(req,6*1024*1024),{maxPixels:4194304});
 if(a&&a.photo_key)await deletePhoto(env,a);
 const project=id||random(),key=`${w}/${project}/photo-${random()}.png`,time=now();
 await env.FILES.put(key,image.bytes,{httpMetadata:{contentType:'image/png'}});
 try{let row;if(a){row=await first(env,"UPDATE studio_artworks SET photo_key=?,photo_revision=photo_revision+1,photo_expires_at=?,photo_deleted_at=NULL,consent_at=?,consent_version=?,state=CASE WHEN result_key IS NULL THEN 'saved' ELSE 'needs_correction' END WHERE id=? AND workspace_id=? AND (photo_deleted_at IS NOT NULL OR photo_expires_at<=?) AND state NOT IN ('queued','generating') AND (SELECT COUNT(*) FROM studio_artworks WHERE workspace_id=? AND photo_deleted_at IS NULL AND photo_expires_at>?)<3 RETURNING id",key,time+week,time,POLICY_VERSION,project,w,time,w,time);}else{row=await first(env,"INSERT INTO studio_artworks(id,workspace_id,name,created_at,consent_version,consent_at,photo_key,photo_expires_at) SELECT ?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM studio_artworks WHERE workspace_id=?)<10 AND (SELECT COUNT(*) FROM studio_artworks WHERE workspace_id=? AND photo_deleted_at IS NULL AND photo_expires_at>?)<3 RETURNING id",project,w,name,time,POLICY_VERSION,time,key,time+week,w,w,time);}invariant(row,'This studio can hold three active photos and ten projects. Delete an unused photo, or contact support if the project limit is reached.',409);}catch(e){await env.FILES.delete(key);throw e;}
 return reply({project:await describe(env,await own(env,w,project))},201);
}
async function deletePhoto(env,a){
 const key=a.photo_delete_pending||a.photo_key;
 await run(env,"UPDATE studio_artworks SET photo_deleted_at=COALESCE(photo_deleted_at,?),photo_delete_pending=?,state=CASE WHEN state IN ('queued','generating') THEN 'cancelled' ELSE state END,active_job=NULL WHERE id=?",now(),key,a.id);
 if(key)await env.FILES.delete(key);
 await run(env,'UPDATE studio_artworks SET photo_delete_pending=NULL WHERE id=?',a.id);
 return reply({deleted:true,message:'The source photo has been removed from your studio storage. Existing photo links no longer work. Generated artwork is kept separately.'});
}
async function media(req,env,a,type,url){
 if(type==='photo'){invariant(photoPresent(a)&&url.searchParams.get('revision')===String(a.photo_revision),'Photo deleted or expired.',410);}else{const claim=await previewClaim(env,a.id);invariant(!a.revoked&&(claim?type==='preview':await paid(env,a.id)),'Purchaser access required.',403);if(type==='download')invariant(a.approved_at,'Approve your statue before downloading it.',409);invariant(a.result_key,'Artwork is not available yet.',404);}
 const key=type==='photo'?a.photo_key:a.result_key;const file=await env.FILES.get(key);invariant(file,'Image is unavailable.',404);
 // Recheck the tombstone after the object read so a deletion racing the read cannot restore access.
 const latest=await first(env,'SELECT * FROM studio_artworks WHERE id=?',a.id);
 if(type==='photo')invariant(photoPresent(latest)&&latest.photo_key===key,'Photo deleted or expired.',410);else invariant(!latest.revoked,'Purchaser access required.',403);
 return new Response(file.body,{headers:{...headers,'Content-Type':'image/png','Content-Disposition':`${type==='download'?'attachment':'inline'}; filename="Kintsugi_Aurelius_Statue.png"`}});
}
async function enqueue(req,env,a){
 const d=await data(req),merch=d.merchandisePreview===true,items=merch?await readMerchandise(env,a.id):[],cfg=previewConfig(env,items);
 invariant(merch?cfg.enabled:ready(env),'Statue generation is not open yet. Your saved photo is private and no payment is taken.',503);
 invariant(photoPresent(a),'Upload a source photo first.',409);
 const prior=await previewClaim(env,a.id);
 invariant(!a.revoked&&(merch?(!prior&&!a.checkout_policy_at&&a.attempts===0&&!await paid(env,a.id)):(!prior&&await paid(env,a.id))),'This project is not eligible for creation.',merch?409:402);
 invariant(!['queued','generating'].includes(a.state),'Creation is already pending.',409);
 const correction=d.correction||null;invariant(!correction||correctionOptions.includes(correction),'Choose a listed correction.',400);invariant(a.attempts===0?!correction:!!correction,'Choose a correction for another attempt.',400);
 const id=random(),time=now(),day=Math.floor(time/86400);
 const budget=merch?" AND checkout_policy_at IS NULL AND NOT EXISTS(SELECT 1 FROM studio_merch_preview_claims WHERE artwork_id=studio_artworks.id) AND ?+COALESCE((SELECT SUM(amount_cents) FROM studio_merch_preview_claims WHERE day=?),0)<=?":'';
 const results=await env.DB.batch([
 q(env,"UPDATE studio_artworks SET state='queued',attempts=attempts+1,active_job=?,inspection_pass=0 WHERE id=? AND photo_revision=? AND photo_deleted_at IS NULL AND photo_expires_at>? AND attempts<? AND approved_at IS NULL AND revoked=0 AND state NOT IN ('queued','generating')"+budget+" RETURNING id",id,a.id,a.photo_revision,time,merch?1:3,...(merch?[cfg.cost,day,cfg.daily]:[])),
 q(env,"INSERT INTO studio_jobs(id,artwork_id,photo_revision,source_key,correction,state,created_at) SELECT ?,id,photo_revision,photo_key,?,'queued',? FROM studio_artworks WHERE id=? AND active_job=?",id,correction,time,a.id,id),
 ...(merch?[q(env,'INSERT INTO studio_merch_preview_claims(job_id,artwork_id,day,amount_cents,products_json,created_at) SELECT id,artwork_id,?,?,?,? FROM studio_jobs WHERE id=?',day,cfg.cost,JSON.stringify(items),time,id)]:[])
 ]);invariant(results[0].results?.length,'A creation is pending, approved, out of attempts, or today’s preview capacity is reached.',409);
 try{await env.JOBS.send({job:id});}catch{await run(env,"UPDATE studio_jobs SET state='queue_failed',error='Queue unavailable' WHERE id=? AND state='queued'",id);await run(env,"UPDATE studio_artworks SET state='failed',active_job=NULL,attempts=CASE WHEN ? THEN attempts ELSE attempts-1 END WHERE id=? AND active_job=? AND state='queued'",merch?1:0,a.id,id);invariant(false,merch?'Preview could not be queued. Contact support; no payment was taken.':'Creation could not be queued. Your attempt was not used.',503);}
 return reply({queued:true},202);
}
export async function verify(raw,header,secret,time=now()){
 if(!secret||!header||header.length>2048)return false;const values=header.split(',').map(x=>x.trim().split('=')),times=values.filter(x=>x[0]==='t');if(times.length!==1||!/^\d+$/.test(times[0][1])||Math.abs(time-Number(times[0][1]))>300)return false;
 const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);for(const [k,v]of values){if(k!=='v1'||!/^[a-f0-9]{64}$/i.test(v||''))continue;if(await crypto.subtle.verify('HMAC',key,Uint8Array.from(v.match(/../g),x=>parseInt(x,16)),enc.encode(times[0][1]+'.'+raw)))return true;}return false;
}
async function webhook(req,env){
 invariant(env.STRIPE_WEBHOOK_SECRET,'Payment connection unavailable.',503);const raw=new TextDecoder().decode(await boundedBytes(req,262144));invariant(await verify(raw,req.headers.get('Stripe-Signature'),env.STRIPE_WEBHOOK_SECRET),'Invalid signature.',400);let e;try{e=JSON.parse(raw);}catch{invariant(false,'Invalid event.',400);}
 invariant(/^evt_[A-Za-z0-9]+$/.test(e.id||'')&&e.livemode===(env.MODE!=='test'),'Wrong payment mode.',400);if(await first(env,'SELECT id FROM studio_events WHERE id=?',e.id))return reply({received:true});const s=e.data?.object,statements=[];
 if(['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(e.type)){
  const id=/^statue_([a-f0-9]{64})$/.exec(s?.client_reference_id||'')?.[1];const valid=env.MODE==='test'&&id&&sid.test(s.id||'')&&s.id.startsWith(env.MODE==='test'?'cs_test_':'cs_live_')&&s.object==='checkout.session'&&s.livemode===e.livemode&&s.mode==='payment'&&s.status==='complete'&&s.payment_status==='paid'&&s.currency==='usd'&&s.amount_subtotal===499&&s.payment_link===env.PAYMENT_LINK_ID&&/^pi_[A-Za-z0-9]+$/.test(s.payment_intent||'')&&s.automatic_tax?.enabled===true&&s.automatic_tax?.status==='complete'&&Number.isSafeInteger(s.total_details?.amount_tax)&&s.total_details.amount_tax>=0&&(s.total_details.amount_discount||0)===0&&(s.total_details.amount_shipping||0)===0&&s.amount_total===499+s.total_details.amount_tax;
  if(valid){statements.push(q(env,'INSERT OR IGNORE INTO studio_payments(session_id,artwork_id,payment_intent,amount,mode,paid_at) SELECT ?,id,?,?,?,? FROM studio_artworks WHERE id=? AND checkout_policy_at IS NOT NULL',s.id,s.payment_intent,499,env.MODE==='test'?'test':'live',now(),id));statements.push(q(env,"UPDATE studio_artworks SET revoked=1 WHERE id=? AND EXISTS(SELECT 1 FROM studio_revocations WHERE payment_intent=?)",id,s.payment_intent));}
 }else if(e.type==='charge.dispute.created'||e.type==='charge.refunded'&&Number(s?.amount_refunded)>0){invariant(/^pi_[A-Za-z0-9]+$/.test(s?.payment_intent||''),'Payment reference missing.',503);statements.push(q(env,'INSERT OR IGNORE INTO studio_revocations(payment_intent,reason,created_at) VALUES(?,?,?)',s.payment_intent,e.type,now()));statements.push(q(env,"UPDATE studio_artworks SET revoked=1,active_job=NULL,state='revoked' WHERE id IN(SELECT artwork_id FROM studio_payments WHERE payment_intent=?)",s.payment_intent));}
 statements.push(q(env,'INSERT OR IGNORE INTO studio_events(id,created_at) VALUES(?,?)',e.id,now()));await env.DB.batch(statements);return reply({received:true});
}
export async function consume(message,env){
 const id=message.body?.job;if(!ids.test(id||''))return;const job=await first(env,"UPDATE studio_jobs SET state='running' WHERE id=? AND state='queued' RETURNING *",id);if(!job)return;
 const a=await first(env,'SELECT * FROM studio_artworks WHERE id=?',job.artwork_id),claim=a?await previewClaim(env,a.id):null;
 const allowed=()=>claim?claim.job_id===id&&previewConfig(env,JSON.parse(claim.products_json)).enabled:ready(env);
 const permitted=async()=>claim?allowed():!!await paid(env,a?.id);
 const valid=()=>allowed()&&a&&a.active_job===id&&a.photo_revision===job.photo_revision&&photoPresent(a)&&!a.revoked;
 if(!valid()||!await permitted()){await run(env,"UPDATE studio_jobs SET state='cancelled',finished_at=? WHERE id=?",now(),id);if(a)await run(env,"UPDATE studio_artworks SET state='cancelled',active_job=NULL WHERE id=? AND active_job=?",a.id,id);return;}
 await run(env,"UPDATE studio_artworks SET state='generating' WHERE id=? AND active_job=?",a.id,id);
 let resultKey=null;
 try{
  const original=await env.FILES.get(job.source_key);invariant(original,'Source photo is unavailable.',410);const form=new FormData();form.set('photo',new Blob([await original.arrayBuffer()],{type:'image/png'}),'photo.png');form.set('name',a.name);if(job.correction){form.set('correction',job.correction);if(a.result_key){const previous=await env.FILES.get(a.result_key);if(previous)form.set('previous',new Blob([await previous.arrayBuffer()],{type:'image/png'}),'previous.png');}}
  const response=await env.PROVIDER.fetch(new Request('https://internal/generate',{method:'POST',body:form}));invariant(response.ok,'Generation did not complete. An attempt was used.',503);const usage=response.headers.get('X-Statue-Usage');const image=await validatePng(await boundedBytes(response,24*1024*1024),{minEdge:1024});
  const checkpoint=await first(env,'SELECT * FROM studio_artworks WHERE id=?',a.id);if(checkpoint.active_job!==id||checkpoint.photo_revision!==job.photo_revision||!photoPresent(checkpoint)||checkpoint.revoked){await run(env,"UPDATE studio_jobs SET state='cancelled',finished_at=? WHERE id=?",now(),id);return;}
  const inspection=await env.PROVIDER.fetch(new Request('https://internal/inspect',{method:'POST',headers:{'Content-Type':'image/png','X-Expected-Name':encodeURIComponent(a.name)},body:image.bytes}));invariant(inspection.ok,'Artwork inspection could not finish. An attempt was used.',503);const checked=await inspection.json();let pass=false;try{acceptInspection(checked,a.name);pass=true;}catch{}
  const fresh=await first(env,'SELECT * FROM studio_artworks WHERE id=?',a.id);if(fresh.active_job!==id||fresh.photo_revision!==job.photo_revision||!photoPresent(fresh)||fresh.revoked||!await permitted()){await run(env,"UPDATE studio_jobs SET state='cancelled',finished_at=? WHERE id=?",now(),id);return;}
  resultKey=`${a.workspace_id}/${a.id}/result-${id}.png`;await env.FILES.put(resultKey,image.bytes,{httpMetadata:{contentType:'image/png'}});
  const finalized=await first(env,'UPDATE studio_artworks SET result_key=?,inspection_pass=?,state=?,active_job=NULL WHERE id=? AND active_job=? AND photo_revision=? AND photo_deleted_at IS NULL AND photo_expires_at>? AND revoked=0 RETURNING id',resultKey,pass?1:0,pass?'ready':'needs_correction',a.id,id,job.photo_revision,now());if(!finalized){await env.FILES.delete(resultKey);resultKey=null;}
  await run(env,'UPDATE studio_jobs SET state=?,finished_at=?,usage_json=?,result_key=? WHERE id=?',finalized?'done':'cancelled',now(),JSON.stringify({generation:usage,inspection:inspection.headers.get('X-Statue-Usage')}),resultKey,id);
  if(finalized&&a.result_key&&a.result_key!==resultKey)await env.FILES.delete(a.result_key);
 }catch{
  await run(env,"UPDATE studio_jobs SET state='failed',finished_at=?,error='Creation or inspection failed; do not automatically retry a potentially billed call.' WHERE id=?",now(),id);await run(env,"UPDATE studio_artworks SET state='failed',active_job=NULL WHERE id=? AND active_job=?",a.id,id);
 }
}
export async function cleanup(env){const {results}=await q(env,'SELECT * FROM studio_artworks WHERE (photo_key IS NOT NULL AND photo_deleted_at IS NULL AND photo_expires_at<=?) OR photo_delete_pending IS NOT NULL LIMIT 100',now()).all();for(const a of results)await deletePhoto(env,a);await run(env,'DELETE FROM studio_sessions WHERE expires_at<?',now());await run(env,'DELETE FROM studio_limits WHERE expires_at<?',now());}
export default {
 async fetch(req,env){try{
  const u=new URL(req.url),path=u.pathname;
  if(path==='/health'&&req.method==='GET')return reply({ok:true,uploads:env.UPLOADS_ENABLED==='true',generation:ready(env),mode:env.MODE==='test'?'sandbox':'live'});
  if(path==='/app.js'&&req.method==='GET')return reply(CLIENT,200,{'Content-Type':'text/javascript; charset=utf-8'});
  if(path==='/'&&req.method==='GET')return reply(studioHTML(env));
  if(path==='/webhooks/stripe'&&req.method==='POST')return await webhook(req,env);
  if(['POST','PUT','DELETE'].includes(req.method)){origin(req);await limit(req,env,'mutation',40,60);}
  if(path==='/api/start'&&req.method==='POST'){
   if(await session(req,env))return reply({existing:true});invariant(env.UPLOADS_ENABLED==='true','Photo uploads are temporarily unavailable.',503);await limit(req,env,'workspaces',5);const w=random(),recovery=random(),token=random();await env.DB.batch([q(env,'INSERT INTO studio_workspaces(id,recovery_hash,created_at) VALUES(?,?,?)',w,await digest(recovery),now()),q(env,'INSERT INTO studio_sessions(token_hash,workspace_id,expires_at) VALUES(?,?,?)',await digest(token),w,now()+30*86400)]);return reply({recovery},201,{'Set-Cookie':cookie(token)});
  }
  if(path==='/api/restore'&&req.method==='POST'){await limit(req,env,'restore',10);const d=await data(req);invariant(ids.test(d.recovery||''),'Invalid recovery code.',400);const w=await first(env,'SELECT id FROM studio_workspaces WHERE recovery_hash=?',await digest(d.recovery));invariant(w,'Recovery code not found.',401);const token=random();await run(env,'INSERT INTO studio_sessions(token_hash,workspace_id,expires_at) VALUES(?,?,?)',await digest(token),w.id,now()+30*86400);return reply({restored:true},200,{'Set-Cookie':cookie(token)});}
  if(path==='/api/session'&&req.method==='GET'){const s=await session(req,env);if(!s)return reply({authenticated:false,mode:env.MODE,price:env.MODE==='test'?499:null,creationIncludedInMerchandise:true,merchandisePurchasing:false,merchPreviewEnabled:env.MERCH_PREVIEW_ENABLED==='true',generation:ready(env),uploads:env.UPLOADS_ENABLED==='true'});const {results}=await q(env,'SELECT * FROM studio_artworks WHERE workspace_id=? ORDER BY created_at DESC',s.workspace_id).all();return reply({authenticated:true,mode:env.MODE,price:env.MODE==='test'?499:null,creationIncludedInMerchandise:true,merchandisePurchasing:false,merchPreviewEnabled:env.MERCH_PREVIEW_ENABLED==='true',generation:ready(env),uploads:env.UPLOADS_ENABLED==='true',projects:await Promise.all(results.map(a=>describe(env,a)))});}
  const w=await auth(req,env);
  if(path==='/api/upload'&&req.method==='POST'){invariant(env.UPLOADS_ENABLED==='true','Photo uploads are temporarily unavailable.',503);return await upload(req,env,w);}
  const match=/^\/api\/projects\/([a-f0-9]{64})\/(photo|preview|download|generate|approve|checkout|merchandise)$/.exec(path);invariant(match,'Not found.',404);const [,id,action]=match,a=await own(env,w,id);
  if(['photo','preview','download'].includes(action)&&req.method==='GET')return await media(req,env,a,action,u);
  if(action==='merchandise'&&req.method==='GET')return reply({items:await readMerchandise(env,id),artworkReady:(await describe(env,a)).artworkReadyForMerchandise,purchasing:false});
  if(action==='merchandise'&&req.method==='PUT'){
   invariant(!a.revoked,'This project is unavailable. Contact support.',409);const d=await data(req);
   let items;try{items=normalizeMerchandise(d.items);}catch(e){invariant(false,e.message,400);}
   await run(env,'INSERT INTO studio_merchandise_selections(artwork_id,products_json,updated_at) VALUES(?,?,?) ON CONFLICT(artwork_id) DO UPDATE SET products_json=excluded.products_json,updated_at=excluded.updated_at',id,JSON.stringify(items),now());
   return reply({items,artworkReady:(await describe(env,a)).artworkReadyForMerchandise,purchasing:false});
  }
  if(action==='photo'&&req.method==='DELETE')return await deletePhoto(env,a);
  if(action==='photo'&&req.method==='PUT'){invariant(env.UPLOADS_ENABLED==='true','Photo uploads are temporarily unavailable.',503);return await upload(req,env,w,id);}
  if(action==='generate'&&req.method==='POST')return await enqueue(req,env,a);
  if(action==='approve'&&req.method==='POST'){
   const claim=await previewClaim(env,id);
   if(claim){invariant(!a.revoked&&a.result_key&&a.inspection_pass&&['ready','approved'].includes(a.state),'This merchandise artwork must pass inspection before approval.',409);const sha=await previewVersion(env,a),t=now();invariant(sha,'The artwork is unavailable.',409);
    const r=await env.DB.batch([q(env,"UPDATE studio_artworks SET approved_at=COALESCE(approved_at,?),state='approved' WHERE id=? AND result_key=? AND inspection_pass=1 AND revoked=0 AND state IN ('ready','approved') RETURNING id",t,id,a.result_key),q(env,"UPDATE studio_merch_preview_claims SET approved_result_key=?,approved_sha256=?,approved_at=COALESCE(approved_at,?) WHERE artwork_id=? AND EXISTS(SELECT 1 FROM studio_artworks WHERE id=? AND result_key=? AND approved_at IS NOT NULL AND revoked=0) RETURNING artwork_id",a.result_key,sha,t,id,id,a.result_key)]);
    invariant(r[0].results?.length&&r[1].results?.length,'The artwork changed. Refresh before approving.',409);return reply({approved:true,merchandise:true,checkoutAvailable:false});}
   invariant(await paid(env,id)&&!a.revoked&&a.result_key&&a.inspection_pass&&['ready','approved'].includes(a.state),'This statue must pass inspection and payment must be confirmed before approval.',409);await run(env,"UPDATE studio_artworks SET approved_at=COALESCE(approved_at,?),state='approved' WHERE id=?",now(),id);return reply({approved:true});}
  if(action==='checkout'&&req.method==='POST'){invariant(!await previewClaim(env,id),'Merchandise checkout is not yet available.',503);invariant(ready(env),'Payments are not open yet. No charge has been made.',503);invariant(photoPresent(a)&&!a.revoked,'Upload a source photo first.',409);invariant(!await paid(env,id),'This statue is already paid. No additional payment is needed.',409);const d=await data(req);invariant(d.policy==='final-sale-v1','Review and acknowledge the final-sale policy first.',400);invariant(await first(env,'UPDATE studio_artworks SET checkout_policy_at=? WHERE id=? AND NOT EXISTS(SELECT 1 FROM studio_merch_preview_claims WHERE artwork_id=?) RETURNING id',now(),id,id),'Merchandise preview already claimed.',409);const url=new URL(env.PAYMENT_LINK_URL);url.searchParams.set('client_reference_id','statue_'+id);return reply({url:url.href});}
  return reply({error:'Method not allowed.'},405);
 }catch(e){return reply({error:e.status?e.message:'Studio temporarily unavailable. Please try again.'},e.status||503);}},
 async queue(batch,env){for(const message of batch.messages){try{await consume(message,env);message.ack();}catch{message.retry({delaySeconds:60});}}},
 async scheduled(event,env,ctx){ctx.waitUntil(cleanup(env));}
};

