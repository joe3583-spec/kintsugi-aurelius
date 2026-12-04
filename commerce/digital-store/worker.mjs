import { BOOKS } from './catalog.mjs';
import { APP_JS, libraryHTML, buyHTML } from './ui.mjs';
import {taxReady, taxedLink, completedTax} from './tax-policy.mjs';

const COOKIE = '__Host-ka_access';
const AGE = 30 * 86400;
const enc = new TextEncoder();
const allowedSites = new Set(['https://kintsugiaurelius.com','https://www.kintsugiaurelius.com']);
const formats = new Set(['ebook','audiobook','bundle']);
const commonHeaders = {
 'Cache-Control':'no-store, private', 'X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer', 'X-Frame-Options':'DENY',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src https://kintsugiaurelius.com; media-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
 'Permissions-Policy':'camera=(), microphone=(), geolocation=()'
};
function response(body,status=200,headers={}) {return new Response(body,{status,headers:{...commonHeaders,...headers}});}
function json(value,status=200,headers={}) {return response(JSON.stringify(value),status,{'Content-Type':'application/json; charset=utf-8',...headers});}
function html(value,status=200) {return response(value,status,{'Content-Type':'text/html; charset=utf-8'});}
const cookieToken = req => (req.headers.get('Cookie') || '').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
const randomToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
export const sha256 = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
const mode = env => env.MODE === 'test' ? 'test' : 'live';
const sessionPattern = /^cs_(live|test)_[A-Za-z0-9_]{16,200}$/;
function links(env) {try {const v=JSON.parse(env.PAYMENT_LINKS || '{}');return v && typeof v==='object' && !Array.isArray(v)?v:{};} catch{return {};}}
function validLink(value) {try {const u=new URL(value?.url);return /^plink_[A-Za-z0-9]+$/.test(value?.id || '') && u.protocol==='https:' && u.hostname==='buy.stripe.com' && !u.username && !u.password && u.port==='';}catch{return false;}}
function configured(env,book,format) {const link=links(env)[book+'/'+format];return !(BOOKS[book]?.audioReviewComplete===false && format!=='ebook') && env.SALES_ENABLED==='true' && taxReady(env) && taxedLink(link) && Boolean(env.STRIPE_WEBHOOK_SECRET) && Boolean(env.DB) && Boolean(env.FILES) && validLink(link) && (env.READY_BOOKS || '').split(',').includes(book);}
function correctOrigin(req) {return req.headers.get('Origin')===new URL(req.url).origin;}
async function boundedBody(req,max=262144) {
 const declared=Number(req.headers.get('Content-Length'));
 if(Number.isFinite(declared)&&declared>max)throw new Error('Body too large');
 if(!req.body)return '';
 const reader=req.body.getReader();let size=0;const chunks=[];
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw new Error('Body too large');}chunks.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}return new TextDecoder().decode(bytes);
}
export async function verifySignature(raw,header,secret,now=Math.floor(Date.now()/1000)) {
 if(!secret||!header||header.length>2048)return false;
 const parts=header.split(',').map(s=>s.trim().split('='));
 const times=parts.filter(p=>p[0]==='t');if(times.length!==1||!/^\d+$/.test(times[0][1]))return false;
 const t=Number(times[0][1]);if(!Number.isSafeInteger(t)||Math.abs(now-t)>300)return false;
 const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 for(const [name,value] of parts){if(name!=='v1'||!/^([a-f0-9]{2}){32}$/i.test(value||''))continue;const sig=Uint8Array.from(value.match(/../g),x=>parseInt(x,16));if(await crypto.subtle.verify('HMAC',key,sig,enc.encode(t+'.'+raw)))return true;}
 return false;
}
function verifiedPurchase(session,env) {
 if(session?.object!=='checkout.session'||!sessionPattern.test(session.id||'')||session.id.split('_')[1]!==mode(env)||session.livemode!==(mode(env)==='live')||session.status!=='complete'||session.mode!=='payment'||session.payment_status!=='paid'||session.currency!=='usd'||!/^pi_[A-Za-z0-9]+$/.test(session.payment_intent||''))return null;
 const matches=Object.entries(links(env)).filter(([,link])=>validLink(link)&&link.id===session.payment_link);
 if(matches.length!==1)return null;
 const [sku]=matches[0];const [book,format]=sku.split('/');const amount=BOOKS[book]?.prices[format];
 if(!amount||!formats.has(format)||session.amount_subtotal!==amount||!Number.isSafeInteger(session.amount_total)||session.amount_total<amount||(session.total_details?.amount_discount||0)!==0||!completedTax(session))return null;
 if(session.metadata?.sku&&session.metadata.sku!==sku)return null;
 return {id:session.id,book,format,amount,paymentIntent:session.payment_intent};
}
async function webhook(req,env) {
 if(!env.STRIPE_WEBHOOK_SECRET||!env.DB)return json({error:'Payment connection pending'},503);
 let raw;try{raw=await boundedBody(req);}catch{return json({error:'Invalid request'},413);}
 if(!await verifySignature(raw,req.headers.get('Stripe-Signature'),env.STRIPE_WEBHOOK_SECRET))return json({error:'Invalid signature'},400);
 let event;try{event=JSON.parse(raw);}catch{return json({error:'Invalid event'},400);}
 if(!/^evt_[A-Za-z0-9]+$/.test(event.id||'')||event.livemode!==(mode(env)==='live'))return json({error:'Wrong payment mode'},400);
 if(await env.DB.prepare('SELECT id FROM webhook_events WHERE id = ?').bind(event.id).first())return json({received:true});
 const obj=event.data?.object;const now=Math.floor(Date.now()/1000);const statements=[];
 if(['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)){
  const p=verifiedPurchase(obj,env);
  if(p)statements.push(env.DB.prepare('INSERT INTO orders(session_id,book,format,amount,currency,payment_intent,mode,paid_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(session_id) DO NOTHING').bind(p.id,p.book,p.format,p.amount,'usd',p.paymentIntent,mode(env),now));
 }else if(event.type==='charge.refunded'||event.type==='charge.dispute.created'){
  if(event.type==='charge.dispute.created'||Number(obj?.amount_refunded)>0){
   if(!/^pi_[A-Za-z0-9]+$/.test(obj?.payment_intent||''))return json({error:'Payment reference missing'},503);
   statements.push(env.DB.prepare('INSERT INTO revocations(payment_intent,reason,created_at) VALUES(?,?,?) ON CONFLICT(payment_intent) DO NOTHING').bind(obj.payment_intent,event.type,now));
  }
 }
 statements.push(env.DB.prepare('INSERT INTO webhook_events(id,processed_at) VALUES(?,?) ON CONFLICT(id) DO NOTHING').bind(event.id,now));
 await env.DB.batch(statements);
 return json({received:true});
}
async function sessionHash(req,env) {
 const token=cookieToken(req);if(!/^[a-f0-9]{64}$/.test(token||''))return null;
 const hash=await sha256(token);const row=await env.DB.prepare('SELECT token_hash FROM sessions WHERE token_hash = ? AND expires_at > ?').bind(hash,Math.floor(Date.now()/1000)).first();return row?hash:null;
}
async function claim(req,env) {
 if(!correctOrigin(req))return json({error:'Invalid origin'},403);
 if(env.CLAIM_LIMITER){const key=await sha256(req.headers.get('CF-Connecting-IP')||'unknown');if(!(await env.CLAIM_LIMITER.limit({key})).success)return json({error:'Please wait a minute before trying again.'},429);}
 let data;try{data=JSON.parse(await boundedBody(req,1024));}catch{return json({error:'Invalid access link'},400);}
 const sid=data.session;if(!sessionPattern.test(sid||'')||sid.split('_')[1]!==mode(env))return json({error:'Invalid access link'},400);
 const order=await env.DB.prepare('SELECT o.session_id FROM orders o WHERE o.session_id = ? AND o.mode = ? AND NOT EXISTS (SELECT 1 FROM revocations r WHERE r.payment_intent=o.payment_intent)').bind(sid,mode(env)).first();
 if(!order)return json({pending:true,message:'Payment has not been confirmed. If you just paid, try again shortly. For help, contact kintsugiaurelius@gmail.com.'},202);
 let hash=await sessionHash(req,env);let token=null;const statements=[];
 if(!hash){token=randomToken();hash=await sha256(token);statements.push(env.DB.prepare('INSERT INTO sessions(token_hash,expires_at) VALUES(?,?)').bind(hash,Math.floor(Date.now()/1000)+AGE));}
 statements.push(env.DB.prepare('INSERT INTO grants(token_hash,session_id) VALUES(?,?) ON CONFLICT(token_hash,session_id) DO NOTHING').bind(hash,sid));
 await env.DB.batch(statements);
 return json({unlocked:true},200,token?{'Set-Cookie':`${COOKIE}=${token}; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=${AGE}`}:{ });
}
const canEbook = f => f==='ebook'||f==='bundle';
const canAudio = f => f==='audiobook'||f==='bundle';
async function orderFor(req,env,sid) {
 const hash=await sessionHash(req,env);if(!hash)return null;
 return env.DB.prepare('SELECT o.* FROM orders o JOIN grants g ON g.session_id=o.session_id WHERE g.token_hash = ? AND o.session_id = ? AND o.mode = ? AND NOT EXISTS (SELECT 1 FROM revocations r WHERE r.payment_intent=o.payment_intent)').bind(hash,sid,mode(env)).first();
}
async function library(req,env) {
 const hash=await sessionHash(req,env);if(!hash)return json({purchases:[]});
 const {results}=await env.DB.prepare('SELECT o.* FROM orders o JOIN grants g ON g.session_id=o.session_id WHERE g.token_hash = ? AND o.mode = ? AND NOT EXISTS (SELECT 1 FROM revocations r WHERE r.payment_intent=o.payment_intent) ORDER BY o.paid_at DESC').bind(hash,mode(env)).all();
 return json({purchases:results.filter(o=>BOOKS[o.book]).map(o=>{const b=BOOKS[o.book];return {id:o.session_id,book:o.book,title:b.title,narrator:b.narrator,cover:b.cover,format:o.format,ebook:canEbook(o.format)?`/download/${o.session_id}/ebook`:null,audio:canAudio(o.format)&&b.audio?`/download/${o.session_id}/audio`:null,tracks:canAudio(o.format)?b.tracks.map((t,i)=>({title:t.title,url:`/media/${o.session_id}/${i}`,download:`/download/${o.session_id}/track/${i}`})):[]};})});
}
export function parseRange(header,size) {
 if(!header)return null;const m=/^bytes=(\d*)-(\d*)$/.exec(header);if(!m||(!m[1]&&!m[2])||!Number.isSafeInteger(size)||size<=0)return false;
 let start,end;if(!m[1]){const n=Number(m[2]);if(!Number.isSafeInteger(n)||n<=0)return false;start=Math.max(0,size-n);end=size-1;}else{start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),size-1):size-1;}
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start)return false;return {offset:start,length:end-start+1};
}
async function streamObject(req,env,key,type,name,attachment) {
 const head=await env.FILES.head(key);if(!head)return json({error:'File temporarily unavailable. Please contact support.'},503);
 const range=parseRange(req.headers.get('Range'),head.size);if(range===false)return response(null,416,{'Accept-Ranges':'bytes','Content-Range':`bytes */${head.size}`});
 const headers={'Content-Type':type,'Accept-Ranges':'bytes','Content-Length':String(range?range.length:head.size),'Content-Disposition':`${attachment?'attachment':'inline'}; filename="${name}"`};
 if(range)headers['Content-Range']=`bytes ${range.offset}-${range.offset+range.length-1}/${head.size}`;
 if(req.method==='HEAD')return response(null,range?206:200,headers);
 const file=await env.FILES.get(key,range?{range}:{});if(!file)return json({error:'File temporarily unavailable'},503);
 return response(file.body,range?206:200,headers);
}
async function privateFile(req,env,url) {
 const segments=url.pathname.split('/').filter(Boolean);const sid=segments[1];
 if(!sessionPattern.test(sid||''))return json({error:'Not found'},404);
 const order=await orderFor(req,env,sid);if(!order)return json({error:'Purchaser access required'},403);
 const book=BOOKS[order.book];if(!book)return json({error:'Not found'},404);
 if(segments[0]==='download'&&segments[2]==='ebook'&&segments.length===3&&canEbook(order.format))return streamObject(req,env,book.ebook,'application/epub+zip',book.ebookName,true);
 if(segments[0]==='download'&&segments[2]==='audio'&&segments.length===3&&canAudio(order.format)&&book.audio)return streamObject(req,env,book.audio,book.audioType||'audio/mpeg',book.audioName,true);
 const index=segments[0]==='media'?segments[2]:segments[2]==='track'?segments[3]:null;
 if(!canAudio(order.format)||!/^\d{1,3}$/.test(index||'')||segments.length!==(segments[0]==='media'?3:4))return json({error:'Not found'},404);
 const track=book.tracks[Number(index)];if(!track)return json({error:'Not found'},404);
 return streamObject(req,env,track.key,track.type,track.name,segments[0]==='download');
}
export default {async fetch(req,env) {
 try {
  const url=new URL(req.url);const path=url.pathname;
  if(path==='/api/catalog'&&req.method==='GET'){
   const products=Object.entries(BOOKS).flatMap(([book,b])=>Object.keys(b.prices).map(format=>({sku:book+'/'+format,amount:b.prices[format],currency:'usd',available:configured(env,book,format),url:configured(env,book,format)?new URL(`/buy/${book}/${format}`,url.origin).href:null})));
   const origin=req.headers.get('Origin');return json({products},200,allowedSites.has(origin)?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{});
  }
  if(path==='/health'&&req.method==='GET')return json({ok:true,mode:mode(env),salesEnabled:env.SALES_ENABLED==='true',taxReady:taxReady(env),checkoutReady:Object.keys(BOOKS).every(b=>Object.keys(BOOKS[b].prices).every(f=>configured(env,b,f)))});
  if(path==='/webhooks/stripe')return req.method==='POST'?await webhook(req,env):json({error:'Method not allowed'},405);
  if(path==='/api/claim')return req.method==='POST'?await claim(req,env):json({error:'Method not allowed'},405);
  if(path==='/api/library')return req.method==='GET'?await library(req,env):json({error:'Method not allowed'},405);
  if(path==='/app.js'&&req.method==='GET')return response(APP_JS,200,{'Content-Type':'text/javascript; charset=utf-8'});
  if(['/', '/library', '/access'].includes(path)&&['GET','HEAD'].includes(req.method))return html(req.method==='HEAD'?null:libraryHTML());
  const buy=/^\/buy\/([a-z-]+)\/(ebook|audiobook|bundle)$/.exec(path);
  if(buy&&req.method==='GET'&&BOOKS[buy[1]]){
   const [,book,format]=buy;
   if(!configured(env,book,format))return html(buyHTML(BOOKS[book],format),503);
   return response(null,303,{'Location':links(env)[book+'/'+format].url});
  }
  if((path.startsWith('/media/')||path.startsWith('/download/'))&&['GET','HEAD'].includes(req.method))return await privateFile(req,env,url);
  return json({error:'Not found'},404);
 } catch {console.error(JSON.stringify({event:'digital_store_request_failed'}));return json({error:'Temporarily unavailable. Please try again.'},503);}
}};

