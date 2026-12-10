import {applicationData,applicationFields,detailInsert,profileSlug} from './application.mjs';
import {csrf,formFields,readForm} from './invitations.mjs';
import {escape} from './review.mjs';

export const applyPath='/creator-apply', reviewQueue='/admin/creator-reviews';
const home='/creator-invite';
const error=(status,body)=>({status,body});
const redirect=path=>({status:303,body:null,headers:{Location:path}});
const get=request=>request.method==='GET'||request.method==='HEAD';

export async function membership(db,subject,email) {
  return db.prepare(`SELECT c.id,c.status,a.name,a.bio,p.slug FROM creators c JOIN applications a ON a.id=c.application_id
    LEFT JOIN creator_profiles p ON p.creator_id=c.id WHERE c.identity_subject=? AND lower(a.email)=?`).bind(subject,email).first();
}

async function verifiedForm(request,assertion) {
  const parsed=await readForm(request);
  if (!parsed.form) return parsed;
  const f=parsed.form;
  if (f.get('csrf')!==await csrf(assertion,f.get('operation'),f.get('id'))) return error(403,'Reopen the form before submitting.');
  return parsed;
}

export async function apply(request,db,assertion,{email,sub}) {
  const row=await db.prepare('SELECT a.*,d.experience,d.goals,d.no_portfolio FROM applications a LEFT JOIN application_details d ON d.application_id=a.id WHERE lower(a.email)=? ORDER BY a.created_at DESC,a.id LIMIT 1').bind(email).first();
  if (get(request)) {
    if (row && row.status!=='needs_information') {
      const active=await membership(db,sub,email);
      if (active?.status==='active') return {html:`<p>Your membership is active.</p><a href="${home}">Open creator account</a>`};
      if (row.status==='approved') return {html:`<p>Your application was approved.</p><form method="post">${await formFields(assertion,'activate',row.id)}<button>Activate creator account</button></form>`};
      return {html:`<p>Application status: ${escape(row.status)}.</p>`};
    }
    const key=row ? row.id+':'+row.updated_at : crypto.randomUUID();
    const note=row && await db.prepare('SELECT note FROM application_feedback WHERE application_id=?').bind(row.id).first();
    return {html:`<p>Signed in as ${escape(email)}.</p>${row?`<h2>Additional information requested</h2><p>${escape(note?.note||'Please expand on your application below.')}</p>`:''}
      <form method="post">${await formFields(assertion,row?'revise':'apply',key)}${await applicationFields(db,row||{})}
      <button>Submit application</button></form>`};
  }
  if (request.method!=='POST') return error(405,'Method unavailable.');
  const checked=await verifiedForm(request,assertion);
  if (!checked.form) return checked;
  const f=checked.form, action=f.get('operation'), id=f.get('id');
  if (action==='activate' && id===row?.id && row.status==='approved') {
    const cid=crypto.randomUUID();
    await db.batch([
      db.prepare(`INSERT OR IGNORE INTO creators(id,identity_subject,application_id,status,created_at)
        SELECT ?,?,id,'active',unixepoch() FROM applications WHERE id=? AND status='approved' AND lower(email)=?
        AND NOT EXISTS(SELECT 1 FROM creators c JOIN applications a ON a.id=c.application_id WHERE lower(a.email)=?)`).bind(cid,sub,id,email,email),
      db.prepare('INSERT INTO creator_profiles SELECT id,? FROM creators WHERE id=?').bind(profileSlug(row.name,cid),cid),
      db.prepare("INSERT INTO audit_events SELECT ?,?,'creator.activated',id,unixepoch() FROM creators WHERE id=?").bind(crypto.randomUUID(),sub,cid)
    ]);
    return (await membership(db,sub,email))?.status==='active'?redirect(home):error(403,'Contact the owner about this account.');
  }
  const d=applicationData(f);
  if (!d) return error(400,'Check your experience level, creative goals, optional links and rights declaration.');
  if (action==='apply' && !row) {
    const [created]=await db.batch([
      db.prepare(`INSERT INTO applications(id,email,name,category_id,bio,portfolio,sample_reference,rights_declared,status,created_at,updated_at)
        SELECT ?,?,?,?,?,?,?,1,'pending',unixepoch(),unixepoch() WHERE EXISTS(SELECT 1 FROM categories WHERE id=? AND active=1)
        AND NOT EXISTS(SELECT 1 FROM applications WHERE lower(email)=?)`).bind(id,email,d.name,d.category,d.bio,d.portfolio,d.sample,d.category,email),
      detailInsert(db,id,d)
    ]);
    return created.meta.changes?redirect(applyPath):error(409,'Reopen your application.');
  }
  if (action==='revise' && row?.status==='needs_information' && id===row.id+':'+row.updated_at) {
    const marker=crypto.randomUUID();
    const [allowed]=await db.batch([
      db.prepare(`INSERT INTO audit_events SELECT ?,?,'application.revised',id,unixepoch() FROM applications
        WHERE id=? AND status='needs_information' AND updated_at=? AND EXISTS(SELECT 1 FROM categories WHERE id=? AND active=1)`).bind(marker,sub,row.id,row.updated_at,d.category),
      db.prepare(`UPDATE applications SET name=?,bio=?,category_id=?,portfolio=?,sample_reference=?,status='pending',updated_at=MAX(unixepoch(),updated_at+1)
        WHERE id=? AND EXISTS(SELECT 1 FROM audit_events WHERE id=?)`).bind(d.name,d.bio,d.category,d.portfolio,d.sample,row.id,marker),
      db.prepare(`INSERT INTO application_details SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM audit_events WHERE id=?)
        ON CONFLICT(application_id) DO UPDATE SET experience=excluded.experience,goals=excluded.goals,no_portfolio=excluded.no_portfolio`).bind(row.id,d.experience,d.goals,d.none,marker)
    ]);
    return allowed.meta.changes?redirect(applyPath):error(409,'Reopen your application.');
  }
  return error(409,'Reopen your application to see its current status.');
}

export async function studio(request,db,assertion,member) {
  if (member.status!=='active') return error(403,'This account is inactive.');
  const cid=member.id;
  if (!member.slug) {
    const slug=profileSlug(member.name,cid);
    await db.prepare('INSERT OR IGNORE INTO creator_profiles(creator_id,slug) VALUES(?,?)').bind(cid,slug).run();
    member.slug=slug;
  }
  if (get(request)) {
    const {results}=await db.prepare('SELECT kind,title,status FROM creator_reviews WHERE creator_id=? ORDER BY rowid DESC LIMIT 30').bind(cid).all();
    const latest=await db.prepare("SELECT title,body FROM creator_reviews WHERE creator_id=? AND kind='profile' ORDER BY rowid DESC LIMIT 1").bind(cid).first();
    const link='https://kintsugiaurelius.com/creators/'+encodeURIComponent(member.slug);
    let notice='';
    try {
      const released=await db.prepare("SELECT count(*) AS n FROM ka_ms WHERE owner=? AND json_extract(summary,'$.author.released')<>''").bind(cid).first();
      if (released.n) notice=`<p role="status">Manuscript feedback available for ${released.n} submission${released.n===1?'':'s'}.</p>`;
    } catch (error) {
      if (!/no such table: (?:main\.)?ka_ms/i.test(error.message)) throw error;
    }
    const profile=`<form method="post" action="/creator-invite" enctype="text/plain"><button style="padding:.85rem 1.2rem;background:#f0d399;color:#171815;font-weight:700;border:0;border-radius:.25rem;cursor:pointer" name="open" value="manuscripts">Manuscript submissions and feedback</button></form>${notice}<h2>Your profile</h2><p>After owner approval, your profile appears in the Creators directory and at your personal link.</p><p><a href="${link}">${link}</a></p>
      <form method="post" action="${home}">${await formFields(assertion,'profile',crypto.randomUUID())}
      <label>Display name <input name="title" maxlength="150" value="${escape(latest?.title||member.name)}" required></label>
      <label>Public biography <textarea name="body" maxlength="2000" required>${escape(latest?.body||member.bio)}</textarea></label>
      <button name="mode" value="draft">Save draft</button> <button name="mode" value="submit">Submit profile for review</button></form>`;
    return {html:profile+`<h2>Submit original work</h2><form method="post" action="${home}">${await formFields(assertion,'work',crypto.randomUUID())}
      <label>Work title <input name="title" maxlength="150" required></label>
      <label>Original text or private review link <textarea name="body" maxlength="12000" required></textarea></label>
      <label><input type="checkbox" name="rights" value="yes" required> I own this work or have permission to submit it.</label>
      <button name="mode" value="submit">Submit work for review</button></form>
      <h2>Recent activity</h2><ul>${results.map(r=>`<li>${escape(r.title)} · ${r.kind} · ${r.status}</li>`).join('')}</ul><a href="/cdn-cgi/access/logout">Sign out</a>`};
  }
  if (request.method!=='POST') return error(405,'Method unavailable.');
  const check=await verifiedForm(request,assertion); if(!check.form) return check;
  const f=check.form,kind=f.get('operation'),title=(f.get('title')||'').trim(),body=(f.get('body')||'').trim(),mode=f.get('mode');
  if (kind==='accept') return error(409,'Invitation already closed.');
  if (!['profile','work'].includes(kind)||!['draft','submit'].includes(mode)||!title||title.length>150||!body||
      body.length>(kind==='profile'?2000:12000)||(kind==='work'&&(f.get('rights')!=='yes'||mode!=='submit'))) return error(400,'Check the title, content and submission details.');
  const result=await db.prepare(`INSERT OR IGNORE INTO creator_reviews(id,creator_id,kind,title,body,status,created_at)
    SELECT ?,id,?,?,?,?,unixepoch() FROM creators WHERE id=? AND status='active'`).bind(f.get('id'),kind,title,body,mode==='draft'?'draft':'submitted',cid).run();
  return result.meta.changes?redirect(home):error(409,'Reopen your account to see the latest revision.');
}

export async function moderate(request,db,assertion,subject) {
  const id=new URL(request.url).searchParams.get('record');
  if (!id && get(request)) {
    const {results}=await db.prepare(`SELECT r.id,r.title,r.kind,a.name FROM creator_reviews r JOIN creators c ON c.id=r.creator_id
      JOIN applications a ON a.id=c.application_id WHERE r.status='submitted' AND c.status='active' ORDER BY r.rowid`).bind().all();
    return {html:results.length?'<ul>'+results.map(r=>`<li><a href="?record=${encodeURIComponent(r.id)}">${escape(r.title)}</a> · ${r.kind} · ${escape(r.name)}</li>`).join('')+'</ul>':'<p>No submissions awaiting review.</p>'};
  }
  const row=await db.prepare("SELECT r.* FROM creator_reviews r JOIN creators c ON c.id=r.creator_id WHERE r.id=? AND c.status='active' AND r.status='submitted'").bind(id||'').first();
  if (!row) return error(404,'Submission unavailable.');
  if (get(request)) return {html:`<h2>${escape(row.title)}</h2><p style="white-space:pre-wrap;overflow-wrap:anywhere">${escape(row.body)}</p>
    <form method="post">${await formFields(assertion,'moderate',id)}
    <p>${row.kind==='profile'?'Approving publishes this revision in the Creators directory and at the personal link.':'This submission remains private after review.'}</p>
    <button name="decision" value="approved">Approve</button> <button name="decision" value="declined">Decline</button></form>`};
  if (request.method!=='POST') return error(405,'Method unavailable.');
  const check=await verifiedForm(request,assertion); if (!check.form) return check;
  const f=check.form,decision=f.get('decision');
  if (f.get('id')!==id||f.get('operation')!=='moderate'||!['approved','declined'].includes(decision)) return error(400,'Choose an available decision.');
  const event=crypto.randomUUID();
  const [accepted]=await db.batch([
    db.prepare(`INSERT INTO audit_events SELECT ?,?,?,r.id,unixepoch() FROM creator_reviews r JOIN creators c ON c.id=r.creator_id
      WHERE r.id=? AND r.status='submitted' AND c.status='active'`).bind(event,subject,row.kind+'.'+decision,id),
    db.prepare('UPDATE creator_reviews SET status=?,reviewed_at=unixepoch() WHERE id=? AND EXISTS(SELECT 1 FROM audit_events WHERE id=?)').bind(decision,id,event)
  ]);
  return accepted.meta.changes?redirect(reviewQueue):error(409,'This submission has already been reviewed.');
}

