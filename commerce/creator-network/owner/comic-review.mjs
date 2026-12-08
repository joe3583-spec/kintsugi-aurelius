import {calculateJwkThumbprint, importJWK, SignJWT} from 'jose';
import {signingKey} from './invite-policy.mjs';
import {editions} from './comic-editions.mjs';
import {pageTurns} from './comic-page-turns.mjs';

export const reviewPath='/admin/comics';
export const filesOrigin='https://ka-owner-comic-files.joe3583.workers.dev';
export const publisher='https://kintsugiaurelius.com';
export const grantType='ka-comic-page+jwt';
const freeTitles=['Business as Usual','Cold Start'];

export function reviewCatalog() {
  const link=(number,title,href)=>`<li><a href="${href}">Episode ${number} · ${title}</a></li>`;
  const free=freeTitles.map((title,i)=>link(i+1,title,'/comic-reader.html?episode='+(i+1)));
  const paid=Array.from(editions,([id,book])=>link(id,book.title,reviewPath+'?episode='+id));
  return '<h2>DUMPERS · Season 1</h2><ol class="comic-list">'+[...free,...paid].join('')+'</ol>';
}

export function reviewSelection(params) {
  const episode=params.get('episode');
  const book=editions.get(episode);
  const page=params.get('page') ?? '1';
  if(!book || !/^[1-9]\d{0,2}$/.test(page) || Number(page)>book.pages.length) return null;
  return {book,episode,page:Number(page)};
}

export function reviewReader({book,episode,page},nonce) {
  const count=book.pages.length;
  const url=n=>reviewPath+'?episode='+episode+'&amp;page='+n;
  const control=(step,text)=>{
    const target=page+step;
    const destination=target<1||target>count?'aria-disabled="true"':`href="${url(target)}"`;
    return `<a data-step="${step}" ${destination}>${text}</a>`;
  };
  const pager=announce=>`<div class="comic-controls">${control(-1,'Previous page')}<span data-counter ${announce?'aria-live="polite"':''}>Page ${page} of ${count}</span>${control(1,'Next page')}</div>`;
  return `<a href="${reviewPath}">All comics</a><h2>Episode ${episode} · ${book.title}</h2>
<section data-comic-reader data-page="${page}" data-total="${count}" data-title="${book.title}" aria-label="Comic reader">
${pager(true)}<img class="comic-art" width="656" height="1024" src="${url(page)}&amp;image=1" alt="${book.title}, page ${page} of ${count}">${pager(false)}<p role="alert"></p></section>
<script nonce="${nonce}">${pageTurns}</script>`;
}

export async function fetchReviewImage(selection,db,method,send=fetch) {
  const path='/pages/'+selection.episode+'/'+selection.page;
  const jwk=await signingKey(db);
  const kid=await calculateJwkThumbprint(jwk);
  const grant=await new SignJWT({path}).setProtectedHeader({alg:'RS256',typ:grantType,kid})
    .setIssuer(publisher).setAudience(filesOrigin).setIssuedAt().setExpirationTime('30s').sign(await importJWK(jwk,'RS256'));
  const remote=await send(filesOrigin+path,{method,redirect:'manual',headers:{Authorization:'Bearer '+grant}});
  if(remote.status!==200 || remote.headers.get('Content-Type')!=='image/jpeg') throw new Error('Page unavailable');
  return remote;
}
