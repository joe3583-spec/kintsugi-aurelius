// Local review only. This server cannot call a paid provider or accept photographs.
import {createServer} from 'node:http';
import {statueReviewPage} from './review-page.mjs';
import {readiness} from './service.mjs';
const port=Number(process.env.PORT||process.argv[process.argv.indexOf('--port')+1]||3000);
createServer((request,response)=>{
 response.setHeader('Cache-Control','no-store');
 if(request.url==='/statues/status'){response.setHeader('Content-Type','application/json');response.end(JSON.stringify(readiness({})));return;}
 if(request.url==='/'||request.url==='/create-your-own-statue'){response.setHeader('Content-Type','text/html; charset=utf-8');response.end(statueReviewPage());return;}
 response.writeHead(404);response.end('Not found');
}).listen(port,'0.0.0.0');
