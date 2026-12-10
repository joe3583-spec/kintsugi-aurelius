import {manuscriptRoute} from './manuscripts/manuscripts.mjs';
import {directoryPath,publicCreator,publicCreatorPage} from './directory.mjs';
import {applyPath,reviewQueue,membership,apply,studio,moderate} from './pilot.mjs';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { dashboard, views, records, creatorPage } from './views.mjs';

import {reviewSections, reviewPage, saveDecision} from './review.mjs';

import {ownerPath, acceptPath, creationForm, revokeForm, ownerAction, readForm, recipientForm, acceptInvitation} from './invitations.mjs';
import {policyKeys, policyCheck, evaluation} from './invite-policy.mjs';

import {reviewPath,reviewCatalog,reviewSelection,reviewReader,fetchReviewImage} from './comic-review.mjs';

let cachedIssuer;
let keySet;
function keys(issuer) {
  if (issuer !== cachedIssuer) {
    keySet = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer));
    cachedIssuer = issuer;
  }
  return keySet;
}

const headers = {
  'Cache-Control': 'private, no-store',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, nofollow'
};

function response(body, status, extra = {}) {
  return new Response(body, {status, headers: {...headers, ...extra}});
}

export async function serve(request, env, resolveKeys = keys) {
  const url = new URL(request.url);
  const applicant=url.pathname===applyPath;
  const publicSlug=url.pathname.match(/^\/creators\/([a-z0-9-]{1,110})$/)?.[1];
  const publicPage=url.pathname===directoryPath || Boolean(publicSlug);
  const recipient = url.pathname === acceptPath;
  const policy = [policyKeys,policyCheck].includes(url.pathname);
  if (url.origin !== 'https://kintsugiaurelius.com' || !(views.has(url.pathname) || recipient || applicant || publicPage || policy)) {
    return response('Page unavailable.', 404);
  }
  function render(result,title,wrapper=creatorPage,extra={}) {
    if (!result.html) return response(request.method==='HEAD'?null:result.body,result.status,result.headers);
    return response(request.method==='HEAD'?null:wrapper(result.html,result.title||title),200,{'Content-Type':'text/html; charset=utf-8',...extra});
  }
  if (publicPage) {
    try {return render(await publicCreator(request,env.CREATOR_DB,publicSlug),'Creators',publicCreatorPage,
      {'Content-Security-Policy':headers['Content-Security-Policy']+"; img-src 'self'"});}
    catch {return response('Profile unavailable.',503);}
  }
  if (!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.ACCESS_ISSUER)
      || !env.ACCESS_AUD || !env.OWNER_EMAIL) {
    return response('Owner access is unavailable.', 503);
  }
  if (policy) {
    try {return await evaluation(request,url.pathname,env,resolveKeys);} catch {return response('Unavailable.',403);}
  }
  const inviteReady = !!env.INVITE_AUD && env.INVITE_AUD !== env.ACCESS_AUD && Number(env.INVITE_SEAT_BUDGET)>0;
  if (recipient && !inviteReady) return response('Creator invitations are unavailable.',503);
  if (applicant && (!env.APPLICANT_AUD || [env.INVITE_AUD,env.ACCESS_AUD].includes(env.APPLICANT_AUD))) return response('Creator applications are unavailable.',503);
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return response('Authentication required.', 401);
  let subject,email;
  try {
    const {payload} = await jwtVerify(token, resolveKeys(env.ACCESS_ISSUER), {
      issuer: env.ACCESS_ISSUER, audience: recipient ? env.INVITE_AUD : applicant ? env.APPLICANT_AUD : env.ACCESS_AUD, algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat', 'sub', 'email', 'type']
    });
    subject = payload.sub;
    email = typeof payload.email==='string' ? payload.email.toLowerCase() : '';
    if (typeof subject !== 'string' || !subject || payload.type !== 'app' || typeof payload.email !== 'string'
        || !email || (!recipient && !applicant && email !== env.OWNER_EMAIL.toLowerCase())) {
      return response('Access denied.', 403);
    }
  } catch {
    return response('Access denied.', 403);
  }
  try {
    if (url.pathname==='/admin/manuscripts') {
      return await manuscriptRoute(request,env.CREATOR_DB,{id:subject,admin:true});
    }
    const openDesk=recipient&&request.method==='POST'&&request.headers.get('Content-Type')?.split(';')[0]==='text/plain';
    if (recipient && (openDesk||request.headers.get('X-KA-Review')==='1'||url.searchParams.get('desk')==='manuscripts')) {
      const member=await membership(env.CREATOR_DB,subject,email);
      if (member?.status!=='active') return response('Active creator account required.',403);
      if(openDesk){
        if(request.headers.get('Origin')!==url.origin||Number(request.headers.get('Content-Length')||100)>60||(await request.text()).trim()!=='open=manuscripts')return response('Reopen your creator account.',403);
        return await manuscriptRoute(new Request(url.origin+'/creator-invite?desk=manuscripts'),env.CREATOR_DB,{id:member.id,active:true,admin:false});
      }
      return await manuscriptRoute(request,env.CREATOR_DB,{id:member.id,active:true,admin:false});
    }
    if (applicant) return render(await apply(request,env.CREATOR_DB,token,{email,sub:subject}),'Creator application');
    if (recipient) {
      const member=await membership(env.CREATOR_DB,subject,email);
      if (member) {
        return render(await studio(request,env.CREATOR_DB,token,member),'Creator account');
      }
    }
    if (url.pathname===reviewQueue) {
      const result=await moderate(request,env.CREATOR_DB,token,subject);
      if (result.html) result.html=await dashboard(url,env.CREATOR_DB,result.html);
      return render(result,'Profiles and work',html=>html);
    }
  } catch {return response('Creator service temporarily unavailable.',503);}
  if (url.pathname===reviewPath) {
    if (!['GET','HEAD'].includes(request.method)) return response(null,405,{Allow:'GET, HEAD'});
    const specific=['episode','page','image'].some(key=>url.searchParams.has(key));
    const selection=reviewSelection(url.searchParams);
    if (specific && !selection) return response('Comic page unavailable.',404);
    try {
      if (url.searchParams.has('image')) {
        if (url.searchParams.get('image')!=='1') return response(null,404);
        const image=await fetchReviewImage(selection,env.CREATOR_DB,request.method);
        return response(image.body,200,{'Content-Type':'image/jpeg','Content-Length':image.headers.get('Content-Length')});
      }
      const nonce=specific?crypto.randomUUID():null;
      const html=await dashboard(url,env.CREATOR_DB,specific?reviewReader(selection,nonce):reviewCatalog());
      return response(request.method==='HEAD'?null:html,200,{'Content-Type':'text/html; charset=utf-8',
        'Content-Security-Policy':headers['Content-Security-Policy']+"; img-src 'self'"+(nonce?`; script-src 'nonce-${nonce}'`:'')});
    } catch {return response('Comic review is temporarily unavailable.',503);}
  }
  const ownerInvites = url.pathname===ownerPath && inviteReady;
  if (recipient || ownerInvites) {
    try {
      let result;
      if (request.method==='POST' && (recipient || url.searchParams.get('manage')==='1')) {
        const parsed=await readForm(request);
        result=parsed.form ? (recipient ? await acceptInvitation(parsed.form,env.CREATOR_DB,token,{email,sub:subject}) :
          await ownerAction(parsed.form,env.CREATOR_DB,token,subject,Number(env.INVITE_SEAT_BUDGET))) : parsed;
      } else if (request.method==='GET'||request.method==='HEAD') {
        if (recipient) result=await recipientForm(env.CREATOR_DB,token,email);
        else if (url.searchParams.has('revoke')) result=await revokeForm(env.CREATOR_DB,url.searchParams.get('revoke'),token);
        else result={html:await creationForm(token)+await records(env.CREATOR_DB,views.get(ownerPath),url)};
      } else return response('Method unavailable.',405);
      if (!result.html) return response(request.method==='HEAD'?null:result.body,result.status,result.headers);
      const html=recipient ? creatorPage(result.html) : await dashboard(url,env.CREATOR_DB,result.html);
      return response(request.method==='HEAD'?null:html,200,{'Content-Type':'text/html; charset=utf-8'});
    } catch {return response('Invitation service unavailable.',503);}
  }
  const section = reviewSections.get(url.pathname);
  const record = url.searchParams.get('record');
  const isDetail = section && record !== null;
  if (!['GET','HEAD'].includes(request.method) && !(isDetail && request.method === 'POST')) {
    return response('Method unavailable.', 405, {Allow:isDetail ? 'GET, HEAD, POST' : 'GET, HEAD'});
  }
  try {
    let detail;
    if (isDetail) {
      const row = await env.CREATOR_DB.prepare(section.query).bind(record).first();
      if (!row) return response('Record unavailable.',404);
      if (request.method === 'POST') {
        const result = await saveDecision(request,env.CREATOR_DB,section,url.pathname,row,token,subject);
        return response(result.body,result.status,result.headers);
      }
      detail = await reviewPage(section,url.pathname,row,token);
    }
    const html = await dashboard(url, env.CREATOR_DB, detail);
    return response(request.method === 'HEAD' ? null : html, 200, {'Content-Type': 'text/html; charset=utf-8'});
  } catch {
    return response('Creator records are temporarily unavailable.', 503);
  }
}

export default { fetch(request, env) { return serve(request, env); } };
