import {detailsColumns} from './application.mjs';
import {escape, reviewSections} from './review.mjs';
const sections = [
  {path:'/admin', title:'Overview'},
  {path:'/admin/manuscripts', title:'Manuscripts'},
  {path:'/admin/comics', title:'Comic review'},
  {path:'/admin/applications', title:'Applications', fields:['Name','Experience','Portfolio status','Status'],
   query:`SELECT a.id,a.name AS Name,${detailsColumns},a.status AS Status FROM applications a LEFT JOIN application_details d ON d.application_id=a.id ORDER BY a.created_at DESC,a.id`},
  {path:'/admin/creators', title:'Creators', fields:['Name','Specialty','Status'],
   query:'SELECT c.id, a.name AS Name, k.label AS Specialty, c.status AS Status FROM creators c JOIN applications a ON a.id=c.application_id JOIN categories k ON k.id=a.category_id ORDER BY c.created_at DESC, c.id'},
  {path:'/admin/invitations', title:'Invitations', fields:['Email','Status'],
   query:"SELECT id,email AS Email, CASE WHEN revoked_at IS NOT NULL THEN 'Revoked' WHEN redeemed_at IS NOT NULL THEN 'Redeemed' WHEN expires_at <= unixepoch() THEN 'Expired' ELSE 'Open' END AS Status FROM invitations ORDER BY expires_at DESC, id"},
  {path:'/admin/creator-reviews', title:'Profiles and work'},
  {path:'/admin/activity', title:'Activity', fields:['Event','Record','Time (UTC)'],
   query:"SELECT action AS Event, entity_id AS Record, strftime('%Y-%m-%d %H:%M', created_at,'unixepoch') AS [Time (UTC)] FROM audit_events ORDER BY created_at DESC, id"}
];
export const views = new Map(sections.map(section => [section.path,section]));
views.set('/admin/', sections[0]);

const style = `
code,main a{overflow-wrap:anywhere}form label{flex-wrap:wrap}form input:not([type=checkbox]):not([type=radio]),form select,form textarea{max-width:100%;padding:.5rem;font:inherit}dt,legend{color:#efd6a2;font-weight:600}dd{margin:0 0 .8rem;overflow-wrap:anywhere;white-space:pre-wrap}fieldset{border:1px solid #64604b}form label{display:flex;gap:.5rem;align-items:center;min-height:44px}form input{flex:none}form button{min-height:44px;padding:.4rem 1rem;font:inherit;background:#efd6a2;color:#171815;border-radius:.25rem}form :focus-visible{outline:3px solid #ffdf94;outline-offset:2px}
* {box-sizing:border-box} html {color-scheme:dark} body {margin:0;color:#f5f0e8;background:#171815;font:1rem/1.55 system-ui,sans-serif}
main,header,nav {max-width:68rem;margin:auto;padding:1rem clamp(1rem,5vw,4rem)}
header {display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #64604b;gap:1rem}
.brand,h1 {font-family:Georgia,serif}.brand {color:#f0d399;font-size:1.3rem} h1 {font-weight:normal;font-size:clamp(2rem,6vw,3.5rem);margin:.5rem 0 1.2rem}
a {color:#f2d89a;text-underline-offset:.25em} a:focus-visible {outline:3px solid #ffdf94;outline-offset:2px}
nav {display:flex;flex-wrap:wrap;gap:.25rem 1rem} nav a,header a,.pager a {display:inline-flex;align-items:center;min-height:44px}
[aria-current="page"] {color:white;text-decoration-thickness:3px}.cards {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr));gap:1rem}
.card,table {background:#20211e;border:1px solid #55513f}.card {padding:1.2rem}.card strong {display:block;font:2rem Georgia,serif;color:white}
table {width:100%;border-collapse:collapse;table-layout:fixed} td,th {text-align:left;padding:.7rem;overflow-wrap:anywhere;border-bottom:1px solid #55513f} th {color:#efd6a2}
.comic-controls {display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:.5rem;max-width:34rem;margin:auto;background:#171815;font-variant-numeric:tabular-nums}
.comic-controls:first-child {position:sticky;top:0;z-index:1}.comic-controls a {display:flex;align-items:center;min-height:44px}.comic-controls a:last-child {justify-content:flex-end}.comic-controls [aria-disabled] {color:#a4a296}.comic-controls [data-counter] {text-align:center}
.comic-list li a {display:inline-flex;align-items:center;min-height:44px}.comic-art {display:block;width:100%;height:auto;margin:1rem auto}.pager {align-items:center;flex-wrap:wrap;display:flex;gap:1.5rem}main {padding-bottom:4rem}@media(max-width:420px){td,th{padding:.45rem}nav {column-gap:.8rem}}
`;
async function overview(db) {
  const row = await db.prepare(`SELECT
    (SELECT count(*) FROM applications WHERE status='pending') AS pending,
    (SELECT count(*) FROM creators WHERE status='active') AS active,
    (SELECT count(*) FROM invitations WHERE revoked_at IS NULL AND redeemed_at IS NULL AND expires_at>unixepoch()) AS open`).first();
  const cards = [['applications','Pending applications',row.pending],['creators','Active creators',row.active],['invitations','Open invitations',row.open]];
  try {
    const inbox=await db.prepare(`SELECT count(*) AS n FROM ka_ms WHERE json_extract(summary,'$.admin.released')=''
      AND json_extract(summary,'$.admin.state')<>'Duplicate held'`).first();
    cards.push(['manuscripts','Manuscripts awaiting action',inbox.n]);
  } catch (error) {
    // Keep the existing overview usable before the manuscript migration is applied.
    if (!/no such table: (?:main\.)?ka_ms/i.test(error.message)) throw error;
  }
  return '<div class="cards">'+cards.map(([path,label,count]) => `<a class="card" href="/admin/${path}">${label}<strong>${escape(count)}</strong></a>`).join('')+'</div>';
}
export async function records(db, section, url) {
  const requested = Number(url.searchParams.get('page') || 1);
  const page = Number.isSafeInteger(requested) && requested > 0 && requested <= 1000000 ? requested : 1;
  const {results} = await db.prepare(section.query+' LIMIT 26 OFFSET ?').bind((page-1)*25).all();
  const fields = section.fields;
  let body = '<p>No records on this page.</p>';
  if (results.length) {
    body = '<table><thead><tr>'+fields.map(f => '<th scope="col">'+f+'</th>').join('')+'</tr></thead><tbody>'
      +results.slice(0,25).map(row => '<tr>'+fields.map(f => '<td>'+(f==='Name' && reviewSections.has(section.path) ? '<a href="?record='+encodeURIComponent(row.id)+'">'+escape(row[f])+'</a>' : f==='Email' && section.path==='/admin/invitations' && row.Status==='Open' ? '<a href="?revoke='+encodeURIComponent(row.id)+'">'+escape(row[f])+'</a>' : escape(row[f]))+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  }
  const previous = page>1 ? `<a href="?page=${page-1}">Previous page</a>` : '';
  const next = results.length>25 ? `<a href="?page=${page+1}">Next page</a>` : '';
  return body+'<div class="pager">'+previous+next+'</div>';
}

export async function dashboard(url, db, detail) {
  const section = views.get(url.pathname);
  const content = detail ?? (section.query ? await records(db,section,url) : await overview(db));
  const nav = sections.map(s => `<a href="${s.path}" ${s===section?'aria-current="page"':''}>${s.title}</a>`).join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${section.title} · Owner portal · Kintsugi Aurelius</title><style>${style}</style>
<header><span class="brand">Kintsugi Aurelius</span><a href="/cdn-cgi/access/logout">Sign out</a></header>
<nav aria-label="Owner portal"><a href="/" target="_blank" rel="noopener noreferrer">View live site</a>${nav}</nav><main><h1>${section.title}</h1>${content}</main></html>`;
}

export function creatorPage(body,title='Creator invitation') {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${escape(title)} · Kintsugi Aurelius</title><style>${style}</style>
    <header><span class="brand">Kintsugi Aurelius</span></header><main><h1>${escape(title)}</h1>${body}</main></html>`;
}
