import 'ol/ol.css';
import './style.css';

import Map from 'ol/Map.js';
import View from 'ol/View.js';
import Feature from 'ol/Feature.js';
import TileLayer from 'ol/layer/Tile.js';
import VectorLayer from 'ol/layer/Vector.js';
import LayerGroup from 'ol/layer/Group.js';
import XYZ from 'ol/source/XYZ.js';
import TileWMS from 'ol/source/TileWMS.js';
import VectorSource from 'ol/source/Vector.js';
import GeoJSON from 'ol/format/GeoJSON.js';
import GPX from 'ol/format/GPX.js';
import KML from 'ol/format/KML.js';
import Point from 'ol/geom/Point.js';
import LineString from 'ol/geom/LineString.js';
import { fromLonLat, toLonLat } from 'ol/proj.js';
import { getLength } from 'ol/sphere.js';
import { Style, Stroke, Fill, Icon, Text } from 'ol/style.js';
import { apply } from 'ol-mapbox-style';

const STORAGE_KEY = 'cartasenda.project.v1';
const LEGACY_STORAGE_KEY = 'rutas-senderismo.project.v1';
const MAP_DB = 'cartasenda-local-maps';
const LEGACY_MAP_DB = 'rutas-senderismo-local-maps';
const MAP_MIGRATION_KEY = 'cartasenda.map-migration.v1';
const IGN_ATTRIBUTION = 'Cartografía: © Instituto Geográfico Nacional (IGN) / CNIG';
const IGN_VECTOR_STYLE_URL = 'https://vt-mapabase.idee.es/files/styles/mapaBase_scn_topo_CNIG.json';
const OSM_VECTOR_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const OFFICIAL_TRAILS_STYLE_URL = 'https://vt-fedme.idee.es/files/styles/style.json';
const ROUTER_URL = 'https://brouter.de/brouter';

const $ = (id) => document.getElementById(id);
const mapElement = $('map');
const toastElement = $('toast');

function getPreference(key, legacyKey) {
  try {
    let value = localStorage.getItem(key);
    if (value === null) {
      value = localStorage.getItem(legacyKey);
      if (value !== null) localStorage.setItem(key, value);
    }
    return value;
  } catch {
    return null;
  }
}

function createId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

const baseLayers = {
  mtn: new TileLayer({
    source: new XYZ({
      url: 'https://tms-mapa-raster.ign.es/1.0.0/mapa-raster/{z}/{x}/{-y}.jpeg',
      attributions: IGN_ATTRIBUTION,
      maxZoom: 20
    }),
    visible: true,
    properties: { title: 'Mapa Topográfico Nacional' }
  }),
  pnoa: new TileLayer({
    source: new XYZ({
      url: 'https://tms-pnoa-ma.idee.es/1.0.0/pnoa-ma/{z}/{x}/{-y}.jpeg',
      attributions: 'Ortoimágenes: © PNOA / IGN-CNIG',
      maxZoom: 19
    }),
    visible: false,
    properties: { title: 'PNOA Máxima Actualidad' }
  }),
  ignVector: new LayerGroup({ visible: false, properties: { title: 'IGN · Mapa vectorial topográfico' } }),
  osmVector: new LayerGroup({ visible: false, properties: { title: 'OpenStreetMap · Mapa vectorial' } })
};

const officialTrails = new LayerGroup({ visible: false, properties: { title: 'Senderos homologados GR, PR y SL' } });


const vectorBaseResultsPromise = Promise.allSettled([
  apply(baseLayers.ignVector, IGN_VECTOR_STYLE_URL),
  apply(baseLayers.osmVector, OSM_VECTOR_STYLE_URL),
  apply(officialTrails, OFFICIAL_TRAILS_STYLE_URL)
]);

const routeSource = new VectorSource();
const waypointSource = new VectorSource();
const previewSource = new VectorSource();
const importedMapLayers = new globalThis.Map();

const routeLayer = new VectorLayer({
  source: routeSource,
  zIndex: 30,
  style: (feature) => {
    if (feature.get('visible') === false) return undefined;
    const color = feature.get('color') || '#db5b37';
    return new Style({
      stroke: new Stroke({ color, width: 5, lineCap: 'round', lineJoin: 'round' }),
      text: new Text({ text: feature.get('name') || '', placement: 'line', fill: new Fill({ color: '#202720' }), stroke: new Stroke({ color: '#fff', width: 3 }), font: '600 12px system-ui' })
    });
  }
});

const previewLayer = new VectorLayer({
  source: previewSource,
  zIndex: 35,
  style: new Style({ stroke: new Stroke({ color: '#183b34', width: 4, lineDash: [8, 7] }) })
});

const WAYPOINT_SYMBOLS = [
  { id: 'point', label: 'Punto', markup: '<circle cx="0" cy="0" r="3" fill="#fff" stroke="none"/>' },
  { id: 'fuente', label: 'Fuente', markup: '<path d="M0-8c-2.5 3.2-6 7.1-6 10.1a6 6 0 0 0 12 0C6-.9 2.5-4.8 0-8Z"/>' },
  { id: 'cima', label: 'Cima', markup: '<path d="M-9 6 0-7 9 6H-9Z"/><path d="m-4 0 3 2 3-4"/>' },
  { id: 'refugio', label: 'Refugio', markup: '<path d="m-9 0 9-7 9 7v7h-6V2h-6v5h-6Z"/>' },
  { id: 'mirador', label: 'Mirador', markup: '<path d="M-9 0s3.2-5 9-5 9 5 9 5-3.2 5-9 5-9-5-9-5Z"/><circle cx="0" cy="0" r="2"/>' },
  { id: 'camping', label: 'Camping', markup: '<path d="m-9 7 9-14 9 14H-9Z"/><path d="M0-7V7m0 0 4 0"/>' },
  { id: 'aparcamiento', label: 'Aparcamiento', markup: '<text x="-4.8" y="5.6" fill="#fff" stroke="none" font-family="system-ui,sans-serif" font-size="15" font-weight="700">P</text>' },
  { id: 'cruce', label: 'Cruce', markup: '<path d="M0 8V-7M0-4h8v5H0m0-3h-8v5h8"/>' },
  { id: 'arbol', label: 'Árbol', markup: '<path d="m0-8-6 7h3l-5 6h6v3h4V5h6L3-1h3L0-8Z"/>' }
];
const DEFAULT_WAYPOINT_COLOR = '#e9a23b';
const waypointIconCache = new globalThis.Map();

function waypointSymbol(symbolId) {
  return WAYPOINT_SYMBOLS.find((symbol) => symbol.id === symbolId) || WAYPOINT_SYMBOLS[0];
}

function waypointSymbolId(waypoint) {
  if (WAYPOINT_SYMBOLS.some((symbol) => symbol.id === waypoint?.symbol)) return waypoint.symbol;
  const legacyKind = String(waypoint?.kind || '').toLocaleLowerCase('es');
  return WAYPOINT_SYMBOLS.find((symbol) => symbol.id !== 'point' && legacyKind.includes(symbol.label.toLocaleLowerCase('es')))?.id || 'point';
}

function waypointColor(value) {
  return /^#[0-9a-f]{6}$/i.test(value || '') ? value : DEFAULT_WAYPOINT_COLOR;
}

function waypointSvg(symbolId, color) {
  const icon = waypointSymbol(symbolId);
  const fill = waypointColor(color);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14.5" fill="${fill}" stroke="#fff" stroke-width="2"/><g transform="translate(16 16)" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icon.markup}</g></svg>`;
}

function waypointIcon(symbolId, color) {
  const safeColor = waypointColor(color);
  const key = `${waypointSymbolId({ symbol: symbolId })}:${safeColor}`;
  if (!waypointIconCache.has(key)) {
    const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(waypointSvg(symbolId, safeColor))}`;
    waypointIconCache.set(key, new Icon({ src, anchor: [0.5, 0.5], anchorXUnits: 'fraction', anchorYUnits: 'fraction' }));
  }
  return waypointIconCache.get(key);
}

function fillWaypointSymbolSelect(select, selected = 'point') {
  select.replaceChildren(...WAYPOINT_SYMBOLS.map((symbol) => {
    const option = document.createElement('option');
    option.value = symbol.id;
    option.textContent = symbol.label;
    return option;
  }));
  select.value = waypointSymbol(selected).id;
}

const waypointLayer = new VectorLayer({
  source: waypointSource,
  zIndex: 40,
  style: (feature) => {
    if (feature.get('visible') === false) return undefined;
    return new Style({
      image: waypointIcon(feature.get('symbol'), feature.get('color')),
      text: new Text({ text: feature.get('name') || '', offsetY: -23, fill: new Fill({ color: '#26332d' }), stroke: new Stroke({ color: '#fff', width: 3 }), font: '600 12px system-ui' })
    });
  }
});

const map = new Map({
  target: mapElement,
  layers: [baseLayers.mtn, baseLayers.pnoa, baseLayers.ignVector, baseLayers.osmVector, officialTrails, routeLayer, previewLayer, waypointLayer],
  view: new View({ center: fromLonLat([-3.7, 40.3]), zoom: 7, minZoom: 3, maxZoom: 20 })
});

vectorBaseResultsPromise.then((vectorBaseResults) => {
  
  if (vectorBaseResults[0].status === 'fulfilled') {
    baseLayers.ignVector.set('attributions', 'Cartografía vectorial: © IGN/CNIG y Sistema Cartográfico Nacional');
  } else {
    $('baseMap').querySelector('option[value="ign-vector"]').textContent = 'IGN · Mapa vectorial (no disponible temporalmente)';
  }
  if (vectorBaseResults[1].status === 'fulfilled') {
    baseLayers.osmVector.set('attributions', 'OpenFreeMap © OpenMapTiles · datos © OpenStreetMap contributors');
  } else {
    $('baseMap').querySelector('option[value="osm-vector"]').textContent = 'OpenStreetMap · Mapa vectorial (no disponible temporalmente)';
  }
  if (vectorBaseResults[2].status === 'fulfilled') {
    officialTrails.set('attributions', 'Senderos homologados: © IGN/CNIG y FEDME');
  } else {
    $('officialTrailsToggle').disabled = true;
    $('officialTrailsToggle').parentElement.title = 'El servicio de senderos no está disponible temporalmente.';
  }
  map.render();
});

map.getViewport().addEventListener('contextmenu', (event) => event.preventDefault());

const state = {
  mode: 'manual',
  segments: [],
  waypoints: [],
  manualPoints: [],
  autoPoints: [],
  localMaps: [],
  customServices: []
};

let toastTimer;
let dbPromise;
let toastQueue = Promise.resolve();
let undoStack = [];
let redoStack = [];
let lastHistorySnapshot = null;
let applyingHistory = false;

function showToast(message, kind = 'info') {
  toastQueue = toastQueue.then(() => new Promise((resolve) => {
    clearTimeout(toastTimer);
    toastElement.textContent = message;
    toastElement.className = `toast visible ${kind}`;
    toastTimer = setTimeout(() => {
      toastElement.className = 'toast';
      resolve();
    }, 3200);
  }));
}

function setNotice(message = '', kind = 'info') {
  const el = $('routeNotice');
  el.textContent = message;
  el.className = message ? `notice ${kind}` : 'notice hidden';
}

function safeText(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function distanceMeters(coords) {
  if (!coords || coords.length < 2) return 0;
  const geometry = new LineString(coords.map((coord) => fromLonLat(coord)));
  return getLength(geometry, { projection: 'EPSG:3857' });
}

function formatDistance(meters) {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
}

function segmentElevationStats(segment) {
  const values = Array.isArray(segment.elevation) && segment.elevation.length
    ? segment.elevation.filter(Number.isFinite)
    : (segment.coordinates || []).map((coordinate) => coordinate[2]).filter(Number.isFinite);
  if (values.length < 2) return null;
  let ascent = 0;
  let descent = 0;
  for (let index = 1; index < values.length; index += 1) {
    const difference = values[index] - values[index - 1];
    if (difference > 0) ascent += difference;
    else descent -= difference;
  }
  return { ascent: Math.round(ascent), descent: Math.round(descent) };
}

function ensureHistoryControls(list) {
  if ($('undoProjectChange')) return;
  const controls = document.createElement('div');
  controls.className = 'inline-actions history-controls';
  const undo = document.createElement('button');
  undo.id = 'undoProjectChange';
  undo.type = 'button';
  undo.className = 'button button-outline';
  undo.textContent = 'Deshacer';
  undo.addEventListener('click', undoProjectChange);
  const redo = document.createElement('button');
  redo.id = 'redoProjectChange';
  redo.type = 'button';
  redo.className = 'button button-outline';
  redo.textContent = 'Rehacer';
  redo.addEventListener('click', redoProjectChange);
  controls.append(undo, redo);
  list.before(controls);
}

function coordsToText([lon, lat]) {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}

function projectSnapshot() {
  return JSON.stringify({ segments: state.segments, waypoints: state.waypoints });
}

function updateHistoryButtons() {
  const undo = $('undoProjectChange');
  const redo = $('redoProjectChange');
  if (undo) undo.disabled = undoStack.length === 0;
  if (redo) redo.disabled = redoStack.length === 0;
}

function applyProjectSnapshot(snapshot) {
  const project = JSON.parse(snapshot);
  state.segments = project.segments || [];
  state.waypoints = project.waypoints || [];
  applyingHistory = true;
  saveLocalState();
  applyingHistory = false;
  syncMapFeatures();
  updateHistoryButtons();
}

function undoProjectChange() {
  if (!undoStack.length) return;
  redoStack.push(projectSnapshot());
  applyProjectSnapshot(undoStack.pop());
  showToast('Cambio deshecho.', 'success');
}

function redoProjectChange() {
  if (!redoStack.length) return;
  undoStack.push(projectSnapshot());
  applyProjectSnapshot(redoStack.pop());
  showToast('Cambio rehecho.', 'success');
}

function saveLocalState() {
  const snapshot = projectSnapshot();
  if (!applyingHistory && lastHistorySnapshot !== null && snapshot !== lastHistorySnapshot) {
    undoStack.push(lastHistorySnapshot);
    if (undoStack.length > 50) undoStack.shift();
    redoStack = [];
  }
  lastHistorySnapshot = snapshot;
  const payload = {
    version: 1,
    segments: state.segments,
    waypoints: state.waypoints,
    savedAt: new Date().toISOString()
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (error) {
    showToast('No se pudo guardar en el navegador. Exporta el proyecto como copia de seguridad.', 'error');
  }
  updateHistoryButtons();
}

function loadLocalState() {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      raw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (raw !== null) localStorage.setItem(STORAGE_KEY, raw);
    }
    const saved = JSON.parse(raw || 'null');
    if (saved?.version === 1) {
      state.segments = Array.isArray(saved.segments) ? saved.segments : [];
      state.waypoints = Array.isArray(saved.waypoints) ? saved.waypoints : [];
    }
  } catch {
    showToast('No se pudo leer el proyecto guardado en este navegador.', 'error');
  }
}

function syncMapFeatures() {
  routeSource.clear();
  waypointSource.clear();
  for (const segment of state.segments) {
    if (!Array.isArray(segment.coordinates) || segment.coordinates.length < 2) continue;
    const feature = new Feature({ geometry: new LineString(segment.coordinates.map((coord) => fromLonLat(coord))) });
    feature.setProperties({ id: segment.id, name: segment.name, method: segment.method, color: segment.color || '#db5b37', visible: segment.visible !== false });
    routeSource.addFeature(feature);
  }
  for (const waypoint of state.waypoints) {
    const feature = new Feature({ geometry: new Point(fromLonLat(waypoint.coordinates)) });
    feature.setProperties({
      id: waypoint.id,
      name: waypoint.name,
      kind: waypoint.kind || waypointSymbol(waypointSymbolId(waypoint)).label,
      symbol: waypointSymbolId(waypoint),
      color: waypointColor(waypoint.color),
      visible: waypoint.visible !== false
    });
    waypointSource.addFeature(feature);
  }
  drawPreview();
  renderLists();
  drawElevationProfile();
}

function renderLists() {
  const list = $('segmentsList');
  ensureHistoryControls(list);
  updateHistoryButtons();
  $('segmentCount').textContent = String(state.segments.length);
  $('orderSegments').disabled = state.segments.length < 2;
  $('waypointCount').textContent = String(state.waypoints.length);
  const total = state.segments.reduce((sum, segment) => sum + distanceMeters(segment.coordinates), 0);
  $('totalDistance').textContent = formatDistance(total);

  if (!state.segments.length) {
    list.className = 'item-list empty-state';
    list.textContent = 'Todavía no hay tramos. Dibuja uno o calcula una ruta.';
  } else {
    list.className = 'item-list';
    list.replaceChildren();
    state.segments.forEach((segment, index) => {
      const row = document.createElement('div');
      row.className = 'list-row segment-row';
      const swatch = document.createElement('span');
      swatch.className = 'route-swatch';
      swatch.style.backgroundColor = segment.color || '#db5b37';
      const colorPicker = document.createElement('input');
      colorPicker.className = 'segment-color-picker';
      colorPicker.type = 'color';
      colorPicker.value = segment.color || '#db5b37';
      colorPicker.setAttribute('aria-label', `Cambiar color de ${segment.name || `Tramo ${index + 1}`}`);
      colorPicker.title = 'Cambiar color del tramo';
      colorPicker.addEventListener('input', () => {
        segment.color = colorPicker.value;
        swatch.style.backgroundColor = segment.color;
        const feature = routeSource.getFeatures().find((candidate) => candidate.get('id') === segment.id);
        if (feature) feature.set('color', segment.color);
      });
      colorPicker.addEventListener('change', saveLocalState);
      const text = document.createElement('span');
      text.className = 'list-row-text';
      const name = document.createElement('strong');
      name.textContent = segment.name || `Tramo ${index + 1}`;
      const meta = document.createElement('small');
      const elevation = segmentElevationStats(segment);
      const elevationText = elevation ? ` · +${elevation.ascent} / −${elevation.descent} m` : '';
      meta.textContent = `${segment.method === 'automatic' ? 'Automático · BRouter' : segment.method === 'imported' ? 'Importado' : 'Manual'} · ${formatDistance(distanceMeters(segment.coordinates))}${elevationText}`;
      text.append(name, meta);
      const summary = document.createElement('div');
      summary.className = 'segment-summary';
      summary.append(swatch, text);
      const actions = document.createElement('div');
      actions.className = 'segment-actions';
      const center = document.createElement('button');
      center.className = 'icon-button';
      center.type = 'button';
      center.textContent = '⌖';
      center.setAttribute('aria-label', `Centrar el mapa en ${name.textContent}`);
      center.title = 'Centrar el mapa en este tramo';
      center.addEventListener('click', () => {
        const feature = routeSource.getFeatures().find((candidate) => candidate.get('id') === segment.id);
        const size = map.getSize();
        if (!feature || !size) return;
        map.getView().fit(feature.getGeometry().getExtent(), {
          size,
          padding: [40, 40, 40, 40],
          maxZoom: 16,
          duration: 350
        });
      });
      const visibility = document.createElement('button');
      visibility.className = 'icon-button';
      visibility.type = 'button';
      visibility.textContent = segment.visible === false ? '○' : '◉';
      visibility.setAttribute('aria-label', segment.visible === false ? `Mostrar ${name.textContent}` : `Ocultar ${name.textContent}`);
      visibility.setAttribute('aria-pressed', String(segment.visible !== false));
      visibility.title = segment.visible === false ? 'Mostrar tramo en el mapa' : 'Ocultar tramo en el mapa';
      visibility.addEventListener('click', () => {
        segment.visible = segment.visible === false;
        const feature = routeSource.getFeatures().find((candidate) => candidate.get('id') === segment.id);
        if (feature) { feature.set('visible', segment.visible); routeLayer.changed(); }
        saveLocalState();
        renderLists();
      });

      const rename = document.createElement('button');
      rename.className = 'icon-button';
      rename.type = 'button';
      rename.textContent = '✎';
      rename.setAttribute('aria-label', `Renombrar ${name.textContent}`);
      rename.title = 'Renombrar tramo';
      rename.addEventListener('click', () => {
        const updated = window.prompt('Nombre del tramo', segment.name || `Tramo ${index + 1}`);
        if (updated === null || !updated.trim()) return;
        segment.name = updated.trim();
        const feature = routeSource.getFeatures().find((candidate) => candidate.get('id') === segment.id);
        if (feature) feature.set('name', segment.name);
        saveLocalState();
        renderLists();
      });

      const exportOne = document.createElement('button');
      exportOne.className = 'icon-button';
      exportOne.type = 'button';
      exportOne.textContent = '⇩';
      exportOne.setAttribute('aria-label', `Exportar ${name.textContent} como GPX`);
      exportOne.title = 'Exportar este tramo como GPX';
      exportOne.addEventListener('click', () => exportGpx([segment], [], segment.name || `Tramo ${index + 1}`));

      const up = document.createElement('button');
      up.className = 'icon-button order-button';
      up.type = 'button';
      up.setAttribute('aria-label', `Mover ${name.textContent} arriba`);
      up.textContent = '↑';
      up.disabled = index === 0;
      up.addEventListener('click', () => moveSegment(index, -1));
      const down = document.createElement('button');
      down.className = 'icon-button order-button';
      down.type = 'button';
      down.setAttribute('aria-label', `Mover ${name.textContent} abajo`);
      down.textContent = '↓';
      down.disabled = index === state.segments.length - 1;
      down.addEventListener('click', () => moveSegment(index, 1));
      const remove = document.createElement('button');
      remove.className = 'icon-button';
      remove.type = 'button';
      remove.setAttribute('aria-label', `Eliminar ${name.textContent}`);
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        state.segments.splice(index, 1);
        saveLocalState();
        syncMapFeatures();
      });
      actions.append(center, visibility, rename, colorPicker, up, down, exportOne, remove);
      row.append(summary, actions);
      list.append(row);
    });
  }

  const waypointList = $('waypointsList');
  if (!state.waypoints.length) {
    waypointList.className = 'item-list empty-state';
    waypointList.textContent = 'Aún no has añadido puntos.';
  } else {
    waypointList.className = 'item-list';
    waypointList.replaceChildren();
    state.waypoints.forEach((waypoint, index) => {
      const row = document.createElement('div');
      row.className = 'list-row waypoint-row';
      const symbolId = waypointSymbolId(waypoint);
      const color = waypointColor(waypoint.color);
      const summary = document.createElement('div');
      summary.className = 'waypoint-summary';
      const icon = document.createElement('span');
      icon.className = 'waypoint-icon';
      icon.innerHTML = waypointSvg(symbolId, color);
      const text = document.createElement('span');
      text.className = 'list-row-text';
      const name = document.createElement('strong');
      name.textContent = waypoint.name || `${waypointSymbol(symbolId).label} ${index + 1}`;
      const meta = document.createElement('small');
      meta.textContent = coordsToText(waypoint.coordinates);
      text.append(name, meta);
      summary.append(icon, text);

      const actions = document.createElement('div');
      actions.className = 'waypoint-actions';
      const symbolSelect = document.createElement('select');
      symbolSelect.className = 'waypoint-symbol-select';
      fillWaypointSymbolSelect(symbolSelect, symbolId);
      symbolSelect.setAttribute('aria-label', `Símbolo de ${name.textContent}`);
      symbolSelect.title = 'Cambiar símbolo';
      symbolSelect.addEventListener('change', () => {
        waypoint.symbol = symbolSelect.value;
        waypoint.kind = waypointSymbol(waypoint.symbol).label;
        const feature = waypointSource.getFeatures().find((candidate) => candidate.get('id') === waypoint.id);
        if (feature) feature.setProperties({ symbol: waypoint.symbol, kind: waypoint.kind });
        waypointLayer.changed();
        saveLocalState();
        renderLists();
      });

      const colorPicker = document.createElement('input');
      colorPicker.className = 'waypoint-color-picker';
      colorPicker.type = 'color';
      colorPicker.value = color;
      colorPicker.setAttribute('aria-label', `Color de ${name.textContent}`);
      colorPicker.title = 'Cambiar color del símbolo';
      colorPicker.addEventListener('input', () => {
        waypoint.color = colorPicker.value;
        icon.innerHTML = waypointSvg(symbolId, waypoint.color);
        const feature = waypointSource.getFeatures().find((candidate) => candidate.get('id') === waypoint.id);
        if (feature) feature.set('color', waypoint.color);
        waypointLayer.changed();
      });
      colorPicker.addEventListener('change', saveLocalState);

      const visibility = document.createElement('button');
      visibility.className = 'icon-button';
      visibility.type = 'button';
      visibility.textContent = waypoint.visible === false ? '○' : '◉';
      visibility.setAttribute('aria-label', waypoint.visible === false ? `Mostrar ${name.textContent}` : `Ocultar ${name.textContent}`);
      visibility.setAttribute('aria-pressed', String(waypoint.visible !== false));
      visibility.title = waypoint.visible === false ? 'Mostrar punto en el mapa' : 'Ocultar punto en el mapa';
      visibility.addEventListener('click', () => {
        waypoint.visible = waypoint.visible === false;
        const feature = waypointSource.getFeatures().find((candidate) => candidate.get('id') === waypoint.id);
        if (feature) feature.set('visible', waypoint.visible);
        waypointLayer.changed();
        saveLocalState();
        renderLists();
      });

      const rename = document.createElement('button');
      rename.className = 'icon-button';
      rename.type = 'button';
      rename.textContent = '✎';
      rename.setAttribute('aria-label', `Renombrar ${name.textContent}`);
      rename.title = 'Renombrar punto';
      rename.addEventListener('click', () => {
        const updated = window.prompt('Nombre del punto', waypoint.name || name.textContent);
        if (updated === null || !updated.trim()) return;
        waypoint.name = updated.trim();
        const feature = waypointSource.getFeatures().find((candidate) => candidate.get('id') === waypoint.id);
        if (feature) feature.set('name', waypoint.name);
        saveLocalState();
        renderLists();
      });

      const remove = document.createElement('button');
      remove.className = 'icon-button';
      remove.type = 'button';
      remove.setAttribute('aria-label', `Eliminar ${name.textContent}`);
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        state.waypoints.splice(index, 1);
        saveLocalState();
        syncMapFeatures();
      });
      actions.append(symbolSelect, colorPicker, visibility, rename, remove);
      row.append(summary, actions);
      waypointList.append(row);
    });
  }
}

function drawPreview() {
  previewSource.clear();
  const points = state.mode === 'auto' ? state.autoPoints : state.manualPoints;
  if (points.length > 1) {
    previewSource.addFeature(new Feature(new LineString(points.map((coord) => fromLonLat(coord)))));
  }
  const markerPoints = state.mode === 'auto' ? state.autoPoints : [];
  markerPoints.forEach((coord, index) => {
    const feature = new Feature(new Point(fromLonLat(coord)));
    feature.set('label', index === 0 ? 'Inicio' : index === markerPoints.length - 1 ? 'Destino' : `Paso ${index}`);
    feature.setStyle(new Style({
      image: new CircleStyle({ radius: 8, fill: new Fill({ color: index === 0 ? '#3d8b63' : '#db5b37' }), stroke: new Stroke({ color: '#fff', width: 2 }) }),
      text: new Text({ text: feature.get('label'), offsetY: -18, fill: new Fill({ color: '#172923' }), stroke: new Stroke({ color: '#fff', width: 3 }), font: '600 12px system-ui' })
    }));
    previewSource.addFeature(feature);
  });
}

function setMode(mode) {
  state.mode = mode;
  state.manualPoints = [];
  state.autoPoints = [];
  previewSource.clear();
  for (const [id, value] of [['manualMode', 'manual'], ['autoMode', 'auto'], ['waypointMode', 'waypoint']]) {
    const button = $(id);
    const active = mode === value;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  $('manualControls').classList.toggle('hidden', mode !== 'manual');
  $('autoControls').classList.toggle('hidden', mode !== 'auto');
  $('waypointControls').classList.toggle('hidden', mode !== 'waypoint');
  const cursors = { manual: 'crosshair', auto: 'crosshair', waypoint: 'copy', select: 'grab' };
  mapElement.style.cursor = cursors[mode] || 'grab';
  setNotice('');
}

function addWaypoint(coordinates, suppliedName = '') {
  const input = $('waypointName');
  const symbolId = $('waypointSymbol').value || 'point';
  const symbol = waypointSymbol(symbolId);
  const sameTypeCount = state.waypoints.filter((waypoint) => waypointSymbolId(waypoint) === symbol.id).length + 1;
  const name = suppliedName || input.value.trim() || `${symbol.label} ${sameTypeCount}`;
  state.waypoints.push({
    id: createId(),
    name,
    kind: symbol.label,
    symbol: symbol.id,
    color: DEFAULT_WAYPOINT_COLOR,
    visible: true,
    coordinates
  });
  input.value = '';
  saveLocalState();
  syncMapFeatures();
  showToast(`Añadido: ${name}`);
}

function orderSegmentsByContinuity() {
  if (state.segments.length < 2) return;
  const ordered = [state.segments[0]];
  const remaining = state.segments.slice(1);
  while (remaining.length) {
    const currentEnd = ordered.at(-1).coordinates.at(-1);
    let bestIndex = 0;
    let reverseBest = false;
    let bestDistance = Infinity;
    for (let index = 0; index < remaining.length; index += 1) {
      const segment = remaining[index];
      const startDistance = distanceMeters([currentEnd, segment.coordinates[0]]);
      const endDistance = distanceMeters([currentEnd, segment.coordinates.at(-1)]);
      const reverse = endDistance < startDistance;
      const distance = Math.min(startDistance, endDistance);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
        reverseBest = reverse;
      }
    }
    const [next] = remaining.splice(bestIndex, 1);
    if (reverseBest) {
      next.coordinates.reverse();
      if (Array.isArray(next.elevation)) next.elevation.reverse();
    }
    ordered.push(next);
  }
  state.segments = ordered;
  saveLocalState();
  syncMapFeatures();
  checkSegmentContinuity();
  showToast('Tramos ordenados por proximidad de extremos.', 'success');
}
function moveSegment(index, offset) {
  const target = index + offset;
  if (target < 0 || target >= state.segments.length) return;
  [state.segments[index], state.segments[target]] = [state.segments[target], state.segments[index]];
  saveLocalState();
  syncMapFeatures();
}

function finishManualSegment() {
  if (state.manualPoints.length < 2) {
    showToast('Marca al menos dos puntos para guardar un tramo.', 'error');
    return;
  }
  const number = state.segments.length + 1;
  state.segments.push({
    id: createId(),
    name: `Tramo ${number}`,
    method: 'manual',
    color: '#db5b37',
    coordinates: state.manualPoints
  });
  state.manualPoints = [];
  saveLocalState();
  syncMapFeatures();
  setNotice('Tramo guardado. Puedes dibujar otro tramo para completar o modificar la ruta.', 'success');
}

function addAutoWaypoint(coordinates) {
  state.autoPoints.push(coordinates);
  drawPreview();
  $('routeNotice').textContent = state.autoPoints.length < 2
    ? 'Marca el destino en el mapa.'
    : `${state.autoPoints.length} puntos marcados. Puedes añadir pasos intermedios o calcular.`;
  $('routeNotice').className = 'notice info';
}

async function calculateAutoRoute() {
  if (state.autoPoints.length < 2) {
    showToast('Marca al menos el inicio y el destino.', 'error');
    return;
  }
  const button = $('calculateRoute');
  button.disabled = true;
  button.textContent = 'Calculando…';
  setNotice('Enviando los puntos a BRouter para calcular un recorrido por caminos.', 'info');
  try {
    const lonlats = state.autoPoints.map(([lon, lat]) => `${lon},${lat}`).join('|');
    const params = new URLSearchParams({ lonlats, profile: $('routeProfile').value, alternativeidx: '0', format: 'geojson', trackname: 'Ruta senderismo' });
    const response = await fetch(`${ROUTER_URL}?${params.toString()}`, {
      headers: { Accept: 'application/geo+json, application/json' },
      signal: AbortSignal.timeout(60000)
    });
    if (!response.ok) throw new Error(`BRouter respondió con HTTP ${response.status}`);
    const geojson = await response.json();
    const features = new GeoJSON().readFeatures(geojson, { dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857' });
    const line = features.find((feature) => ['LineString', 'MultiLineString'].includes(feature.getGeometry()?.getType()));
    if (!line) throw new Error('La respuesta no contiene un trazado de ruta reconocible.');
    const geometry = line.getGeometry();
    const projectedCoords = geometry.getType() === 'LineString' ? geometry.getCoordinates() : geometry.getCoordinates().flat();
    const coordinates = projectedCoords.map((coord) => toLonLat(coord));
    const elevations = projectedCoords.map((coord) => coord[2]).filter(Number.isFinite);
    const total = state.segments.length + 1;
    state.segments.push({
      id: createId(),
      name: `Ruta automática ${total}`,
      method: 'automatic',
      router: 'brouter',
      color: '#287f70',
      coordinates,
      ...(elevations.length ? { elevation: elevations } : {})
    });
    state.autoPoints = [];
    saveLocalState();
    syncMapFeatures();
    setNotice('Ruta calculada. BRouter usa datos de caminos de OpenStreetMap; comprueba el trazado y las restricciones sobre el terreno.', 'success');
  } catch (error) {
    const detail = error?.name === 'TimeoutError'
      ? 'La consulta ha tardado demasiado.'
      : error?.message || 'No se pudo conectar con BRouter.';
    setNotice(`${detail} Se conservan los puntos marcados para intentarlo de nuevo o dibujar el tramo manualmente.`, 'error');
    showToast('No se pudo calcular la ruta automática.', 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Calcular ruta';
  }
}

function renderImportedFeatures(features, label) {
  let added = 0;
  for (const feature of features) {
    const geometry = feature.getGeometry();
    if (!geometry) continue;
    if (geometry.getType() === 'LineString' || geometry.getType() === 'MultiLineString') {
      const lines = geometry.getType() === 'LineString' ? [geometry.getCoordinates()] : geometry.getCoordinates();
      for (const line of lines) {
        if (line.length < 2) continue;
        const coordinates = line.map((coord) => toLonLat(coord));
        state.segments.push({ id: createId(), name: feature.get('name') || `${label} · tramo ${added + 1}`, method: 'imported', color: '#7368b5', coordinates });
        added += 1;
      }
    } else if (geometry.getType() === 'Point') {
      const coordinates = toLonLat(geometry.getCoordinates());
      state.waypoints.push({ id: createId(), name: feature.get('name') || `Punto importado ${state.waypoints.length + 1}`, kind: feature.get('type') || 'Importado', coordinates });
    }
  }
  if (added) {
    saveLocalState();
    syncMapFeatures();
    showToast(`Se importaron ${added} tramo(s) de ${label}.`, 'success');
  } else {
    showToast('El archivo no contenía líneas o puntos reconocibles.', 'error');
  }
}

function readerFor(filename) {
  const extension = filename.split('.').pop().toLowerCase();
  if (extension === 'gpx') return new GPX();
  if (extension === 'kml') return new KML({ extractStyles: false });
  if (extension === 'geojson' || extension === 'json') return new GeoJSON();
  throw new Error('Formato no admitido. Usa GPX, KML o GeoJSON.');
}

async function importRouteFile(file) {
  try {
    const text = await file.text();
    const format = readerFor(file.name);
    const features = format.readFeatures(text, { dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857' });
    renderImportedFeatures(features, file.name.replace(/\.[^.]+$/, ''));
  } catch (error) {
    showToast(error.message || 'No se pudo leer el archivo.', 'error');
  }
}

function openMapDatabase(name) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('maps')) request.result.createObjectStore('maps', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readMapRecords(db) {
  if (!db.objectStoreNames.contains('maps')) return Promise.resolve([]);
  return new Promise((resolve, reject) => {
    const request = db.transaction('maps', 'readonly').objectStore('maps').getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

function writeMapRecords(db, records) {
  if (!records.length) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('maps', 'readwrite');
    const store = transaction.objectStore('maps');
    records.forEach((record) => store.put(record));
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error || new Error('No se pudieron migrar los mapas locales.'));
  });
}

function openMapDb() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('Este navegador no dispone de almacenamiento local para mapas.'));
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await openMapDatabase(MAP_DB);
      let legacyDb;
      try {
        legacyDb = await openMapDatabase(LEGACY_MAP_DB);
        let migrationDone = false;
        try { migrationDone = localStorage.getItem(MAP_MIGRATION_KEY) === 'true'; } catch { /* Continue with the IndexedDB migration. */ }
        if (!migrationDone) {
          const records = await readMapRecords(legacyDb);
          await writeMapRecords(db, records);
          try { localStorage.setItem(MAP_MIGRATION_KEY, 'true'); } catch { /* Keep the legacy database as a recoverable copy. */ }
        }
        legacyDb.close();
        return db;
      } catch {
        if (legacyDb) {
          db.close();
          return legacyDb;
        }
        return db;
      }
    })();
  }
  return dbPromise;
}

async function mapDbRequest(mode, operation) {
  const db = await openMapDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('maps', mode);
    const store = transaction.objectStore('maps');
    const request = operation(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function addLocalMap(file, savedRecord = null) {
  const id = savedRecord?.id || createId();
  const record = savedRecord || { id, name: file.name, type: file.name.split('.').pop().toLowerCase(), text: await file.text(), addedAt: new Date().toISOString() };
  const format = record.type === 'kml' ? new KML({ extractStyles: false }) : new GeoJSON();
  const features = format.readFeatures(record.text, { dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857' });
  const source = new VectorSource({ features });
  const layer = new VectorLayer({
    source,
    zIndex: 12,
    opacity: 0.88,
    style: new Style({
      stroke: new Stroke({ color: '#7655a5', width: 2.5 }),
      fill: new Fill({ color: 'rgba(118,85,165,0.12)' }),
      image: new CircleStyle({ radius: 5, fill: new Fill({ color: '#7655a5' }), stroke: new Stroke({ color: '#fff', width: 1.5 }) })
    })
  });
  layer.set('localMapId', id);
  layer.set('title', record.name);
  map.addLayer(layer);
  importedMapLayers.set(id, layer);
  state.localMaps.push({ id, name: record.name, count: features.length });
  if (!savedRecord) await mapDbRequest('readwrite', (store) => store.put(record));
  renderLocalMaps();
  if (features.length) map.getView().fit(source.getExtent(), { padding: [70, 70, 70, 70], maxZoom: 16, duration: 450 });
}

async function importMapFile(file) {
  const extension = file.name.split('.').pop().toLowerCase();
  if (!['geojson', 'json', 'kml'].includes(extension)) {
    showToast('En esta versión se admiten mapas locales GeoJSON y KML. Garmin IMG, GeoPackage y MBTiles aún no se cargan.', 'error');
    return;
  }
  if (file.size > 100 * 1024 * 1024) {
    showToast('El archivo supera el límite local de 100 MB de esta versión.', 'error');
    return;
  }
  try {
    await addLocalMap(file);
    showToast('Mapa cargado y guardado en este navegador.', 'success');
  } catch (error) {
    const message = error?.name === 'QuotaExceededError' ? 'El navegador no tiene espacio disponible para guardar este mapa.' : error.message;
    showToast(message || 'No se pudo cargar el mapa.', 'error');
  }
}

function renderLocalMaps() {
  const container = $('localMapsList');
  container.replaceChildren();
  if (!state.localMaps.length) return;
  for (const item of state.localMaps) {
    const row = document.createElement('div');
    row.className = 'local-map-item';
    const name = document.createElement('span');
    name.textContent = `${item.name} · ${item.count} elementos`;
    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.checked = true;
    toggle.setAttribute('aria-label', `Mostrar ${item.name}`);
    toggle.addEventListener('change', () => importedMapLayers.get(item.id)?.setVisible(toggle.checked));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'icon-button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Quitar ${item.name}`);
    remove.addEventListener('click', async () => {
      const layer = importedMapLayers.get(item.id);
      if (layer) map.removeLayer(layer);
      importedMapLayers.delete(item.id);
      state.localMaps = state.localMaps.filter((candidate) => candidate.id !== item.id);
      try { await mapDbRequest('readwrite', (store) => store.delete(item.id)); } catch { /* The map is already removed from this session. */ }
      renderLocalMaps();
    });
    row.append(name, toggle, remove);
    container.append(row);
  }
}

async function restoreLocalMaps() {
  try {
    const records = await mapDbRequest('readonly', (store) => store.getAll());
    for (const record of records || []) {
      try { await addLocalMap(null, record); } catch { /* Keep other stored layers available. */ }
    }
  } catch {
    // The application remains usable for online maps and route files.
  }
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}

function exportGpx(segments = state.segments, waypoints = state.waypoints, title = 'Ruta de senderismo') {
  if (!segments.length && !waypoints.length) {
    showToast('No hay rutas ni puntos para exportar.', 'error');
    return;
  }
  const gaps = segments.slice(1).filter((segment, index) => {
    const previous = segments[index].coordinates.at(-1);
    return distanceMeters([previous, segment.coordinates[0]]) > 25;
  }).length;
  if (gaps) {
    setNotice(`Se exportará un track con ${segments.length} tramo(s); hay ${gaps} hueco(s) y no se inventará una línea para unirlos.`, 'warning');
  } else if (segments.length > 1) {
    setNotice('Tramos exportados en el orden de la lista. No se inventan líneas para unirlos.', 'success');
  }
  const escapeXml = (value) => String(value ?? '').replace(/[<>&"']/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[char]);
  const waypointsXml = waypoints.map((point) => `<wpt lat="${point.coordinates[1]}" lon="${point.coordinates[0]}"><name>${escapeXml(point.name)}</name><type>${escapeXml(point.kind || 'Punto de interés')}</type></wpt>`).join('');
  const segmentsXml = segments.map((segment) => `<trkseg>${segment.coordinates.map(([lon, lat, elevation]) => `<trkpt lat="${lat}" lon="${lon}">${Number.isFinite(elevation) ? `<ele>${elevation}</ele>` : ''}</trkpt>`).join('')}</trkseg>`).join('');
  const xml = `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Rutas de senderismo" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>${escapeXml(title)}</name><time>${new Date().toISOString()}</time></metadata>${waypointsXml}${segments.length ? `<trk><name>${escapeXml(title)}</name>${segmentsXml}</trk>` : ''}</gpx>`;
  const filename = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'ruta';
  downloadFile(`${filename}.gpx`, xml, 'application/gpx+xml;charset=utf-8');
}

function exportProject() {
  const payload = { format: 'cartasenda-project', version: 1, exportedAt: new Date().toISOString(), segments: state.segments, waypoints: state.waypoints };
  downloadFile('proyecto-senderismo.json', JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
}

async function importProject(file) {
  try {
    const project = JSON.parse(await file.text());
    if (!['cartasenda-project', 'rutas-senderismo-project'].includes(project?.format) || project.version !== 1 || !Array.isArray(project.segments)) {
      throw new Error('El archivo no es un proyecto compatible.');
    }
    state.segments = project.segments;
    state.waypoints = Array.isArray(project.waypoints) ? project.waypoints : [];
    saveLocalState();
    syncMapFeatures();
    showToast('Proyecto abierto.', 'success');
  } catch (error) {
    showToast(error.message || 'No se pudo abrir el proyecto.', 'error');
  }
}

function checkSegmentContinuity() {
  if (state.segments.length < 2) return;
  let gaps = 0;
  for (let i = 1; i < state.segments.length; i += 1) {
    const previous = state.segments[i - 1].coordinates.at(-1);
    const next = state.segments[i].coordinates[0];
    if (distanceMeters([previous, next]) > 25) gaps += 1;
  }
  if (gaps) {
    setNotice(`Hay ${gaps} separación(es) mayores de 25 m entre tramos. El GPX conservará cada tramo por separado.`, 'warning');
  } else {
    setNotice('Los tramos están conectados o sus extremos están a menos de 25 m.', 'success');
  }
}

function drawElevationProfile() {
  const canvas = $('elevationProfile');
  const ctx = canvas.getContext('2d');
  const width = canvas.clientWidth || 280;
  const height = 92;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  canvas.style.height = `${height}px`;
  ctx.scale(ratio, ratio);
  ctx.clearRect(0, 0, width, height);
  const elevations = state.segments.flatMap((segment) => segment.elevation || []).filter(Number.isFinite);
  if (elevations.length < 2) {
    $('profileMessage').textContent = 'Se mostrará cuando el recorrido incluya datos de altitud.';
    return;
  }
  $('profileMessage').textContent = `Altitud: ${Math.round(Math.min(...elevations))}–${Math.round(Math.max(...elevations))} m (datos del archivo o del servicio de rutas).`;
  const min = Math.min(...elevations);
  const max = Math.max(...elevations);
  const span = Math.max(1, max - min);
  ctx.beginPath();
  elevations.forEach((value, index) => {
    const x = (index / (elevations.length - 1)) * (width - 16) + 8;
    const y = height - 12 - ((value - min) / span) * (height - 24);
    if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#287f70';
  ctx.stroke();
}

function chooseBaseLayer(value) {
  baseLayers.mtn.setVisible(value === 'mtn');
  baseLayers.pnoa.setVisible(value === 'pnoa');
  baseLayers.ignVector.setVisible(value === 'ign-vector');
  baseLayers.osmVector.setVisible(value === 'osm-vector');
  const title = {
    mtn: 'Mapa Topográfico Nacional',
    pnoa: 'PNOA Máxima Actualidad',
    'ign-vector': 'IGN · Mapa vectorial topográfico',
    'osm-vector': 'Mapa vectorial OpenStreetMap'
  }[value];
  $('mapTitle').textContent = title;
  $('mapSubtitle').textContent = value === 'pnoa'
    ? 'Ortofoto oficial · cobertura por zonas'
    : value === 'ign-vector'
      ? 'Cartografía topográfica vectorial IGN/CNIG · en línea'
      : value === 'osm-vector'
        ? 'OpenStreetMap · vectorial · en línea'
        : 'IGN · España';
}

async function addCustomService() {
  const type = $('serviceType').value;
  const url = $('serviceUrl').value.trim();
  if (!url.startsWith('https://')) {
    showToast('Introduce una URL HTTPS válida.', 'error');
    return;
  }
  let layer;
  if (type === 'xyz') {
    if (!url.includes('{z}') || !url.includes('{x}') || !url.includes('{y}')) {
      showToast('La URL de teselas debe incluir {z}, {x} y {y}.', 'error');
      return;
    }
    layer = new TileLayer({ source: new XYZ({ url, attributions: 'Capa externa', crossOrigin: 'anonymous' }), opacity: 0.8, zIndex: 15 });
  } else {
    const layerName = $('wmsLayer').value.trim();
    if (!layerName) {
      showToast('Indica el nombre exacto de la capa WMS.', 'error');
      return;
    }
    layer = new TileLayer({ source: new TileWMS({ url, params: { LAYERS: layerName, TILED: true, VERSION: '1.3.0', FORMAT: 'image/png', TRANSPARENT: true }, crossOrigin: 'anonymous' }), opacity: 0.8, zIndex: 15 });
  }
  layer.set('title', 'Servicio añadido por el usuario');
  map.addLayer(layer);
  state.customServices.push(layer);
  $('serviceUrl').value = '';
  $('serviceForm').classList.add('hidden');
  showToast('Capa añadida. Si no aparece, puede que el servicio no admita este tipo de conexión desde el navegador.', 'success');
}

function parseCoordinates(text) {
  const values = text.split(/[;,\s]+/).map(Number).filter(Number.isFinite);
  if (values.length < 2) return null;
  let [lat, lon] = values;
  if (Math.abs(lat) > 90 && Math.abs(lon) <= 90) [lat, lon] = [lon, lat];
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return [lon, lat];
}

function bindSidebarResizer() {
  const workspace = document.querySelector('.workspace');
  const resizer = $('sidebarResizer');
  const minimum = 290;
  const maximum = () => Math.max(minimum, Math.min(560, window.innerWidth - 460));
  let width = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sidebar-width')) || 350;
  let dragging = false;

  const applyWidth = (nextWidth, persist = true) => {
    width = Math.max(minimum, Math.min(maximum(), nextWidth));
    document.documentElement.style.setProperty('--sidebar-width', `${width}px`);
    resizer.setAttribute('aria-valuenow', String(Math.round(width)));
    if (persist) {
      try { localStorage.setItem('cartasenda.sidebar-width', String(Math.round(width))); } catch { /* The preference remains active for this session. */ }
    }
  };

  try {
    const savedWidth = Number(getPreference('cartasenda.sidebar-width', 'rutas-senderismo.sidebar-width'));
    if (Number.isFinite(savedWidth) && savedWidth >= minimum) applyWidth(savedWidth, false);
  } catch { /* Use the default panel width. */ }

  resizer.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || window.innerWidth <= 680) return;
    dragging = true;
    resizer.classList.add('dragging');
    resizer.setPointerCapture?.(event.pointerId);
    document.body.style.userSelect = 'none';
    event.preventDefault();
  });
  resizer.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    applyWidth(event.clientX - workspace.getBoundingClientRect().left);
  });
  const stopDragging = () => {
    if (!dragging) return;
    dragging = false;
    resizer.classList.remove('dragging');
    document.body.style.userSelect = '';
  };
  resizer.addEventListener('pointerup', stopDragging);
  resizer.addEventListener('pointercancel', stopDragging);
  resizer.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      applyWidth(width + (event.key === 'ArrowRight' ? 20 : -20));
    } else if (event.key === 'Home') {
      event.preventDefault();
      applyWidth(minimum);
    } else if (event.key === 'End') {
      event.preventDefault();
      applyWidth(maximum());
    }
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 680) applyWidth(width, false);
  });
}

function bindEvents() {
  fillWaypointSymbolSelect($('waypointSymbol'), 'point');
  bindSidebarResizer();
  $('baseMap').addEventListener('change', (event) => chooseBaseLayer(event.target.value));
  const trailsToggle = $('officialTrailsToggle');
  trailsToggle.checked = getPreference('cartasenda.official-trails', 'rutas-senderismo.official-trails') === 'true';
  officialTrails.setVisible(trailsToggle.checked);
  trailsToggle.addEventListener('change', () => {
    officialTrails.setVisible(trailsToggle.checked);
    localStorage.setItem('cartasenda.official-trails', String(trailsToggle.checked));
  });

  $('manualMode').addEventListener('click', () => setMode('manual'));
  $('autoMode').addEventListener('click', () => setMode('auto'));
  $('waypointMode').addEventListener('click', () => setMode('waypoint'));
  $('finishMode').addEventListener('click', () => setMode('select'));
  $('finishSegment').addEventListener('click', finishManualSegment);
  $('undoPoint').addEventListener('click', () => { state.manualPoints.pop(); drawPreview(); });
  $('undoAutoPoint').addEventListener('click', () => { state.autoPoints.pop(); drawPreview(); });
  $('calculateRoute').addEventListener('click', calculateAutoRoute);
  $('orderSegments').addEventListener('click', orderSegmentsByContinuity);
  $('clearRoute').addEventListener('click', () => {
    if (!state.segments.length && !state.waypoints.length && !state.manualPoints.length && !state.autoPoints.length) return;
    if (!window.confirm('¿Borrar todos los tramos y puntos del proyecto actual?')) return;
    state.segments = [];
    state.waypoints = [];
    state.manualPoints = [];
    state.autoPoints = [];
    saveLocalState();
    syncMapFeatures();
    setNotice('Recorrido borrado.', 'success');
  });
  $('importRoute').addEventListener('click', () => $('routeFileInput').click());
  $('importMap').addEventListener('click', () => $('mapFileInput').click());
  $('routeFileInput').addEventListener('change', (event) => { const [file] = event.target.files; if (file) importRouteFile(file); event.target.value = ''; });
  $('mapFileInput').addEventListener('change', (event) => { const [file] = event.target.files; if (file) importMapFile(file); event.target.value = ''; });
  $('saveProject').addEventListener('click', exportProject);
  $('openProject').addEventListener('click', () => $('projectFileInput').click());
  $('projectFileInput').addEventListener('change', (event) => { const [file] = event.target.files; if (file) importProject(file); event.target.value = ''; });
  $('exportGpx').addEventListener('click', () => exportGpx());
  document.addEventListener('keydown', (event) => {
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
    if (!(event.ctrlKey || event.metaKey)) return;
    if (event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) redoProjectChange(); else undoProjectChange();
    } else if (event.key.toLowerCase() === 'y') {
      event.preventDefault();
      redoProjectChange();
    }
  });
  $('addServiceToggle').addEventListener('click', () => $('serviceForm').classList.toggle('hidden'));
  $('serviceType').addEventListener('change', (event) => $('wmsLayerField').classList.toggle('hidden', event.target.value !== 'wms'));
  $('addService').addEventListener('click', addCustomService);
  $('goToCoordinate').addEventListener('click', () => {
    const coordinate = parseCoordinates($('coordinateSearch').value.trim());
    if (!coordinate) { showToast('Escribe latitud y longitud decimal, por ejemplo 40.4, -3.7.', 'error'); return; }
    map.getView().animate({ center: fromLonLat(coordinate), zoom: 15, duration: 450 });
  });
  $('coordinateSearch').addEventListener('keydown', (event) => { if (event.key === 'Enter') $('goToCoordinate').click(); });
  $('locateMe').addEventListener('click', () => {
    if (!navigator.geolocation) { showToast('Este navegador no ofrece geolocalización.', 'error'); return; }
    navigator.geolocation.getCurrentPosition((position) => {
      const coordinate = [position.coords.longitude, position.coords.latitude];
      map.getView().animate({ center: fromLonLat(coordinate), zoom: 15, duration: 500 });
    }, () => showToast('No se pudo obtener tu ubicación. Revisa el permiso del navegador.', 'error'), { enableHighAccuracy: true, timeout: 12000 });
  });
  map.on('singleclick', (event) => {
    const coordinate = toLonLat(event.coordinate);
    if (state.mode === 'manual') {
      state.manualPoints.push(coordinate);
      drawPreview();
    } else if (state.mode === 'auto') {
      addAutoWaypoint(coordinate);
    } else if (state.mode === 'waypoint') {
      addWaypoint(coordinate);
    }
  });
  map.on('pointermove', (event) => {
    if (event.dragging) return;
    $('cursorCoordinates').textContent = coordsToText(toLonLat(map.getCoordinateFromPixel(event.pixel)));
  });
  for (const layer of [baseLayers.mtn, baseLayers.pnoa]) {
    layer.getSource().on('tileloaderror', () => {
      $('mapSubtitle').textContent = 'No se pudo cargar una tesela; comprueba la conexión o cambia de capa.';
    });
  }
}

function checkProjectContinuityAfterChange() {
  const last = state.segments.at(-1);
  const previous = state.segments.at(-2);
  if (!last || !previous) return;
  if (distanceMeters([previous.coordinates.at(-1), last.coordinates[0]]) > 25) checkSegmentContinuity();
}

loadLocalState();
lastHistorySnapshot = projectSnapshot();
syncMapFeatures();
bindEvents();
restoreLocalMaps();

function refreshMapSize() {
  requestAnimationFrame(() => {
    map.updateSize();
    map.render();
  });
}

if (typeof ResizeObserver === 'function') {
  const mapResizeObserver = new ResizeObserver(refreshMapSize);
  mapResizeObserver.observe(mapElement);
}

window.addEventListener('resize', () => {
  refreshMapSize();
  drawElevationProfile();
}, { passive: true });
window.addEventListener('orientationchange', refreshMapSize, { passive: true });
requestAnimationFrame(() => requestAnimationFrame(refreshMapSize));
window.addEventListener('beforeunload', saveLocalState);

// Re-evaluate continuity when the user has combined multiple independently edited segments.
const originalRenderLists = renderLists;
renderLists = function renderListsWithContinuity() {
  originalRenderLists();
  checkProjectContinuityAfterChange();
};
