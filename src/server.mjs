import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createIntake, intakeConfig, securityHeaders as headers } from './intake.mjs';
const dist=path.resolve(fileURLToPath(new URL('../dist/',import.meta.url)));
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml'};
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};

export function createServer(config={}) {
 const intake = createIntake(config);
 return http.createServer({requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
  for(const [k,v] of Object.entries(headers))res.setHeader(k,v);
  try{
   const u=new URL(req.url,'http://localhost');
   if(u.pathname==='/api/status'||u.pathname==='/api/requests'){
    const init={method:req.method,headers:req.headers};
    if(!['GET','HEAD'].includes(req.method)){
     init.body=Readable.toWeb(req);init.duplex='half';
    }
    const request=new Request(u,init);
    const response=await (u.pathname==='/api/status'?intake.status(request):intake.submit(request,req.socket.remoteAddress||'unknown'));
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(req.method==='HEAD'?undefined:Buffer.from(await response.arrayBuffer()));
    // Drain any unread request bytes after a rejection, without storing them.
    req.resume();
    return;
   }
   if(!['GET','HEAD'].includes(req.method)){res.setHeader('Allow','GET, HEAD');return json(res,405,{error:'method'});}
   let pathname;try{pathname=decodeURIComponent(u.pathname);}catch{return json(res,400,{error:'path'});}
   if(pathname.includes('\0')||pathname.includes('\\'))return json(res,400,{error:'path'});
   let file=path.resolve(dist,'.'+pathname);if(file!==dist&&!file.startsWith(dist+path.sep))return json(res,404,{error:'not-found'});
   if(pathname==='/'){res.writeHead(302,{Location:'/en/'});return res.end();}
   try{if((await stat(file)).isDirectory()){if(!pathname.endsWith('/')){res.writeHead(308,{Location:pathname+'/'});return res.end();}file=path.join(file,'index.html');}}catch{return notFound(res,req);}
   if(!mime[path.extname(file)])return notFound(res,req);
   const body=await readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)],'Content-Length':body.length,'Cache-Control':file.endsWith('.html')?'no-cache':'public, max-age=3600'});res.end(req.method==='HEAD'?undefined:body);
  }catch{if(!res.headersSent)json(res,500,{error:'server'});else res.end();}
 });
}
function notFound(res,req){const body='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Page not found | PUL Mediation</title><h1>Page not found</h1><p><a href="/en/">Return to PUL Mediation</a></p></html>';res.writeHead(404,{'Content-Type':'text/html; charset=utf-8'});res.end(req.method==='HEAD'?undefined:body);}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const {PORT='3000',HOST='127.0.0.1'}=process.env;
 const server=createServer(intakeConfig());
 server.listen(Number(PORT),HOST,()=>console.log(`PUL Mediation listening on http://${HOST}:${PORT}`));
}
