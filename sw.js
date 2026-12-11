// Cachea solo la "carcasa" de la app; los datos (parkings, ORA, avisos) van siempre a red.
const CACHE = "aparca-v2";
const SHELL = ["./", "index.html", "style.css", "app.js", "reports.js", "config.js", "vendor/leaflet/leaflet.js", "vendor/leaflet/leaflet.css", "icon.svg"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x))))); self.clients.claim(); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;
  // red primero, caché si no hay conexión
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
