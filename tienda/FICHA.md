# Ficha de Google Play · Aparca

Material listo para copiar en Play Console. Revisado con el comportamiento real de la app (diciembre 2026).

## Detalles de la aplicación

**Nombre (máx. 30):** `Aparca: encuentra aparcamiento` (30)

**Descripción breve (máx. 80):** `Avisos de sitio libre, zonas reguladas, parkings y dónde dejaste el coche.` (74)

**Descripción completa:**

```
Aparca te ayuda a encontrar sitio para aparcar cuando llegas a tu destino.

AVISOS DE SITIO LIBRE
Cuando te vas, pulsa «Dejo mi sitio» y los conductores que buscan aparcamiento cerca recibirán el aviso durante 10 minutos. Si llegas a un sitio avisado, marca «Lo cogí» u «Ocupado» para que nadie vaya en balde. Activa las notificaciones y te avisaremos aunque tengas la app cerrada.

ZONAS REGULADAS Y DIFICULTAD PARA APARCAR
En València, Madrid, Barcelona y Zaragoza verás las plazas de calle por tipo (zona azul, verde, naranja, libre…) con su horario, y una estimación de lo difícil que es aparcar a esa hora. Datos abiertos de los ayuntamientos.

PARKINGS CERCANOS
Parkings públicos de toda España, y en València las plazas libres en tiempo real que publica el Ayuntamiento.

ENCUENTRA TU COCHE
Pulsa «He aparcado aquí» y la app te llevará de vuelta a tu coche. En un parking, apunta planta, plaza y color de la zona para no tener que recordarlos.

NAVEGACIÓN
Abre la ruta con Google Maps, Apple Maps o Waze con un toque.

SIN CUENTAS NI PUBLICIDAD
No necesitas registrarte. Los avisos son anónimos y se borran solos. Tu coche se guarda solo en tu móvil.

La dificultad es una estimación orientativa, no una plaza garantizada. Respeta siempre la señalización.
```

**Categoría:** Mapas y navegación
**Etiquetas sugeridas:** aparcamiento, parking, zona azul, navegación
**Email de contacto:** el tuyo (Play lo muestra públicamente)
**Sitio web:** la dirección de la app (cambiará al dominio propio)
**Política de privacidad:** `https://<dominio>/privacidad.html` (hoy: https://zentriaclean-boop.github.io/Aparca-valencia/privacidad.html)

## Recursos gráficos

| Recurso | Archivo | Estado |
|---|---|---|
| Icono 512×512 (PNG 32 bits) | `tienda/icono-play-512.png` | Listo |
| Imagen destacada 1024×500 | `tienda/imagen-destacada-1024x500.png` | Lista |
| Capturas de teléfono (mín. 2, proporción máx. 2:1) | — | Pendiente: se harán tras cambiar el proveedor de mapas. Las capturas de iPhone no valen (proporción mayor de 2:1). |

## Contenido de la app (Play Console → Política → Contenido de la app)

- **Acceso a la app:** toda la funcionalidad está disponible sin iniciar sesión.
- **Anuncios:** No contiene anuncios.
- **Público objetivo:** 18 años o más (es una app para conductores). Así no aplica la política de Familias.
- **App de noticias / gubernamental / funciones financieras / salud:** No.
- **Clasificación de contenido (cuestionario IARC):**
  - Categoría: «Todas las demás apps» (utilidad).
  - Violencia, sexo, lenguaje, drogas, juegos de azar: No.
  - ¿Los usuarios pueden interactuar o intercambiar contenido? No hay chat ni contenido de usuarios; solo avisos anónimos de sitio libre.
  - **¿Comparte la ubicación física del usuario con otros usuarios? Sí** (el aviso «Dejo mi sitio» publica la posición del sitio, sin identificar a nadie). Mejor declararlo.
  - Compras digitales: No (hasta que exista la versión premium).

## Seguridad de los datos (formulario)

- **¿Recoge o comparte datos de usuario?** Sí.
- **¿Cifrado en tránsito?** Sí (todo va por HTTPS).
- **¿Los usuarios pueden pedir que se eliminen sus datos?** Sí, por email; además se borran automáticamente.

| Tipo de dato (Play) | ¿Recogido? | ¿Compartido? | Obligatorio / opcional | Finalidad | Detalle |
|---|---|---|---|---|---|
| Ubicación precisa | Sí | No | Opcional (solo al pulsar «Dejo mi sitio» o activar avisos) | Funcionalidad de la app | Posición del sitio libre (se borra a las 24 h) y zona de destino para notificaciones (máx. 4 h). |
| Ubicación aproximada | Sí | No | Opcional | Funcionalidad de la app | Misma que arriba (Play pide marcar ambas si se usa la precisa). |
| Identificadores del dispositivo u otros | Sí | No | Opcional (solo con notificaciones) | Funcionalidad de la app | Suscripción de notificaciones del navegador. |
| Actividad en la app → Historial de búsquedas en la app | No se guarda | Sí (OpenStreetMap, para buscar la dirección) | Opcional | Funcionalidad de la app | El texto buscado se envía a Nominatim y no lo almacenamos. |

No se recogen: nombre, email, teléfono, contactos, fotos, datos financieros, salud, mensajes, historial web.

## Prueba cerrada (cuenta personal)

1. Play Console → Pruebas → **Prueba cerrada** → crear pista y lista de probadores.
2. Añadir **al menos 12 cuentas de Gmail** con Android (mejor 14–15 por si alguien se da de baja).
3. Cada probador acepta la invitación desde el enlace y **deja la app instalada 14 días seguidos**. Conviene que la usen de verdad: Google pregunta por el uso y los comentarios al pedir producción.
4. Pasados 14 días: **Panel → Solicitar acceso a producción**.
