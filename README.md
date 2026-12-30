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

## Cómo agregar o editar propiedades (con el cargador local)
1. En esta carpeta, ejecutá `python -m http.server 8000`.
2. Abrí `http://localhost:8000/tools/cargador.html` en tu navegador *(esta carpeta `tools/` está excluida de Cloudflare en `.assetsignore`, así que el público nunca la ve)*.
3. Tocá el punto en el mapa de Lambaré, cargá los datos y tu WhatsApp (podés usar **Aplicar mi WhatsApp a todas**).
4. Tocá **Descargar casas.json**, reemplazá `data/casas.json` (y copiá las fotos reales en `assets/photos/`).
5. Hacé `git add .`, `git commit -m "actualiza casas"` y `git push` a `main`: Cloudflare actualiza el sitio automáticamente.

## Prueba local
```bash
python -m http.server 8000
```
Luego abrí `http://localhost:8000`.
