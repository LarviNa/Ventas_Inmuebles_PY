# HABITA · Mapa de Inmuebles en Lambaré, Paraguay

Aplicación web estática (PWA) alojada en **Cloudflare Workers** con mapa interactivo (Leaflet + OpenStreetMap), precios visibles directamente sobre el mapa, ubicación en tiempo real, galería de fotos y contacto directo por WhatsApp.

## Funcionalidades principales
- **Precios visibles en el mapa:** etiquetas interactivas (`Gs. 950M`, `USD 120k`, etc.) diferenciadas por color según operación (Venta, Alquiler) y estado (Disponible, Reservada).
- **Ubicación del usuario:** muestra tu posición en el mapa (*"Estás acá"*) y la distancia aproximada a cada propiedad.
- **Galería de fotos:** carrusel con miniaturas, swipe en celular y pantalla completa (lightbox).
- **Contacto directo y enlaces compartibles:** botón de WhatsApp con mensaje prearmado, llamada directa, enlace individual por casa (`?casa=...`) y botón para abrir la zona en Google Maps.
- **Filtros:** texto, operación, tipo de inmueble, dormitorios, moneda (Gs./USD), precio máximo, apta crédito bancario y dibujo de zona en el mapa.
- **Catálogo centralizado:** todas las propiedades se leen desde `data/casas.json`.

## Medidas de seguridad aplicadas
- **Cabeceras HTTP de seguridad (`_headers`):**
  - `Content-Security-Policy` estricta (sin `unsafe-inline` en scripts, `object-src 'none'`, `frame-ancestors 'none'`).
  - `Strict-Transport-Security` (HSTS), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Cross-Origin-Resource-Policy: same-origin`, `Referrer-Policy` y `Permissions-Policy`.
- **Subresource Integrity (SRI):** hashes `sha256` verificados en Leaflet CSS y JS.
- **Protección contra XSS:** renderizado seguro del DOM (sin `onclick` en línea), validación de coordenadas, sanitización de teléfonos y lista blanca de rutas de imágenes.
- **Panel administrador protegido:** `/admin.html` permanece bloqueado hasta verificar un Fine-Grained Token de GitHub en `sessionStorage`, con bloqueo automático por inactividad (30 min), límite de intentos fallidos y `noindex, nofollow`.

## Cómo administrar casas (Panel Administrador web)
1. Entrá a `/admin.html` en tu sitio publicado.
2. Creá un **Fine-grained Personal Access Token** en GitHub con permiso `Contents: Read and write` **solo** sobre este repositorio (`LarviNa/Ventas_Inmuebles_PY`).
3. Pegá el token en el panel para desbloquearlo (el token nunca se guarda en el código del sitio).
4. Desde el panel podés marcar la ubicación exacta en Lambaré, cargar/editar/borrar casas, subir fotos reales (se comprimen automáticamente) y tocar **Publicar en la web**: GitHub guarda los cambios y Cloudflare actualiza tu sitio en ~30 segundos.
