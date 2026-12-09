import {calculateJwkThumbprint, exportJWK, generateKeyPair, importJWK, jwtVerify, SignJWT} from 'jose';
import {boundedText,openInvite} from './invitations.mjs';

const base = '/creator-invite-policy/';
export const policyKeys = base+'keys';
export const policyCheck = base+'evaluate';

export async function signingKey(db) {
  const select = () => db.prepare('SELECT private_jwk FROM invite_policy_signing_key WHERE id=1').first();
  let row = await select();
  if (!row) {
    const {privateKey}=await generateKeyPair('RS256',{extractable:true});
    const jwk=await exportJWK(privateKey);
    await db.prepare('INSERT OR IGNORE INTO invite_policy_signing_key VALUES(1,?)').bind(JSON.stringify(jwk)).run();
    row=await select();
  }
  return JSON.parse(row.private_jwk);
}

export async function evaluation(request,path,env,keys) {
  const db=env.CREATOR_DB;
  if (path===policyKeys && request.method==='GET') {
    const {kty,n,e}=await signingKey(db);
    const pub={kty,n,e,alg:'RS256',use:'sig'};
    pub.kid=await calculateJwkThumbprint(pub);
    return Response.json({keys:[pub]},{headers:{'Cache-Control':'public, max-age=300'}});
  }
  if (path!==policyCheck || request.method!=='POST') return new Response(null,{status:405});
  if (!request.headers.get('Content-Type')?.includes('application/json')) return new Response(null,{status:415});
  const body=await boundedText(request,65536);
  if (body===null) return new Response(null,{status:413});
  const {token}=JSON.parse(body);
  if (typeof token!=='string' || token.length>64000) return new Response(null,{status:403});
  const {payload}=await jwtVerify(token,keys(env.ACCESS_ISSUER),{algorithms:['RS256'],requiredClaims:['exp','nonce','identity']});
  if (typeof payload.identity?.email!=='string'||!payload.nonce||typeof payload.nonce!=='string'||payload.nonce.length>512)
    return new Response(null,{status:403});
  const row=await db.prepare(`SELECT 1 AS eligible FROM invitations WHERE email=? AND ${openInvite} UNION ALL SELECT 1 FROM creators c JOIN applications a ON a.id=c.application_id WHERE c.status='active' AND lower(a.email)=? LIMIT 1`)
    .bind(payload.identity.email.toLowerCase(),payload.identity.email.toLowerCase()).first();
  const jwk=await signingKey(db);
  const kid=await calculateJwkThumbprint(jwk);
  const answer=await new SignJWT({success:Boolean(row),nonce:payload.nonce}).setProtectedHeader({alg:'RS256',kid})
    .setIssuedAt().setExpirationTime('60s').sign(await importJWK(jwk,'RS256'));
  return Response.json({token:answer},{headers:{'Cache-Control':'no-store'}});
}
