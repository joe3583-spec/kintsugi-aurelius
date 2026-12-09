import {escape} from './html.mjs';

const levels=['Aspiring','Emerging','Established','Professional'];
export const welcome='Every established artist was once an aspiring creator. At Kintsugi Aurelius, we recognize potential, passion and originality—not just professional experience. A portfolio is welcome but is not required to apply.';

export function validLink(value) {
  if (!value) return true;
  try {
    const url=new URL(value);
    return value.length<=1000 && ['https:','http:'].includes(url.protocol) && !url.username && !url.password;
  } catch {return false;}
}

export async function applicationFields(db,previous={}) {
  const {results}=await db.prepare('SELECT id,label FROM categories WHERE active=1 ORDER BY label').bind().all();
  const value=key=>escape(previous[key]||'');
  return `<p>${welcome}</p>
    <label>Creator name <input name="name" value="${value('name')}" maxlength="150" required></label>
    <label>Creative specialty <select name="category" required><option value="">Choose a specialty</option>${results.map(r=>`<option value="${escape(r.id)}" ${r.id===previous.category_id?'selected':''}>${escape(r.label)}</option>`).join('')}</select></label>
    <label>Experience level <select name="experience" required><option value="">Choose an experience level</option>${levels.map(level=>`<option ${level===previous.experience?'selected':''}>${level}</option>`).join('')}</select></label>
    <label>Biography <textarea name="bio" maxlength="2000" required>${value('bio')}</textarea></label>
    <label>Describe your creative goals <textarea name="goals" maxlength="2000" required>${value('goals')}</textarea></label>
    <label>Portfolio URL (optional) <input name="portfolio" value="${value('portfolio')}" type="url" maxlength="1000"></label>
    <label><input type="checkbox" name="no_portfolio" value="yes" ${previous.no_portfolio?'checked':''}> I do not currently have a portfolio.</label>
    <label>Sample work URL (optional) <input name="sample" value="${value('sample_reference')}" type="url" maxlength="1000"></label>
    <label><input type="checkbox" name="rights" value="yes" required> I own the rights to the work I submit or have permission to submit it.</label>`;
}

export function applicationData(form) {
  const fields=['name','category','experience','bio','goals','portfolio','sample'];
  const d=Object.fromEntries(fields.map(k=>[k,(form.get(k)||'').trim()]));
  d.none=form.get('no_portfolio')==='yes'?1:0;
  if (!d.name || d.name.length>150 || !d.category || !levels.includes(d.experience) ||
      !d.bio || d.bio.length>2000 || !d.goals || d.goals.length>2000 ||
      !validLink(d.portfolio) || !validLink(d.sample) || (d.none && d.portfolio) ||
      form.get('rights')!=='yes') return null;
  return d;
}

export function detailInsert(db,id,d) {
  return db.prepare(`INSERT INTO application_details(application_id,experience,goals,no_portfolio)
    SELECT id,?,?,? FROM applications WHERE id=?`).bind(d.experience,d.goals,d.none,id);
}

export const detailsColumns=`COALESCE(d.experience,'Unspecified') AS Experience,
  CASE WHEN a.portfolio<>'' THEN 'Provided' WHEN d.no_portfolio=1 THEN 'No portfolio yet' ELSE 'Not supplied' END AS [Portfolio status]`;

export function profileSlug(name,id) {
  const stem=name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,48).replace(/^-+|-+$/g,'');
  return (stem||'artist')+'-'+id;
}
