#!/usr/bin/env python3
"""Genera data/aprox/*.json: densidades suavizadas por celda (H3 res 8, ~0,74 km²) para la
estimación aproximada de dificultad de aparcar en toda España.

Fuentes (licencias abiertas, con atribución):
  - Población: Kontur Population (CC BY 4.0), kontur_population_ES_20231101.gpkg
  - Lugares: Overture Maps Foundation, tema places, release 2026-12-16.0 (CDLA Permissive 2.0)

Entrada: cells.json con filas [lat, lng, población, lugares, ocio/restauración, grandes atractores, h3]
Salida:  data/aprox/<lat>_<lng>.json en cuadrículas de 0,2° con filas [lat, lng, pop, poi, ocio, grandes]
         (densidades por km², suavizadas con un núcleo gaussiano de 450 m) y data/aprox/meta.json.
Uso: python3 scripts/estimacion-aproximada.py cells.json data/aprox
"""
import json, math, os, sys, collections
import h3

cells = {r[6]: r for r in json.load(open(sys.argv[1]))}
out = sys.argv[2]; os.makedirs(out, exist_ok=True)
A = h3.average_hexagon_area(8, "km^2")
TILE = 0.2
tiles = collections.defaultdict(list)
for k, r in cells.items():
    la, lo = r[0], r[1]; acc = [0.0] * 4; w = 0.0
    for kk in h3.grid_disk(k, 2):
        q = cells.get(kk)
        la2, lo2 = (q[0], q[1]) if q else h3.cell_to_latlng(kk)
        d = math.hypot((la2 - la) * 111320, (lo2 - lo) * 111320 * math.cos(math.radians(la)))
        g = math.exp(-(d / 450) ** 2); w += g
        if q:
            for j in range(4): acc[j] += g * q[2 + j]
    v = [round(x / w / A) for x in acc[:3]] + [round(acc[3] / w / A, 1)]
    if not any(v): continue
    key = f"{math.floor(la / TILE) * TILE:.1f}_{math.floor(lo / TILE) * TILE:.1f}"
    tiles[key].append([round(la, 4), round(lo, 4), *v])
for key, rows in tiles.items():
    json.dump(rows, open(f"{out}/{key}.json", "w"), separators=(",", ":"))
json.dump({"tile": TILE, "src": "Kontur Population 2023-11-01 (CC BY 4.0); Overture Maps places 2026-12-16.0 (CDLA Permissive 2.0)"},
          open(f"{out}/meta.json", "w"), ensure_ascii=False)
print(len(tiles), "cuadrículas", sum(map(len, tiles.values())), "celdas")
