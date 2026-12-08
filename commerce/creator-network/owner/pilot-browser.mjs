import {createServer} from 'node:http';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {chromium,devices} from 'playwright';
import {generateKeyPair,SignJWT} from 'jose';
import {serve} from './worker.mjs';
const host='https://kintsugiaurelius.com',root=new URL('../',import.meta.url);
const browser=await chromium.launch();
try {
 for(const mobile of [false,true]){
  const sql=new DatabaseSync(':memory:');
  for(const f of ['schema.sql','migrations/001-invitation-policy.sql','migrations/002-pilot.sql'])sql.exec(readFileSync(new URL(f,root),'utf8'));
  const db={prepare(query){const stmt=sql.prepare(query); const bound=(...v)=>({first:()=>stmt.get(...v),all:()=>({results:stmt.all(...v)}),run:()=>({meta:stmt.run(...v)})});return {...bound(),bind:bound};},batch(stmts){sql.exec('BEGIN');try{const rows=stmts.map(s=>s.run());sql.exec('COMMIT');return rows;}catch(e){sql.exec('ROLLBACK');throw e;}}};
  const {publicKey,privateKey}=await generateKeyPair('RS256');
  const env={CREATOR_DB:db,ACCESS_ISSUER:'https://fixture.cloudflareaccess.com',ACCESS_AUD:'owner',INVITE_AUD:'member',INVITE_SEAT_BUDGET:'3',APPLICANT_AUD:'apply',OWNER_EMAIL:'owner@example.invalid'};
  const ctx=await browser.newContext(mobile?devices['Pixel 7']:{viewport:{width:1440,height:900}});
  let role='apply';
  const tokens={};
  for(const r of ['owner','apply','member'])tokens[r]=await new SignJWT({type:'app',email:r==='owner'?env.OWNER_EMAIL:'creator@example.invalid'}).setProtectedHeader({alg:'RS256'}).setIssuedAt().setExpirationTime('5m').setIssuer(env.ACCESS_ISSUER).setSubject(r==='owner'?'owner-id':'creator-id').setAudience(r).sign(privateKey);
  const server=createServer(async(req,res)=>{
    try {
      const headers=new Headers();
      for(const [name,value] of Object.entries(req.headers)) if(typeof value==='string') headers.set(name,value);
      if(headers.get('origin')===local) headers.set('Origin',host);
      const audience=role==='apply' && req.url==='/creator-invite' ? 'member' : role;
      if(tokens[audience]) headers.set('Cf-Access-Jwt-Assertion',tokens[audience]);
      const bytes=[];
      for await (const part of req) bytes.push(part);
      const request=new Request(host+req.url,{headers,method:req.method,body:bytes.length?Buffer.concat(bytes):undefined});
      const result=await serve(request,env,()=>publicKey);
      res.writeHead(result.status,Object.fromEntries(result.headers));
      res.end(await result.text());
    } catch(error){res.writeHead(500);res.end(String(error));}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  server.unref();
  const local='http://127.0.0.1:'+server.address().port;
  const page=await ctx.newPage();page.setDefaultTimeout(7500);
  const go=path=>page.goto(local+path,{waitUntil:'domcontentloaded'});
  const button=name=>page.getByRole('button',{name,exact:true}).click();
  const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'layout exceeds viewport');
  await go('/creator-apply');await fits();
  await page.getByLabel('Creator name').fill('Pilot Artist');await page.getByLabel('Creative specialty').selectOption('music');
  await page.getByLabel('Experience level').selectOption(mobile?'Aspiring':'Professional');
  await page.getByLabel('Biography',{exact:true}).fill('A composer.');await page.getByLabel('Describe your creative goals').fill('Complete an original song.');
  if(mobile)await page.getByLabel('I do not currently have a portfolio.').check();else {await page.getByLabel('Portfolio URL').fill('https://example.invalid/music');await page.getByLabel('Sample work URL').fill('https://example.invalid/demo');}
  await page.getByLabel('I own the rights').check();await button('Submit application');await page.getByText('Application status: pending.').waitFor();
  role='owner';await go('/admin/applications');await fits();await page.getByRole('link',{name:'Pilot Artist'}).click();
  await page.getByText(mobile?'No portfolio yet':'Provided',{exact:true}).waitFor();await page.getByLabel('Approve application').check();await page.getByLabel('I confirm').check();await button('Save decision');
  role='apply';await go('/creator-apply');role='apply';await button('Activate creator account');
  role='member';await go('/creator-invite');await fits();const link=await page.getByRole('link',{name:/https:\/\/kintsugiaurelius.com\/creators/}).getAttribute('href');
  await page.getByLabel('Public biography').fill('My public pilot biography.');await button('Save draft');
  role='public';assert.equal((await go(new URL(link).pathname)).status(),404);role='member';await go('/creator-invite');await button('Submit profile for review');
  await page.getByLabel('Work title').fill('Original composition');await page.getByLabel('Original text or private review link').fill('Original work for review.');await page.getByLabel('I own this work').check();await button('Submit work for review');
  role='public';assert.equal((await go(new URL(link).pathname)).status(),404);
  role='owner';await go('/admin/creator-reviews');for(const name of ['Pilot Artist','Original composition']){await page.getByRole('link',{name}).click();await button('Approve');}
  role='public';assert.equal((await go(new URL(link).pathname)).status(),200);await page.getByText('My public pilot biography.').waitFor();await fits();
  assert.ok(!(await page.locator('body').innerText()).includes('Original work for review.'));
  await go('/creators/');await fits();
  if(mobile) await page.getByText('Menu',{exact:true}).click();
  const menu=page.getByRole('navigation',{name:mobile?'Mobile navigation':'Main navigation',exact:true});
  assert.equal(await menu.getByRole('link',{name:'Creators',exact:true}).getAttribute('href'),'/creators/');
  if(mobile) await page.getByText('Menu',{exact:true}).click();
  await page.getByRole('link',{name:'View profile for Pilot Artist'}).click();
  await page.getByText('My public pilot biography.').waitFor();
  console.log(mobile?'PASS mobile Chromium (Pixel 7 emulation), no portfolio':'PASS desktop Chromium, with portfolio');await ctx.close();server.close();sql.close();
 }
}finally{await browser.close();}
