// Avisos de "dejo sitio": backend Supabase (compartido) o localStorage (solo este móvil).
(function () {
  const C = window.APP_CONFIG;
  const ttlMs = () => C.REPORT_TTL_MIN * 60000;
  const shared = !!(C.SUPABASE_URL && C.SUPABASE_ANON_KEY);

  const local = {
    key: "av_reports_v1",
    read() {
      try { return JSON.parse(localStorage.getItem(this.key) || "[]"); } catch { return []; }
    },
    write(a) { try { localStorage.setItem(this.key, JSON.stringify(a)); } catch {} },
    async list(b) {
      const now = Date.now();
      const all = this.read().filter(r => now - r.t < ttlMs());
      this.write(all);
      return all.filter(r => r.lat >= b.s && r.lat <= b.n && r.lng >= b.w && r.lng <= b.e);
    },
    async add(lat, lng) {
      const a = this.read();
      a.push({ id: String(Date.now()), lat, lng, t: Date.now() });
      this.write(a);
    }
  };

  const remote = {
    h() {
      return { apikey: C.SUPABASE_ANON_KEY, Authorization: "Bearer " + C.SUPABASE_ANON_KEY, "Content-Type": "application/json" };
    },
    async list(b) {
      const since = new Date(Date.now() - ttlMs()).toISOString();
      const q = `lat=gte.${b.s}&lat=lte.${b.n}&lng=gte.${b.w}&lng=lte.${b.e}&created_at=gte.${since}&select=id,lat,lng,created_at&order=created_at.desc&limit=100`;
      const r = await fetch(`${C.SUPABASE_URL}/rest/v1/reports?${q}`, { headers: this.h() });
      if (!r.ok) throw new Error("Supabase " + r.status);
      return (await r.json()).map(x => ({ id: String(x.id), lat: x.lat, lng: x.lng, t: Date.parse(x.created_at) }));
    },
    async add(lat, lng) {
      const r = await fetch(`${C.SUPABASE_URL}/rest/v1/reports`, {
        method: "POST", headers: { ...this.h(), Prefer: "return=minimal" },
        body: JSON.stringify({ lat: +lat.toFixed(6), lng: +lng.toFixed(6) })
      });
      if (!r.ok) throw new Error("Supabase " + r.status + " " + (await r.text()).slice(0, 200));
    },
    async close(id, kind) {
      const r = await fetch(`${C.SUPABASE_URL}/rest/v1/rpc/close_report`, {
        method: "POST", headers: this.h(),
        body: JSON.stringify({ p_id: Number(id), p_kind: kind })
      });
      if (!r.ok) throw new Error("Supabase " + r.status);
    }
  };
  local.close = async function (id) { this.write(this.read().filter(r => r.id !== String(id))); };

  const impl = shared ? remote : local;
  window.Reports = {
    shared,
    list: b => impl.list(b),
    add: (lat, lng) => impl.add(lat, lng),
    close: (id, kind) => impl.close(id, kind)
  };
})();
