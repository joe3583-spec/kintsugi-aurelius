import {escape} from './html.mjs';
export {escape} from './html.mjs';
import {detailsColumns} from './application.mjs';
const actions = {
  pending: [['approved','Approve application'], ['needs_information','Flag for more information'], ['declined','Decline application']],
  needs_information: [['approved','Approve application'], ['declined','Decline application']],
  active: [['suspended','Suspend creator']]
};

export const reviewSections = new Map([
  ['/admin/applications', {
    table:'applications',
    query:`SELECT a.id, a.status, a.updated_at AS revision, a.name AS Name, a.email AS Email,
      c.label AS Specialty, ${detailsColumns}, COALESCE(d.goals,'Unspecified') AS Goals, a.bio AS Biography, a.portfolio AS Portfolio, a.sample_reference AS Sample,
      CASE WHEN a.rights_declared=1 THEN 'Yes' ELSE 'No' END AS [Rights declared]
      FROM applications a JOIN categories c ON c.id=a.category_id LEFT JOIN application_details d ON d.application_id=a.id WHERE a.id=?`,
    fields:['Name','Email','Specialty','Biography','Experience','Goals','Portfolio status','Portfolio','Sample','Rights declared']
  }],
  ['/admin/creators', {
    table:'creators',
    query:`SELECT c.id, c.status, c.created_at AS revision, a.name AS Name, a.email AS Email,
      k.label AS Specialty FROM creators c JOIN applications a ON a.id=c.application_id
      JOIN categories k ON k.id=a.category_id WHERE c.id=?`,
    fields:['Name','Email','Specialty']
  }]
]);

function choices(section, status) {
  if (section.table === 'creators') return status === 'active' ? actions.active : [];
  return status === 'pending' || status === 'needs_information' ? actions[status] : [];
}

async function formToken(assertion, path, row) {
  const data = JSON.stringify(['owner-review-v1', assertion, path, row.id, row.status, row.revision]);
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('');
}

function applicationNote(section,row) {
  return section.table==='applications' && row.status==='pending' ? '<label>Information requested (if applicable)<textarea name="note" maxlength="1000"></textarea></label>' : '';
}

export async function reviewPage(section, path, row, assertion) {
  const detail = [...section.fields,'Status'].map(field =>
    '<dt>'+field+'</dt><dd>'+escape(field === 'Status' ? row.status : row[field])+'</dd>').join('');
  const available = choices(section, row.status);
  let form = '';
  if (available.length) {
    const options = available.map(([value,label]) =>
      '<label><input required type="radio" name="decision" value="'+value+'"> '+label+'</label>').join('');
    form = `<form method="post"><input type="hidden" name="csrf" value="${await formToken(assertion,path,row)}">
      <fieldset><legend>Owner decision</legend>${options}</fieldset>
      ${applicationNote(section,row)}
      <label><input required type="checkbox" name="confirm" value="yes"> I confirm this decision for ${escape(row.Name)}.</label>
      <button type="submit">Save decision</button></form>`;
  }
  return '<p><a href="'+path+'">Back to list</a></p><dl>'+detail+'</dl>'+form;
}

export async function saveDecision(request, db, section, path, row, assertion, subject) {
  const origin = new URL(request.url).origin;
  if (request.headers.get('Origin') !== origin ||
      ![null,'same-origin'].includes(request.headers.get('Sec-Fetch-Site'))) {
    return {status:403, body:'Open the review from the owner portal.'};
  }
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
    return {status:415, body:'Use the review form.'};
  }
  const text = await request.text();
  if (text.length > 16384) return {status:413, body:'Review form is too large.'};
  const form = new URLSearchParams(text);
  if (form.get('csrf') !== await formToken(assertion,path,row)) {
    return {status:409, body:'This review has changed or expired. Reopen the record before deciding.'};
  }
  const decision = form.get('decision');
  if (form.get('confirm') !== 'yes' || !choices(section,row.status).some(([value]) => value === decision)) {
    return {status:400, body:'Select and confirm an available decision.'};
  }
  const application = section.table === 'applications';
  const condition = ' WHERE id=? AND status=? AND '+(application ? 'updated_at' : 'created_at')+'=?';
  const expected = [row.id,row.status,row.revision];
  // Both statements use the same precondition inside one D1 transaction.
  const audit = db.prepare('INSERT INTO audit_events (id,actor,action,entity_id,created_at) '+
    'SELECT ?,?,?,id,unixepoch() FROM '+section.table+condition)
    .bind(crypto.randomUUID(),subject,(application ? 'application.' : 'creator.')+decision,...expected);
  const update = db.prepare('UPDATE '+section.table+' SET status=?'+
    (application ? ',updated_at=MAX(unixepoch(),updated_at+1)' : '')+condition).bind(decision,...expected);
  const writes=[audit,update];
  if (decision==='needs_information') {
    const note=(form.get('note')||'').trim();
    if (note.length>1000) return {status:400,body:'Shorten the request to 1000 characters.'};
    writes.push(db.prepare(`INSERT INTO application_feedback SELECT ?,? WHERE changes()=1
      ON CONFLICT(application_id) DO UPDATE SET note=excluded.note`).bind(row.id,note));
  }
  const [,result] = await db.batch(writes);
  if (result.meta.changes !== 1) return {status:409, body:'Another review changed this record. Reopen it to continue.'};
  return {status:303, body:null, headers:{Location:path+'?record='+encodeURIComponent(row.id)}};
}
