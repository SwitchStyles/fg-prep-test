import http from 'node:http';import os from 'node:os';import path from 'node:path';import fs from 'node:fs';import {execFileSync} from 'node:child_process';
const root=path.resolve('_site'),prefix='/fg-prep-test/';const mime={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.csv':'text/csv','.png':'image/png'};
let offline=false;
function build(sha,rollback=false){
 if(!rollback)return execFileSync(process.execPath,['scripts/stamp.mjs'],{env:{...process.env,BUILD_SHA:sha}});
 // Serve the actual frozen Revision 5 code and its own stamp script only in tests.
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'prep-r5-test-'));
 try{
  fs.cpSync('public',path.join(temp,'public'),{recursive:true});
  const certified=rollback==='certified';
  const files=certified?['app.mjs','index.html','module.mjs','style.css','manifest.webmanifest','storage.mjs','sw.js']:['app.mjs','calculator.mjs','index.html','style.css','module.mjs'];
  fs.copyFileSync('tests/reference/r6-import.mjs',path.join(temp,'public/import.mjs'));
  fs.copyFileSync('tests/reference/r6-calculator.mjs',path.join(temp,'public/calculator.mjs'));
  for(const f of files)fs.copyFileSync(certified?'tests/reference/certified-test/'+f:'tests/reference/revision5-'+f,path.join(temp,'public',f));
  execFileSync(process.execPath,[path.resolve(certified?'tests/reference/certified-test/stamp.mjs':'tests/reference/revision5-stamp.mjs')],{cwd:temp,env:{...process.env,BUILD_SHA:sha}});
  fs.rmSync(root,{recursive:true,force:true});fs.cpSync(path.join(temp,'_site'),root,{recursive:true});
 }finally{fs.rmSync(temp,{recursive:true,force:true})}
}
build('browser-test-1');
http.createServer((req,res)=>{let u=new URL(req.url,'http://localhost');if(u.pathname==='/__control'){if(u.searchParams.has('build'))build(u.searchParams.get('build'),u.searchParams.get('rollback')==='certified'?'certified':u.searchParams.get('rollback')==='1');if(u.searchParams.has('offline'))offline=u.searchParams.get('offline')==='1';res.end('ok');return}if(offline){res.statusCode=503;res.end('offline');return}if(!u.pathname.startsWith(prefix)){res.statusCode=404;res.end();return}let p=path.resolve(root,u.pathname.slice(prefix.length)||'index.html');if(!p.startsWith(root+'/')||!fs.existsSync(p)||!fs.statSync(p).isFile()){res.statusCode=404;res.end();return}res.setHeader('Content-Type',mime[path.extname(p)]||'application/octet-stream');res.setHeader('Cache-Control','no-store');fs.createReadStream(p).pipe(res)}).listen(4173,'127.0.0.1');
