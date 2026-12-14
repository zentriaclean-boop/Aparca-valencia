// Cachea solo la "carcasa" de la app; los datos (parkings, ORA, avisos) van siempre a red.
const CACHE = "aparca-v7";
const SHELL = ["./", "index.html", "style.css", "app.js", "reports.js", "push.js", "config.js", "vendor/leaflet/leaflet.js", "vendor/leaflet/leaflet.css", "icon.svg"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x))))); self.clients.claim(); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;
  // red primero, caché si no hay conexión
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});

// ---------- Notificaciones push ----------
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  const url = d.lat != null ? `./?spot=${d.lat},${d.lng}` : "./";
  e.waitUntil(self.registration.showNotification(d.title || "Aparca Valencia", {
    body: d.body || "", icon: "icon-192.png", badge: "icon-192.png",
    tag: "spot-" + (d.id || Date.now()), data: { url }, vibrate: [200, 100, 200]
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(async list => {
    for (const c of list) {
      try { await c.navigate(url); return c.focus(); } catch {}
    }
    return clients.openWindow(url);
  }));
});
