// GBC Soil Science service worker — app shell cache-first, live data network-first.
const C="gbc-v104-native-left-menu-fgpush";
const PRECACHE=["./","index.html","style.css?v=83","script.js?v=94","logo.png","apple-touch-icon.png","icon-192.png","icon-512.png","icon-maskable-512.png","splash.png","manifest.webmanifest"];
const SHELL=/\/(?:index\.html|style\.css|script\.js|logo\.png|splash\.png|apple-touch-icon\.png|icon-(?:192|512|maskable-512)\.png|manifest\.webmanifest)$/;
self.addEventListener("install",e=>e.waitUntil(caches.open(C).then(c=>c.addAll(PRECACHE)).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==C&&!k.startsWith("gbc-android-")).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",e=>{
 const r=e.request;if(r.method!=="GET")return;
 const u=new URL(r.url),same=u.origin===location.origin,storage=u.hostname==="firebasestorage.googleapis.com";
 if(!same&&!storage)return;
 // Firebase Storage media uses cache-first so previously viewed student photos
 // remain available even when Wi-Fi is connected but has no internet access.
 if(storage){
  e.respondWith(caches.match(r).then(cached=>cached||fetch(r).then(res=>{
   if(res.ok&&res.type==="cors")caches.open(C).then(c=>c.put(r,res.clone()));
   return res;
  })).catch(()=>caches.match(r).then(cached=>cached||Response.error())));
  return;
 }
 const shell=same&&(SHELL.test(u.pathname)||u.pathname.endsWith("/"));
 if(shell){
  e.respondWith(caches.match(r).then(cached=>cached||fetch(r).then(res=>{if(res.ok)caches.open(C).then(c=>c.put(r,res.clone()));return res})));
  return;
 }
 e.respondWith(fetch(r).then(res=>{if(res.ok&&(same||res.type==="cors"))caches.open(C).then(c=>c.put(r,res.clone()));return res}).catch(()=>caches.match(r).then(m=>m||(r.mode==="navigate"?caches.match("index.html"):undefined)).then(m=>m||Response.error())));
});
