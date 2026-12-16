#!/usr/bin/env python3
"""Genera data/parkings/<lat>_<lng>.json a partir de una descarga de Overpass (OpenStreetMap).

Uso:
  1. Descargar (tarda varios minutos; si un servidor está saturado, usar otro):
     curl -X POST https://overpass-api.de/api/interpreter --data-urlencode "data=$(cat scripts/osm-parkings.overpassql)" -o es.json
  2. python3 scripts/osm-parkings.py es.json data/parkings

Cada fila: [lat, lng, nombre, tipo(u=subterráneo, m=en altura, s=superficie), plazas|0, pago(1/0/null)].
Datos © colaboradores de OpenStreetMap, licencia ODbL.
"""
import json, math, os, sys

TILE = 0.25

def main(src, out):
    data = json.load(open(src, encoding="utf-8"))
    tiles = {}
    seen = set()
    for e in data.get("elements", []):
        t = e.get("tags", {})
        lat = e.get("lat", (e.get("center") or {}).get("lat"))
        lng = e.get("lon", (e.get("center") or {}).get("lon"))
        if lat is None or lng is None:
            continue
        key = (round(lat, 4), round(lng, 4))
        if key in seen:
            continue
        seen.add(key)
        kind = {"underground": "u", "multi-storey": "m"}.get(t.get("parking"), "s")
        try:
            cap = int(t.get("capacity", "0").split(";")[0])
        except ValueError:
            cap = 0
        fee = {"yes": 1, "no": 0}.get(t.get("fee"))
        name = (t.get("name") or "").strip()[:80]
        k = f"{math.floor(lat / TILE) * TILE:.2f}_{math.floor(lng / TILE) * TILE:.2f}"
        tiles.setdefault(k, []).append([round(lat, 5), round(lng, 5), name, kind, cap, fee])
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        if f.endswith(".json"):
            os.remove(os.path.join(out, f))
    for k, rows in tiles.items():
        with open(os.path.join(out, k + ".json"), "w", encoding="utf-8") as fh:
            json.dump(rows, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"{sum(len(r) for r in tiles.values())} parkings en {len(tiles)} zonas")

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
