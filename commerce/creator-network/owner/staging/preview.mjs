import {stage,author,admin,makePdf} from './runtime.mjs';
import {localServer} from './loopback.mjs';
import {randomBytes} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const secret=()=>randomBytes(24).toString('hex');
export async function preview(){
 const s=await stage(),servers=[];
 const close=async()=>{for(const v of servers)v.close();await s.close()};
 try{
  for(const subject of ['author-a','author-b']){
   const key=subject.slice(-1);
   await s.db.prepare("INSERT INTO applications VALUES(?,?,?,'author','Local example','','',1,'approved',1,1)").bind(key,subject+'@example.invalid','Pilot Author '+key.toUpperCase()).run();
   await s.db.prepare("INSERT INTO creators VALUES(?,?,?,'active',1)").bind('creator-'+key,subject,key).run();
  }
  const upload=await s.call(author,await s.token('member'),{action:'upload',title:'The Last Ferry',genre:'Mystery',author:'Pilot Author',synopsis:'Nina searches for a missing logbook.'},await makePdf());
  if(!upload.ok)throw Error('Could not prepare the local example');
  const links={};
  for(const [key,role,subject,path] of [['Author','member','author-a',author],['Owner','owner','owner',admin],['SecondAuthor','member','author-b',author]]){
   const id=secret(),cookie='ka_'+secret(),entry='/start/'+secret();
   const local=await localServer(s,async (url,req,res)=>{
    if(url.pathname===entry&&req.method==='GET'){
     res.writeHead(303,{'Set-Cookie':cookie+'='+id+'; HttpOnly; SameSite=Strict; Path=/','Cache-Control':'no-store',Location:path,'Referrer-Policy':'no-referrer'});return res.end();
    }
    if(!(req.headers.cookie||'').split(/;\s*/).includes(cookie+'='+id)||![path,role==='owner'?'/admin':'/creator-invite'].includes(url.pathname+url.search)){
     res.writeHead(403,{'Content-Type':'text/plain'});return res.end('This local demo only serves the manuscript screens. Reopen the local link from the terminal.')
    }
    return s.token(role,subject)
   });
   servers.push(local);links[key]=local.local+entry;
  }
  return {links,close};
 }catch(e){await close();throw e}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {links,close}=await preview();
 console.log('Kintsugi Aurelius | local staging only | fictional files only | Ctrl+C to clear data');
 for(const [role,url] of Object.entries(links))console.log(role,url);
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{await close();process.exit()})
}
