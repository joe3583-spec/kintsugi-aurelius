import {base64url} from 'jose';
import {escape} from './review.mjs';

export const ownerPath = '/admin/invitations';
export const acceptPath = '/creator-invite';
export const openInvite = 'revoked_at IS NULL AND redeemed_at IS NULL AND expires_at>unixepoch()';
const week = 7 * 24 * 60 * 60;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const hidden = (name,value) => `<input type="hidden" name="${name}" value="${escape(value)}">`;
const invalid = (status,message) => ({status,body:message});
const audit = (db,actor,action,id,condition,...bindings) => db.prepare(
  'INSERT INTO audit_events (id,actor,action,entity_id,created_at) SELECT ?,?,?,?,unixepoch() WHERE '+condition
).bind(crypto.randomUUID(),actor,action,id,...bindings);

async function hash(value) {
  return base64url.encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))));
}
const csrf = (assertion,action,id) => hash(JSON.stringify(['ka-invitation',assertion,action,id]));

async function formFields(assertion, action, id) {
  return hidden('operation',action)+hidden('id',id)+hidden('csrf',await csrf(assertion,action,id));
}

export async function creationForm(assertion) {
  return `<h2>Invite a creator</h2><form method="post" action="${ownerPath}?manage=1">
    ${await formFields(assertion,'create',crypto.randomUUID())}
    <label>Creator email <input type="email" name="email" maxlength="254" required></label>
    <p>The single-use code expires in seven days. You deliver it to the creator.</p>
    <button>Create invitation</button></form>`;
}

export async function revokeForm(db, id, assertion) {
  const row = await db.prepare('SELECT email FROM invitations WHERE id=? AND '+openInvite).bind(id).first();
  if (!row) return invalid(404,'This invitation is no longer open.');
  return {html:`<p><a href="${ownerPath}">Back to invitations</a></p><form method="post" action="${ownerPath}?manage=1">
    ${await formFields(assertion,'revoke',id)}
    <label><input type="checkbox" name="confirm" value="yes" required> Revoke the invitation for ${escape(row.email)}.</label>
    <button>Revoke invitation</button></form>`};
}

export async function boundedText(request,limit) {
  const reader=request.body?.getReader();
  if (!reader) return null;
  const decoder=new TextDecoder();
  let size=0,text='';
  for (;;) {
    const {done,value}=await reader.read();
    if (done) return text+decoder.decode();
    size+=value.length;
    if (size>limit) { await reader.cancel(); return null; }
    text+=decoder.decode(value,{stream:true});
  }
}

export async function readForm(request) {
  if (request.headers.get('Origin')!==new URL(request.url).origin ||
      ![null,'same-origin'].includes(request.headers.get('Sec-Fetch-Site'))) return invalid(403,'Open the form on this website.');
  if (request.headers.get('Content-Type')?.split(';')[0]!=='application/x-www-form-urlencoded')
    return invalid(415,'Use the invitation form.');
  const text=await boundedText(request,32768);
  return text===null ? invalid(413,'Form is empty or too large.') : {form:new URLSearchParams(text)};
}

export async function ownerAction(form,db,assertion,subject,budget) {
  const action=form.get('operation'), id=form.get('id');
  if (!uuid.test(id) || form.get('csrf')!==await csrf(assertion,action,id)) return invalid(403,'Reopen the invitation form.');
  if (action==='revoke') {
    if (form.get('confirm')!=='yes') return invalid(400,'Confirm revocation.');
    const [,updated]=await db.batch([
      audit(db,subject,'invitation.revoked',id,'EXISTS(SELECT 1 FROM invitations WHERE id=? AND '+openInvite+')',id),
      db.prepare('UPDATE invitations SET revoked_at=unixepoch() WHERE id=? AND '+openInvite).bind(id)
    ]);
    return updated.meta.changes ? {status:303,headers:{Location:ownerPath}} : invalid(409,'This invitation is already closed.');
  }
  if (action!=='create') return invalid(400,'Unknown invitation action.');
  const email=(form.get('email')||'').trim().toLowerCase();
  if (email.length>254 || !/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/.test(email)) return invalid(400,'Enter one valid email address.');
  if (!Number.isInteger(budget)||budget<1||budget>49) return invalid(503,'Invitation capacity is unavailable.');
  const secret=base64url.encode(crypto.getRandomValues(new Uint8Array(32)));
  const digest=await hash(secret);
  const [insert]=await db.batch([
    db.prepare(`INSERT INTO invitations(id,token_hash,email,created_by,expires_at)
      SELECT ?,?,?,?,unixepoch()+? WHERE NOT EXISTS(SELECT 1 FROM invitations WHERE id=? OR (email=? AND ${openInvite}))
      AND NOT EXISTS(SELECT 1 FROM creators c JOIN applications a ON c.application_id=a.id WHERE lower(a.email)=?)
      AND NOT EXISTS(SELECT 1 FROM applications WHERE lower(email)=? AND status!='approved')
      AND (EXISTS(SELECT 1 FROM invitations WHERE email=?) OR (SELECT COUNT(DISTINCT email) FROM invitations)<?)`)
      .bind(id,digest,email,subject,week,id,email,email,email,email,budget),
    audit(db,subject,'invitation.created',id,'EXISTS(SELECT 1 FROM invitations WHERE id=? AND token_hash=?)',id,digest)
  ]);
  if (!insert.meta.changes) return invalid(409,'Check for an open invitation, an existing creator, or an application awaiting approval. New addresses also require an available invitation seat.');
  const message='Open https://kintsugiaurelius.com'+acceptPath+' and verify this email address. Your seven-day invitation code is '+secret;
  return {html:`<h2>Invitation ready</h2><p>Send these details to <strong>${escape(email)}</strong>. The code is shown once.</p>
    <p>Sign-in page: <a href="${acceptPath}">kintsugiaurelius.com${acceptPath}</a></p>
    <p><code>${secret}</code></p><p><a href="mailto:${escape(encodeURIComponent(email))}?subject=Kintsugi%20Aurelius%20creator%20invitation&amp;body=${escape(encodeURIComponent(message))}">Open email draft</a></p>
    <p><a href="${ownerPath}">Back to invitations</a></p>`};
}

export async function recipientForm(db, assertion, email) {
  const eligible=await db.prepare('SELECT id FROM invitations WHERE email=? AND '+openInvite).bind(email).first();
  if (!eligible) return invalid(403,'There is no open invitation for this address.');
  const {results}=await db.prepare('SELECT id,label FROM categories WHERE active=1 ORDER BY label').bind().all();
  return {html:`<p>Signed in as ${escape(email)}.</p><form method="post" action="${acceptPath}">
    ${await formFields(assertion,'accept',eligible.id)}
    <label>Invitation code <input name="code" required maxlength="43" autocomplete="off" spellcheck="false"></label>
    <label>Creator name <input name="name" maxlength="150" required></label>
    <label>Creative specialty <select name="category" required><option value="">Choose a specialty</option>${results.map(r=>`<option value="${escape(r.id)}">${escape(r.label)}</option>`).join('')}</select></label>
    <label>Biography <textarea name="bio" maxlength="2000" required></textarea></label>
    <label>Portfolio URL <input name="portfolio" type="url" required maxlength="1000"></label>
    <label>Sample work URL <input name="sample" type="url" required maxlength="1000"></label>
    <label><input type="checkbox" name="rights" value="yes" required> I own the rights to the work I submit or have permission to submit it.</label>
    <button>Accept invitation</button></form>`};
}

function webLink(text) {
  try {return ['https:','http:'].includes(new URL(text).protocol);} catch {return false;}
}

export async function acceptInvitation(form, db, assertion, identity) {
  const id=form.get('id'), code=form.get('code')||'';
  if (!uuid.test(id) || form.get('operation')!=='accept' || form.get('csrf')!==await csrf(assertion,'accept',id))
    return invalid(403,'Reopen your invitation.');
  if (!/^[\w-]{43}$/.test(code)) return invalid(400,'Enter the full invitation code.');
  const [name,category,bio,portfolio,sample]=['name','category','bio','portfolio','sample'].map(k=>(form.get(k)||'').trim());
  if (!name||name.length>150||!bio||bio.length>2000||!category||!webLink(portfolio)||!webLink(sample)||
      portfolio.length>1000||sample.length>1000||form.get('rights')!=='yes') return invalid(400,'Complete the creator details and rights declaration.');
  const operation=crypto.randomUUID(), application=crypto.randomUUID(), creator=crypto.randomUUID();
  // The unique audit ID marks this transaction. A stale or repeated POST matches none of the later writes.
  const marker='EXISTS(SELECT 1 FROM audit_events WHERE id=?)';
  const [accepted]=await db.batch([
    db.prepare(`INSERT INTO audit_events(id,actor,action,entity_id,created_at)
      SELECT ?,?,'invitation.accepted',i.id,unixepoch() FROM invitations i
      WHERE i.id=? AND i.token_hash=? AND i.email=? AND ${openInvite}
      AND EXISTS(SELECT 1 FROM categories WHERE id=? AND active=1)
      AND NOT EXISTS(SELECT 1 FROM creators c JOIN applications a ON a.id=c.application_id WHERE c.identity_subject=? OR lower(a.email)=i.email)
      AND NOT EXISTS(SELECT 1 FROM applications WHERE lower(email)=i.email AND status!='approved')`)
      .bind(operation,identity.sub,id,await hash(code),identity.email,category,identity.sub),
    db.prepare(`INSERT INTO applications(id,email,name,category_id,bio,portfolio,sample_reference,rights_declared,status,created_at,updated_at)
      SELECT ?,?,?,?,?,?,?,1,'approved',unixepoch(),unixepoch() WHERE ${marker}
      AND NOT EXISTS(SELECT 1 FROM applications WHERE lower(email)=?)`)
      .bind(application,identity.email,name,category,bio,portfolio,sample,operation,identity.email),
    db.prepare(`UPDATE invitations SET redeemed_at=unixepoch(),application_id=(
      SELECT id FROM applications WHERE lower(email)=? AND status='approved' ORDER BY created_at,id LIMIT 1
      ) WHERE id=? AND ${marker}`).bind(identity.email,id,operation),
    db.prepare(`INSERT INTO creators(id,identity_subject,application_id,status,created_at)
      SELECT ?,?,application_id,'active',unixepoch() FROM invitations WHERE id=? AND ${marker}`)
      .bind(creator,identity.sub,id,operation)
  ]);
  return accepted.meta.changes ? {html:'<h2>Invitation accepted</h2><p>Your creator membership is active.</p>'} : invalid(409,'This invitation cannot be accepted. Check the code or contact the owner.');
}
