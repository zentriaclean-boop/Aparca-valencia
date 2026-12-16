{
const C = window.APP_CONFIG;
const GEO = "https://geoportal.valencia.es/server/rest/services/OPENDATA/Trafico/MapServer";
const VLC = [39.4699, -0.3763];
const SPAIN = [40.2, -3.7];
// Ciudades con datos municipales completos (zonas ORA + ocupación de parkings)
const isVlc = ll => ll[0] > 39.27 && ll[0] < 39.53 && ll[1] > -0.44 && ll[1] < -0.27;
const ORA = {
  Azul:     { css: "var(--azul)",     hex: "#1f6fe0", name: "Azul (rotación, pago)" },
  Naranja:  { css: "var(--naranja)",  hex: "#ff8a00", name: "Naranja (mixta)" },
  Blanco:   { css: "var(--blanco)",   hex: "#9aa0a6", name: "Blanca (libre)" },
  Verde:    { css: "var(--verde)",    hex: "#1f9d55", name: "Verde (residentes)" },
  Amarillo: { css: "var(--amarillo)", hex: "#f2c200", name: "Amarilla (reservada)" }
};

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const toast = (msg, ms = 2600) => { const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, ms); };
const dist = (a, b) => { // metros, haversine
  const R = 6371000, r = Math.PI / 180, dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const fmtM = m => m < 1000 ? Math.round(m / 10) * 10 + " m" : (m / 1000).toFixed(1).replace(".", ",") + " km";
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "ahora" : `hace ${m} min`; };
const bbox = (c, m) => { const dLa = m / 111320, dLo = m / (111320 * Math.cos(c[0] * Math.PI / 180)); return { s: c[0] - dLa, n: c[0] + dLa, w: c[1] - dLo, e: c[1] + dLo }; };

// ---------- Mapa ----------
const map = L.map("map", { zoomControl: false, preferCanvas: true }).setView(SPAIN, 6);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
const oraLayer = L.layerGroup().addTo(map);
const pkLayer = L.layerGroup().addTo(map);
const repLayer = L.layerGroup().addTo(map);
let destMarker, meMarker, guide, radiusCircle;

const state = { dest: null, destName: "", ora: [], parkings: [], reports: [], me: null, watch: null, arrived: false };

// ---------- Datos del Ayuntamiento ----------
async function loadParkings() {
  try {
    const r = await fetch(`${GEO}/194/query?where=1%3D1&outFields=nombre,direccion,plazastota,plazaslibr,ultima_mod&outSR=4326&f=geojson`);
    const j = await r.json();
    const fresh = 3 * 3600 * 1000;
    state.parkings = j.features.map(f => {
      const p = f.properties, [lng, lat] = f.geometry.coordinates;
      const live = p.plazaslibr >= 0 && p.ultima_mod && Date.now() - p.ultima_mod < fresh;
      return { name: p.nombre.trim(), addr: p.direccion, total: p.plazastota, free: live ? p.plazaslibr : null, ll: [lat, lng] };
    });
  } catch (e) { console.warn(e); state.parkings = []; }
}

// Parkings de OpenStreetMap (toda España): ubicación y capacidad, sin ocupación en tiempo real.
// Se descargan una vez (scripts/osm-parkings.py) y se publican con la app, troceados en
// cuadrículas de 0,25°: data/parkings/<lat>_<lng>.json con filas [lat, lng, nombre, tipo, plazas, pago].
const TILE = 0.25, tileCache = new Map();
const tileKey = (la, lo) => (Math.floor(la / TILE) * TILE).toFixed(2) + "_" + (Math.floor(lo / TILE) * TILE).toFixed(2);
async function loadTile(k) {
  if (!tileCache.has(k)) tileCache.set(k, fetch(`data/parkings/${k}.json`).then(r => r.ok ? r.json() : []).catch(() => []));
  return tileCache.get(k);
}
async function loadOsmParkings(c) {
  const b = bbox(c, 1500);
  const keys = new Set([[b.s, b.w], [b.s, b.e], [b.n, b.w], [b.n, b.e]].map(([la, lo]) => tileKey(la, lo)));
  const rows = (await Promise.all([...keys].map(loadTile))).flat();
  const KIND = { u: "Parking subterráneo", m: "Parking en altura", s: "Aparcamiento" };
  return rows.map(([lat, lng, name, k, cap, fee]) => {
    const kind = KIND[k] || "Aparcamiento";
    return { name: name || kind, addr: [name ? kind : "", cap ? cap + " plazas" : "", fee === 0 ? "gratuito" : fee === 1 ? "de pago" : ""].filter(Boolean).join(" · "),
             total: cap || null, free: null, ll: [lat, lng], osm: true };
  }).filter(p => dist(c, p.ll) < 1500)
    .filter(p => !state.parkings.some(m => dist(m.ll, p.ll) < 80));   // sin duplicar los municipales
}
const allParkings = () => state.parkings.concat(state.osm || []);

async function loadOra(c) {
  const b = bbox(c, C.RADIUS_M);
  const base = `${GEO}/205/query?where=1%3D1&geometry=${b.w},${b.s},${b.e},${b.n}&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=color&outSR=4326&f=geojson&resultRecordCount=2000`;
  const out = [];
  for (let off = 0; off < 8000; off += 2000) {
    const j = await (await fetch(`${base}&resultOffset=${off}`)).json();
    for (const f of j.features || []) {
      const pts = f.geometry.coordinates.map(([x, y]) => [y, x]);
      const mid = pts[0];
      if (dist(c, mid) <= C.RADIUS_M) out.push({ color: f.properties.color, pts, ll: mid });
    }
    if (!j.exceededTransferLimit) break;
  }
  return out;
}

// ---------- Estimación ----------
// Horario ORA València: L-V 9-14 y 17-20, sábado 9-14 (verificar con la ordenanza vigente).
function oraActive(d = new Date()) {
  const day = d.getDay(), h = d.getHours() + d.getMinutes() / 60;
  if (day === 0) return false;
  if (day === 6) return h >= 9 && h < 14;
  return (h >= 9 && h < 14) || (h >= 17 && h < 20);
}
function estimate(counts, nReports, d = new Date()) {
  const act = oraActive(d), h = d.getHours();
  const night = h >= 21 || h < 8;
  // Probabilidad orientativa de que UNA plaza de cada tipo esté libre para un visitante.
  const p = {
    Azul: act ? 0.030 : 0.010,
    Naranja: act ? 0.015 : 0.010,
    Blanco: night ? 0.004 : 0.008,
    Verde: 0, Amarillo: 0
  };
  let E = 0;
  for (const k in counts) E += (counts[k] || 0) * (p[k] || 0);
  E += nReports * 0.6;
  const score = Math.round(100 * (1 - Math.exp(-E / 6)));
  const why = [];
  if (act && counts.Azul > 20) why.push("ORA en horario: las azules rotan y suele haber hueco pagando");
  if (!act && (counts.Azul + counts.Naranja) > 20) why.push("fuera de horario ORA: azul y naranja son gratis, pero se llenan más");
  if (night) why.push("de noche los residentes ocupan las plazas libres");
  if (counts.Verde > counts.Azul + counts.Blanco) why.push("zona mayoritariamente de residentes");
  if (nReports) why.push(`${nReports} aviso${nReports > 1 ? "s" : ""} reciente${nReports > 1 ? "s" : ""} de sitio libre`);
  const label = score >= 66 ? "Fácil aparcar" : score >= 33 ? "Dificultad media" : "Difícil aparcar";
  const color = score >= 66 ? "#1f9d55" : score >= 33 ? "#ff8a00" : "#d93025";
  return { score, label, color, why: why.join(" · ") || "Estimación según tipo de plazas y hora." };
}

// ---------- Render ----------
function renderOra() {
  oraLayer.clearLayers();
  for (const s of state.ora) {
    const o = ORA[s.color]; if (!o) continue;
    L.polyline(s.pts, { color: o.hex, weight: 5, opacity: .9, interactive: false }).addTo(oraLayer);
  }
}
function renderParkings() {
  pkLayer.clearLayers();
  for (const p of allParkings()) {
    const txt = p.free == null ? "P" : p.free;
    const bg = p.free == null ? "#6b6b6b" : p.free === 0 ? "#d93025" : p.free < 20 ? "#ff8a00" : "#1f9d55";
    const icon = L.divIcon({ className: "", html: `<div class="pk" style="background:${bg};width:34px;height:26px">${esc(txt)}</div>`, iconSize: [34, 26] });
    L.marker(p.ll, { icon, title: p.name }).bindPopup(`<b>${esc(p.name)}</b><br>${esc(p.addr)}<br>${p.free == null ? (p.osm ? "Sin ocupación en tiempo real (OpenStreetMap)" : "Sin dato en tiempo real") : esc(p.free) + " libres de " + esc(p.total)}`).addTo(pkLayer);
  }
}
function renderReports() {
  repLayer.clearLayers();
  for (const r of state.reports) {
    L.marker([r.lat, r.lng], { icon: L.divIcon({ className: "", html: '<div class="rep"></div>', iconSize: [22, 22] }) })
      .bindPopup(`Sitio libre · ${esc(ago(r.t))}`).addTo(repLayer);
  }
}
function renderSheet() {
  if (!state.dest) return;
  $("empty").hidden = true; $("info").hidden = false;
  const counts = { Azul: 0, Naranja: 0, Blanco: 0, Verde: 0, Amarillo: 0 };
  for (const s of state.ora) if (s.color in counts) counts[s.color]++;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const covered = isVlc(state.dest);
  $("destName").textContent = state.destName;
  if (covered) {
    const est = estimate(counts, state.reports.length);
    $("scoreLabel").textContent = est.label + " · estimación";
    $("scoreVal").textContent = est.score + "%";
    $("gauge").style.setProperty("--p", est.score);
    $("gauge").style.setProperty("--c", est.color);
    $("scoreWhy").textContent = est.why;
  } else {
    $("scoreLabel").textContent = "Sin datos de calle en esta zona";
    $("scoreVal").textContent = "—";
    $("gauge").style.setProperty("--p", 0);
    $("scoreWhy").textContent = "De momento las zonas reguladas y la estimación solo están en València. Aquí tienes los avisos de otros conductores y los parkings cercanos.";
  }

  $("mix").innerHTML = total ? Object.keys(counts).map(k => `<i style="width:${counts[k] / total * 100}%;background:${ORA[k].css}"></i>`).join("") : "";
  $("legend").innerHTML = total
    ? Object.keys(counts).filter(k => counts[k]).map(k => `<li><span class="dot" style="background:${ORA[k].css}"></span>${esc(ORA[k].name)}: <b>${counts[k]}</b></li>`).join("")
    : `<li>${covered ? "No hay plazas ORA registradas en este radio." : "Aún no hay datos de zonas reguladas para esta ciudad."}</li>`;

  const reps = state.reports.map(r => ({ ...r, d: dist(state.dest, [r.lat, r.lng]) })).sort((a, b) => a.d - b.d);
  $("repCount").textContent = Reports.shared ? "" : "(modo prueba: solo este móvil)";
  $("reports").innerHTML = reps.length
    ? reps.map(r => `<li><span>${esc(fmtM(r.d))} del destino<span class="sub">${esc(ago(r.t))}</span></span><span class="act"><button class="close" data-id="${esc(r.id)}" data-kind="ocupado">Ocupado</button><button class="close" data-id="${esc(r.id)}" data-kind="cogido">Lo cogí</button><button class="go" data-ll="${r.lat},${r.lng}" data-label="al sitio libre">Ir</button></span></li>`).join("")
    : `<li class="muted">Nadie ha avisado en los últimos ${C.REPORT_TTL_MIN} min.</li>`;

  const pks = allParkings().map(p => ({ ...p, d: dist(state.dest, p.ll) })).filter(p => p.d < 1500).sort((a, b) => a.d - b.d).slice(0, 5);
  $("parkings").innerHTML = pks.length ? pks.map(p => `<li><span>${esc(p.name)}<span class="sub">${esc(fmtM(p.d))}${p.addr ? " · " + esc(p.addr) : ""}</span></span><span class="num">${p.free == null ? '<span class="sub">sin dato</span>' : esc(p.free) + ' <span class="sub">libres</span>'}</span><button class="go" data-ll="${p.ll[0]},${p.ll[1]}" data-label="al parking ${esc(p.name)}">Ir</button></li>`).join("")
    : '<li class="muted">No hay parkings públicos registrados cerca.</li>';
}

// ---------- Flujo ----------
async function setDest(ll, name) {
  state.dest = ll; state.destName = name; state.arrived = false; $("arrive").hidden = true;
  if (destMarker) destMarker.remove();
  if (radiusCircle) radiusCircle.remove();
  destMarker = L.marker(ll, { icon: L.divIcon({ className: "", html: '<div class="pk" style="background:#ff5a1f;width:30px;height:30px;border-radius:50%">★</div>', iconSize: [30, 30] }) }).addTo(map);
  radiusCircle = L.circle(ll, { radius: C.RADIUS_M, color: "#ff5a1f", weight: 1, fillOpacity: .04, interactive: false }).addTo(map);
  map.setView(ll, 17);
  $("empty").hidden = true; $("info").hidden = false;
  $("destName").textContent = name; $("scoreLabel").textContent = "Cargando datos…";
  const osmP = loadOsmParkings(ll);
  if (isVlc(ll)) { try { state.ora = await loadOra(ll); } catch (e) { console.warn(e); state.ora = []; toast("No se pudo cargar el mapa ORA"); } }
  else state.ora = [];
  state.osm = await osmP;
  renderParkings();
  await refreshReports();
  renderOra(); renderSheet();
  startWatch();
  Push.watch(ll).catch(e => console.warn(e));
}
// Avisos cerrados por este móvil (se ocultan aunque el servidor aún no lo refleje)
const HID_KEY = "av_hidden";
const hidden = new Set((() => { try { return JSON.parse(localStorage.getItem(HID_KEY) || "[]"); } catch { return []; } })());
const saveHidden = () => { try { localStorage.setItem(HID_KEY, JSON.stringify([...hidden].slice(-200))); } catch {} };
const seen = new Set();          // avisos ya mostrados/alertados
let firstLoad = true, myLast = null; // myLast: mi último aviso, para no alertarme a mí mismo

async function refreshReports() {
  if (!state.dest) return;
  let list;
  try { list = await Reports.list(bbox(state.dest, 800)); } catch (e) { console.warn(e); return; }
  state.reports = list.filter(r => !hidden.has(String(r.id)));
  renderReports();
  const fresh = state.reports.filter(r => !seen.has(String(r.id)));
  fresh.forEach(r => seen.add(String(r.id)));
  if (firstLoad) { firstLoad = false; return; }
  const near = fresh
    .filter(r => !(myLast && dist(myLast, [r.lat, r.lng]) < 40 && Date.now() - r.t < 120000))
    .map(r => ({ ...r, d: dist(state.me || state.dest, [r.lat, r.lng]) }))
    .filter(r => dist(state.dest, [r.lat, r.lng]) <= C.RADIUS_M + 200)
    .sort((a, b) => a.d - b.d)[0];
  if (near) alertSpot(near);
}

// ---------- Alerta de sitio nuevo ----------
let alertTarget = null;
function beep() {
  try {
    const ac = beep.ac || (beep.ac = new (window.AudioContext || window.webkitAudioContext)());
    [0, 0.18].forEach(t => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = 880; g.gain.setValueAtTime(0.18, ac.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + t + 0.15);
      o.connect(g).connect(ac.destination); o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.16);
    });
  } catch {}
}
function alertSpot(r) {
  alertTarget = r;
  $("alertText").textContent = `a ${fmtM(r.d)} de ti · ${ago(r.t)}`;
  $("alert").hidden = false;
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  beep();
}
$("alertGo").addEventListener("click", () => { $("alert").hidden = true; if (alertTarget) goTo([alertTarget.lat, alertTarget.lng], "al sitio libre"); });
$("alertX").addEventListener("click", () => { $("alert").hidden = true; });
function goTo(ll, label, walk) {
  if (guide) guide.remove();
  const from = state.me || state.dest;
  guide = L.polyline([from, ll], { color: "#ff5a1f", weight: 4, dashArray: "6 8" }).addTo(map);
  map.fitBounds(guide.getBounds(), { padding: [60, 60], maxZoom: 18 });
  $("sheet").classList.remove("big");
  showNav(ll, label, walk);
}
// Enlaces de navegación a apps externas (se abren fuera de la web)
function showNav(ll, label, walk) {
  const [la, lo] = ll.map(n => n.toFixed(6));
  $("navG").href = `https://www.google.com/maps/dir/?api=1&destination=${la},${lo}&travelmode=${walk ? "walking" : "driving"}`;
  $("navA").href = `https://maps.apple.com/?daddr=${la},${lo}&dirflg=${walk ? "w" : "d"}`;
  $("navW").hidden = !!walk;
  $("navW").href = `https://waze.com/ul?ll=${la},${lo}&navigate=yes`;
  $("navText").textContent = "Ir " + (label || "aquí") + " con:";
  $("nav").hidden = false;
}
$("navClose").addEventListener("click", () => { $("nav").hidden = true; if (guide) { guide.remove(); guide = null; } });

function geoOpts() { return { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }; }
function updateMe(pos) {
  state.me = [pos.coords.latitude, pos.coords.longitude];
  if (!meMarker) meMarker = L.circleMarker(state.me, { radius: 8, color: "#fff", weight: 3, fillColor: "#1f6fe0", fillOpacity: 1 }).addTo(map);
  else meMarker.setLatLng(state.me);
  if (state.dest && !state.arrived && dist(state.me, state.dest) <= C.ARRIVE_M) onArrive();
}
function startWatch() {
  if (state.watch != null || !navigator.geolocation) return;
  state.watch = navigator.geolocation.watchPosition(updateMe, () => {}, geoOpts());
}
function onArrive() {
  state.arrived = true;
  const near = state.reports.map(r => ({ ll: [r.lat, r.lng], d: dist(state.me, [r.lat, r.lng]), t: r.t })).sort((a, b) => a.d - b.d)[0];
  let text, target;
  if (near) { text = `aviso de sitio libre a ${fmtM(near.d)} (${ago(near.t)})`; target = near.ll; }
  else {
    const act = oraActive();
    const good = state.ora.filter(s => s.color === "Blanco" || (s.color === "Azul") || (!act && s.color === "Naranja"));
    const best = good.map(s => ({ ll: s.ll, d: dist(state.me, s.ll), c: s.color })).sort((a, b) => a.d - b.d)[0];
    const pk = allParkings().filter(p => p.free > 0 || (p.osm && p.free == null)).map(p => ({ ...p, d: dist(state.me, p.ll) })).sort((a, b) => a.d - b.d)[0];
    if (best) { text = `zona ${best.c === "Blanco" ? "blanca" : best.c.toLowerCase()} más cercana a ${fmtM(best.d)}`; target = best.ll; }
    else if (pk) { text = pk.free != null ? `parking ${pk.name} con ${pk.free} libres a ${fmtM(pk.d)}` : `${pk.name} a ${fmtM(pk.d)}`; target = pk.ll; }
    else text = "sin avisos cerca; revisa los parkings del panel";
  }
  $("arriveText").textContent = text; $("arrive").hidden = false;
  if (target) goTo(target, "a la opción más cercana");
  if (navigator.vibrate) navigator.vibrate(200);
}

// ---------- Búsqueda (Nominatim / OpenStreetMap) ----------
let searchTimer, searchCtl;
async function search(q) {
  if (searchCtl) searchCtl.abort();
  searchCtl = new AbortController();
  const b = map.getBounds();   // prioriza lo que estás viendo, pero busca en toda España
  const vb = [b.getWest(), b.getNorth(), b.getEast(), b.getSouth()].map(n => n.toFixed(4)).join(",");
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=es&countrycodes=es&viewbox=${vb}&bounded=0&q=${encodeURIComponent(q)}`;
  try {
    const res = await (await fetch(url, { signal: searchCtl.signal })).json();
    const ul = $("results");
    ul.innerHTML = res.length
      ? res.map((r, i) => `<li tabindex="0" data-i="${i}">${esc(r.name || r.display_name.split(",")[0])}<small>${esc(r.display_name.split(",").slice(1, 4).join(","))}</small></li>`).join("")
      : "<li>Sin resultados</li>";
    ul.hidden = false;
    ul.onclick = e => {
      const li = e.target.closest("li[data-i]"); if (!li) return;
      const r = res[+li.dataset.i];
      ul.hidden = true; $("q").blur();
      setDest([+r.lat, +r.lon], r.name || r.display_name.split(",")[0]);
    };
    ul.onkeydown = e => { if (e.key === "Enter") ul.onclick(e); };
  } catch (e) { if (e.name !== "AbortError") toast("No se pudo buscar ahora"); }
}
$("q").addEventListener("input", e => {
  clearTimeout(searchTimer);
  const q = e.target.value.trim();
  if (q.length < 3) { $("results").hidden = true; return; }
  searchTimer = setTimeout(() => search(q), 700); // Nominatim: máx. 1 petición/s
});
$("search").addEventListener("submit", e => { e.preventDefault(); const q = $("q").value.trim(); if (q.length >= 3) search(q); });

$("locate").addEventListener("click", () => {
  if (!navigator.geolocation) return toast("Este navegador no permite ubicación");
  toast("Buscando tu ubicación…");
  navigator.geolocation.getCurrentPosition(pos => {
    updateMe(pos);
    setDest(state.me, "Tu ubicación");
  }, err => toast(err.code === 1 ? "Permiso de ubicación denegado. Actívalo en Ajustes." : "No se pudo obtener la ubicación"), geoOpts());
});

map.on("contextmenu", e => setDest([e.latlng.lat, e.latlng.lng], "Punto del mapa")); // pulsación larga

// Evita avisos repetidos desde el mismo móvil: 1 cada 5 min.
const COOLDOWN = 5 * 60000, CD_KEY = "av_last_leave";
const lastLeave = () => { try { return +localStorage.getItem(CD_KEY) || 0; } catch { return 0; } };
$("leave").addEventListener("click", () => {
  if (!navigator.geolocation) return toast("Este navegador no permite ubicación");
  const wait = COOLDOWN - (Date.now() - lastLeave());
  if (wait > 0) return toast(`Ya avisaste hace poco. Podrás volver a avisar en ${Math.ceil(wait / 60000)} min`);
  $("leave").disabled = true;
  navigator.geolocation.getCurrentPosition(async pos => {
    updateMe(pos);
    // Si guardaste dónde aparcaste, el aviso va a la posición exacta del coche.
    const car = getCar();
    const spot = car && dist(state.me, [car.lat, car.lng]) < 300 ? [car.lat, car.lng] : state.me;
    try {
      await Reports.add(spot[0], spot[1]);
      myLast = spot;
      try { localStorage.setItem(CD_KEY, String(Date.now())); } catch {}
      setCar(null);
      $("carAsk").hidden = true;
      toast("Gracias. Tu sitio se avisa durante " + C.REPORT_TTL_MIN + " min");
      await refreshReports(); renderSheet();
    } catch (e) { toast(/fuera|spam|23514|P0001|400/.test(String(e)) ? "Aviso no aceptado (repetido o fuera de España)" : "No se pudo enviar el aviso"); }
    $("leave").disabled = false;
  }, () => { $("leave").disabled = false; toast("Necesito tu ubicación para avisar del sitio"); }, geoOpts());
});

// ---------- Confirmar avisos ----------
document.addEventListener("click", async e => {
  const b = e.target.closest(".close"); if (!b) return;
  const id = b.dataset.id, kind = b.dataset.kind;
  const r = state.reports.find(x => String(x.id) === id);
  hidden.add(id); saveHidden();
  state.reports = state.reports.filter(x => String(x.id) !== id);
  renderReports(); renderSheet();
  if (kind === "cogido" && r) {
    setCar({ lat: r.lat, lng: r.lng, t: Date.now() });     // provisional: donde se avisó
    precisePosition(pos => {                               // mejor: donde estás tú, si estás en el sitio
      if (dist([pos.coords.latitude, pos.coords.longitude], [r.lat, r.lng]) < 80)
        setCar({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.round(pos.coords.accuracy), t: Date.now() });
    }, () => {});
  }
  toast(kind === "cogido" ? "¡Bien! Guardado dónde has aparcado" : "Gracias, aviso retirado");
  try { await Reports.close(id, kind); } catch (err) { console.warn(err); }
});

// ---------- Mi coche ----------
const CAR_KEY = "av_car";
let carMarker;
function getCar() {
  try {
    const c = JSON.parse(localStorage.getItem(CAR_KEY) || "null");
    return c && Date.now() - c.t < 7 * 86400000 ? c : null;   // caduca a los 7 días
  } catch { return null; }
}
function setCar(c) {
  try { c ? localStorage.setItem(CAR_KEY, JSON.stringify(c)) : localStorage.removeItem(CAR_KEY); } catch {}
  if (c) Push.unwatch();   // ya has aparcado: no más avisos de sitio
  renderCar();
}
function renderCar() {
  const c = getCar();
  if (carMarker) { carMarker.remove(); carMarker = null; }
  if (c) {
    carMarker = L.marker([c.lat, c.lng], { draggable: true, autoPan: true, icon: L.divIcon({ className: "", html: '<div class="carpin"><b>P</b></div>', iconSize: [30, 30], iconAnchor: [15, 34] }), title: "Mi coche (arrastra para corregir)" })
      .bindPopup(`Tu coche · aparcado ${esc(ago(c.t))}<br><small>Mantén pulsada y arrastra la P para corregir</small>`).addTo(map);
    carMarker.on("dragend", () => {
      const ll = carMarker.getLatLng();
      try { localStorage.setItem(CAR_KEY, JSON.stringify({ ...c, lat: ll.lat, lng: ll.lng, acc: 0 })); } catch {}
      toast("Posición del coche corregida");
    });
  }
  $("car").textContent = c ? "Mi coche" : "He aparcado aquí";
}
// Posición precisa: escucha el GPS hasta ±15 m o 10 s y se queda con la mejor lectura.
// La primera lectura del móvil suele venir de wifi/antenas, con 30-100 m de error.
function precisePosition(onDone, onFail) {
  if (!navigator.geolocation) return onFail();
  let best = null, id = null, timer = null, done = false;
  const finish = () => {
    if (done) return; done = true;
    navigator.geolocation.clearWatch(id); clearTimeout(timer);
    best ? onDone(best) : onFail();
  };
  id = navigator.geolocation.watchPosition(pos => {
    if (!best || pos.coords.accuracy < best.coords.accuracy) best = pos;
    updateMe(best);
    toast(`Afinando posición… ±${Math.round(best.coords.accuracy)} m`, 11000);
    if (best.coords.accuracy <= 15) finish();
  }, () => { if (!best) finish(); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 });
  timer = setTimeout(finish, 10000);
}
function saveCarHere() {
  if (!navigator.geolocation) return toast("Este navegador no permite ubicación");
  toast("Buscando tu posición exacta…", 11000);
  precisePosition(pos => {
    const acc = Math.round(pos.coords.accuracy);
    setCar({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc, t: Date.now() });
    map.setView([pos.coords.latitude, pos.coords.longitude], 18);
    toast(acc > 25
      ? `Guardado con ±${acc} m. Si la P no está en tu coche, arrástrala al sitio exacto`
      : "Coche guardado. Puedes arrastrar la P si hace falta", 4500);
  }, () => toast("Necesito tu ubicación para guardar el coche"));
}
function findCar() {
  const c = getCar();
  if (!c) return toast("No tienes el coche guardado. Al aparcar, pulsa «He aparcado aquí»");
  map.setView([c.lat, c.lng], 18);
  goTo([c.lat, c.lng], "a tu coche", true);
  // Recalcular la ruta desde donde estás ahora, no desde una posición antigua
  if (navigator.geolocation) navigator.geolocation.getCurrentPosition(pos => {
    updateMe(pos);
    goTo([c.lat, c.lng], "a tu coche", true);
  }, () => {}, { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 });
}
$("car").addEventListener("click", () => getCar() ? findCar() : saveCarHere());

// Al abrir la app junto al coche, ofrecer avisar (lo más parecido a "automático" en web).
async function checkNearCar() {
  const c = getCar(); if (!c || !navigator.geolocation) return;
  try {
    const st = navigator.permissions && await navigator.permissions.query({ name: "geolocation" });
    if (st && st.state !== "granted") return;   // no molestar con el permiso al abrir
  } catch {}
  navigator.geolocation.getCurrentPosition(pos => {
    updateMe(pos);
    const asked = +sessionStorage.getItem("av_asked") || 0;
    if (dist(state.me, [c.lat, c.lng]) <= 60 && Date.now() - asked > 10 * 60000) {
      $("carAsk").hidden = false;
      try { sessionStorage.setItem("av_asked", String(Date.now())); } catch {}
    }
  }, () => {}, geoOpts());
}
$("carAskYes").addEventListener("click", () => { $("carAsk").hidden = true; $("leave").click(); });
$("carAskNo").addEventListener("click", () => { $("carAsk").hidden = true; });
document.addEventListener("visibilitychange", () => { if (!document.hidden) { checkNearCar(); refreshReports().then(renderSheet); } });

document.addEventListener("click", e => {
  const b = e.target.closest(".go"); if (!b) return;
  goTo(b.dataset.ll.split(",").map(Number), b.dataset.label);
});
const toggle = () => $("sheet").classList.toggle("big");
$("grip").addEventListener("click", toggle);
$("grip").addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });

// ---------- Interfaz de notificaciones ----------
function renderPush() {
  const box = $("pushBox"), st = Push.status();
  const txt = {
    install: ["Para recibir avisos con la app cerrada, añádela a la pantalla de inicio (Compartir → «Añadir a pantalla de inicio») y ábrela desde ahí.", ""],
    unsupported: ["Este navegador no admite notificaciones.", ""],
    denied: ["Notificaciones bloqueadas. Actívalas en Ajustes → Notificaciones → Aparca.", ""],
    ask: ["Recibe un aviso cuando quede sitio libre cerca de tu destino, aunque tengas la app cerrada.", "Activar"],
    on: ["Avisos activados: te avisaré de sitios libres cerca de tu destino durante 2 h.", "Desactivar"]
  }[st.kind];
  if (!txt) { box.hidden = true; return; }
  box.hidden = false;
  box.className = "pushbox" + (st.kind === "on" ? " on" : "");
  box.innerHTML = `<span>${esc(txt[0])}</span>` + (txt[1] ? `<button type="button" id="pushBtn">${esc(txt[1])}</button>` : "");
  const b = $("pushBtn");
  if (b) b.onclick = async () => {
    b.disabled = true;
    try {
      if (st.kind === "on") { await Push.disable(); toast("Avisos desactivados"); }
      else { await Push.enable(); toast("Avisos activados"); }
    } catch (e) { console.warn(e); toast("No se pudieron activar los avisos"); }
    renderPush();
  };
}
renderPush();

// Abierta desde una notificación: ./?spot=lat,lng
(() => {
  const m = new URLSearchParams(location.search).get("spot");
  if (!m) return;
  const ll = m.split(",").map(Number);
  history.replaceState(null, "", location.pathname);
  if (ll.length === 2 && ll.every(Number.isFinite)) setDest(ll, "Sitio libre avisado").then(() => goTo(ll, "al sitio libre"));
})();

// ---------- Menú ----------
function menuLabels() {
  const c = getCar(), st = Push.status().kind;
  $("ms-car").textContent = c ? ago(c.t).replace("hace ", "hace\u00a0") : "sin guardar";
  $("m-forget").disabled = !c;
  $("ms-park").textContent = c ? "sustituye" : "";
  $("ms-reports").textContent = state.dest ? String(state.reports.length) : "";
  $("ms-push").textContent = { on: "activadas", ask: "desactivadas", denied: "bloqueadas", install: "requiere instalar", unsupported: "no disponible" }[st] || "";
}
function openMenu() {
  menuLabels();
  $("menu").hidden = false; $("menuBack").hidden = false;
  $("menuBtn").setAttribute("aria-expanded", "true");
  $("m-search").focus();
}
function closeMenu() {
  $("menu").hidden = true; $("menuBack").hidden = true;
  $("menuBtn").setAttribute("aria-expanded", "false");
}
function showSection(id) {
  if (!state.dest) return toast("Primero busca un destino o usa tu ubicación");
  $("sheet").classList.add("big");
  setTimeout(() => $(id).scrollIntoView({ behavior: "smooth", block: "start" }), 260);
}
const MENU = {
  search: () => { $("q").focus(); $("q").select(); },
  here: () => $("locate").click(),
  car: findCar,
  park: saveCarHere,
  leave: () => $("leave").click(),
  forget: () => { setCar(null); toast("Coche olvidado"); },
  reports: () => showSection("secReports"),
  parkings: () => showSection("secParkings"),
  push: async () => {
    const st = Push.status().kind;
    if (st === "ask" || st === "on") {
      try { st === "on" ? await Push.disable() : await Push.enable(); toast(st === "on" ? "Notificaciones desactivadas" : "Notificaciones activadas"); }
      catch (e) { toast("No se pudieron activar las notificaciones"); }
      renderPush();
    } else toast({ install: "Añade la app a la pantalla de inicio y ábrela desde ahí", denied: "Están bloqueadas: actívalas en Ajustes → Notificaciones", unsupported: "Este navegador no admite notificaciones" }[st] || "No disponible");
  },
  help: () => { $("help").hidden = false; $("helpClose").focus(); }
};
$("menuBtn").addEventListener("click", openMenu);
$("menuClose").addEventListener("click", closeMenu);
$("menuBack").addEventListener("click", closeMenu);
$("menu").addEventListener("click", e => {
  const b = e.target.closest("button[data-m]"); if (!b || b.disabled) return;
  closeMenu();
  MENU[b.dataset.m]();
});
$("helpClose").addEventListener("click", () => { $("help").hidden = true; });
$("help").addEventListener("click", e => { if (e.target.id === "help") $("help").hidden = true; });
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  if (!$("help").hidden) $("help").hidden = true; else if (!$("menu").hidden) { closeMenu(); $("menuBtn").focus(); }
});

// Arranque
loadParkings().then(() => { renderParkings(); renderSheet(); });
renderCar(); checkNearCar();
(async () => {   // centrar el mapa en ti si ya diste permiso; si no, se ve España entera
  try {
    const st = navigator.permissions && await navigator.permissions.query({ name: "geolocation" });
    if (st && st.state === "granted") navigator.geolocation.getCurrentPosition(pos => { updateMe(pos); if (!state.dest) map.setView(state.me, 15); }, () => {}, geoOpts());
  } catch {}
})();
setInterval(async () => { await loadParkings(); renderParkings(); renderSheet(); }, 120000);
// Avisos: cada 20 s mientras la app está en pantalla y hay destino.
setInterval(async () => { if (!document.hidden && state.dest) { await refreshReports(); renderSheet(); } }, 20000);
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => {
    r.update().catch(() => {});
    document.addEventListener("visibilitychange", () => { if (!document.hidden) r.update().catch(() => {}); });
  }).catch(() => {});
  // Cuando se instala una versión nueva, recargar una vez para usarla.
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (!reloaded) { reloaded = true; location.reload(); } });
}
}
