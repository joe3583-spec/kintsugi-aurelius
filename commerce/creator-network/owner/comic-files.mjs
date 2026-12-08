import {createRemoteJWKSet,jwtVerify} from 'jose';
import {editions} from './comic-editions.mjs';
import {publisher,filesOrigin,grantType} from './comic-review.mjs';

const publicKeys=createRemoteJWKSet(new URL('/creator-invite-policy/keys',publisher));
const privacy={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
export async function serveFiles(request,env,keys=publicKeys) {
  const {pathname,origin}=new URL(request.url);
  const match=/^\/pages\/([1-9]\d*)\/([1-9]\d{0,2})$/.exec(pathname);
  const edition=editions.get(match?.[1]);
  const range=edition?.pages[Number(match?.[2])-1];
  const empty=status=>new Response(null,{status,headers:privacy});
  if(origin!==filesOrigin || !range) return empty(404);
  if(request.method!=='GET' && request.method!=='HEAD') return empty(405);
  const header=request.headers.get('Authorization')||'';
  if(!header.startsWith('Bearer ')) return empty(401);
  try {
    const {payload}=await jwtVerify(header.slice(7),keys,{issuer:publisher,audience:filesOrigin,typ:grantType,
      algorithms:['RS256'],maxTokenAge:'30s',requiredClaims:['exp','iat','path']});
    if(payload.path!==pathname) return empty(403);
  } catch {return empty(403);}
  const [offset,length]=range;
  const object=request.method==='HEAD'?await env.FILES.head(edition.key):await env.FILES.get(edition.key,{range:{offset,length}});
  if(!object || object.size<offset+length) return empty(503);
  return new Response(request.method==='HEAD'?null:object.body,{headers:{...privacy,'Content-Type':'image/jpeg','Content-Length':String(length)}});
}
export default {fetch(request,env){return serveFiles(request,env);}};
