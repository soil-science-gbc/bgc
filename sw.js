// BGC Soil Science service worker (v2)
// Network first: always fetch the latest files. The cache is used only when offline.
// Only successful responses are cached. Notice data lives in Firestore and is not cached here.
const C = "bgc-v2";
const PRECACHE = [
  "./",
  "index.html",
  "style.css?v=5",
  "script.js?v=5",
  "logo.png",
  "manifest.webmanifest",
  "icon-192.png",
  "icon-512.png"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(C).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== C).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  e.respondWith(
    fetch(r)
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(C).then(c => c.put(r, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(r)
          .then(m => m || (r.mode === "navigate" ? caches.match("index.html") : undefined))
          .then(m => m || Response.error())
      )
  );
});
