(() => {
  'use strict';

  const DEFAULT_CENTER = [-25.3455, -57.6120];
  const DEFAULT_ZOOM = 13;
  const SAVED_KEY = 'habita_saved_v3';

  let properties = [];
  let savedIds = loadSavedIds();
  let activeKind = 'Todos';
  let map = null;
  let markersById = new Map();
  let activeMarkerId = null;

  let areaMode = false;
  let areaPoints = [];
  let areaPolygon = null;
  let areaFilter = null;

  // Modal gallery state
  let currentPhotos = [];
  let currentPhotoIndex = 0;

  // DOM refs
  const searchInput = document.getElementById('searchInput');
  const typeFilter = document.getElementById('typeFilter');
  const bedsFilter = document.getElementById('bedsFilter');
  const kindTabs = document.getElementById('kindTabs');
  const mapEl = document.getElementById('map');
  const mapHint = document.getElementById('mapHint');
  const startAreaBtn = document.getElementById('startAreaBtn');
  const finishAreaBtn = document.getElementById('finishAreaBtn');
  const clearAreaBtn = document.getElementById('clearAreaBtn');
  const resetViewBtn = document.getElementById('resetViewBtn');
  const locateBtn = document.getElementById('locateBtn');
  const resultsCount = document.getElementById('resultsCount');
  const propertyList = document.getElementById('propertyList');
  const modal = document.getElementById('modal');
  const sheet = document.getElementById('sheet');
  const savedCount = document.getElementById('savedCount');
  const savedTopBtn = document.getElementById('savedTopBtn');
  const navExploreBtn = document.getElementById('navExploreBtn');
  const navMapBtn = document.getElementById('navMapBtn');
  const navSavedBtn = document.getElementById('navSavedBtn');

  function loadSavedIds() {
    try {
      const raw = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter((id) => typeof id === 'string' || typeof id === 'number') : [];
    } catch {
      return [];
    }
  }

  function persistSavedIds() {
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(savedIds));
    } catch {
      // Ignore storage quota / private browsing errors
    }
    updateSavedBadge();
  }

  function updateSavedBadge() {
    savedCount.textContent = String(savedIds.length);
  }

  function sanitizePhone(phone) {
    return String(phone || '').replace(/\D/g, '').slice(0, 15);
  }

  function isSafePhotoUrl(url) {
    if (typeof url !== 'string') return false;
    const trimmed = url.trim();
    if (trimmed.startsWith('assets/') || trimmed.startsWith('./assets/')) {
      return !trimmed.includes('..');
    }
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  function sanitizeProperty(item) {
    if (!item || typeof item !== 'object') return null;
    const lat = Number(item.lat);
    const lng = Number(item.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return null;
    }
    const photos = Array.isArray(item.photos) ? item.photos.filter(isSafePhotoUrl) : [];
    return {
      id: String(item.id ?? ''),
      title: String(item.title || 'Propiedad sin título').slice(0, 140),
      kind: ['Venta', 'Alquiler', 'Temporal'].includes(item.kind) ? item.kind : 'Venta',
      type: String(item.type || 'Casa').slice(0, 60),
      price: String(item.price || 'Consultar').slice(0, 60),
      shortPrice: String(item.shortPrice || item.price || 'Consultar').slice(0, 24),
      zone: String(item.zone || 'Paraguay').slice(0, 100),
      beds: Math.max(0, Number(item.beds) || 0),
      baths: Math.max(0, Number(item.baths) || 0),
      area: Math.max(0, Number(item.area) || 0),
      land: Math.max(0, Number(item.land) || 0),
      lat,
      lng,
      agent: String(item.agent || 'Anunciante').slice(0, 80),
      phone: sanitizePhone(item.phone),
      desc: String(item.desc || '').slice(0, 800),
      photos,
      demo: Boolean(item.demo),
    };
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  async function loadCatalog() {
    try {
      const response = await fetch('./data/casas.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const raw = await response.json();
      if (!Array.isArray(raw)) throw new Error('Formato de catálogo inválido');
      properties = raw.map(sanitizeProperty).filter(Boolean);
    } catch {
      properties = [];
      resultsCount.textContent = 'No se pudo cargar el catálogo';
      propertyList.replaceChildren(
        el('div', 'empty', 'No pudimos cargar el archivo de propiedades. Revisá tu conexión e intentá nuevamente.')
      );
      return;
    }
    render();
    fitMapToFiltered(false);
  }

  function initMap() {
    if (!window.L) {
      mapEl.replaceChildren(
        el('div', 'empty', 'No se pudo cargar el mapa. Verificá tu conexión a internet y recargá la página.')
      );
      return;
    }

    map = L.map('map', { scrollWheelZoom: true }).setView(DEFAULT_CENTER, DEFAULT_ZOOM);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap contributors',
    }).addTo(map);

    map.on('click', (e) => {
      if (!areaMode) return;
      areaPoints.push([e.latlng.lat, e.latlng.lng]);
      if (areaPolygon) map.removeLayer(areaPolygon);
      areaPolygon = L.polygon(areaPoints, {
        color: '#173f35',
        fillColor: '#173f35',
        fillOpacity: 0.14,
      }).addTo(map);
      mapHint.textContent =
        'Puntos marcados: ' +
        areaPoints.length +
        '. Marcá al menos 3 puntos y tocá "Terminar zona".';
    });
  }

  function insidePolygon(point, polygon) {
    const x = point[1];
    const y = point[0];
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const xi = polygon[i][1];
      const yi = polygon[i][0];
      const xj = polygon[j][1];
      const yj = polygon[j][0];
      const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function getFilteredProperties() {
    const query = (searchInput.value || '').trim().toLowerCase();
    const selectedType = typeFilter.value;
    const minBeds = Number(bedsFilter.value) || 0;

    return properties.filter((p) => {
      if (activeKind !== 'Todos' && p.kind !== activeKind) return false;
      if (selectedType && p.type !== selectedType) return false;
      if (minBeds > 0 && p.beds < minBeds) return false;
      if (query) {
        const haystack = `${p.title} ${p.zone} ${p.type} ${p.desc}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      if (areaFilter && !insidePolygon([p.lat, p.lng], areaFilter)) return false;
      return true;
    });
  }

  function formatSummarySpecs(p) {
    const parts = [];
    if (p.type !== 'Terreno') {
      if (p.beds > 0) parts.push(`${p.beds} dorm.`);
      if (p.baths > 0) parts.push(`${p.baths} baños`);
      if (p.area > 0) parts.push(`${p.area} m² const.`);
    }
    if (p.land > 0) parts.push(`${p.land} m² terreno`);
    return parts.join(' · ') || 'Consultar detalles';
  }

  function buildPropertyCard(p) {
    const card = el('article', 'property-card');
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `${p.title}, ${p.price}, ${p.zone}`);

    const thumb = el('div', 'card-thumb');
    if (p.photos.length > 0) {
      const img = document.createElement('img');
      img.src = p.photos[0];
      img.alt = p.title;
      img.loading = 'lazy';
      thumb.appendChild(img);
      if (p.photos.length > 1) {
        thumb.appendChild(el('span', 'photo-count', `${p.photos.length} fotos`));
      }
    } else {
      thumb.appendChild(el('div', 'empty', '⌂'));
    }

    const body = el('div', 'card-body');
    const top = el('div');

    const tags = el('div', 'tags');
    tags.appendChild(el('span', 'tag', p.kind));
    tags.appendChild(el('span', 'tag', p.type));
    top.appendChild(tags);

    top.appendChild(el('h3', 'card-title', p.title));
    top.appendChild(el('div', 'muted', p.zone));
    top.appendChild(el('div', 'muted', formatSummarySpecs(p)));

    const price = el('div', 'price', p.price);
    body.append(top, price);
    card.append(thumb, body);

    const open = () => openPropertyDetail(p.id);
    card.addEventListener('click', open);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });

    return card;
  }

  function createPricePinIcon(p, isActive) {
    const kindClass =
      p.kind === 'Alquiler'
        ? ' price-pin--alquiler'
        : p.kind === 'Temporal'
          ? ' price-pin--temporal'
          : '';
    const activeClass = isActive ? ' price-pin--active' : '';

    const wrapper = document.createElement('div');
    const pill = el('div', `price-pin${kindClass}${activeClass}`, p.shortPrice);
    wrapper.appendChild(pill);

    return L.divIcon({
      className: 'price-marker-wrapper',
      html: wrapper.innerHTML,
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });
  }

  function render() {
    const items = getFilteredProperties();
    resultsCount.textContent =
      items.length === 1 ? '1 propiedad disponible' : `${items.length} propiedades disponibles`;

    if (items.length === 0) {
      propertyList.replaceChildren(
        el('div', 'empty', 'No encontramos propiedades con esos filtros. Probá ampliar tu búsqueda.')
      );
    } else {
      const frag = document.createDocumentFragment();
      items.forEach((p) => frag.appendChild(buildPropertyCard(p)));
      propertyList.replaceChildren(frag);
    }

    if (!map) return;
    markersById.forEach((m) => map.removeLayer(m));
    markersById.clear();

    items.forEach((p) => {
      const marker = L.marker([p.lat, p.lng], {
        icon: createPricePinIcon(p, p.id === activeMarkerId),
        keyboard: true,
        title: `${p.title} - ${p.price}`,
      }).addTo(map);

      marker.on('click', () => {
        activeMarkerId = p.id;
        openPropertyDetail(p.id);
      });
      markersById.set(p.id, marker);
    });
  }

  function fitMapToFiltered(animate = true) {
    if (!map) return;
    const items = getFilteredProperties();
    if (items.length === 0) {
      map.setView(DEFAULT_CENTER, DEFAULT_ZOOM, { animate });
      return;
    }
    if (items.length === 1) {
      map.setView([items[0].lat, items[0].lng], 15, { animate });
      return;
    }
    const bounds = L.latLngBounds(items.map((p) => [p.lat, p.lng]));
    map.fitBounds(bounds, { padding: [44, 44], maxZoom: 14, animate });
  }

  function openModal(contentNode) {
    sheet.replaceChildren(contentNode);
    modal.classList.add('show');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    modal.classList.remove('show');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    currentPhotos = [];
    currentPhotoIndex = 0;
  }

  function buildGallery(photos, title) {
    const container = el('div');
    if (!photos.length) {
      container.appendChild(el('div', 'empty', 'Sin fotografías cargadas'));
      return container;
    }

    currentPhotos = photos;
    currentPhotoIndex = 0;

    const gallery = el('div', 'gallery');
    const hero = document.createElement('img');
    hero.className = 'gallery-hero';
    hero.src = photos[0];
    hero.alt = `${title} - Foto 1`;
    gallery.appendChild(hero);

    const counter = el('span', 'gallery-counter', `1 / ${photos.length}`);
    gallery.appendChild(counter);

    let thumbButtons = [];

    function showPhoto(index) {
      currentPhotoIndex = (index + photos.length) % photos.length;
      hero.src = photos[currentPhotoIndex];
      hero.alt = `${title} - Foto ${currentPhotoIndex + 1}`;
      counter.textContent = `${currentPhotoIndex + 1} / ${photos.length}`;
      thumbButtons.forEach((btn, i) => btn.classList.toggle('active', i === currentPhotoIndex));
    }

    if (photos.length > 1) {
      const prevBtn = el('button', 'gallery-nav gallery-prev', '‹');
      prevBtn.type = 'button';
      prevBtn.setAttribute('aria-label', 'Foto anterior');
      prevBtn.addEventListener('click', () => showPhoto(currentPhotoIndex - 1));

      const nextBtn = el('button', 'gallery-nav gallery-next', '›');
      nextBtn.type = 'button';
      nextBtn.setAttribute('aria-label', 'Foto siguiente');
      nextBtn.addEventListener('click', () => showPhoto(currentPhotoIndex + 1));

      gallery.append(prevBtn, nextBtn);
    }

    container.appendChild(gallery);

    if (photos.length > 1) {
      const thumbs = el('div', 'thumbs');
      thumbButtons = photos.map((src, idx) => {
        const btn = el('button', idx === 0 ? 'thumb-btn active' : 'thumb-btn');
        btn.type = 'button';
        btn.setAttribute('aria-label', `Ver foto ${idx + 1}`);
        const img = document.createElement('img');
        img.src = src;
        img.alt = '';
        btn.appendChild(img);
        btn.addEventListener('click', () => showPhoto(idx));
        thumbs.appendChild(btn);
        return btn;
      });
      container.appendChild(thumbs);
    }

    container._showPhoto = showPhoto;
    return container;
  }

  function openPropertyDetail(id) {
    const p = properties.find((item) => item.id === id);
    if (!p) return;

    const wrap = el('div');

    // Header row
    const head = el('div', 'sheet-header');
    const tags = el('div', 'tags');
    tags.appendChild(el('span', 'tag', p.kind));
    tags.appendChild(el('span', 'tag', p.type));
    if (p.demo) tags.appendChild(el('span', 'tag', 'Demo'));

    const closeBtn = el('button', 'btn btn-soft btn-sm', '✕ Cerrar');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', closeModal);
    head.append(tags, closeBtn);
    wrap.appendChild(head);

    // Photo gallery
    const galleryNode = buildGallery(p.photos, p.title);
    galleryNode.id = 'activeGallery';
    wrap.appendChild(galleryNode);

    // Main info
    wrap.appendChild(el('h2', 'detail-title', p.title));
    wrap.appendChild(el('div', 'detail-price', p.price));
    wrap.appendChild(el('div', 'muted', `⌖ ${p.zone}`));
    if (p.desc) {
      wrap.appendChild(el('p', '', p.desc));
    }

    // Specs
    const specs = el('div', 'specs');
    const specItems = [];
    if (p.type !== 'Terreno') {
      specItems.push(['Dormitorios', p.beds > 0 ? String(p.beds) : '—']);
      specItems.push(['Baños', p.baths > 0 ? String(p.baths) : '—']);
      specItems.push(['Sup. construida', p.area > 0 ? `${p.area} m²` : '—']);
    }
    if (p.land > 0) {
      specItems.push(['Sup. terreno', `${p.land} m²`]);
    }
    specItems.forEach(([label, value]) => {
      const box = el('div', 'spec-box');
      box.appendChild(el('div', 'spec-val', value));
      box.appendChild(el('div', 'muted', label));
      specs.appendChild(box);
    });
    if (specItems.length > 0) wrap.appendChild(specs);

    // Contact section
    const contactBox = el('div', 'contact-box');
    contactBox.appendChild(el('h3', '', 'Contacto'));
    contactBox.appendChild(el('div', '', p.agent));
    if (p.phone) {
      contactBox.appendChild(
        el('div', 'muted', `+${p.phone}${p.demo ? ' (número de ejemplo)' : ''}`)
      );
    }

    const contactActions = el('div', 'actions');
    if (p.phone) {
      const message = `Hola ${p.agent}, me interesa la propiedad "${p.title}" en ${p.zone} (${p.price}).`;
      const waLink = el('a', 'btn btn-wa', 'Contactar por WhatsApp');
      waLink.href = `https://wa.me/${p.phone}?text=${encodeURIComponent(message)}`;
      waLink.target = '_blank';
      waLink.rel = 'noopener noreferrer';
      contactActions.appendChild(waLink);

      const telLink = el('a', 'btn btn-soft', 'Llamar');
      telLink.href = `tel:+${p.phone}`;
      contactActions.appendChild(telLink);
    }
    contactBox.appendChild(contactActions);
    wrap.appendChild(contactBox);

    // Secondary actions
    const footerActions = el('div', 'actions');
    const isSaved = savedIds.includes(p.id);
    const saveBtn = el('button', 'btn btn-soft', isSaved ? '♥ Guardada' : '♡ Guardar');
    saveBtn.type = 'button';
    saveBtn.addEventListener('click', () => {
      if (savedIds.includes(p.id)) {
        savedIds = savedIds.filter((item) => item !== p.id);
        saveBtn.textContent = '♡ Guardar';
      } else {
        savedIds.push(p.id);
        saveBtn.textContent = '♥ Guardada';
      }
      persistSavedIds();
    });

    const mapFocusBtn = el('button', 'btn btn-soft', 'Ver en el mapa');
    mapFocusBtn.type = 'button';
    mapFocusBtn.addEventListener('click', () => {
      activeMarkerId = p.id;
      closeModal();
      render();
      if (map) {
        map.setView([p.lat, p.lng], 16, { animate: true });
      }
      document.getElementById('mapSection').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    footerActions.append(saveBtn, mapFocusBtn);
    wrap.appendChild(footerActions);

    openModal(wrap);
  }

  function openSavedModal() {
    const wrap = el('div');
    const head = el('div', 'sheet-header');
    head.appendChild(el('h2', 'detail-title', 'Propiedades guardadas'));
    const closeBtn = el('button', 'btn btn-soft btn-sm', '✕ Cerrar');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', closeModal);
    head.appendChild(closeBtn);
    wrap.appendChild(head);

    const savedProps = properties.filter((p) => savedIds.includes(p.id));
    if (savedProps.length === 0) {
      wrap.appendChild(el('p', 'muted', 'Todavía no guardaste propiedades. Tocá "Guardar" dentro de cualquier ficha.'));
    } else {
      savedProps.forEach((p) => {
        const row = el('div', 'saved-item');
        const info = el('div');
        info.appendChild(el('strong', '', p.title));
        info.appendChild(el('div', 'muted', `${p.zone} · ${p.price}`));

        const openBtn = el('button', 'btn btn-soft btn-sm', 'Ver ficha');
        openBtn.type = 'button';
        openBtn.addEventListener('click', () => openPropertyDetail(p.id));

        row.append(info, openBtn);
        wrap.appendChild(row);
      });
    }

    openModal(wrap);
  }

  // Area drawing filter
  function startAreaDrawing() {
    if (!map) return;
    areaMode = true;
    areaPoints = [];
    if (areaPolygon) {
      map.removeLayer(areaPolygon);
      areaPolygon = null;
    }
    startAreaBtn.textContent = 'Marcando puntos…';
    finishAreaBtn.hidden = false;
    clearAreaBtn.hidden = false;
    mapHint.textContent = 'Tocá al menos 3 puntos en el mapa para delimitar tu zona y luego tocá "Terminar zona".';
  }

  function finishAreaDrawing() {
    if (areaPoints.length < 3) {
      mapHint.textContent = 'Necesitás marcar al menos 3 puntos en el mapa para cerrar la zona.';
      return;
    }
    areaMode = false;
    areaFilter = [...areaPoints];
    startAreaBtn.textContent = '⌖ Redibujar zona';
    finishAreaBtn.hidden = true;
    clearAreaBtn.hidden = false;
    mapHint.textContent = 'Mostrando solo las propiedades dentro de la zona dibujada.';
    render();
  }

  function clearAreaDrawing() {
    areaMode = false;
    areaPoints = [];
    areaFilter = null;
    if (areaPolygon && map) {
      map.removeLayer(areaPolygon);
      areaPolygon = null;
    }
    startAreaBtn.textContent = '⌖ Dibujar zona';
    finishAreaBtn.hidden = true;
    clearAreaBtn.hidden = true;
    mapHint.textContent = 'Tocá un precio en el mapa para ver las fotos y el contacto de la propiedad.';
    render();
  }

  function locateUser() {
    if (!navigator.geolocation) {
      mapHint.textContent = 'Tu navegador no permite geolocalización.';
      return;
    }
    mapHint.textContent = 'Obteniendo tu ubicación…';
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (map) map.setView([pos.coords.latitude, pos.coords.longitude], 14, { animate: true });
        mapHint.textContent = 'Mapa centrado cerca de tu ubicación actual.';
      },
      () => {
        mapHint.textContent = 'No pudimos obtener tu ubicación. Revisá los permisos del navegador.';
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  // Event bindings
  searchInput.addEventListener('input', render);
  typeFilter.addEventListener('change', render);
  bedsFilter.addEventListener('change', render);

  kindTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-kind]');
    if (!btn) return;
    kindTabs.querySelectorAll('button[data-kind]').forEach((b) => {
      const isSelected = b === btn;
      b.classList.toggle('active', isSelected);
      b.setAttribute('aria-selected', String(isSelected));
    });
    activeKind = btn.dataset.kind;
    render();
  });

  startAreaBtn.addEventListener('click', startAreaDrawing);
  finishAreaBtn.addEventListener('click', finishAreaDrawing);
  clearAreaBtn.addEventListener('click', clearAreaDrawing);
  resetViewBtn.addEventListener('click', () => {
    clearAreaDrawing();
    fitMapToFiltered(true);
  });
  locateBtn.addEventListener('click', locateUser);

  savedTopBtn.addEventListener('click', openSavedModal);
  navSavedBtn.addEventListener('click', openSavedModal);
  navExploreBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  navMapBtn.addEventListener('click', () =>
    document.getElementById('mapSection').scrollIntoView({ behavior: 'smooth', block: 'start' })
  );

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  document.addEventListener('keydown', (e) => {
    if (!modal.classList.contains('show')) return;
    if (e.key === 'Escape') {
      closeModal();
      return;
    }
    const gallery = document.getElementById('activeGallery');
    if (gallery && typeof gallery._showPhoto === 'function' && currentPhotos.length > 1) {
      if (e.key === 'ArrowRight') gallery._showPhoto(currentPhotoIndex + 1);
      if (e.key === 'ArrowLeft') gallery._showPhoto(currentPhotoIndex - 1);
    }
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  updateSavedBadge();
  initMap();
  loadCatalog();
})();
