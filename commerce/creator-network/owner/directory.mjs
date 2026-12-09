import {shellHeader,shellCSS} from '../../../customer-shell.mjs';
import {escape} from './html.mjs';

export const directoryPath='/creators/';
const pageSize=24;
const approvedProfiles=`FROM creator_profiles p
  JOIN creators c ON c.id=p.creator_id AND c.status='active'
  JOIN creator_reviews r ON r.rowid=(
    SELECT MAX(v.rowid) FROM creator_reviews v
    WHERE v.creator_id=p.creator_id AND v.kind='profile' AND v.status='approved'
  )`;

export async function publicCreator(request,db,slug) {
  if (!['GET','HEAD'].includes(request.method)) return {status:405,body:'Method unavailable.',headers:{Allow:'GET, HEAD'}};
  if (slug) {
    const row=await db.prepare('SELECT r.title,r.body '+approvedProfiles+' WHERE p.slug=?').bind(slug).first();
    return row?{title:row.title,html:`<p class="biography">${escape(row.body)}</p><a href="${directoryPath}">All creators</a>`}:{status:404,body:'Profile unavailable.'};
  }
  const page=Number(new URL(request.url).searchParams.get('page')||1);
  if (!Number.isSafeInteger(page)||page<1||page>1000000) return {status:404,body:'Page unavailable.'};
  const {results}=await db.prepare('SELECT p.slug,r.title,r.body '+approvedProfiles+
    ' ORDER BY r.title COLLATE NOCASE,p.slug LIMIT ? OFFSET ?').bind(pageSize+1,(page-1)*pageSize).all();
  if (!results.length && page>1) return {status:404,body:'Page unavailable.'};
  const cards=results.slice(0,pageSize).map(({slug,title,body})=>{
    const characters=Array.from(body.trim());
    const excerpt=characters.length>220?characters.slice(0,219).join('').trimEnd()+'…':body;
    return `<article><h2>${escape(title)}</h2><p>${escape(excerpt)}</p><a aria-label="View profile for ${escape(title)}" href="${directoryPath}${encodeURIComponent(slug)}">View profile</a></article>`;
  }).join('');
  const previous=page>1?`<a rel="prev" href="?page=${page-1}">Previous page</a>`:'';
  const next=results.length>pageSize?`<a rel="next" href="?page=${page+1}">Next page</a>`:'';
  return {title:'Creators',html:(cards?`<div class="artists">${cards}</div>`:'<p>Creator profiles will appear here as they are approved.</p>')+
    (previous||next?`<nav class="pages" aria-label="Directory pages">${previous}${next}</nav>`:'')};
}

const header=shellHeader.replaceAll(' aria-current="page"','').replaceAll('href="https://kintsugiaurelius.com/creators/"','href="/creators/" aria-current="location"');
export function publicCreatorPage(body,title) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${escape(title)} · Kintsugi Aurelius</title><style>${shellCSS}
    body{margin:0;background:#100e0b;color:#f2e9d9;font:1rem/1.65 Arial,sans-serif}.ka-skip:focus{top:0}
    main{width:min(72rem,calc(100% - 2.5rem));margin:0 auto;padding:clamp(2.5rem,7vw,6rem) 0 5rem}
    main h1,main h2{font-family:Georgia,serif;font-weight:400;line-height:1.15;overflow-wrap:anywhere}
    main h1{font-size:clamp(2.6rem,6vw,4.75rem);margin:0 0 2rem}
    .artists{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr));gap:1.5rem}
    article{max-width:34rem;padding:1.5rem;background:#1b1710;border-top:2px solid #b69458}
    article h2{font-size:1.75rem;margin:0}article p,.biography{overflow-wrap:anywhere}.biography{max-width:46rem;white-space:pre-wrap}
    main a{display:inline-flex;align-items:center;min-height:44px;color:#e4c697;text-underline-offset:.25em}.pages{margin-top:1.5rem;display:flex;gap:1rem}
    </style></head><body>${header}<main id="main-content"><h1>${escape(title)}</h1>${body}</main></body></html>`;
}
