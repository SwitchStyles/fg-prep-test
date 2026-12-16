const SHA='__BUILD_SHA__', PREFIX='fg-prep-test-assets-',CACHE=PREFIX+SHA;
const ASSETS=__ASSETS__;
self.addEventListener('install',event=>event.waitUntil((async()=>{const c=await caches.open(CACHE);try{for(const a of ASSETS){const url=new URL(a.path,self.registration.scope);const r=await fetch(url,{cache:'reload'});if(!r.ok)throw Error('Missing asset '+a.path);const bytes=await r.clone().arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');if(hash!==a.sha256)throw Error('Asset integrity failure '+a.path);await c.put(url,r)}const index=await c.match(new URL('index.html',self.registration.scope));await c.put(self.registration.scope,index)}catch(e){await caches.delete(CACHE);throw e}})()));
self.addEventListener('message',event=>{if(event.data?.type==='ACTIVATE')self.skipWaiting()});
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith(PREFIX)&&k!==CACHE)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('fetch',event=>{const r=event.request,u=new URL(r.url),scope=new URL(self.registration.scope);if(r.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
 const rel=u.pathname.slice(scope.pathname.length);if(r.mode==='navigate'){event.respondWith(caches.open(CACHE).then(c=>c.match(self.registration.scope)).then(v=>v||fetch(r)));return}
 if(!ASSETS.some(a=>a.path===rel))return;
 event.respondWith(caches.open(CACHE).then(c=>c.match(new URL(rel,scope))).then(v=>v||fetch(r)));
});
