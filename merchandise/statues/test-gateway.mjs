// Temporary authenticated test transport. No image persistence, public gallery or purchases.
// Every possibly billable request consumes a non-refundable budget reservation.
export default {async fetch(request,env){
 const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
 const reply=(data,status=200)=>Response.json(data,{status,headers});
 if(Date.now()>Number(env.TEST_EXPIRES))return reply({error:'TEST_EXPIRED'},410);
 if(!env.TEST_TOKEN||request.headers.get('Authorization')!=='Bearer '+env.TEST_TOKEN)return reply({error:'NOT_FOUND'},404);
 const path=new URL(request.url).pathname;
 if(path==='/verify'&&request.method==='GET')return env.PROVIDER.fetch('https://internal/verify');
 if(path==='/validate'&&request.method==='POST')return env.PROVIDER.fetch(new Request('https://internal/validate',{method:'POST',body:request.body,duplex:'half'}));
 if(!['/generate','/inspect'].includes(path)||request.method!=='POST')return reply({error:'NOT_FOUND'},404);
 const id=request.headers.get('Idempotency-Key');if(!/^[a-zA-Z0-9_-]{16,80}$/.test(id||''))return reply({error:'IDEMPOTENCY_REQUIRED'},400);
 const reserve=path==='/generate'?200:10;
 const claim=await env.BUDGET.prepare('INSERT OR IGNORE INTO test_attempts(id,path,reserved_cents,state) SELECT ?,?,?,? WHERE COALESCE((SELECT SUM(reserved_cents) FROM test_attempts),0)+?<=500 RETURNING id').bind(id,path,reserve,'reserved',reserve).first();
 if(!claim)return reply({error:'ALREADY_REQUESTED_OR_BUDGET_EXHAUSTED'},409);
 try{
  const h=new Headers(request.headers);h.delete('Authorization');h.delete('Host');
  const r=await env.PROVIDER.fetch(new Request('https://internal'+path,{method:'POST',headers:h,body:request.body,duplex:'half'}));
  await env.BUDGET.prepare('UPDATE test_attempts SET state=?,upstream_status=?,usage_json=? WHERE id=?').bind(r.ok?'returned':'failed',r.status,r.headers.get('X-Statue-Usage'),id).run();
  const out=new Headers(r.headers);for(const [k,v] of Object.entries(headers))out.set(k,v);return new Response(r.body,{status:r.status,headers:out});
 }catch(e){await env.BUDGET.prepare('UPDATE test_attempts SET state=? WHERE id=?').bind('uncertain',id).run();return reply({error:'TEST_STATUS_UNCERTAIN',detail:String(e.message||e).slice(0,300)},503);}
}};
