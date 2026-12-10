import {createServer} from 'node:http';
import {origin} from './runtime.mjs';
// Keep the production URL inside the simulator. Only localhost can reach this adapter.
export async function localServer(s,identity) {
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,local);
   if(req.headers.host!==local.slice(7)||url.origin!==local||req.headers.origin&&req.headers.origin!==local){res.writeHead(403);return res.end()}
   const jwt=await identity(url,req,res);
   if(res.writableEnded)return;
   if(!/^\/(?:creator-apply|creator-invite|admin(?:\/[a-z-]+)*|creators\/.*)$/.test(url.pathname)){res.writeHead(404);return res.end()}
   const headers=new Headers();
   for(const name of ['content-type','x-ka-review','content-length'])if(req.headers[name])headers.set(name,req.headers[name]);
   if(req.headers.origin===local)headers.set('origin',origin);
   const bytes=[];let n=0;
   for await(const chunk of req){n+=chunk.length;if(n>14000000){res.writeHead(413);return res.end()}bytes.push(chunk)}
   const r=await s.request(url.pathname+url.search,jwt,{method:req.method,headers,body:n?Buffer.concat(bytes):undefined});
   const h=Object.fromEntries(r.headers);
   for(const k of ['content-encoding','content-length','transfer-encoding'])delete h[k];
   if(h.location)h.location=h.location.replace(origin+'/', '/');
   res.writeHead(r.status,h);res.end(Buffer.from(await r.arrayBuffer()));
  }catch(e){console.error(e.message);res.writeHead(500);res.end()}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const local='http://127.0.0.1:'+server.address().port;
 return {local,close:()=>{server.close();server.closeAllConnections()}};
}
