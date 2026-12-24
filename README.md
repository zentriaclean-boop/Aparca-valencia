# Sitiyo

Web app (instalable en el móvil) para encontrar aparcamiento en España (zonas reguladas y estimación en València, Madrid, Barcelona y Zaragoza).

## Qué hace
- Buscas el destino (o usas tu ubicación) y muestra en 300 m:
  - plazas en calle por tipo de zona ORA (azul, naranja, blanca, verde, amarilla), del Geoportal del Ayuntamiento;
  - una **estimación orientativa** de dificultad según tipo de zona, horario ORA y hora del día;
  - parkings públicos con **plazas libres en tiempo real** (cuando el Ayuntamiento publica el dato);
  - avisos recientes de conductores que han dejado sitio.
- Al llegar a ~250 m del destino, te señala la opción más cercana (aviso, zona útil o parking con sitio).
- Botón **«Dejo mi sitio aquí»**: publica un aviso que dura 10 minutos.

## Fuentes de datos
- Parkings: `geoportal.valencia.es/.../OPENDATA/Trafico/MapServer/194` (campo `plazaslibr`).
- Zonas ORA: `.../MapServer/205` (campo `color`).
- Búsqueda: Nominatim (OpenStreetMap). Mapa: teselas de OpenStreetMap.

## Limitaciones conocidas
- Solo ~8 de 25 parkings publican ocupación en tiempo real; el resto aparece como «sin dato».
- La estimación de dificultad usa reglas, no datos históricos. Se calibrará con el uso.
- El horario ORA (L-V 9-14 y 17-20, S 9-14) está codificado en `app.js`: verificar con la ordenanza vigente.
- Madrid (SER, datos.madrid.es `218228-0-ser-calles`) y Barcelona (`trams-aparcament-superficie` + `horaris-aparcaments-superficie`, API datastore de opendata-ajuntament.barcelona.cat) se convierten con `scripts/zonas-reguladas.py` a `data/zonas/`. Se actualizan trimestralmente: volver a descargar y ejecutar el script.
- Madrid: el color "Gris" (≈54.000 plazas en Puente de Vallecas, Carabanchel, Latina y Usera) no está en la estructura de datos oficial y se descarta. Horario SER codificado: L-V 9-21, S 9-15; agosto L-S 9-15.
- Zaragoza: WFS `movilidad:MU1_estacionamientos_calle` de idezar-sig.zaragoza.es (todas las plazas en calle, también las libres). Horario de la instrucción técnica de 2024: L-V 9-14 y 17-20, agosto 8-15, sin regulación sábados ni festivos. La ocupación por zona (`www.zaragoza.es/trafico/estacionamientoots/Occupation.json`) no se usa: el fichero está congelado (Last-Modified 20/06/2023, sin cambios al consultarlo en diciembre de 2026) y además no permite CORS.
- En web, la ubicación solo funciona con la app abierta; la detección automática al salir con el coche requiere app nativa.
- Nominatim y las teselas de OSM son para uso ligero; con usuarios reales hay que pasar a un proveedor (MapTiler, Stadia, etc.).

## Avisos compartidos (Supabase)
Sin configurar, los avisos se guardan solo en el propio móvil.
1. Crear proyecto en supabase.com.
2. SQL Editor → pegar `supabase.sql` → Run.
3. Project Settings → API: copiar `Project URL` y `anon public key` en `config.js`.

## Probar en local
```
python3 -m http.server 8000
```
y abrir http://localhost:8000 (la ubicación en el móvil exige HTTPS: usar GitHub Pages). Publicada en https://sitiyo.es (archivo CNAME).

## Estimación aproximada (toda España)

Donde no hay datos municipales de plazas, la app estima la presión de aparcamiento por km² con la población
(Kontur Population, CC BY 4.0) y los lugares que atraen visitas (Overture Maps, places, CDLA Permissive 2.0),
según la hora y el día. Se muestra como nivel (fácil / media / difícil) marcado «aproximada», nunca como
porcentaje, porque no está calibrada con ocupación real. Datos en `data/aprox`, generados con
`scripts/estimacion-aproximada.py`.

## Licencia

Todos los derechos reservados. Ver [LICENSE](LICENSE).
