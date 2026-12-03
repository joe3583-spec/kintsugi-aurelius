import {WorkflowEntrypoint} from 'cloudflare:workers';
import {runGeneration,statueRoutes,purgeExpired} from './service.mjs';
import {statueReviewPage} from './review-page.mjs';
// Keep generation alive independently of the customer's browser connection.
// Never automatically replay a possibly billable provider call.
export class StatueGenerationWorkflow extends WorkflowEntrypoint {
 async run(event,step){return step.do('generate-and-inspect',{retries:{limit:0,delay:'1 second'},timeout:'10 minutes'},()=>runGeneration(this.env,event.payload));}
}
export default {
 async fetch(request,env){
  const path=new URL(request.url).pathname;
  const api=await statueRoutes(request,env);if(api)return api;
  if(request.method==='GET'&&path==='/create-your-own-statue')return new Response(statueReviewPage({turnstileSiteKey:env.TURNSTILE_SITE_KEY||'',apiBase:env.STATUE_API_BASE||''}),{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'}});
  return new Response('Not found',{status:404});
 },
 scheduled(_event,env,ctx){ctx.waitUntil(purgeExpired(env));}
};
