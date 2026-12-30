(() => {
  'use strict';

  const REPO_OWNER = 'LarviNa';
  const REPO_NAME = 'Ventas_Inmuebles_PY';
  const BRANCH = 'main';
  const DATA_PATH = 'data/casas.json';
  const LAMBARE_CENTER = [-25.3455, -57.6120];

  const TOKEN_SESSION_KEY = 'habita_gh_token_session';
  const TOKEN_LOCAL_KEY = 'habita_gh_token_local';
  const MY_AGENT_KEY = 'habita_admin_agent';
  const MY_PHONE_KEY = 'habita_admin_phone';

  let token = sessionStorage.getItem(TOKEN_SESSION_KEY) || localStorage.getItem(TOKEN_LOCAL_KEY) || '';
  let isConnected = false;
  let hasUnsavedChanges = false;
  let properties = [];
  let editingId = null;

  // Each photo entry in form: { path: string|null, previewUrl: string, base64: string|null }
  let formPhotos = [];
  // Pending uploads stored per property ID before publishing
  const pendingUploadsByProp = new Map();

  let map = null;
  let pickMarker = null;
  let existingLayer = null;

  // DOM refs
  const lockScreen = document.getElementById('lockScreen');
  const lockError = document.getElementById('lockError');
  const adminWorkspace = document.getElementById('adminWorkspace');
  const authForm = document.getElementById('authForm');
  const tokenInput = document.getElementById('tokenInput');
  const rememberToken = document.getElementById('rememberToken');
  const connectBtn = document.getElementById('connectBtn');
  const disconnectBtn = document.getElementById('disconnectBtn');
  const publishBtn = document.getElementById('publishBtn');
  const banner = document.getElementById('banner');
  const formHeading = document.getElementById('formHeading');
  const mapNote = document.getElementById('mapNote');
  const propForm = document.getElementById('propForm');
  const photoInput = document.getElementById('photoInput');
  const photoPreviewGrid = document.getElementById('photoPreviewGrid');
  const savePropBtn = document.getElementById('savePropBtn');
  const cancelEditBtn = document.getElementById('cancelEditBtn');
  const newPropBtn = document.getElementById('newPropBtn');
  const applyContactAllBtn = document.getElementById('applyContactAllBtn');
  const downloadJsonBtn = document.getElementById('downloadJsonBtn');
  const listCount = document.getElementById('listCount');
  const dirtyHint = document.getElementById('dirtyHint');
  const propList = document.getElementById('propList');

  function showBanner(msg, isError = false) {
    banner.textContent = msg;
    banner.className = isError ? 'banner error' : 'banner';
    banner.hidden = false;
  }

  function hideBanner() {
    banner.hidden = true;
  }

  function setDirty(flag) {
    hasUnsavedChanges = flag;
    dirtyHint.textContent = flag
      ? 'Tenés cambios en borrador sin publicar todavía.'
      : 'Catálogo sincronizado (sin cambios pendientes).';
    updatePublishButton();
  }

  function updatePublishButton() {
    publishBtn.disabled = !(isConnected && hasUnsavedChanges);
  }

  function ghHeaders() {
    return {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
  }

  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }

  async function verifyGitHubToken(candidate) {
    const res = await fetch(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}`, {
      headers: {
        Authorization: `Bearer ${candidate}`,
        Accept: 'application/vnd.github+json',
      },
    });
    if (!res.ok) {
      throw new Error('Token inválido o sin acceso al repositorio.');
    }
    const repo = await res.json();
    if (!repo.permissions || !repo.permissions.push) {
      throw new Error('El token no tiene permiso de escritura (Contents: Read and write).');
    }
    return repo;
  }

  async function connectWithToken(candidate, persistLocal) {
    connectBtn.disabled = true;
    connectBtn.textContent = 'Verificando…';
    lockError.hidden = true;
    hideBanner();
    try {
      await verifyGitHubToken(candidate);
      token = candidate;
      isConnected = true;
      sessionStorage.setItem(TOKEN_SESSION_KEY, token);
      if (persistLocal) {
        localStorage.setItem(TOKEN_LOCAL_KEY, token);
      } else {
        localStorage.removeItem(TOKEN_LOCAL_KEY);
      }
      tokenInput.value = '';
      lockScreen.hidden = true;
      adminWorkspace.hidden = false;
      if (!map) {
        initMap();
      } else {
        map.invalidateSize();
      }
      resetForm();
      await loadInitialCatalog();
      updatePublishButton();
    } catch (err) {
      isConnected = false;
      sessionStorage.removeItem(TOKEN_SESSION_KEY);
      localStorage.removeItem(TOKEN_LOCAL_KEY);
      lockError.textContent = err.message || 'Token inválido. Verificá los permisos e intentá de nuevo.';
      lockError.hidden = false;
      lockScreen.hidden = false;
      adminWorkspace.hidden = true;
    } finally {
      connectBtn.disabled = false;
      connectBtn.textContent = 'Desbloquear panel';
    }
  }

  function disconnect() {
    token = '';
    isConnected = false;
    hasUnsavedChanges = false;
    properties = [];
    pendingUploadsByProp.clear();
    sessionStorage.removeItem(TOKEN_SESSION_KEY);
    localStorage.removeItem(TOKEN_LOCAL_KEY);
    adminWorkspace.hidden = true;
    lockScreen.hidden = false;
    lockError.hidden = true;
    tokenInput.focus();
  }

  function initMap() {
    if (!window.L) return;
    map = L.map('map').setView(LAMBARE_CENTER, 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap',
    }).addTo(map);

    existingLayer = L.layerGroup().addTo(map);
    pickMarker = L.marker(LAMBARE_CENTER).addTo(map);

    map.on('click', (e) => {
      const lat = e.latlng.lat.toFixed(6);
      const lng = e.latlng.lng.toFixed(6);
      propForm.lat.value = lat;
      propForm.lng.value = lng;
      pickMarker.setLatLng([lat, lng]);
      mapNote.textContent = `Ubicación marcada: ${lat}, ${lng}`;
    });
  }

  function renderMapPins() {
    if (!existingLayer) return;
    existingLayer.clearLayers();
    properties.forEach((p) => {
      const dot = L.circleMarker([p.lat, p.lng], {
        radius: 7,
        color: '#173f35',
        fillColor: p.kind === 'Alquiler' ? '#1d5b79' : '#1f8a4c',
        fillOpacity: 0.9,
        weight: 2,
      })
        .bindTooltip(`${p.shortPrice} · ${p.zone}`)
        .on('click', () => startEdit(p));
      dot.addTo(existingLayer);
    });
  }

  function renderPhotoPreviews() {
    photoPreviewGrid.replaceChildren();
    formPhotos.forEach((photo, idx) => {
      const tile = document.createElement('div');
      tile.className = 'photo-tile';

      const img = document.createElement('img');
      img.src = photo.previewUrl;
      img.alt = `Foto ${idx + 1}`;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'photo-remove';
      removeBtn.textContent = '✕';
      removeBtn.title = 'Quitar foto';
      removeBtn.addEventListener('click', () => {
        formPhotos.splice(idx, 1);
        renderPhotoPreviews();
      });

      tile.append(img, removeBtn);
      photoPreviewGrid.appendChild(tile);
    });
  }

  function compressImageFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Archivo de imagen inválido.'));
        img.onload = () => {
          const maxDim = 1200;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
          const base64 = dataUrl.split(',')[1];
          resolve({ path: null, previewUrl: dataUrl, base64 });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function renderList() {
    listCount.textContent = String(properties.length);
    propList.replaceChildren();

    properties.forEach((p) => {
      const item = document.createElement('div');
      item.className = 'prop-item';

      const thumb = document.createElement('img');
      const pending = pendingUploadsByProp.get(p.id);
      const firstPreview =
        (pending && pending[0] && pending[0].previewUrl) ||
        (p.photos && p.photos[0]) ||
        'assets/photos/house_modern_ext.svg';
      thumb.src = firstPreview;
      thumb.alt = p.title;

      const body = document.createElement('div');
      body.className = 'prop-item-body';

      const title = document.createElement('div');
      title.className = 'prop-item-title';
      title.textContent = p.title;

      const meta = document.createElement('div');
      meta.className = 'muted';
      meta.textContent = `${p.kind} · ${p.shortPrice} · ${p.zone}`;

      const contact = document.createElement('div');
      contact.className = 'muted';
      contact.textContent = `${p.agent} · +${p.phone}`;

      const actions = document.createElement('div');
      actions.className = 'prop-item-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-soft btn-sm';
      editBtn.textContent = 'Editar';
      editBtn.addEventListener('click', () => startEdit(p));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-sm';
      delBtn.textContent = 'Eliminar';
      delBtn.addEventListener('click', () => {
        if (!confirm(`¿Eliminar "${p.title}" del catálogo?`)) return;
        properties = properties.filter((x) => x.id !== p.id);
        pendingUploadsByProp.delete(p.id);
        if (editingId === p.id) resetForm();
        setDirty(true);
        renderList();
        renderMapPins();
      });

      actions.append(editBtn, delBtn);
      body.append(title, meta, contact, actions);
      item.append(thumb, body);
      propList.appendChild(item);
    });
  }

  function startEdit(p) {
    editingId = p.id;
    formHeading.textContent = `Editando: ${p.title}`;
    propForm.title.value = p.title;
    propForm.kind.value = p.kind === 'Alquiler' ? 'Alquiler' : 'Venta';
    propForm.type.value = p.type || 'Casa';
    propForm.price.value = p.price;
    propForm.shortPrice.value = p.shortPrice;
    propForm.currency.value = p.currency === 'USD' ? 'USD' : 'PYG';
    propForm.priceValue.value = p.priceValue || '';
    propForm.status.value = ['Disponible', 'Reservada', 'Vendida'].includes(p.status) ? p.status : 'Disponible';
    propForm.credit.checked = Boolean(p.credit);
    propForm.financing.checked = Boolean(p.financing);
    propForm.brandNew.checked = Boolean(p.brandNew);
    propForm.zone.value = p.zone;
    propForm.beds.value = p.beds;
    propForm.baths.value = p.baths;
    propForm.area.value = p.area;
    propForm.land.value = p.land;
    propForm.lat.value = p.lat;
    propForm.lng.value = p.lng;
    propForm.agent.value = p.agent;
    propForm.phone.value = p.phone;
    propForm.desc.value = p.desc || '';

    const pending = pendingUploadsByProp.get(p.id) || [];
    const existing = (p.photos || []).map((path) => ({ path, previewUrl: path, base64: null }));
    formPhotos = [...existing, ...pending];
    renderPhotoPreviews();

    if (pickMarker && map) {
      pickMarker.setLatLng([p.lat, p.lng]);
      map.setView([p.lat, p.lng], 15);
    }
    savePropBtn.textContent = 'Guardar cambios';
    cancelEditBtn.hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function resetForm() {
    editingId = null;
    formHeading.textContent = 'Nueva propiedad en Lambaré';
    const savedAgent = localStorage.getItem(MY_AGENT_KEY) || '';
    const savedPhone = localStorage.getItem(MY_PHONE_KEY) || '';
    propForm.reset();
    propForm.zone.value = 'Lambaré';
    propForm.lat.value = LAMBARE_CENTER[0];
    propForm.lng.value = LAMBARE_CENTER[1];
    propForm.agent.value = savedAgent;
    propForm.phone.value = savedPhone;
    formPhotos = [];
    renderPhotoPreviews();
    if (pickMarker) pickMarker.setLatLng(LAMBARE_CENTER);
    savePropBtn.textContent = 'Guardar en borrador';
    cancelEditBtn.hidden = true;
  }

  async function uploadFileToGitHub(repoPath, base64Content, commitMsg) {
    // Check if file exists to get sha
    let existingSha = undefined;
    const check = await fetch(
      `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contents/${repoPath}?ref=${BRANCH}`,
      { headers: ghHeaders() }
    );
    if (check.ok) {
      const meta = await check.json();
      existingSha = meta.sha;
    }

    const body = {
      message: commitMsg,
      content: base64Content,
      branch: BRANCH,
    };
    if (existingSha) body.sha = existingSha;

    const put = await fetch(
      `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contents/${repoPath}`,
      {
        method: 'PUT',
        headers: ghHeaders(),
        body: JSON.stringify(body),
      }
    );
    if (!put.ok) {
      const errData = await put.json().catch(() => ({}));
      throw new Error(errData.message || `Error al subir ${repoPath} (HTTP ${put.status})`);
    }
  }

  async function publishToGitHub() {
    if (!isConnected) return;
    publishBtn.disabled = true;
    publishBtn.textContent = 'Publicando…';
    hideBanner();

    try {
      // 1. Upload any new compressed photos first
      const stamp = Date.now();
      for (const prop of properties) {
        const pending = pendingUploadsByProp.get(prop.id);
        if (!pending || pending.length === 0) continue;

        const uploadedPaths = [];
        for (let i = 0; i < pending.length; i++) {
          const safeId = prop.id.replace(/[^a-zA-Z0-9_-]/g, '');
          const filePath = `assets/photos/${safeId}_${stamp}_${i + 1}.jpg`;
          showBanner(`Subiendo foto ${i + 1} de ${pending.length} para "${prop.title}"…`);
          await uploadFileToGitHub(filePath, pending[i].base64, `media: foto para ${prop.title}`);
          uploadedPaths.push(filePath);
        }
        prop.photos = [...(prop.photos || []), ...uploadedPaths];
        pendingUploadsByProp.delete(prop.id);
      }

      // 2. Commit updated data/casas.json
      showBanner('Actualizando data/casas.json en GitHub…');
      const jsonText = JSON.stringify(properties, null, 2) + '\n';
      await uploadFileToGitHub(
        DATA_PATH,
        utf8ToBase64(jsonText),
        'feat: actualizar catalogo de casas desde panel admin'
      );

      setDirty(false);
      renderList();
      renderMapPins();
      showBanner('¡Publicado con éxito! Cloudflare actualizará tu sitio público en unos 30 segundos.');
    } catch (err) {
      showBanner(`No se pudo publicar: ${err.message}`, true);
    } finally {
      publishBtn.textContent = 'Publicar en la web';
      updatePublishButton();
    }
  }

  async function loadInitialCatalog() {
    try {
      const res = await fetch('./data/casas.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (Array.isArray(data)) {
        properties = data.map((p) => ({
          ...p,
          kind: p.kind === 'Alquiler' ? 'Alquiler' : 'Venta',
        }));
      }
    } catch {
      showBanner('No se pudo cargar data/casas.json inicial.', true);
    }
    renderList();
    renderMapPins();
  }

  // Event listeners
  authForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const candidate = tokenInput.value.trim();
    if (!candidate) return;
    connectWithToken(candidate, rememberToken.checked);
  });

  disconnectBtn.addEventListener('click', disconnect);
  publishBtn.addEventListener('click', publishToGitHub);
  newPropBtn.addEventListener('click', resetForm);
  cancelEditBtn.addEventListener('click', resetForm);

  photoInput.addEventListener('change', async () => {
    const files = [...photoInput.files];
    if (!files.length) return;
    for (const file of files) {
      try {
        const compressed = await compressImageFile(file);
        formPhotos.push(compressed);
      } catch (err) {
        showBanner(err.message, true);
      }
    }
    photoInput.value = '';
    renderPhotoPreviews();
  });

  propForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(propForm);
    const agent = String(fd.get('agent') || '').trim();
    const phone = String(fd.get('phone') || '').replace(/\D/g, '');
    if (agent) localStorage.setItem(MY_AGENT_KEY, agent);
    if (phone) localStorage.setItem(MY_PHONE_KEY, phone);

    const id = editingId || `lam-${Date.now()}`;
    const existingPaths = formPhotos.filter((f) => f.path).map((f) => f.path);
    const newUploads = formPhotos.filter((f) => !f.path && f.base64);

    if (newUploads.length > 0) {
      pendingUploadsByProp.set(id, newUploads);
    } else {
      pendingUploadsByProp.delete(id);
    }

    const rawPriceText = String(fd.get('price')).trim();
    const inferredCurrency =
      fd.get('currency') === 'USD' || rawPriceText.toUpperCase().includes('USD') ? 'USD' : 'PYG';
    const explicitNum = Number(fd.get('priceValue'));
    const fallbackNum = Number(rawPriceText.replace(/\D/g, '')) || 0;

    const updated = {
      id,
      title: String(fd.get('title')).trim(),
      kind: fd.get('kind') === 'Alquiler' ? 'Alquiler' : 'Venta',
      type: String(fd.get('type')),
      currency: inferredCurrency,
      priceValue: explicitNum > 0 ? explicitNum : fallbackNum,
      price: rawPriceText,
      shortPrice: String(fd.get('shortPrice')).trim(),
      zone: String(fd.get('zone')).trim(),
      beds: Number(fd.get('beds')) || 0,
      baths: Number(fd.get('baths')) || 0,
      area: Number(fd.get('area')) || 0,
      land: Number(fd.get('land')) || 0,
      lat: Number(fd.get('lat')),
      lng: Number(fd.get('lng')),
      agent,
      phone,
      status: ['Disponible', 'Reservada', 'Vendida'].includes(fd.get('status')) ? fd.get('status') : 'Disponible',
      credit: Boolean(fd.get('credit')),
      financing: Boolean(fd.get('financing')),
      brandNew: Boolean(fd.get('brandNew')),
      desc: String(fd.get('desc') || '').trim(),
      photos: existingPaths.length || newUploads.length ? existingPaths : ['assets/photos/house_modern_ext.svg'],
    };

    if (editingId) {
      properties = properties.map((p) => (p.id === editingId ? updated : p));
      showBanner('Propiedad actualizada en borrador. Tocá "Publicar en la web" para subirla.');
    } else {
      properties.unshift(updated);
      showBanner('Propiedad agregada al borrador. Tocá "Publicar en la web" para subirla.');
    }

    setDirty(true);
    renderList();
    renderMapPins();
    resetForm();
  });

  applyContactAllBtn.addEventListener('click', () => {
    const agent = propForm.agent.value.trim();
    const phone = propForm.phone.value.replace(/\D/g, '');
    if (!agent || !phone) {
      showBanner('Completá tu nombre y tu WhatsApp en el formulario antes de aplicar a todas.', true);
      return;
    }
    localStorage.setItem(MY_AGENT_KEY, agent);
    localStorage.setItem(MY_PHONE_KEY, phone);
    properties = properties.map((p) => ({ ...p, agent, phone }));
    setDirty(true);
    renderList();
    showBanner(`Tu contacto (${agent} / +${phone}) se aplicó a las ${properties.length} propiedades. Tocá "Publicar en la web".`);
  });

  downloadJsonBtn.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(properties, null, 2) + '\n'], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'casas.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });

  // Boot: stay locked until token is verified
  if (token) {
    connectWithToken(token, Boolean(localStorage.getItem(TOKEN_LOCAL_KEY)));
  } else {
    tokenInput.focus();
  }
})();
