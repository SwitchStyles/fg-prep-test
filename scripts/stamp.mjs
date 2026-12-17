import {cpSync,rmSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execSync} from 'node:child_process';
const sha=process.env.BUILD_SHA||process.env.GITHUB_SHA||'local-test-build';
if(!/^[a-zA-Z0-9-]{1,80}$/.test(sha))throw Error('Invalid build stamp');
rmSync('_site',{force:true,recursive:true});cpSync('public','_site',{recursive:true});
writeFileSync('_site/version.json',JSON.stringify({version:'1.2.0',revision:1,environment:'TEST',sha},null,2)+'\n');
const hash=p=>createHash('sha256').update(readFileSync('_site/'+p)).digest('hex');
const paths=readdirSync('_site',{recursive:true,withFileTypes:true}).filter(d=>d.isFile()).map(d=>(d.parentPath??d.path).replace(/^_site\/?/,'')+'/'+d.name).map(p=>p.replace(/^\//,'')).filter(p=>p!=='sw.js').sort();
const assets=paths.map(path=>({path,sha256:hash(path)}));
const worker=readFileSync('_site/sw.js','utf8').replace('__BUILD_SHA__',sha).replace('__ASSETS__',JSON.stringify(assets));writeFileSync('_site/sw.js',worker);writeFileSync('_site/sw-verify.js',worker.replace("const SHA='"+sha+"'","const SHA='"+sha+"-verification'"));
writeFileSync('_site/asset-manifest.json',JSON.stringify({sha,assets:[...assets,{path:'sw.js',sha256:hash('sw.js')},{path:'sw-verify.js',sha256:hash('sw-verify.js')}]},null,2)+'\n');
console.log('Stamped',sha,assets.length+2,'assets');

