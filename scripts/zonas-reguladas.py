#!/usr/bin/env python3
"""Genera data/zonas/*.json con las plazas de aparcamiento en calle de Madrid, Barcelona y Zaragoza.

Fuentes (datos abiertos municipales, CC BY 4.0):
  Madrid:    datos.madrid.es, conjunto 218228-0-ser-calles (CSV ;, latin-1, UTM ETRS89 30N)
  Barcelona: opendata-ajuntament.barcelona.cat, trams-aparcament-superficie y
             horaris-aparcaments-superficie (API datastore de CKAN)
  Zaragoza:  idezar-sig.zaragoza.es, WFS movilidad:MU1_estacionamientos_calle en EPSG:4326
             (todas las plazas en calle: LIBRE, ESRO azul, ESRE naranja). Horario según la
             instrucción técnica de 2024: L-V 9-14 y 17-20, agosto 8-15; sábados y festivos no.

Uso:
  python3 scripts/zonas-reguladas.py <madrid.csv> <bcn_trams.json> <bcn_horaris.json> <zaragoza.geojson> data/zonas

Formato de salida:
  data/zonas/meta.json            {"sched": [horario, ...]}
      horario = {"w": [dom, lun, ..., sab]} con cada día una lista de [hora_ini, hora_fin]
                y opcionalmente "aug" con el horario de agosto.
  data/zonas/<lat>_<lng>.json     filas [lat, lng, tipo, plazas, idx_horario, lat2, lng2]
      (lat2/lng2 solo si es un tramo; Madrid da un punto por tramo). idx_horario -1 = sin regular.
  Rejilla de 0,02 grados.
"""
import csv, json, math, os, re, sys, glob

TILE = 0.02

def utm_to_ll(x, y, zone=30):
    # Inversa de UTM (hemisferio norte) sobre GRS80, equivalente a WGS84 a efectos prácticos.
    a, f, k0 = 6378137.0, 1 / 298.257222101, 0.9996
    e2 = f * (2 - f); ep2 = e2 / (1 - e2)
    x -= 500000.0
    m = y / k0
    mu = m / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256))
    e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))
    p = (mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * math.sin(2 * mu)
         + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * math.sin(4 * mu)
         + (151 * e1 ** 3 / 96) * math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * math.sin(8 * mu))
    c1 = ep2 * math.cos(p) ** 2; t1 = math.tan(p) ** 2
    n1 = a / math.sqrt(1 - e2 * math.sin(p) ** 2)
    r1 = a * (1 - e2) / (1 - e2 * math.sin(p) ** 2) ** 1.5
    d = x / (n1 * k0)
    lat = p - (n1 * math.tan(p) / r1) * (d ** 2 / 2 - (5 + 3 * t1 + 10 * c1 - 4 * c1 ** 2 - 9 * ep2) * d ** 4 / 24
                                        + (61 + 90 * t1 + 298 * c1 + 45 * t1 ** 2 - 252 * ep2 - 3 * c1 ** 2) * d ** 6 / 720)
    lon = (d - (1 + 2 * t1 + c1) * d ** 3 / 6 + (5 - 2 * c1 + 28 * t1 - 3 * c1 ** 2 + 8 * ep2 + 24 * t1 ** 2) * d ** 5 / 120) / math.cos(p)
    return math.degrees(lat), (zone - 1) * 6 - 180 + 3 + math.degrees(lon)

# ---------- Horarios ----------
sched, sched_idx = [], {}
def add_sched(s):
    k = json.dumps(s, sort_keys=True)
    if k not in sched_idx:
        sched_idx[k] = len(sched); sched.append(s)
    return sched_idx[k]

def week(lv, sat=(), sun=()):
    return [list(map(list, sun))] + [list(map(list, lv))] * 5 + [list(map(list, sat))]

# Madrid SER: lunes a viernes 9-21, sábados 9-15; en agosto, lunes a sábado 9-15.
MAD_SCHED = add_sched({"w": week([(9, 21)], [(9, 15)]), "aug": week([(9, 15)], [(9, 15)])})

def parse_bcn(desc):
    """Interpreta la descripción corta catalana del horario. Devuelve None si no se entiende."""
    s = desc.lower().replace("excepte futbol", "").replace("inclòs festius", "")
    s = re.sub(r"excl\. ?res\.?[^,]*", "", s)    # la exclusividad de residentes la marca el tipo de tramo
    days = {"dl a dv": (1, 5), "dl a ds": (1, 6), "dl a dg": (0, 6)}
    m = re.match(r"\s*de (dl a d[vsg])\s+(.*)", s)
    if not m: return None
    rng, rest = days[m.group(1)], m.group(2)
    sat_part = None
    sm = re.search(r"\bds\s+([\d\-i de]+)$", rest.strip())
    if sm and m.group(1) == "dl a dv":
        sat_part = sm.group(1); rest = rest[:sm.start()]
    def hours(t):
        hs = [(int(a), int(b)) for a, b in re.findall(r"(\d{1,2})\s*-\s*(\d{1,2})", t)]
        return hs or None
    main = hours(rest)
    if not main: return None
    w = [[] for _ in range(7)]
    if rng == (0, 6): idx = range(7)
    else: idx = range(rng[0], rng[1] + 1)
    for i in idx: w[i] = [list(h) for h in main]
    if sat_part:
        sh = hours(sat_part)
        if not sh: return None
        w[6] = [list(h) for h in sh]
    return {"w": w}

# Zaragoza: L-V 9-14 y 17-20; agosto 8-15; sábados, domingos y festivos sin regulación.
ZGZ_SCHED = add_sched({"w": week([(9, 14), (17, 20)]), "aug": week([(8, 15)])})

def main(mad_csv, bcn_trams, bcn_hor, zgz_geojson, out):
    rows = []
    # ---- Madrid ----
    MAD_TYPES = {"Azul": "mA", "Verde": "mV", "Naranja": "mN", "255000000 Rojo": "mR", "081209246 Alta Rotación": "mH", "Alta Rotación": "mH"}
    skipped = {}
    with open(mad_csv, encoding="latin-1", newline="") as fh:
        for r in csv.DictReader(fh, delimiter=";"):
            if r["Tipo de Reserva"] != "Servicio de Estacionamiento Regulado":
                continue
            t = MAD_TYPES.get(r["Color"].strip())
            if not t:  # p. ej. "Gris": no documentado en la estructura de datos oficial
                skipped[r["Color"]] = skipped.get(r["Color"], 0) + 1
                continue
            n = int(r["Número de Plazas"] or 0)
            if n <= 0: continue
            la, lo = utm_to_ll(float(r["Gis_X"].replace(",", ".")), float(r["Gis_Y"].replace(",", ".")))
            rows.append([round(la, 6), round(lo, 6), t, n, MAD_SCHED])
    print("Madrid descartados por color sin documentar:", skipped)

    # ---- Barcelona ----
    hor = {h["ID_HORARI"]: h["DESC_CURTA"] for h in json.load(open(bcn_hor))["result"]["records"]}
    BCN_TYPES = {"AZL": "bA", "VM": "bM", "VR": "bR", "DUM": "bD"}
    unparsed = {}
    for r in json.load(open(bcn_trams)):
        t = BCN_TYPES.get(r["TIPUS_TRAM"])
        if not t: continue
        n = int(r["PLACES"] or 0)
        if n <= 0: continue
        desc = hor.get(r["ID_HORARIO"], "")
        dl = desc.lower()
        if t == "bR" and ("0 a 24" in dl or "0-24" in dl or "fora h" in dl):
            s = {"w": [[[0, 24]]] * 7}   # exclusiva de residentes todo el día
        else:
            s = parse_bcn(desc) if desc else None
        if s is None:
            unparsed[desc] = unparsed.get(desc, 0) + 1
            s = {"w": week([(9, 20)])}   # horario más común si no se entiende
        try:
            a = [float(r["LATITUD_I"]), float(r["LONGITUD_I"])]; b = [float(r["LATITUD_F"]), float(r["LONGITUD_F"])]
        except (TypeError, ValueError):
            continue
        rows.append([round(a[0], 6), round(a[1], 6), t, n, add_sched(s), round(b[0], 6), round(b[1], 6)])
    print("Barcelona horarios no interpretados (usan L-V 9-20):", sum(unparsed.values()), "tramos")
    for k, v in sorted(unparsed.items(), key=lambda kv: -kv[1])[:10]: print("   ", v, k)

    # ---- Zaragoza ----
    ZGZ_TYPES = {"ESRO": "zA", "ESRE": "zN", "LIBRE": "zL"}
    nz = 0
    for f in json.load(open(zgz_geojson))["features"]:
        pr = f["properties"]; t = ZGZ_TYPES.get(pr.get("tipo_actual"))
        n = pr.get("plazas") or 0
        if not t or n <= 0 or not f.get("geometry"): continue
        g = f["geometry"]; line = g["coordinates"][0] if g["type"] == "MultiLineString" else g["coordinates"]
        (lo1, la1), (lo2, la2) = line[0][:2], line[-1][:2]
        rows.append([round(la1, 6), round(lo1, 6), t, n, -1 if t == "zL" else ZGZ_SCHED, round(la2, 6), round(lo2, 6)]); nz += 1
    print("Zaragoza:", nz, "tramos")

    # ---- Salida ----
    os.makedirs(out, exist_ok=True)
    for f in glob.glob(os.path.join(out, "*.json")): os.remove(f)
    tiles = {}
    for r in rows:
        k = f"{math.floor(r[0] / TILE) * TILE:.2f}_{math.floor(r[1] / TILE) * TILE:.2f}"
        tiles.setdefault(k, []).append(r)
    for k, v in tiles.items():
        with open(os.path.join(out, k + ".json"), "w") as fh: json.dump(v, fh, separators=(",", ":"))
    with open(os.path.join(out, "meta.json"), "w") as fh: json.dump({"sched": sched}, fh, separators=(",", ":"))
    print(len(rows), "tramos en", len(tiles), "zonas,", len(sched), "horarios")

if __name__ == "__main__":
    if len(sys.argv) != 6: sys.exit(__doc__)
    main(*sys.argv[1:])
