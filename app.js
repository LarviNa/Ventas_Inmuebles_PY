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

  // User location state
  let userCoords = null;
  let userMarker = null;
  let userHalo = null;
  let userAccuracyCircle = null;

  // Gallery / Lightbox state
  let currentPhotos = [];
  let currentPhotoIndex = 0;
  let currentTitle = '';

  // DOM refs
  const searchInput = document.getElementById('searchInput');
  const typeFilter = document.getElementById('typeFilter');
  const bedsFilter = document.getElementById('bedsFilter');
  const currencyFilter = document.getElementById('currencyFilter');
  const maxPriceFilter = document.getElementById('maxPriceFilter');
  const creditOnlyFilter = document.getElementById('creditOnlyFilter');
  const availableOnlyFilter = document.getElementById('availableOnlyFilter');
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
  const customSearchWaBtn = document.getElementById('customSearchWaBtn');
  const fabWaBtn = document.getElementById('fabWaBtn');

  // Lightbox refs
  const lightbox = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightboxImg');
  const lightboxClose = document.getElementById('lightboxClose');
  const lightboxPrev = document.getElementById('lightboxPrev');
  const lightboxNext = document.getElementById('lightboxNext');
  const lightboxCounter = document.getElementById('lightboxCounter');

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
      // Ignore storage errors
    }
    updateSavedBadge();
  }

  function updateSavedBadge() {
    savedCount.textContent = String(savedIds.length);
  }

  function sanitizePhone(phone) {
    return String(phone || '').replace(/\D/g, '').slice(0, 15);
  }

  function getPrimaryWhatsAppPhone() {
    const found = properties.find((p) => p.phone);
    return found ? found.phone : '595981000001';
  }

  function buildGeneralWaUrl(extraContext = '') {
    const phone = getPrimaryWhatsAppPhone();
    const baseMsg = extraContext
      ? `Hola, estoy buscando una propiedad en Lambaré (${extraContext}). ¿Qué opciones tienen disponibles?`
      : 'Hola, estoy buscando casa en Lambaré y me gustaría recibir opciones disponibles según mi presupuesto.';
    return `https://wa.me/${phone}?text=${encodeURIComponent(baseMsg)}`;
  }

  function updateGeneralWaLinks() {
    const url = buildGeneralWaUrl();
    customSearchWaBtn.href = url;
    fabWaBtn.href = url;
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

  function inferCurrency(item) {
    if (item.currency === 'USD' || item.currency === 'PYG') return item.currency;
    const p = String(item.price || '').toUpperCase();
    return p.includes('USD') || p.includes('U$S') || p.includes('$') ? 'USD' : 'PYG';
  }

  function inferPriceValue(item) {
    const explicit = Number(item.priceValue);
    if (Number.isFinite(explicit) && explicit > 0) return explicit;
    const digits = String(item.price || '').replace(/\D/g, '');
    return digits ? Number(digits) : 0;
  }

  function sanitizeProperty(item) {
    if (!item || typeof item !== 'object') return null;
    const lat = Number(item.lat);
    const lng = Number(item.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return null;
    }
    const photos = Array.isArray(item.photos) ? item.photos.filter(isSafePhotoUrl) : [];
    const status = ['Disponible', 'Reservada', 'Vendida'].includes(item.status) ? item.status : 'Disponible';
    return {
      id: String(item.id ?? ''),
      title: String(item.title || 'Propiedad').slice(0, 140),
      kind: ['Venta', 'Alquiler'].includes(item.kind) ? item.kind : 'Venta',
      type: String(item.type || 'Casa').slice(0, 60),
      currency: inferCurrency(item),
      priceValue: inferPriceValue(item),
      price: String(item.price || 'Consultar').slice(0, 60),
      shortPrice: String(item.shortPrice || item.price || 'Consultar').slice(0, 24),
      zone: String(item.zone || 'Lambaré').slice(0, 100),
      beds: Math.max(0, Number(item.beds) || 0),
      baths: Math.max(0, Number(item.baths) || 0),
      area: Math.max(0, Number(item.area) || 0),
      land: Math.max(0, Number(item.land) || 0),
      lat,
      lng,
      agent: String(item.agent || 'HABITA Lambaré').slice(0, 80),
      phone: sanitizePhone(item.phone),
      status,
      credit: Boolean(item.credit),
      financing: Boolean(item.financing),
      brandNew: Boolean(item.brandNew),
      desc: String(item.desc || '').slice(0, 800),
      photos,
    };
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function setUrlPropertyParam(id) {
    try {
      const url = new URL(window.location.href);
      if (id) {
        url.searchParams.set('casa', id);
      } else {
        url.searchParams.delete('casa');
      }
      history.replaceState(null, '', url.toString());
    } catch {
      // Ignore history API errors
    }
  }

  function getShareUrl(id) {
    const url = new URL(window.location.href);
    url.searchParams.set('casa', id);
    return url.toString();
  }

  async function loadCatalog() {
    try {
      const response = await fetch('./data/casas.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const raw = await response.json();
      if (!Array.isArray(raw)) throw new Error('Formato inválido');
      properties = raw.map(sanitizeProperty).filter(Boolean);
    } catch {
      properties = [];
      resultsCount.textContent = 'No se pudo cargar el catálogo';
      propertyList.replaceChildren(
        el('div', 'empty', 'No pudimos cargar las propiedades. Revisá tu conexión e intentá nuevamente.')
      );
      return;
    }

    updateGeneralWaLinks();
    render();
    fitMapToFiltered(false);

    // Deep-link support (?casa=lam-001)
    const params = new URLSearchParams(window.location.search);
    const targetId = params.get('casa');
    if (targetId) {
      const found = properties.find((p) => p.id === targetId);
      if (found) {
        activeMarkerId = found.id;
        if (map) map.setView([found.lat, found.lng], 15, { animate: false });
        openPropertyDetail(found.id);
      }
    }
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
    const selectedCurrency = currencyFilter.value;
    const maxPrice = Number(maxPriceFilter.value) || 0;
    const creditOnly = creditOnlyFilter.checked;
    const availableOnly = availableOnlyFilter.checked;

    return properties.filter((p) => {
      if (activeKind !== 'Todos' && p.kind !== activeKind) return false;
      if (selectedType && p.type !== selectedType) return false;
      if (minBeds > 0 && p.beds < minBeds) return false;
      if (selectedCurrency && p.currency !== selectedCurrency) return false;
      if (maxPrice > 0 && p.priceValue > 0 && p.priceValue > maxPrice) return false;
      if (creditOnly && !p.credit) return false;
      if (availableOnly && p.status !== 'Disponible') return false;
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

  function appendBadges(container, p) {
    container.appendChild(el('span', 'tag', p.kind));
    container.appendChild(el('span', 'tag', p.type));
    if (p.status === 'Reservada') container.appendChild(el('span', 'tag tag--reservada', 'Reservada'));
    if (p.status === 'Vendida') container.appendChild(el('span', 'tag tag--vendida', 'Vendida'));
    if (p.credit) container.appendChild(el('span', 'tag tag--credit', 'Apta crédito'));
    if (p.financing) container.appendChild(el('span', 'tag', 'Financiación propia'));
    if (p.brandNew) container.appendChild(el('span', 'tag', 'A estrenar'));
  }

  function haversineKm(lat1, lng1, lat2, lng2) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function formatDistanceFromUser(p) {
    if (!userCoords) return '';
    const km = haversineKm(userCoords.lat, userCoords.lng, p.lat, p.lng);
    if (km < 1) return `a ${Math.round(km * 1000)} m de vos`;
    return `a ${km.toFixed(1).replace('.', ',')} km de vos`;
  }

  function drawUserLocation(lat, lng, accuracy) {
    if (!map) return;
    if (userMarker) map.removeLayer(userMarker);
    if (userHalo) map.removeLayer(userHalo);
    if (userAccuracyCircle) map.removeLayer(userAccuracyCircle);

    if (Number.isFinite(accuracy) && accuracy > 0) {
      userAccuracyCircle = L.circle([lat, lng], {
        radius: Math.min(accuracy, 400),
        color: '#1a73e8',
        fillColor: '#1a73e8',
        fillOpacity: 0.1,
        weight: 1,
        interactive: false,
      }).addTo(map);
    }

    userHalo = L.circleMarker([lat, lng], {
      radius: 18,
      color: '#1a73e8',
      fillColor: '#1a73e8',
      fillOpacity: 0.22,
      weight: 0,
      interactive: false,
    }).addTo(map);

    userMarker = L.circleMarker([lat, lng], {
      radius: 9,
      color: '#ffffff',
      fillColor: '#1a73e8',
      fillOpacity: 1,
      weight: 3,
    })
      .addTo(map)
      .bindTooltip('Estás acá', { permanent: true, direction: 'top', offset: [0, -10] });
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
    appendBadges(tags, p);
    top.appendChild(tags);

    top.appendChild(el('h3', 'card-title', p.title));
    const zoneLine = el('div', 'muted', p.zone);
    const dist = formatDistanceFromUser(p);
    if (dist) {
      zoneLine.appendChild(document.createTextNode(' · '));
      zoneLine.appendChild(el('span', 'distance-badge', dist));
    }
    top.appendChild(zoneLine);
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
    let modClass = '';
    if (p.status === 'Reservada') modClass = ' price-pin--reservada';
    else if (p.status === 'Vendida') modClass = ' price-pin--vendida';
    else if (p.kind === 'Alquiler') modClass = ' price-pin--alquiler';

    const activeClass = isActive ? ' price-pin--active' : '';
    const label = p.status === 'Reservada' ? `${p.shortPrice} · Res.` : p.shortPrice;

    const wrapper = document.createElement('div');
    wrapper.appendChild(el('div', `price-pin${modClass}${activeClass}`, label));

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
      items.length === 1 ? '1 propiedad encontrada' : `${items.length} propiedades encontradas`;

    if (items.length === 0) {
      const emptyBox = el('div', 'empty');
      emptyBox.appendChild(
        el('div', '', 'No encontramos propiedades con esos filtros en este momento.')
      );
      const filterDesc = [
        searchInput.value.trim(),
        typeFilter.value,
        maxPriceFilter.value ? `hasta ${maxPriceFilter.value} ${currencyFilter.value || ''}` : '',
      ]
        .filter(Boolean)
        .join(', ');
      const waBtn = el('a', 'btn btn-wa', 'Pedir opciones por WhatsApp');
      waBtn.href = buildGeneralWaUrl(filterDesc);
      waBtn.target = '_blank';
      waBtn.rel = 'noopener noreferrer';
      emptyBox.appendChild(waBtn);
      propertyList.replaceChildren(emptyBox);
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
    currentTitle = '';
    setUrlPropertyParam(null);
  }

  // Lightbox fullscreen viewer
  function updateLightbox() {
    if (!currentPhotos.length) return;
    lightboxImg.src = currentPhotos[currentPhotoIndex];
    lightboxImg.alt = `${currentTitle} - Foto ${currentPhotoIndex + 1}`;
    lightboxCounter.textContent = `${currentPhotoIndex + 1} / ${currentPhotos.length}`;
    const multi = currentPhotos.length > 1;
    lightboxPrev.hidden = !multi;
    lightboxNext.hidden = !multi;
  }

  function openLightbox() {
    if (!currentPhotos.length) return;
    updateLightbox();
    lightbox.classList.add('show');
    lightbox.setAttribute('aria-hidden', 'false');
  }

  function closeLightbox() {
    lightbox.classList.remove('show');
    lightbox.setAttribute('aria-hidden', 'true');
  }

  function stepLightbox(delta) {
    if (currentPhotos.length < 2) return;
    currentPhotoIndex = (currentPhotoIndex + delta + currentPhotos.length) % currentPhotos.length;
    updateLightbox();
    const gallery = document.getElementById('activeGallery');
    if (gallery && typeof gallery._showPhoto === 'function') {
      gallery._showPhoto(currentPhotoIndex);
    }
  }

  function attachSwipe(targetEl, onNext, onPrev) {
    let startX = 0;
    targetEl.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 1) startX = e.touches[0].clientX;
      },
      { passive: true }
    );
    targetEl.addEventListener(
      'touchend',
      (e) => {
        if (!e.changedTouches.length) return;
        const dx = e.changedTouches[0].clientX - startX;
        if (Math.abs(dx) > 40) {
          if (dx < 0) onNext();
          else onPrev();
        }
      },
      { passive: true }
    );
  }

  function buildGallery(photos, title) {
    const container = el('div');
    if (!photos.length) {
      container.appendChild(el('div', 'empty', 'Sin fotografías cargadas'));
      return container;
    }

    currentPhotos = photos;
    currentPhotoIndex = 0;
    currentTitle = title;

    const gallery = el('div', 'gallery');
    const hero = document.createElement('img');
    hero.className = 'gallery-hero';
    hero.src = photos[0];
    hero.alt = `${title} - Foto 1`;
    hero.addEventListener('click', openLightbox);
    gallery.appendChild(hero);

    gallery.appendChild(el('span', 'gallery-zoom-hint', 'Tocá para ampliar'));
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
      prevBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        showPhoto(currentPhotoIndex - 1);
      });

      const nextBtn = el('button', 'gallery-nav gallery-next', '›');
      nextBtn.type = 'button';
      nextBtn.setAttribute('aria-label', 'Foto siguiente');
      nextBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        showPhoto(currentPhotoIndex + 1);
      });

      gallery.append(prevBtn, nextBtn);
      attachSwipe(
        gallery,
        () => showPhoto(currentPhotoIndex + 1),
        () => showPhoto(currentPhotoIndex - 1)
      );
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

    setUrlPropertyParam(p.id);
    const wrap = el('div');

    // Header row
    const head = el('div', 'sheet-header');
    const tags = el('div', 'tags');
    appendBadges(tags, p);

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
    const detailZone = el('div', 'muted', `⌖ ${p.zone}`);
    const detailDist = formatDistanceFromUser(p);
    if (detailDist) {
      detailZone.appendChild(document.createTextNode(' · '));
      detailZone.appendChild(el('span', 'distance-badge', detailDist));
    }
    wrap.appendChild(detailZone);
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
    contactBox.appendChild(el('h3', '', 'Contacto directo'));
    contactBox.appendChild(el('div', '', p.agent));
    if (p.phone) {
      contactBox.appendChild(el('div', 'muted', `+${p.phone}`));
    }

    const shareUrl = getShareUrl(p.id);
    const contactActions = el('div', 'actions');
    if (p.phone) {
      const message = `Hola ${p.agent}, me interesa la propiedad "${p.title}" en ${p.zone} (${p.price}). Link: ${shareUrl}`;
      const waLink = el('a', 'btn btn-wa', 'Consultar por WhatsApp');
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

    // Utility & Share actions
    const shareActions = el('div', 'actions');

    const shareWa = el('a', 'btn btn-soft', 'Compartir por WhatsApp');
    const shareText = `Mirá esta propiedad en ${p.zone}: "${p.title}" (${p.price}) ${shareUrl}`;
    shareWa.href = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
    shareWa.target = '_blank';
    shareWa.rel = 'noopener noreferrer';

    const copyBtn = el('button', 'btn btn-soft', 'Copiar enlace');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', () => {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareUrl).then(() => {
          copyBtn.textContent = '✓ Enlace copiado';
          setTimeout(() => {
            copyBtn.textContent = 'Copiar enlace';
          }, 2000);
        });
      }
    });

    const gmapsLink = el('a', 'btn btn-soft', 'Abrir en Google Maps');
    gmapsLink.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.lat},${p.lng}`)}`;
    gmapsLink.target = '_blank';
    gmapsLink.rel = 'noopener noreferrer';

    shareActions.append(shareWa, copyBtn, gmapsLink);
    wrap.appendChild(shareActions);

    // Save & Focus map actions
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

    const mapFocusBtn = el('button', 'btn btn-soft', 'Ubicar en el mapa');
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
      wrap.appendChild(
        el('p', 'muted', 'Todavía no guardaste propiedades. Tocá "Guardar" dentro de cualquier ficha.')
      );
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
    mapHint.textContent = 'Tocá cualquier precio en el mapa para ver fotos, detalles y contactar directo por WhatsApp.';
    render();
  }

  function locateUser({ centerMap = true, silent = false } = {}) {
    if (!navigator.geolocation) {
      if (!silent) mapHint.textContent = 'Tu navegador no permite geolocalización.';
      return;
    }
    if (!silent) mapHint.textContent = 'Obteniendo tu ubicación…';
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        userCoords = { lat: latitude, lng: longitude };
        drawUserLocation(latitude, longitude, accuracy);
        render();
        if (centerMap && map) {
          map.setView([latitude, longitude], 14, { animate: true });
          mapHint.textContent = 'Punto azul: tu ubicación actual. Tocá cualquier precio para ver la casa.';
        } else {
          mapHint.textContent = 'Mostrando tu ubicación (punto azul) junto a las casas disponibles.';
        }
      },
      () => {
        if (!silent) {
          mapHint.textContent = 'No pudimos obtener tu ubicación. Revisá los permisos del navegador.';
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }

  // Event bindings
  searchInput.addEventListener('input', render);
  typeFilter.addEventListener('change', render);
  bedsFilter.addEventListener('change', render);
  currencyFilter.addEventListener('change', render);
  maxPriceFilter.addEventListener('input', render);
  creditOnlyFilter.addEventListener('change', render);
  availableOnlyFilter.addEventListener('change', render);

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
  locateBtn.addEventListener('click', () => locateUser({ centerMap: true, silent: false }));

  savedTopBtn.addEventListener('click', openSavedModal);
  navSavedBtn.addEventListener('click', openSavedModal);
  navExploreBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  navMapBtn.addEventListener('click', () =>
    document.getElementById('mapSection').scrollIntoView({ behavior: 'smooth', block: 'start' })
  );

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  lightboxClose.addEventListener('click', closeLightbox);
  lightboxPrev.addEventListener('click', () => stepLightbox(-1));
  lightboxNext.addEventListener('click', () => stepLightbox(1));
  lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox) closeLightbox();
  });
  attachSwipe(
    lightbox,
    () => stepLightbox(1),
    () => stepLightbox(-1)
  );

  document.addEventListener('keydown', (e) => {
    if (lightbox.classList.contains('show')) {
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowRight') stepLightbox(1);
      if (e.key === 'ArrowLeft') stepLightbox(-1);
      return;
    }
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
  locateUser({ centerMap: false, silent: true });
})();
