import { createRemoteJWKSet, jwtVerify } from 'jose';
import { dashboard, views } from './views.mjs';

import {reviewSections, reviewPage, saveDecision} from './review.mjs';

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
  if (url.origin !== 'https://kintsugiaurelius.com' || !views.has(url.pathname)) {
    return response('Page unavailable.', 404);
  }
  if (!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.ACCESS_ISSUER)
      || !env.ACCESS_AUD || !env.OWNER_EMAIL) {
    return response('Owner access is unavailable.', 503);
  }
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return response('Authentication required.', 401);
  let subject;
  try {
    const {payload} = await jwtVerify(token, resolveKeys(env.ACCESS_ISSUER), {
      issuer: env.ACCESS_ISSUER, audience: env.ACCESS_AUD, algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat', 'sub', 'email', 'type']
    });
    subject = payload.sub;
    if (typeof subject !== 'string' || !subject || payload.type !== 'app' || typeof payload.email !== 'string'
        || payload.email.toLowerCase() !== env.OWNER_EMAIL.toLowerCase()) {
      return response('Access denied.', 403);
    }
  } catch {
    return response('Access denied.', 403);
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
