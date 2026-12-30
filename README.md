# HABITA · Mapa de Inmuebles en Paraguay (Demo)

Aplicación web estática (PWA) desplegable gratis en **Cloudflare Pages** o **GitHub Pages** con mapa interactivo (Leaflet + OpenStreetMap), precios visibles directamente sobre el mapa, galería de fotos y contacto directo por WhatsApp.

## Qué incluye esta versión demo
- **Precios visibles en el mapa:** etiquetas interactivas (`Gs. 850M`, `Gs. 3,8M/mes`, etc.) diferenciadas por color según operación (Venta, Alquiler, Temporal).
- **Galería de fotos:** carrusel con miniaturas, flechas y soporte de teclado al abrir cada propiedad.
- **Contacto directo:** botón de WhatsApp con mensaje prearmado y botón de llamada.
- **Filtros:** texto, operación, tipo de inmueble, dormitorios y selección de zona dibujando en el mapa.
- **Catálogo centralizado:** todas las propiedades se leen desde `data/casas.json`.

## Medidas de seguridad aplicadas
- **Cabeceras HTTP de seguridad en Cloudflare Pages (`_headers`):**
  - `Content-Security-Policy` estricta (`script-src 'self' https://unpkg.com`, sin `unsafe-inline` en scripts, `object-src 'none'`, `frame-ancestors 'none'`).
  - `Strict-Transport-Security` (HSTS), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` y `Permissions-Policy`.
- **Subresource Integrity (SRI):** hashes `sha256` verificados en Leaflet CSS y JS.
- **Protección contra XSS:** renderizado seguro del DOM (sin `innerHTML` con datos dinámicos ni `onclick` en línea), validación de coordenadas, sanitización de teléfonos y validación de rutas de imágenes.
- **Sin panel público destructivo:** esta demo no expone botones de edición/eliminación a visitantes anónimos.

## Cómo administrar casas (Panel Administrador web)
1. Entrá a `/admin.html` en tu sitio publicado (ej. `https://ventas-inmuebles-py.twitchlarvi.workers.dev/admin.html`).
2. Creá un **Fine-grained Personal Access Token** en GitHub con permiso `Contents: Read and write` **solo** sobre este repositorio (`LarviNa/Ventas_Inmuebles_PY`).
3. Pegá el token en el panel para conectar (el token nunca se guarda en el código del sitio).
4. Desde el panel podés marcar la ubicación exacta en Lambaré, cargar/editar/borrar casas, subir fotos reales (se comprimen automáticamente) y tocar **Publicar en la web**: GitHub guarda los cambios y Cloudflare actualiza tu sitio en ~30 segundos.

## Prueba local
```bash
python -m http.server 8000
```
Luego abrí `http://localhost:8000`.
