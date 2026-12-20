// Edge Function: envía una notificación push a quien busca sitio cerca de un aviso nuevo.
// La llama el trigger reports_notify (supabase-push.sql) con la cabecera x-hook-secret.
// Secretos necesarios: PUSH_HOOK_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const HOOK = Deno.env.get("PUSH_HOOK_SECRET") ?? "";
const APP_URL = "https://sitiyo.es/"; // solo se usa como contacto VAPID
const RADIUS_M = 500;

webpush.setVapidDetails(APP_URL, Deno.env.get("VAPID_PUBLIC_KEY")!, Deno.env.get("VAPID_PRIVATE_KEY")!);

function dist(a: [number, number], b: [number, number]) {
  const R = 6371000, r = Math.PI / 180;
  const dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

Deno.serve(async (req) => {
  if (!HOOK || req.headers.get("x-hook-secret") !== HOOK) return new Response("forbidden", { status: 403 });
  const { id, lat, lng } = await req.json();
  if (typeof lat !== "number" || typeof lng !== "number") return new Response("bad request", { status: 400 });

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const dLat = RADIUS_M / 111320, dLng = RADIUS_M / (111320 * Math.cos(lat * Math.PI / 180));
  const { data, error } = await sb.from("push_watch").select("endpoint,p256dh,auth,lat,lng")
    .gt("until", new Date().toISOString())
    .gte("lat", lat - dLat).lte("lat", lat + dLat)
    .gte("lng", lng - dLng).lte("lng", lng + dLng)
    .limit(500);
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });

  let sent = 0, gone = 0;
  await Promise.all((data ?? []).map(async (s) => {
    const d = dist([s.lat, s.lng], [lat, lng]);
    if (d > RADIUS_M) return;
    const m = Math.max(10, Math.round(d / 10) * 10);
    const payload = JSON.stringify({
      title: "¡Sitio libre!",
      body: `A ${m} m de tu destino. Corre, dura poco.`,
      id, lat, lng,
    });
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        payload, { TTL: 300, urgency: "high" });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) { gone++; await sb.from("push_watch").delete().eq("endpoint", s.endpoint); }
      else console.error("push error", code, String(e).slice(0, 200));
    }
  }));
  return new Response(JSON.stringify({ sent, gone }), { headers: { "Content-Type": "application/json" } });
});
