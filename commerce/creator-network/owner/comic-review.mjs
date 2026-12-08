import {calculateJwkThumbprint, importJWK, SignJWT} from 'jose';
import {signingKey} from './invite-policy.mjs';
import {editions} from './comic-editions.mjs';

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

export function reviewReader({book,episode,page}) {
  const count=book.pages.length;
  const url=n=>reviewPath+'?episode='+episode+'&amp;page='+n;
  const prev=page>1?`<a rel="prev" href="${url(page-1)}">Previous page</a>`:'';
  const next=page<count?`<a rel="next" href="${url(page+1)}">Next page</a>`:'';
  const pager=`<div class="pager">${prev}<span>Page ${page} of ${count}</span>${next}</div>`;
  return `<a href="${reviewPath}">All comics</a><h2>Episode ${episode} · ${book.title}</h2>${pager}<img class="comic-art" src="${url(page)}&amp;image=1" alt="${book.title}, page ${page} of ${count}">${pager}`;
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
