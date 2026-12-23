// GBC Soil Science service worker (v3) — offline app shell and cached media.
const C="gbc-v10";
const PRECACHE=["./","index.html","style.css?v=11","script.js?v=15","logo.jpg","manifest.webmanifest","icon-192.png","icon-512.png"];
self.addEventListener("install",e=>e.waitUntil(caches.open(C).then(c=>c.addAll(PRECACHE)).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",e=>{const r=e.request;if(r.method!=="GET")return;const u=new URL(r.url),same=u.origin===location.origin,storage=u.hostname==="firebasestorage.googleapis.com";if(!same&&!storage)return;e.respondWith(fetch(r).then(res=>{if(res.ok&&(same||res.type==="cors")){const cp=res.clone();caches.open(C).then(c=>c.put(r,cp))}return res}).catch(()=>caches.match(r).then(m=>m||(r.mode==="navigate"?caches.match("index.html"):undefined)).then(m=>m||Response.error())))});
