import {preview} from './preview.mjs';
import {localServer} from './loopback.mjs';
import {stage,makePdf,origin,admin,author} from './runtime.mjs';
import assert from 'node:assert/strict';
import {chromium,devices} from 'playwright';
import chromiumBin from '@sparticuz/chromium';
import {mkdir,readFile} from 'node:fs/promises';
const out=process.env.STAGE_SCREENSHOTS;
if(out)await mkdir(out,{recursive:true});
const browser=await chromium.launch(process.env.USE_SYSTEM_CHROMIUM?{}:{executablePath:await chromiumBin.executablePath(),args:chromiumBin.args.filter(x=>x!=='--single-process'&&x!=='--disable-web-security')});
const keys=['owner','apply','member','anonymous'];
const meta={action:'upload',title:'The Last Ferry',genre:'Mystery',author:'Pilot Author',synopsis:'Nina searches for a missing logbook.'};
async function test(mobile){
 const s=await stage();
 const context=await browser.newContext({...(mobile?devices['Pixel 7']:{viewport:{width:1360,height:970}}),serviceWorkers:'block'});
 const tokens=Object.fromEntries(await Promise.all(keys.map(async k=>[k,await s.token(k)])));
 let role='apply';const errors=[];
 const server=await localServer(s,url=>tokens[role==='apply'&&url.pathname==='/creator-invite'?'member':role]);
 const {local}=server;
 try{
  await context.route(url=>url.origin!==local,route=>route.abort());
  const page=await context.newPage();page.setDefaultTimeout(6000);
  page.on('console',e=>{if(e.type()==='error')console.log(e.text().slice(0,220))});
  page.on('pageerror',e=>{errors.push(e.message);console.log('page error',e.message.slice(0,140))});
  const go=path=>page.goto(local+path,{waitUntil:'domcontentloaded'});
  const button=name=>page.getByRole('button',{name,exact:true}).first().click();
  const link=name=>page.getByRole('link',{name,exact:true}).click();
  const label=t=>page.getByLabel(t,{exact:true});
  const fits=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Layout is wider than screen');
  const shot=async name=>{await fits();if(out)await page.screenshot({path:out+'/'+(mobile?'phone':'desktop')+'-'+name+'.png'})};
  await go('/creator-apply');
  await page.getByLabel('Creator name').fill('Pilot Author');await page.getByLabel('Creative specialty').selectOption('author');
  await page.getByLabel('Experience level').selectOption(mobile?'Aspiring':'Professional');
  await label('Biography').fill('I write mysteries.');await page.getByLabel('Describe your creative goals').fill('Finish a mystery series.');
  if(mobile)await page.getByLabel('I do not currently have a portfolio.').check();
  else{await page.getByLabel('Portfolio URL').fill('https://example.invalid/books');await page.getByLabel('Sample work URL').fill('https://example.invalid/sample');}
  await page.getByLabel('I own the rights').check();await button('Submit application');await page.getByText('Application status: pending.').waitFor();
  assert.equal((await s.request(author,tokens.member)).status,403);
  role='owner';await go('/admin/applications');await link('Pilot Author');
  await page.getByLabel('Approve application').check();await page.getByLabel('I confirm').check();await button('Save decision');
  role='apply';await go('/creator-apply');await button('Activate creator account');
  role='member';await go('/creator-invite');await shot('creator');await button('Manuscript submissions and feedback');
  await page.getByText('My manuscripts',{exact:true}).waitFor();
  assert.equal(page.url(),local+'/creator-invite');assert.equal(await page.locator('[data-act="role"]').count(),0);
  console.log('PASS pilot application, owner approval, activation, author dashboard');
  await button('+ Submit manuscript');const original=await makePdf(mobile?2:260);
  for(const k of ['title','author','genre','synopsis'])await page.locator('[name='+k+']').fill(meta[k]);
  await page.locator('[type=file]').setInputFiles({name:'ferry.pdf',mimeType:'application/pdf',buffer:original});
  await page.locator('[type=checkbox][required]').check();await shot('form');await button('Submit for review');
  await page.getByText('Owner review pending').waitFor();
  assert.equal(await page.locator('#draft-grade').count(),0);
  await button('← All submissions');await page.getByText(meta.title,{exact:true}).waitFor();await shot('history');
  role='owner';await go('/admin');await page.getByRole('link',{name:/Manuscripts awaiting action.*1/}).waitFor();await shot('overview');await link('Manuscripts');assert.equal(page.url(),local+admin);
  await page.getByText(meta.title,{exact:true}).waitFor();await shot('queue');
  for(const [key,bad,good] of [['title','xxxx','Ferry'],['author','xxxx','Pilot'],['min','100','0'],['max','0','100']]){
   const filter=page.locator('#'+key);
   await filter.fill(bad);assert.equal(await page.locator('.row .title').count(),0);
   await filter.fill(good);assert.equal(await page.locator('.row .title').count(),1);
  }
  await page.locator('#status').selectOption({label:'In review'});
  console.log('PASS title, author, minimum, maximum and status filters');
  await button(meta.title);await page.locator('#draft-grade').waitFor();
  assert.equal(await page.locator('[data-mark]').count(),20);assert.equal(await page.locator('#draft-grade h2').innerText(),await page.locator('#total').innerText());
  await page.locator('#draft-grade .two > div:last-child summary').first().click();await shot('review');
  if(mobile)await button('Next ›');else{await page.locator('#page').fill('260');await page.locator('#page').press('Tab');}assert.match(await page.locator('#paper').innerText(),/The the bell/);
  const [download]=await Promise.all([page.waitForEvent('download'),button('Download original PDF')]);
  assert.deepEqual(await readFile(await download.path()),original);
  console.log('PASS upload, re-read, owner queue, automatic grading, final page, exact download');
  const list=async jwt=>(await (await s.call(author,jwt,{action:'list'})).json()).rows;
  const [record]=await list(tokens.member);assert.equal(record.total,null);
  const id=record.id;
  await s.db.prepare("INSERT INTO applications VALUES('b','author-b@example.invalid','Second Author','author','Bio','','',1,'approved',1,1)").run();
  await s.db.prepare("INSERT INTO creators VALUES('creator2','author-b','b','active',1)").run();
  const other=await s.token('member','author-b');assert.equal((await list(other)).length,0);
  for(const action of ['get','pdf','decide'])assert.equal((await s.call(author,other,{id,action,role:'Owner'})).status,404);
  for(const key of [tokens.member,tokens.apply,await s.token('owner','x',{email:'other@example.invalid'}),await s.token('owner','x',{exp:1})])assert.equal((await s.request(admin,key)).status,403);
  assert.equal((await s.request(admin)).status,401);
  assert.equal((await s.call(admin,tokens.owner,{action:'list'},null,'https://example.invalid')).status,403);
  assert.equal((await s.call(author,tokens.member,{id,action:'release',confirm:true})).status,403);
  console.log('PASS second author isolation, admin restrictions, expired login and foreign origin blocked');
  await page.locator('#rights').fill('Private owner note');await page.locator('#note').fill('Review the repeated word on page two.');
  await page.locator('#read').check();await page.locator('#choice').selectOption('Not Approved Yet');
  await button('Record decision privately');await page.locator('#confirm').waitFor();
  await page.locator('#confirm').evaluate(el=>el.scrollIntoView({block:'center'}));await shot('authorize');
  const before=await (await s.call(author,tokens.member,{action:'get',id})).json();
  assert(!before.result.report&&!before.result.decision&&!before.result.estimate);assert.equal(before.result.state,'In review');
  await page.locator('#confirm').check();await button('Release report and notify author');
  await page.getByText('Authorized report',{exact:true}).waitFor();
  await go('/admin');await page.getByRole('link',{name:/Manuscripts awaiting action.*0/}).waitFor();
  role='member';await go('/creator-invite');await page.getByText('Manuscript feedback available for 1 submission.').waitFor();
  await button('Manuscript submissions and feedback');await button('Read feedback');
  await page.getByText('Review the repeated word on page two.').waitFor();await shot('feedback');
  await page.getByText('Authorized report',{exact:true}).evaluate(el=>el.scrollIntoView({block:'start'}));
  await shot('released');
  const after=await (await s.call(author,tokens.member,{action:'get',id})).json();
  assert(after.result.eligible&&!after.result.report.rights&&!after.result.estimate);
  assert.equal(await page.locator('[data-act=revise]').count(),0);
  assert.equal((await s.call(author,tokens.member,{...meta,title:'Different Title'},original)).status,409);
  await s.db.prepare("UPDATE creators SET status='suspended' WHERE identity_subject='author-a'").run();
  assert.equal((await s.call(author,tokens.member,{id,action:'pdf'})).status,403);
  assert.equal((await s.db.prepare("SELECT count(*) AS n FROM ka_ms_events").first()).n,3);
  assert.deepEqual(errors,[]);
  console.log('PASS private decision, released feedback, waiting date, renamed repeat blocked, suspension and audit');
  console.log('PASS '+(mobile?'Pixel 7 phone layout':'desktop layout'));
 }catch(e){const p=context.pages()[0];if(p)console.log('Last screen:',p.url(),await p.evaluate(()=>document.querySelector('#desk')?.shadowRoot?.textContent.slice(-400)),(await p.locator('body').innerText({timeout:1000}).catch(()=>'' )).slice(0,370));console.log(errors);throw e}
 finally{await context.close();server.close();await s.close()}
}
async function demo(){
 const {links,close}=await preview();
 const context=await browser.newContext({serviceWorkers:'block'});
 try{
  const page=await context.newPage();page.setDefaultTimeout(6500);
  const allowed=new Set(Object.values(links).map(x=>new URL(x).origin));
  await context.route(u=>!allowed.has(u.origin),r=>r.abort());
  assert.equal((await page.goto(new URL(admin,links.Owner).href)).status(),403);
  for(const role of ['Author','Owner','SecondAuthor']){
   await page.goto(links[role]);await page.locator('#list').waitFor();
   assert.equal(await page.locator('.row .title').count(),role==='SecondAuthor'?0:1);
   if(role==='Owner'){
    await page.locator('.row .title').click();
    await page.locator('#draft-grade').waitFor();
   }
   await page.getByRole('link',{name:'Back to account'}).click();
   await page.getByRole(role==='Owner'?'link':'button',{name:role==='Owner'?'Manuscripts':'Manuscript submissions and feedback',exact:true}).click();
   await page.locator('#list').waitFor();
  }
  console.log('PASS local preview entry links and separate role sessions');
 }finally{await context.close();await close()}
}
try{await test(false);await test(true);await demo()}finally{await browser.close()}
