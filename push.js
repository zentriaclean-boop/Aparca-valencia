// Notificaciones push: suscripción del navegador + registro del destino en Supabase.
(function () {
  const C = window.APP_CONFIG;
  const KEY = "av_push_on";
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const enabled = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };

  function b64ToBytes(b64) {
    const pad = "=".repeat((4 - b64.length % 4) % 4);
    const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, c => c.charCodeAt(0));
  }
  async function rpc(fn, body) {
    const r = await fetch(`${C.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: "Bearer " + C.SUPABASE_ANON_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw new Error(fn + " " + r.status);
  }
  async function getSub(create) {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub && create) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(C.VAPID_PUBLIC_KEY) });
    return sub;
  }

  // Estado para la interfaz
  function status() {
    if (!C.VAPID_PUBLIC_KEY || !C.SUPABASE_URL) return { kind: "off" };
    if (isIOS && !standalone) return { kind: "install" };
    if (!supported) return { kind: "unsupported" };
    if (Notification.permission === "denied") return { kind: "denied" };
    if (Notification.permission === "granted" && enabled()) return { kind: "on" };
    return { kind: "ask" };
  }

  let lastDest = null;
  const Push = {
    status,
    async enable() {
      const perm = await Notification.requestPermission();   // debe llamarse desde un toque
      if (perm !== "granted") throw new Error("permiso " + perm);
      await getSub(true);
      try { localStorage.setItem(KEY, "1"); } catch {}
      if (lastDest) await Push.watch(lastDest);
    },
    async disable() {
      try { localStorage.removeItem(KEY); } catch {}
      const sub = await getSub(false);
      if (sub) { try { await rpc("unwatch_area", { p_endpoint: sub.endpoint }); } catch {} await sub.unsubscribe(); }
    },
    // Avisarme durante 2 h de sitios libres cerca de este destino
    async watch(ll) {
      lastDest = ll;
      if (status().kind !== "on") return;
      const sub = await getSub(true);
      const j = sub.toJSON();
      await rpc("watch_area", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_lat: +ll[0].toFixed(5), p_lng: +ll[1].toFixed(5), p_minutes: 120 });
    },
    // Ya he aparcado: dejar de avisarme
    async unwatch() {
      lastDest = null;
      if (!supported) return;
      try { const sub = await getSub(false); if (sub) await rpc("unwatch_area", { p_endpoint: sub.endpoint }); } catch {}
    }
  };
  window.Push = Push;
})();
