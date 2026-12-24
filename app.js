{
const C = window.APP_CONFIG;
const GEO = "https://geoportal.valencia.es/server/rest/services/OPENDATA/Trafico/MapServer";
const VLC = [39.4699, -0.3763];
const SPAIN = [40.2, -3.7];
// Ciudades con datos municipales completos (zonas ORA + ocupación de parkings)
const isVlc = ll => ll[0] > 39.27 && ll[0] < 39.53 && ll[1] > -0.44 && ll[1] < -0.27;
// Tipos de plaza por ciudad. "cls" es la clase común con la que se calcula la estimación:
//   Azul = rotación de pago abierta a todos · Naranja = mixta (visitantes pagan, tiempo limitado)
//   Verde = solo residentes · Amarillo = reservada · Blanco = libre sin regular
// "res": solo residentes/reservada también fuera de horario (criterio de València).
const ORA = {
  Azul:     { cls: "Azul",     hex: "#1f6fe0", name: "Azul (rotación, pago)", short: "azul" },
  Naranja:  { cls: "Naranja",  hex: "#ff8a00", name: "Naranja (mixta)", short: "naranja" },
  Blanco:   { cls: "Blanco",   hex: "#9aa0a6", name: "Blanca (libre)", short: "blanca" },
  Verde:    { cls: "Verde",    hex: "#1f9d55", name: "Verde (residentes)", short: "verde", res: true },
  Amarillo: { cls: "Amarillo", hex: "#f2c200", name: "Amarilla (reservada)", short: "amarilla", res: true },
  // Madrid, SER
  mA: { cls: "Azul",    hex: "#1f6fe0", name: "SER azul (pago, máx. 4 h)", short: "azul" },
  mV: { cls: "Naranja", hex: "#1f9d55", name: "SER verde (residentes; visitantes pagan, máx. 2 h)", short: "verde" },
  mN: { cls: "Azul",    hex: "#ff8a00", name: "SER naranja (disuasorio, larga estancia)", short: "naranja" },
  mR: { cls: "Azul",    hex: "#d93025", name: "SER rojo (ámbito hospitalario)", short: "roja" },
  mH: { cls: "Azul",    hex: "#51d1f6", name: "SER alta rotación", short: "de alta rotación" },
  // Barcelona, área regulada
  bA: { cls: "Azul",     hex: "#1f6fe0", name: "Àrea Blava (pago, tiempo limitado)", short: "azul" },
  bM: { cls: "Naranja",  hex: "#1f9d55", name: "Àrea Verda mixta (visitantes pagan)", short: "verde mixta" },
  bR: { cls: "Verde",    hex: "#0b5d32", name: "Àrea Verda solo residentes", short: "verde de residentes" },
  bD: { cls: "Amarillo", hex: "#f2c200", name: "Carga y descarga (DUM)", short: "de carga y descarga" },
  // Zaragoza
  zA: { cls: "Azul",    hex: "#1f6fe0", name: "Zona azul ESRO (pago)", short: "azul" },
  zN: { cls: "Naranja", hex: "#ff8a00", name: "Zona naranja ESRE (residentes; visitantes pagan)", short: "naranja" },
  zL: { cls: "Blanco",  hex: "#9aa0a6", name: "Libre", short: "libre" }
};
// Horario ORA València: L-V 9-14 y 17-20, sábado 9-14 (verificar con la ordenanza vigente).
const VLC_SCHED = { w: [[], [[9, 14], [17, 20]], [[9, 14], [17, 20]], [[9, 14], [17, 20]], [[9, 14], [17, 20]], [[9, 14], [17, 20]], [[9, 14]]] };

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
const map = L.map("map", { zoomControl: false, preferCanvas: true, maxZoom: 19 }).setView(SPAIN, 6);
// Mapa base: OpenFreeMap (vectorial, gratis y sin clave). Si el móvil no tiene WebGL
// o el estilo no carga, se usa el mapa ráster de OpenStreetMap.
const OSM_ATTR = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> · Datos © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
function rasterBase() {
  return L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
}
// Mapa vectorial por defecto. ?mapa=viejo vuelve al ráster de OSM (se recuerda); ?mapa=nuevo lo restaura.
(function baseMap() {
  const q = new URLSearchParams(location.search).get("mapa");
  try { if (q === "viejo") localStorage.setItem("av_map", "osm"); if (q === "nuevo") localStorage.removeItem("av_map"); } catch {}
  let want = true; try { want = localStorage.getItem("av_map") !== "osm"; } catch {}
  let gl = false;
  try { const c = document.createElement("canvas"); gl = !!(c.getContext("webgl2") || c.getContext("webgl")); } catch {}
  if (!want || !gl) return rasterBase();
  const load = (tag, attrs) => new Promise((ok, ko) => { const e = Object.assign(document.createElement(tag), attrs); e.onload = ok; e.onerror = ko; document.head.appendChild(e); });
  load("link", { rel: "stylesheet", href: "vendor/maplibre/maplibre-gl.css" });
  load("script", { src: "vendor/maplibre/maplibre-gl.js" })
    .then(() => load("script", { src: "vendor/maplibre/leaflet-maplibre-gl.js" }))
    .then(() => {
      let ok = false;
      const layer = L.maplibreGL({ style: "https://tiles.openfreemap.org/styles/liberty", attribution: OSM_ATTR, interactive: false }).addTo(map);
      const ml = layer.getMaplibreMap && layer.getMaplibreMap();
      if (!ml) return;
      ml.once("styledata", () => { ok = true; });
      ml.on("error", e => {
        if (ok) return; // un fallo suelto de una tesela no tumba el mapa
        ok = true; console.warn("OpenFreeMap no disponible, uso OSM", e && e.error);
        map.removeLayer(layer); rasterBase();
      });
    })
    .catch(() => rasterBase());
})();
const oraLayer = L.layerGroup().addTo(map);
const pkLayer = L.layerGroup().addTo(map);
const repLayer = L.layerGroup().addTo(map);
let destMarker, meMarker, guide, radiusCircle;

const state = { dest: null, destName: "", ora: [], aprox: null, parkings: [], reports: [], me: null, watch: null, arrived: false };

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

// Solo se consultan si el destino o tú estáis en València o alrededores.
const nearVlc = ll => !!ll && dist(ll, VLC) < 25000;
let pkLoadedAt = 0;
async function maybeLoadParkings() {
  if (![state.dest, state.me].some(nearVlc)) { state.parkings = []; return; }
  if (Date.now() - pkLoadedAt < 100000) return;
  pkLoadedAt = Date.now();
  await loadParkings();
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
      const t = f.properties.color;
      if (dist(c, mid) <= C.RADIUS_M && ORA[t]) out.push({ t, n: 1, pts, ll: mid, s: t === "Blanco" ? null : VLC_SCHED });
    }
    if (!j.exceededTransferLimit) break;
  }
  return out;
}

// Zonas reguladas de Madrid y Barcelona (scripts/zonas-reguladas.py): data/zonas/<lat>_<lng>.json
// en cuadrículas de 0,02° con filas [lat, lng, tipo, plazas, horario, lat2, lng2] y data/zonas/meta.json.
const ZTILE = 0.02, zCache = new Map();
let zMeta = null;
const zKey = (la, lo) => (Math.floor(la / ZTILE) * ZTILE).toFixed(2) + "_" + (Math.floor(lo / ZTILE) * ZTILE).toFixed(2);
const zGet = k => { if (!zCache.has(k)) zCache.set(k, fetch(`data/zonas/${k}.json`).then(r => r.ok ? r.json() : []).catch(() => [])); return zCache.get(k); };
async function loadZones(c) {
  const b = bbox(c, C.RADIUS_M);
  const keys = new Set([[b.s, b.w], [b.s, b.e], [b.n, b.w], [b.n, b.e]].map(([la, lo]) => zKey(la, lo)));
  const rows = (await Promise.all([...keys].map(zGet))).flat();
  if (!rows.length) return [];
  zMeta = zMeta || await fetch("data/zonas/meta.json").then(r => r.json());
  return rows.filter(r => ORA[r[2]] && dist(c, [r[0], r[1]]) <= C.RADIUS_M).map(([lat, lng, t, n, si, lat2, lng2]) =>
    ({ t, n, ll: [lat, lng], pts: lat2 != null ? [[lat, lng], [lat2, lng2]] : null, s: zMeta.sched[si] || null }));
}

// ---------- Estimación ----------
function inSchedule(s, d = new Date()) {
  if (!s) return false;
  const w = (d.getMonth() === 7 && s.aug) || s.w, h = d.getHours() + d.getMinutes() / 60;
  return (w[d.getDay()] || []).some(([a, b]) => h >= a && h < b);
}
// Probabilidad orientativa de que UNA plaza esté libre para un visitante.
function segP(seg, d = new Date()) {
  const o = ORA[seg.t], act = inSchedule(seg.s, d), h = d.getHours(), night = h >= 21 || h < 8;
  switch (o.cls) {
    case "Azul": return act ? 0.030 : 0.010;
    case "Naranja": return act ? 0.015 : 0.010;
    case "Blanco": return night ? 0.004 : 0.008;
    default: return act || o.res ? 0 : (night ? 0.004 : 0.006);   // fuera de horario cualquiera puede aparcar
  }
}
function estimate(segs, nReports, d = new Date()) {
  const h = d.getHours(), night = h >= 21 || h < 8;
  let E = 0;
  const sp = { Azul: 0, Naranja: 0, Blanco: 0, Verde: 0, Amarillo: 0 }, act = { Azul: 0, Naranja: 0 };
  for (const s of segs) {
    E += s.n * segP(s, d);
    const c = ORA[s.t].cls; sp[c] += s.n;
    if (c in act && inSchedule(s.s, d)) act[c] += s.n;
  }
  // Más plazas también es más demanda: sin datos de ocupación no se premia la densidad por encima
  // de ~300 plazas en el radio (calibrado con València); cuenta la mezcla de tipos y la hora.
  const total = segs.reduce((a, s) => a + s.n, 0);
  if (total > 300) E *= 300 / total;
  E += nReports * 0.6;
  const score = Math.round(100 * (1 - Math.exp(-E / 6)));
  const why = [], paid = sp.Azul + sp.Naranja, paidAct = act.Azul + act.Naranja;
  if (act.Azul > 20) why.push("zona regulada en horario: las plazas de pago rotan y suele haber hueco pagando");
  else if (paidAct > 20) why.push("zona regulada en horario: los visitantes pueden aparcar pagando, con tiempo limitado");
  if (paid > 20 && paidAct < paid / 2) why.push("fuera de horario la zona regulada es gratis, pero se llena más");
  if (night) why.push("de noche los residentes ocupan las plazas libres");
  if (sp.Verde > sp.Azul + sp.Naranja + sp.Blanco) why.push("zona mayoritariamente de residentes");
  if (nReports) why.push(`${nReports} aviso${nReports > 1 ? "s" : ""} reciente${nReports > 1 ? "s" : ""} de sitio libre`);
  const label = score >= 66 ? "Fácil aparcar" : score >= 33 ? "Dificultad media" : "Difícil aparcar";
  const color = score >= 66 ? "#1f9d55" : score >= 33 ? "#ff8a00" : "#d93025";
  return { score, label, color, why: why.join(" · ") || "Estimación según tipo de plazas y hora." };
}

// ---------- Estimación aproximada para toda España ----------
// Sin datos de plazas: presión de coches por km² a partir de población (Kontur) y lugares que
// atraen visitas (Overture Maps), según la hora. scripts/estimacion-aproximada.py genera data/aprox.
// No está calibrada con ocupación real: se muestra como nivel, no como porcentaje.
const ATILE = 0.2, aCache = new Map();
const aKey = (la, lo) => (Math.floor(la / ATILE) * ATILE).toFixed(1) + "_" + (Math.floor(lo / ATILE) * ATILE).toFixed(1);
const aGet = k => { if (!aCache.has(k)) aCache.set(k, fetch(`data/aprox/${k}.json`).then(r => r.ok ? r.json() : null).catch(() => null)); return aCache.get(k); };
async function loadAprox(c) {
  const b = bbox(c, 700);
  const keys = new Set([[b.s, b.w], [b.s, b.e], [b.n, b.w], [b.n, b.e]].map(([la, lo]) => aKey(la, lo)));
  const tiles = await Promise.all([...keys].map(aGet));
  if (!tiles.some(Boolean)) return null;            // fuera de España o sin datos
  let best = null, bd = Infinity;
  for (const r of tiles.flat().filter(Boolean)) { const d = dist(c, [r[0], r[1]]); if (d < bd) { bd = d; best = r; } }
  return bd <= 600 ? best.slice(2) : [0, 0, 0, 0];  // lejos de cualquier celda con datos: zona despoblada
}
function aproxEstimate(f, nReports, d = new Date()) {
  const dow = d.getDay(), h = d.getHours() + d.getMinutes() / 60, night = h >= 21 || h < 8, wk = dow >= 1 && dow <= 5;
  const res = night ? 1 : wk && h >= 9 && h < 14 ? 0.55 : wk ? 0.75 : 0.85;
  const act = night ? 0.05 : dow === 0 ? 0.15 : dow === 6 ? (h >= 10 && h < 14 ? 0.8 : 0.45) : h >= 9 && h < 14 ? 1 : h >= 14 && h < 17 ? 0.6 : 0.9;
  const ngt = (dow === 5 || dow === 6) && (h >= 21 || h < 2) ? 1.3 : h >= 20 || h < 1 ? 1 : h >= 13 && h < 16 ? 0.7 : 0.2;
  const big = night ? 0.3 : 1;
  const parts = { res: 0.4 * f[0] * res, act: 2 * f[1] * act, ngt: 1.5 * f[2] * ngt, big: 20 * f[3] * big };
  const Q = parts.res + parts.act + parts.ngt + parts.big;   // coches que buscan sitio por km² (orden de magnitud)
  let score = 100 / (1 + Math.pow(Q / 3660, 1.74));          // Fácil < 2.500 · Difícil > 5.500
  score = Math.min(100, score + nReports * 10);
  const why = [];
  const top = Object.entries(parts).sort((a, b) => b[1] - a[1])[0];
  if (Q < 1500) why.push("zona poco densa");
  else if (top[0] === "res") why.push(night ? "zona muy poblada: de noche los residentes ocupan las plazas" : "zona muy poblada");
  else if (top[0] === "act") why.push("mucho comercio y oficinas en horario de actividad");
  else if (top[0] === "ngt") why.push("zona de bares y restaurantes a esta hora");
  else why.push("hay un gran centro de atracción cerca (hospital, centro comercial, universidad…)");
  if (nReports) why.push(`${nReports} aviso${nReports > 1 ? "s" : ""} reciente${nReports > 1 ? "s" : ""} de sitio libre`);
  const lvl = score >= 66 ? 0 : score >= 33 ? 1 : 2;
  return { score: Math.round(score), short: ["Fácil", "Media", "Difícil"][lvl], label: ["Fácil aparcar", "Dificultad media", "Difícil aparcar"][lvl],
    color: ["#1f9d55", "#ff8a00", "#d93025"][lvl], why: why.join(" · ") };
}

// ---------- Render ----------
function renderOra() {
  oraLayer.clearLayers();
  for (const s of state.ora) {
    const o = ORA[s.t]; if (!o) continue;
    if (s.pts) L.polyline(s.pts, { color: o.hex, weight: 5, opacity: .9, interactive: false }).addTo(oraLayer);
    else L.circleMarker(s.ll, { radius: 4 + Math.min(s.n, 12) / 3, color: o.hex, weight: 2, fillColor: o.hex, fillOpacity: .7, interactive: false }).addTo(oraLayer);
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
const MIN_PLAZAS = 30;
function renderSheet() {
  if (!state.dest) return;
  $("empty").hidden = true; $("info").hidden = false;
  const counts = {};   // plazas por tipo real de la ciudad
  for (const s of state.ora) counts[s.t] = (counts[s.t] || 0) + s.n;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  // Solo hay porcentaje si hay datos municipales suficientes en el radio; con 0 plazas
  // (fuera de las zonas publicadas) un 0 % sería engañoso.
  const covered = total >= MIN_PLAZAS;
  $("destName").textContent = state.destName;
  $("gauge").classList.toggle("aprox", !covered && !!state.aprox);
  if (covered) {
    const est = estimate(state.ora, state.reports.length);
    $("scoreLabel").textContent = est.label + " · estimación";
    $("scoreVal").textContent = est.score + "%";
    $("gauge").style.setProperty("--p", est.score);
    $("gauge").style.setProperty("--c", est.color);
    $("scoreWhy").textContent = est.why;
  } else if (state.aprox) {
    const est = aproxEstimate(state.aprox, state.reports.length);
    $("scoreLabel").textContent = est.label + " · aproximada";
    $("scoreVal").textContent = est.short;
    $("gauge").style.setProperty("--p", est.score);
    $("gauge").style.setProperty("--c", est.color);
    $("scoreWhy").textContent = est.why[0].toUpperCase() + est.why.slice(1) + ". Estimación aproximada por población y actividad de la zona y la hora; aquí no hay datos municipales de plazas.";
  } else {
    $("scoreLabel").textContent = "Sin estimación de dificultad aquí";
    $("scoreVal").textContent = "—";
    $("gauge").style.setProperty("--p", 0);
    $("scoreWhy").textContent = (total ? "Hay muy pocas plazas registradas en este radio para calcularlo. " : "Aquí no hay datos municipales de plazas en la calle. ") +
      "El porcentaje solo se calcula en las zonas que publican los ayuntamientos (de momento, zonas reguladas de València, Madrid, Barcelona y Zaragoza). Los avisos de sitio libre, «Dejo mi sitio» y «Buscar mi coche» funcionan igual aquí.";
  }

  $("mix").innerHTML = total ? Object.keys(counts).map(k => `<i style="width:${counts[k] / total * 100}%;background:${ORA[k].hex}"></i>`).join("") : "";
  $("legend").innerHTML = total
    ? Object.keys(counts).filter(k => counts[k]).map(k => `<li><span class="dot" style="background:${ORA[k].hex}"></span>${esc(ORA[k].name)}: <b>${counts[k]}</b></li>`).join("")
    : `<li>No hay plazas registradas en este radio.</li>`;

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
  // Si ya estás ahí (p. ej. «Aparcar cerca de mí»), no hay llegada que anunciar.
  state.dest = ll; state.destName = name; state.arrived = !!(state.me && dist(state.me, ll) <= C.ARRIVE_M); $("arrive").hidden = true;
  if (destMarker) destMarker.remove();
  if (radiusCircle) radiusCircle.remove();
  destMarker = L.marker(ll, { icon: L.divIcon({ className: "", html: '<div class="pk" style="background:#ff5a1f;width:30px;height:30px;border-radius:50%">★</div>', iconSize: [30, 30] }) }).addTo(map);
  radiusCircle = L.circle(ll, { radius: C.RADIUS_M, color: "#ff5a1f", weight: 1, fillOpacity: .04, interactive: false }).addTo(map);
  map.setView(ll, 17);
  $("empty").hidden = true; $("info").hidden = false;
  $("destName").textContent = name; $("scoreLabel").textContent = "Cargando datos…";
  await maybeLoadParkings();
  const osmP = loadOsmParkings(ll);
  const apP = loadAprox(ll).catch(e => { console.warn(e); return null; });
  try { state.ora = await (isVlc(ll) ? loadOra(ll) : loadZones(ll)); }
  catch (e) { console.warn(e); state.ora = []; toast("No se pudo cargar el mapa de zonas reguladas"); }
  state.aprox = await apP;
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
  state.me = [pos.coords.latitude, pos.coords.longitude]; state.mePos = pos;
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
    const good = state.ora.filter(s => segP(s) >= 0.008);
    const best = good.map(s => ({ ll: s.ll, d: dist(state.me, s.ll), c: s.t })).sort((a, b) => a.d - b.d)[0];
    const pk = allParkings().filter(p => p.free > 0 || (p.osm && p.free == null)).map(p => ({ ...p, d: dist(state.me, p.ll) })).filter(p => p.d < 1500).sort((a, b) => a.d - b.d)[0];
    if (best) { text = `zona ${ORA[best.c].short} más cercana a ${fmtM(best.d)}`; target = best.ll; }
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
  // Prioriza la zona que estás viendo (al menos ~20 km alrededor del centro), pero busca en toda España.
  const b = map.getBounds(), ce = map.getCenter();
  const vb = [Math.min(b.getWest(), ce.lng - 0.12), Math.max(b.getNorth(), ce.lat + 0.09), Math.max(b.getEast(), ce.lng + 0.12), Math.min(b.getSouth(), ce.lat - 0.09)].map(n => n.toFixed(4)).join(",");
  const base = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=10&addressdetails=1&accept-language=es&countrycodes=es&viewbox=${vb}`;
  const sig = searchCtl.signal;
  try {
    let res = await (await fetch(`${base}&bounded=0&q=${encodeURIComponent(q)}`, { signal: sig })).json();
    if (!Array.isArray(res)) res = [];
    // Nominatim exige el nombre casi exacto («Calle del Archiduque Carlos»). Si no ha salido una calle
    // (de la ciudad escrita, si se escribió), se repite como búsqueda estructurada: calle + ciudad
    // (tras la última coma o la última palabra) y, si no, la calle dentro de la zona del mapa visible.
    const norm = t => (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const m = q.includes(",") ? q.match(/^(.*),\s*([^,]+)$/) : q.match(/^(.+)\s+(\S+)$/);
    const town = r => { const a = r.address || {}; return norm([a.city, a.town, a.village, a.municipality].join(" ")); };
    const good = rs => rs.some(r => r.category === "highway" && (!m || town(r).includes(norm(m[2].trim()))));
    const tries = [];
    if (m && m[1].trim().length > 2) tries.push(`street=${encodeURIComponent(m[1].trim())}&city=${encodeURIComponent(m[2].trim())}`);
    if (!/^(calle|c\/|avenida|avda|av\.|plaza|pza|paseo|camino|carrer|ronda|gran via)\b/i.test(q)) tries.push(`bounded=0&q=${encodeURIComponent("calle " + q)}`);
    tries.push(`street=${encodeURIComponent(q.replace(/,.*$/, "").trim())}&bounded=1`);
    const show = () => {
      // Primero lo que está en la ciudad escrita.
      if (m) { const c = norm(m[2].trim()); res = [...res.filter(r => town(r).includes(c)), ...res.filter(r => !town(r).includes(c))]; }
      // Una calle larga sale en varios tramos: se deja uno por calle y municipio.
      const seen = new Set();
      const out = res.filter(r => {
        const a = r.address || {}, k = (r.name || r.display_name) + "|" + (a.city || a.town || a.village || a.municipality || "");
        if (seen.has(k)) return false; seen.add(k); return true;
      }).slice(0, 6);
      const ul = $("results");
      ul.innerHTML = out.length
        ? out.map((r, i) => `<li tabindex="0" data-i="${i}">${esc(r.name || r.display_name.split(",")[0])}<small>${esc(r.display_name.split(",").slice(1, 4).join(","))}</small></li>`).join("")
        : (searching ? "" : "<li>Sin resultados</li>");
      if (searching) ul.insertAdjacentHTML("beforeend", '<li class="muted">Buscando más calles…</li>');
      ul.hidden = false;
      shown = out;
    };
    let shown = [], searching = !good(res);
    const ul = $("results");
    ul.onclick = e => {
      const li = e.target.closest("li[data-i]"); if (!li) return;
      const r = shown[+li.dataset.i];
      searchCtl.abort(); ul.hidden = true; $("q").blur();
      setDest([+r.lat, +r.lon], r.name || r.display_name.split(",")[0]);
    };
    ul.onkeydown = e => { if (e.key === "Enter") ul.onclick(e); };
    show();
    for (const t of tries) {
      if (good(res)) break;
      await new Promise(ok => setTimeout(ok, 1100));   // política de Nominatim: 1 petición por segundo
      if (sig.aborted) return;
      const st = await (await fetch(`${base}&${t}`, { signal: sig })).json().catch(() => []);
      if (Array.isArray(st)) res = [...st.filter(r => r.category === "highway"), ...res];
    }
    searching = false; show();
  } catch (e) { if (e.name !== "AbortError") toast("No se pudo buscar ahora"); }
}
$("q").addEventListener("input", e => {
  clearTimeout(searchTimer);
  const q = e.target.value.trim();
  if (q.length < 3) $("results").hidden = true;
  // Se busca al pulsar «Buscar»: la política de uso de Nominatim no permite buscar mientras se escribe.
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
  const gc = getCar();
  if (gc && gc.garage) {
    setCar(null);
    return toast("Coche olvidado. Una plaza de parking no se avisa como sitio libre en la calle", 5000);
  }
  $("leave").disabled = true;
  const fail = () => { $("leave").disabled = false; toast("Necesito tu ubicación para avisar del sitio"); };
  const send = async pos => {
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
    } catch (e) {
      const m = String(e), ck = (m.match(/constraint \\?"?([a-z_]+)/) || [])[1];
      toast(/aviso repetido/.test(m) ? "Ya hay un aviso en este mismo sitio (últimos 3 min)"
        : /demasiados/.test(m) ? "Hay demasiados avisos ahora mismo. Prueba en un minuto"
        : /23514|check constraint/.test(m) ? `El servidor no acepta avisos en esta zona (${ck || "límite"})`
        : "No se pudo enviar el aviso", 6000);
      console.warn(e);
    }
    $("leave").disabled = false;
  };
  // Con el coche guardado basta una posición aproximada (el aviso va al coche); sin él, afinar el GPS.
  if (getCar()) navigator.geolocation.getCurrentPosition(send, fail, geoOpts());
  else precisePosition(send, fail);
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
// Datos de un coche aparcado en un parking (planta, plaza, color de la zona, nota).
const GCOLORS = { rojo: "#d93025", naranja: "#ff8a00", amarillo: "#f2c200", verde: "#1f9d55", azul: "#1f6fe0", morado: "#7b3fbf", rosa: "#e75fa5", blanco: "#ffffff", gris: "#8a8f94", negro: "#121212" };
function carInfo(c, html) {
  const g = c && c.garage; if (!g) return "";
  const parts = [g.name, g.floor && "Planta " + g.floor, g.spot && "Plaza " + g.spot, g.color && g.color[0].toUpperCase() + g.color.slice(1), g.note].filter(Boolean);
  if (!html) return parts.join(" · ");
  return parts.map(x => x === (g.color && g.color[0].toUpperCase() + g.color.slice(1))
    ? `<span class="carinfo"><i style="background:${GCOLORS[g.color]}"></i>${esc(x)}</span>` : esc(x)).join(" · ");
}
function renderCar() {
  const c = getCar();
  if (carMarker) { carMarker.remove(); carMarker = null; }
  if (c && c.lat != null) {
    carMarker = L.marker([c.lat, c.lng], { draggable: true, autoPan: true, icon: L.divIcon({ className: "", html: '<div class="carpin"><b>P</b></div>', iconSize: [30, 30], iconAnchor: [15, 34] }), title: "Mi coche (arrastra para corregir)" })
      .bindPopup(`Tu coche · aparcado ${esc(ago(c.t))}${c.garage ? "<br><b>" + carInfo(c, true) + "</b>" : ""}<br><small>Mantén pulsada y arrastra la P para corregir</small>`).addTo(map);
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
  // Punto de partida: la última lectura del seguimiento del destino, si es reciente.
  const recent = state.mePos && Date.now() - state.mePos.timestamp < 15000 ? state.mePos : null;
  let best = recent, id = null, timer = null, done = false;
  const finish = () => {
    if (done) return; done = true;
    navigator.geolocation.clearWatch(id); clearTimeout(timer);
    best ? onDone(best) : onFail();
  };
  const take = pos => {
    if (done) return;
    if (!best || pos.coords.accuracy < best.coords.accuracy) best = pos;
    updateMe(best);
    toast(`Afinando posición… ±${Math.round(best.coords.accuracy)} m`, 11000);
    if (best.coords.accuracy <= 15) finish();
  };
  if (best && best.coords.accuracy <= 15) return finish();
  const opts = { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 };
  id = navigator.geolocation.watchPosition(take, () => {}, opts);
  navigator.geolocation.getCurrentPosition(take, () => {}, opts);   // por si la escucha tarda en dar la primera lectura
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
  const info = carInfo(c);
  if (c.lat == null) return toast("Tu coche: " + info, 8000);   // parking sin posición: solo los datos
  const label = c.garage ? `a tu coche (${info})` : "a tu coche";
  map.setView([c.lat, c.lng], 18);
  goTo([c.lat, c.lng], label, true);
  // Recalcular la ruta desde donde estás ahora, no desde una posición antigua
  if (navigator.geolocation) navigator.geolocation.getCurrentPosition(pos => {
    updateMe(pos);
    goTo([c.lat, c.lng], label, true);
  }, () => {}, { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 });
}

// ---------- Aparqué en un parking ----------
let gPos = null, gColor = "";
(() => {
  const box = $("gColors");
  for (const [k, hex] of Object.entries(GCOLORS))
    box.insertAdjacentHTML("beforeend", `<button type="button" data-c="${k}" aria-pressed="false" aria-label="${k}" title="${k}" style="background:${hex}"></button>`);
  box.insertAdjacentHTML("beforeend", `<button type="button" data-c="" aria-pressed="false" title="Sin color">—</button>`);
  box.addEventListener("click", e => {
    const b = e.target.closest("button[data-c]"); if (!b) return;
    gColor = b.dataset.c === gColor ? "" : b.dataset.c;
    box.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.c === gColor && !!gColor)));
  });
})();
async function nearestParkingName(ll) {
  const list = (await loadOsmParkings(ll)).concat(state.parkings);
  const generic = ["Parking subterráneo", "Parking en altura", "Aparcamiento"];   // sin nombre real en OpenStreetMap
  const p = list.map(x => ({ ...x, d: dist(ll, x.ll) })).filter(x => x.d < 150 && x.name && !generic.includes(x.name)).sort((a, b) => a.d - b.d)[0];
  return p ? p.name : "";
}
function openGarage() {
  const c = getCar(), g = (c && c.garage) || {};
  $("gFloor").value = g.floor || ""; $("gSpot").value = g.spot || ""; $("gNote").value = g.note || "";
  gColor = g.color || "";
  $("gColors").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.c === gColor && !!gColor)));
  $("garage").hidden = false; $("gFloor").focus();
  // Posición: la del coche si se guardó hace menos de 3 h; si no, la mejor lectura posible (bajo tierra puede no haberla).
  gPos = c && c.lat != null && Date.now() - c.t < 3 * 3600000 ? { lat: c.lat, lng: c.lng, name: g.name || "" } : null;
  const where = $("garageWhere");
  const show = () => { where.textContent = gPos ? (gPos.name ? `Parking: ${gPos.name}` : "Ubicación guardada (entrada del parking)") : "Sin GPS aquí: se guardarán los datos de la plaza, sin ubicación en el mapa."; };
  if (gPos) { show(); if (!gPos.name) nearestParkingName([gPos.lat, gPos.lng]).then(n => { if (gPos) { gPos.name = n; show(); } }); return; }
  where.textContent = "Buscando dónde estás…";
  const fallback = () => {   // última posición conocida (p. ej. al entrar con el destino activo)
    if (state.mePos && Date.now() - state.mePos.timestamp < 15 * 60000) gPos = { lat: state.me[0], lng: state.me[1], name: "" };
    show(); if (gPos) nearestParkingName([gPos.lat, gPos.lng]).then(n => { if (gPos) { gPos.name = n; show(); } });
  };
  if (!navigator.geolocation) return fallback();
  navigator.geolocation.getCurrentPosition(pos => {
    if (pos.coords.accuracy > 150) return fallback();
    updateMe(pos);
    gPos = { lat: pos.coords.latitude, lng: pos.coords.longitude, name: "" }; show();
    nearestParkingName([gPos.lat, gPos.lng]).then(n => { if (gPos) { gPos.name = n; show(); } });
  }, fallback, { enableHighAccuracy: true, maximumAge: 60000, timeout: 8000 });
}
const closeGarage = () => { $("garage").hidden = true; };
$("gCancel").addEventListener("click", closeGarage);
$("garage").addEventListener("click", e => { if (e.target.id === "garage") closeGarage(); });
$("garageForm").addEventListener("submit", e => {
  e.preventDefault();
  const clean = id => $(id).value.trim().slice(0, 80);
  const garage = { name: (gPos && gPos.name) || "", floor: clean("gFloor"), spot: clean("gSpot"), color: gColor, note: clean("gNote") };
  if (!garage.floor && !garage.spot && !garage.color && !garage.note) return toast("Apunta al menos la planta o la plaza");
  const old = getCar();
  setCar({ lat: gPos ? gPos.lat : null, lng: gPos ? gPos.lng : null, acc: old && old.acc, t: old && gPos && old.lat === gPos.lat ? old.t : Date.now(), garage });
  closeGarage();
  if (gPos) map.setView([gPos.lat, gPos.lng], 18);
  toast("Guardado: " + carInfo(getCar()), 4500);
});
$("car").addEventListener("click", () => getCar() ? findCar() : saveCarHere());

// Al abrir la app junto al coche, ofrecer avisar (lo más parecido a "automático" en web).
async function checkNearCar() {
  const c = getCar(); if (!c || c.lat == null || c.garage || !navigator.geolocation) return;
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
    denied: ["Notificaciones bloqueadas. Actívalas en Ajustes → Notificaciones → Sitiyo.", ""],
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

// Accesos directos del icono (manifest "shortcuts"): ./?a=car | leave | garage
(() => {
  const a = new URLSearchParams(location.search).get("a");
  if (!a) return;
  history.replaceState(null, "", location.pathname);
  const run = { car: () => getCar() ? findCar() : saveCarHere(), leave: () => $("leave").click(), garage: () => openGarage() }[a];
  if (run) setTimeout(run, 300);
})();

// ---------- Menú ----------
function menuLabels() {
  const c = getCar(), st = Push.status().kind;
  $("ms-car").textContent = c ? ago(c.t).replace("hace ", "hace\u00a0") : "sin guardar";
  $("m-forget").disabled = !c;
  $("ms-park").textContent = c ? "sustituye" : "";
  $("ms-garage").textContent = c && c.garage ? [c.garage.floor && "P" + c.garage.floor, c.garage.spot].filter(Boolean).join(" · ") || "guardado" : "";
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
  garage: openGarage,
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
  if (!$("garage").hidden) closeGarage(); else if (!$("help").hidden) $("help").hidden = true; else if (!$("menu").hidden) { closeMenu(); $("menuBtn").focus(); }
});

// Arranque
renderCar(); checkNearCar();
(async () => {   // centrar el mapa en ti si ya diste permiso; si no, se ve España entera
  try {
    const st = navigator.permissions && await navigator.permissions.query({ name: "geolocation" });
    if (st && st.state === "granted") navigator.geolocation.getCurrentPosition(async pos => {
      updateMe(pos); if (!state.dest) map.setView(state.me, 15);
      await maybeLoadParkings(); renderParkings(); renderSheet();
    }, () => {}, geoOpts());
  } catch {}
})();
setInterval(async () => { if (document.hidden) return; await maybeLoadParkings(); renderParkings(); renderSheet(); }, 120000);
// Avisos: cada 20 s mientras la app está en pantalla y hay destino.
setInterval(async () => { if (!document.hidden && state.dest) { await refreshReports(); renderSheet(); } }, 20000);
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => {
    r.update().catch(() => {});
    document.addEventListener("visibilitychange", () => { if (!document.hidden) r.update().catch(() => {}); });
  }).catch(() => {});
  // Cuando se instala una versión nueva, recargar una vez para usarla. En la primera visita no hace
  // falta (la página ya viene de la red) y recargar perdería el destino de un enlace ?spot=.
  let reloaded = !navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (!reloaded) { reloaded = true; location.reload(); } });
}
}
