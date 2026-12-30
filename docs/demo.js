// AvioWeave Plants demo: species by habitat with a date slider, one species through the year, one plant, and a
// meadow / roadside / woodland-edge / wetland / lawn / dune scene to walk through or fly over.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as P from '../src/index.js';

const $ = (id) => document.getElementById(id);
const canvas = $('scene');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
} catch (e) {
  document.querySelector('.nogl').hidden = false;
  throw e;
}
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.info.autoReset = false;

const SKY = new THREE.Color(0x9cb8d4);
const scene = new THREE.Scene();
scene.background = SKY.clone();
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 3000);
const hemi = new THREE.HemisphereLight(0xd6e6ff, 0x6d6450, 1.35);
const sun = new THREE.DirectionalLight(0xfff2dc, 2.1);
sun.position.set(-40, 70, 30);
scene.add(hemi, sun, sun.target);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.495;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayLabel = (d) => { const dt = new Date(Date.UTC(2026, 0, d)); return `${MONTHS[dt.getUTCMonth()]} ${dt.getUTCDate()}`; };
const HABITAT_ORDER = ['meadow', 'roadside', 'lawn', 'woodland', 'woodland_edge', 'wetland', 'dune', 'garden'];
const HABITAT_LABEL = { meadow: 'Meadow', roadside: 'Roadside', lawn: 'Lawn', woodland: 'Woodland floor', woodland_edge: 'Woodland edge', wetland: 'Wetland', dune: 'Dune (coast)', garden: 'Garden' };
const ZONES = ['5a', '5b', '6a', '6b', '7a', '7b', '8a', '8b', '9a', '9b', '10a'];
const SEASON_DAYS = [100, 135, 170, 200, 240, 280, 315, 20];

const state = { view: 'gallery', species: 'black_eyed_susan', habitat: 'meadow', cam: 'walk', day: 190, zone: '7a', wind: 3, tiers: { walking: true, near: true, mid: true, particles: true } };
// URL: #view=scene&habitat=meadow&day=200&zone=7a&wind=3&cam=walk&species=...
for (const [k, v] of new URLSearchParams(location.hash.slice(1))) {
  if (k in state && k !== 'tiers') state[k] = ['day', 'wind'].includes(k) ? +v : v;
}

// ---------------------------------------------------------------- UI
for (const sp of P.SPECIES) $('species').add(new Option(`${sp.common}${sp.invasive ? ' (invasive)' : ''}`, sp.key));
for (const z of ZONES) $('zone').add(new Option(z, z));

// ------------------------------------------------- species icon picker
// The plain <select id="species"> (41 text options) is hard to scan by eye, so it's replaced in the UI by a
// button + searchable icon grid; the select itself is kept (visually hidden) as the single source of truth so the
// rest of the state/URL-hash wiring below doesn't change. Icons are pre-downsized 128x128 PNGs committed under
// docs/species-icons/<key>.png (generated from the 768x1024 docs/seed-catalog/catalog/<key>.png cutouts) so the
// browser never has to downsample 41 full-res images at once.
const speciesBtn = $('speciesBtn');
const picker = $('speciesPicker');
const grid = $('speciesGrid');
const search = $('speciesSearch');
const none = $('speciesNone');
const speciesOpts = [];
for (const sp of P.SPECIES) {
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'species-opt'; btn.dataset.key = sp.key; btn.role = 'option';
  btn.dataset.search = (sp.common + ' ' + sp.latin).toLowerCase();
  btn.title = `${sp.common} (${sp.latin})`;
  const img = document.createElement('img');
  img.src = `species-icons/${sp.key}.png`; img.alt = ''; img.loading = 'lazy'; img.width = 48; img.height = 64;
  const span = document.createElement('span');
  span.textContent = sp.common;
  if (sp.invasive) { const inv = document.createElement('span'); inv.className = 'inv'; inv.textContent = ' (invasive)'; span.appendChild(inv); }
  btn.append(img, span);
  btn.addEventListener('click', () => { set({ species: sp.key }); closePicker(); });
  grid.appendChild(btn);
  speciesOpts.push(btn);
}
function syncPicker() {
  const sp = P.getSpecies(state.species);
  speciesBtn.style.setProperty('--icon', `url(species-icons/${state.species}.png)`);
  speciesBtn.textContent = ''; const span = document.createElement('span'); span.textContent = sp.common; speciesBtn.appendChild(span);
  for (const o of speciesOpts) o.setAttribute('aria-selected', String(o.dataset.key === state.species));
}
function openPicker() {
  picker.hidden = false; speciesBtn.setAttribute('aria-expanded', 'true');
  search.value = ''; filterPicker();
  const sel = grid.querySelector('[aria-selected=true]');
  (sel || search).scrollIntoView?.({ block: 'nearest' });
  search.focus();
}
function closePicker() { picker.hidden = true; speciesBtn.setAttribute('aria-expanded', 'false'); }
function filterPicker() {
  const term = search.value.trim().toLowerCase();
  let n = 0;
  for (const o of speciesOpts) { const vis = !term || o.dataset.search.includes(term); o.hidden = !vis; if (vis) n++; }
  none.hidden = n > 0;
}
speciesBtn.addEventListener('click', () => (picker.hidden ? openPicker() : closePicker()));
search.addEventListener('input', filterPicker);
document.addEventListener('click', (e) => { if (!picker.hidden && !picker.contains(e.target) && e.target !== speciesBtn) closePicker(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !picker.hidden) { closePicker(); speciesBtn.focus(); } });

const sync = () => {
  $('view').value = state.view; $('species').value = state.species; $('habitat').value = state.habitat; $('cam').value = state.cam;
  $('day').value = state.day; $('zone').value = state.zone; $('wind').value = state.wind;
  $('dayOut').textContent = dayLabel(state.day);
  syncPicker();
  const b = P.BEAUFORT[state.wind];
  $('windOut').textContent = `F${b.force} ${b.name.toLowerCase()}`;
  for (const l of document.querySelectorAll('[data-for]')) l.hidden = !l.dataset.for.split(' ').includes(state.view);
  const help = {
    gallery: 'Every species, grouped by its main habitat. Drag to orbit, scroll to zoom. Slide the date through the year.',
    seasons: 'One species on eight dates through the year (zone sets the calendar).',
    species: 'One plant up close. Drag to orbit.',
    field: 'A field of just this one species, at full density. Drag to orbit, scroll to zoom.',
    scene: state.cam === 'walk' ? 'Walk: W A S D or arrows to move, drag to look, Shift to run.' : 'Fly: drag to orbit, right-drag to pan, scroll to zoom.',
  };
  $('help').textContent = help[state.view];
  history.replaceState(null, '', '#' + new URLSearchParams({ view: state.view, species: state.species, habitat: state.habitat, cam: state.cam, day: state.day, zone: state.zone, wind: state.wind }).toString());
};
const on = (id, ev, fn) => $(id).addEventListener(ev, fn);
on('view', 'change', (e) => set({ view: e.target.value }));
on('species', 'change', (e) => set({ species: e.target.value }));
on('habitat', 'change', (e) => set({ habitat: e.target.value }));
on('cam', 'change', (e) => set({ cam: e.target.value }));
on('day', 'input', (e) => set({ day: +e.target.value }));
on('zone', 'change', (e) => set({ zone: e.target.value }));
on('wind', 'input', (e) => set({ wind: +e.target.value }));
for (const [id, t] of [['tWalk', 'walking'], ['tNear', 'near'], ['tMid', 'mid'], ['tSeeds', 'particles']]) on(id, 'change', (e) => set({ tiers: { ...state.tiers, [t]: e.target.checked } }));

// ---------------------------------------------------------------- shared
const uniforms = P.makeWindUniforms();
const windState = () => P.beaufortWind(state.wind, 260);
let content = new THREE.Group(); scene.add(content);
let labels = [];               // { el, pos: Vector3 }
let field = null;
const labelBox = $('labels');
function clearContent() {
  scene.remove(content);
  content.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  content = new THREE.Group(); scene.add(content);
  labelBox.textContent = ''; labels = [];
  if (field) { scene.remove(field.group); field.dispose(); field = null; }
  scene.fog = null;
}
function addLabel(text, pos, cls) {
  const el = document.createElement('div'); el.textContent = text; if (cls) el.className = cls;
  labelBox.appendChild(el); labels.push({ el, pos });
}
// a mottled ground texture (stand-in for AvioWeave Surfaces' turf and soil)
const groundTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'); const img = g.createImageData(256, 256);
  const r = P.mulberry32(5);
  const N = 32, lat = Array.from({ length: N * N }, () => r());
  const at = (x, y) => lat[((y % N + N) % N) * N + ((x % N + N) % N)];
  const noise = (x, y) => { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy; const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * fx, b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * fx; return a + (b - a) * fy; };
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const v = 0.55 * noise(x / 32, y / 32) + 0.3 * noise(x / 8, y / 8) + 0.15 * r();
    const i = (y * 256 + x) * 4, f = 0.78 + 0.44 * v;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.min(255, 255 * f * 0.82); img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
})();
// turf under the plants: green in the growing season, tan when dormant (a stand-in for AvioWeave Surfaces)
const TURF = [[15, 0.1], [80, 0.3], [110, 0.8], [140, 1], [200, 0.85], [250, 0.85], [295, 0.75], [320, 0.5], [350, 0.15]];
function turfColor(day) {
  let g = 0.1;
  for (let i = 0; i < TURF.length; i++) { const a = TURF[i], b = TURF[(i + 1) % TURF.length]; const bd = b[0] < a[0] ? b[0] + 365 : b[0]; const d = day < a[0] ? day + 365 : day; if (d >= a[0] && d <= bd) { g = a[1] + (b[1] - a[1]) * (d - a[0]) / (bd - a[0]); break; } }
  const tan = [0.52, 0.46, 0.33], green = [0.33, 0.44, 0.2];
  return tan.map((t, i) => t + (green[i] - t) * g);
}
function groundPlane(size, color, y = 0) {
  const tex = groundTex.clone(); tex.repeat.set(size / 9, size / 9); tex.needsUpdate = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshLambertMaterial({ color, map: tex }));
  m.rotation.x = -Math.PI / 2; m.position.y = y; m.name = 'ground';
  return m;
}
const srgb = (c) => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);
function plantAt(sp, x, z, o = {}) {
  const climb = sp.form === 'vine' ? 1.4 : 0;
  const m = P.createPlant({ species: sp.key, seed: o.seed ?? 1, dayOfYear: o.day ?? state.day, zone: state.zone, uniforms, climb, snow: o.snow ?? 0 });
  m.position.set(x, 0, z);
  m.updateMatrixWorld();
  content.add(m);
  if (climb) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.6, 8), new THREE.MeshLambertMaterial({ color: 0x6b5a48 }));
    post.position.set(x, 0.8, z); content.add(post);
  }
  return m;
}

// ---------------------------------------------------------------- views
function buildGallery(keepCamera) {
  clearContent();
  // every species that grows in the chosen habitat, in rows of up to 6, tallest at the back
  const list = P.SPECIES.filter((s) => s.habitats.includes(state.habitat))
    .sort((a, b) => (b.form === 'vine' ? 1.5 : b.height_m[1]) - (a.form === 'vine' ? 1.5 : a.height_m[1]));
  const climate = { zone: state.zone };
  const maxH = Math.max(0.35, Math.min(2.2, ...list.map((sp) => (sp.form === 'vine' ? 1.5 : sp.height_m[1]))));
  const cols = Math.min(6, list.length), sx = Math.max(0.75, Math.min(1.9, maxH * 1.1)), sz = sx * 1.1;
  const rows = Math.ceil(list.length / cols);
  list.forEach((sp, i) => {
    const row = Math.floor(i / cols), col = i % cols;
    const x = (col - (cols - 1) / 2) * sx + (row % 2) * 0.3, z = row * sz;
    const ok = P.inZone(sp, state.zone);
    if (ok) plantAt(sp, x, z);
    const st = P.plantState(sp, state.day, 200, 0.5, P.SPECIES_TABLE, climate);
    addLabel(`${sp.common}${sp.invasive ? ' (invasive)' : ''}`, new THREE.Vector3(x, 0, z + 0.4 * sx), '');
    addLabel(ok ? P.phaseName(st) : 'outside its zones', new THREE.Vector3(x, 0, z + 0.5 * sx), 's');
  });
  const g = groundPlane(200, srgb(state.habitat === 'dune' ? [0.82, 0.76, 0.62] : state.habitat === 'woodland' ? [0.36, 0.29, 0.21] : turfColor(state.day)));
  content.add(g);
  const depth = (rows - 1) * sz;
  const span = Math.max(cols * sx * 0.62, depth + sx);
  if (!keepCamera) { camera.position.set(0, span * 0.55 + maxH * 0.6, depth + span * 0.62); controls.target.set(0, maxH * 0.35, depth * 0.45); }
  controls.enabled = true; controls.maxDistance = 60; controls.minDistance = 0.5;
}

function buildSeasons(keepCamera) {
  clearContent();
  const sp = P.getSpecies(state.species);
  const w = Math.max(0.55, Math.min(2.2, sp.spread_m[1] * 1.15, sp.form === 'vine' ? 1.6 : 9));
  SEASON_DAYS.forEach((d, i) => {
    const x = i * w;
    plantAt(sp, x, 0, { day: d, seed: 2 });
    const st = P.plantState(sp, d, 200, 0.5, P.SPECIES_TABLE, { zone: state.zone });
    addLabel(`${dayLabel(d)} · ${P.phaseName(st)}`, new THREE.Vector3(x, 0, 0.6), '');
  });
  content.add(groundPlane(200, srgb(turfColor(state.day))));
  const H = Math.max(0.4, sp.height_m[1] * (sp.form === 'vine' ? 0.12 : 1));
  if (!keepCamera) {
    // fit the whole strip horizontally
    const cx = (SEASON_DAYS.length - 1) * w / 2, span = SEASON_DAYS.length * w;
    const tanH = Math.tan((camera.fov * Math.PI) / 360) * Math.max(1, camera.aspect);
    const z = Math.max(1.2, (span / 2) / tanH * 1.05);
    camera.position.set(cx, H * 0.6 + z * 0.22, z); controls.target.set(cx, H * 0.42, 0);
  }
  controls.enabled = true; controls.maxDistance = 60; controls.minDistance = 0.3;
}

function buildSpecies(keepCamera) {
  clearContent();
  const sp = P.getSpecies(state.species);
  const m = plantAt(sp, 0, 0, { seed: 3 });
  const st = m.userData.state;
  addLabel(`${sp.common} (${sp.latin}) · ${dayLabel(state.day)} · ${P.phaseName(st)} · ${m.userData.tris} triangles`, new THREE.Vector3(0, 0, 0.5), '');
  content.add(groundPlane(60, srgb(turfColor(state.day))));
  const H = Math.max(0.25, m.userData.height);
  if (!keepCamera) { camera.position.set(H * 0.7 + 0.15, H * 0.75 + 0.15, H * 1.15 + 0.3); controls.target.set(0, H * 0.5, 0); }
  controls.enabled = true; controls.maxDistance = 30; controls.minDistance = 0.1;
}

// scene: habitat layouts
const SCENE_R = 160;
function groundFor(h) {
  if (h === 'wetland') return (x, z) => (Math.hypot(x - 20, z + 30) < 26 ? null : 0);
  if (h === 'roadside') return (x, z) => (Math.abs(x) < 4.5 ? null : 0);
  return null;
}
function buildScene(keepCamera) {
  clearContent();
  const h = state.habitat;
  field = new P.PlantField({ renderer, dayOfYear: state.day, zone: state.zone, wind: windState(), lights: [hemi, sun] });
  for (const [t, on] of Object.entries(state.tiers)) field.setTier(t, { enabled: on });
  const area = { x0: -SCENE_R, z0: -SCENE_R, x1: SCENE_R, z1: SCENE_R };
  const base = { date: state.day, zone: state.zone, seed: 7, includeDormant: true, max: 400000 };   // keep every plant so the date slider can bring them back
  const t0 = performance.now();
  if (h === 'roadside') {
    field.addPatch('verge-w', P.scatterPlants({ ...base, area: { x0: -30, z0: -SCENE_R, x1: -4.5, z1: SCENE_R }, habitat: 'roadside', density: 3 }));
    field.addPatch('verge-e', P.scatterPlants({ ...base, area: { x0: 4.5, z0: -SCENE_R, x1: 30, z1: SCENE_R }, habitat: 'roadside', density: 3 }));
    field.addPatch('field-w', P.scatterPlants({ ...base, area: { x0: -SCENE_R, z0: -SCENE_R, x1: -30, z1: SCENE_R }, habitat: 'meadow', density: 1.6 }));
    field.addPatch('field-e', P.scatterPlants({ ...base, area: { x0: 30, z0: -SCENE_R, x1: SCENE_R, z1: SCENE_R }, habitat: 'meadow', density: 1.6 }));
    const road = new THREE.Mesh(new THREE.PlaneGeometry(9, 2000), new THREE.MeshLambertMaterial({ color: 0x3b3b3d }));
    road.rotation.x = -Math.PI / 2; road.position.y = 0.01; content.add(road);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 2000), new THREE.MeshLambertMaterial({ color: 0xd8c040 }));
    line.rotation.x = -Math.PI / 2; line.position.y = 0.015; content.add(line);
  } else if (h === 'woodland_edge') {
    // open meadow to the south, woodland-edge band, woodland floor under stand-in trees to the north
    field.addPatch('meadow', P.scatterPlants({ ...base, area: { x0: -SCENE_R, z0: 12, x1: SCENE_R, z1: SCENE_R }, habitat: 'meadow', density: 1.8 }));
    field.addPatch('edge', P.scatterPlants({ ...base, area: { x0: -SCENE_R, z0: -14, x1: SCENE_R, z1: 12 }, habitat: 'woodland_edge', density: 2.6 }));
    field.addPatch('floor', P.scatterPlants({ ...base, area: { x0: -SCENE_R, z0: -SCENE_R, x1: SCENE_R, z1: -14 }, habitat: 'woodland', density: 1.6 }));
    addStandInTrees(-SCENE_R, -SCENE_R, SCENE_R, -16);
  } else if (h === 'wetland') {
    field.addPatch('marsh', P.scatterPlants({ ...base, area, habitat: 'wetland', density: 2.6, ground: groundFor(h) }));
    const pond = new THREE.Mesh(new THREE.CircleGeometry(26, 48), new THREE.MeshLambertMaterial({ color: 0x4f6b74 }));
    pond.rotation.x = -Math.PI / 2; pond.position.set(20, 0.02, -30); content.add(pond);
  } else if (h === 'woodland') {
    field.addPatch('floor', P.scatterPlants({ ...base, area, habitat: 'woodland', density: 1.6 }));
    addStandInTrees(-SCENE_R, -SCENE_R, SCENE_R, SCENE_R, 0.012);
  } else {
    const density = h === 'lawn' ? 4 : h === 'dune' ? 1.4 : 2.2;
    field.addPatch('main', P.scatterPlants({ ...base, area: h === 'lawn' ? { x0: -100, z0: -100, x1: 100, z1: 100 } : area, habitat: h, density }));
  }
  const groundColor = { dune: [0.82, 0.76, 0.62], woodland: [0.36, 0.29, 0.21] }[h] || turfColor(state.day);
  const avg = P.getAverageColor(h === 'woodland_edge' ? 'meadow' : h, state.day, state.zone, { ground: groundColor || undefined, density: h === 'lawn' ? 1 : 0.55 });
  const gc = h === 'lawn' || h === 'meadow' || h === 'roadside' || h === 'woodland_edge' || h === 'wetland' ? groundColor : avg.color;
  content.add(groundPlane(4000, srgb(gc)));
  if (h === 'woodland') content.children[content.children.length - 1].material.color = srgb([0.36, 0.3, 0.22]);
  scene.add(field.group);
  scene.fog = new THREE.Fog(SKY, 250, 1400);
  field.scatterMs = Math.round(performance.now() - t0);
  setCamera(!keepCamera);
}

// field: just this one species, at full density, over the same SCENE_R-based area the scene views use
function buildField(keepCamera) {
  clearContent();
  field = new P.PlantField({ renderer, dayOfYear: state.day, zone: state.zone, wind: windState(), lights: [hemi, sun] });
  for (const [t, on] of Object.entries(state.tiers)) field.setTier(t, { enabled: on });
  const area = { x0: -SCENE_R, z0: -SCENE_R, x1: SCENE_R, z1: SCENE_R };
  const t0 = performance.now();
  field.addPatch('main', P.scatterPlants({ species: [state.species], area, density: 3, date: state.day, zone: state.zone, seed: 11, includeDormant: true, max: 400000 }));
  content.add(groundPlane(4000, srgb(turfColor(state.day))));
  scene.add(field.group);
  scene.fog = new THREE.Fog(SKY, 250, 1400);
  field.scatterMs = Math.round(performance.now() - t0);
  if (!keepCamera) { camera.position.set(0, 55, 90); controls.target.set(0, 0, 0); }
  controls.enabled = true; controls.maxDistance = 900; controls.minDistance = 2;
}

function addStandInTrees(x0, z0, x1, z1, dens = 0.01) {
  // stand-in trees (simple cones and trunks) so the woodland reads as woodland; use AvioWeave Trees for real ones
  const r = P.mulberry32(99);
  const n = Math.round((x1 - x0) * (z1 - z0) * dens);
  const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), new THREE.MeshLambertMaterial({ color: 0x2f4a26 }), n);
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.3, 1, 6), new THREE.MeshLambertMaterial({ color: 0x4a3c30 }), n);
  const m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0), h = 14 + r() * 10;
    m.compose(new THREE.Vector3(x, h * 0.62, z), new THREE.Quaternion(), new THREE.Vector3(h * 0.22, h * 0.75, h * 0.22)); crown.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(x, h * 0.2, z), new THREE.Quaternion(), new THREE.Vector3(1, h * 0.4, 1)); trunk.setMatrixAt(i, m);
  }
  content.add(crown, trunk);
}

// walk / fly cameras
const keys = new Set();
const look = { yaw: 0, pitch: -0.08, dragging: false, x: 0, y: 0 };
window.addEventListener('keydown', (e) => { if (e.target.tagName !== 'INPUT' && e.target.tagName !== 'SELECT') keys.add(e.key.toLowerCase()); });
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointerdown', (e) => { if (state.view === 'scene' && state.cam === 'walk') { look.dragging = true; look.x = e.clientX; look.y = e.clientY; canvas.setPointerCapture(e.pointerId); } });
canvas.addEventListener('pointermove', (e) => {
  if (!look.dragging) return;
  look.yaw -= (e.clientX - look.x) * 0.004; look.pitch = Math.max(-1.3, Math.min(1.2, look.pitch - (e.clientY - look.y) * 0.004));
  look.x = e.clientX; look.y = e.clientY;
});
canvas.addEventListener('pointerup', () => { look.dragging = false; });
function setCamera(reset) {
  if (state.view !== 'scene') return;
  if (state.cam === 'walk') {
    controls.enabled = false;
    if (reset) { camera.position.set(state.habitat === 'roadside' ? 7 : 0, 1.6, state.habitat === 'woodland_edge' ? 22 : 0); look.yaw = state.habitat === 'roadside' ? 0.5 : 0; look.pitch = -0.12; }
    camera.position.y = 1.6;
  } else {
    controls.enabled = true; controls.maxDistance = 900; controls.minDistance = 2;
    if (reset) { camera.position.set(-60, 55, 90); controls.target.set(0, 0, 0); }
  }
}
function walkStep(dt) {
  if (state.view !== 'scene' || state.cam !== 'walk') return;
  const sp = (keys.has('shift') ? 9 : 2.2) * dt;
  const f = new THREE.Vector3(-Math.sin(look.yaw), 0, -Math.cos(look.yaw)), r = new THREE.Vector3(-f.z, 0, f.x);
  if (keys.has('w') || keys.has('arrowup')) camera.position.addScaledVector(f, sp);
  if (keys.has('s') || keys.has('arrowdown')) camera.position.addScaledVector(f, -sp);
  if (keys.has('a') || keys.has('arrowleft')) camera.position.addScaledVector(r, -sp);
  if (keys.has('d') || keys.has('arrowright')) camera.position.addScaledVector(r, sp);
  camera.position.y = 1.6;
  camera.rotation.set(look.pitch, look.yaw, 0, 'YXZ');
}

// ---------------------------------------------------------------- set / build
let built = '';
function set(s = {}, keepCamera) {
  const prev = { ...state };
  Object.assign(state, s);
  sync();
  const key = (v) => [v.view, v.view === 'gallery' ? '' : v.species, v.view === 'scene' || v.view === 'gallery' ? v.habitat : '', v.zone, v.view === 'seasons' ? '' : v.day].join('|');
  const sameView = prev.view === state.view && ((state.view !== 'scene' && state.view !== 'gallery') || prev.habitat === state.habitat);
  if (key(state) !== built) {
    built = key(state);
    if ((state.view === 'scene' || state.view === 'field') && field && sameView && prev.zone === state.zone
        && (state.view !== 'scene' || prev.habitat === state.habitat) && (state.view !== 'field' || prev.species === state.species)) {
      // date only: keep the instances (plants that show nothing that day are simply not drawn)
      field.setDate(state.day, { zone: state.zone });
      if (state.view === 'scene') {
        const avg = P.getAverageColor(state.habitat === 'woodland_edge' ? 'meadow' : state.habitat, state.day, state.zone, { density: 0.55 });
        const g = content.children.find((c) => c.name === 'ground');
        if (g && state.habitat !== 'woodland') g.material.color = srgb(state.habitat === 'dune' ? P.getAverageColor('dune', state.day, state.zone, { ground: [0.82, 0.76, 0.62], density: 0.55 }).color : turfColor(state.day));
      } else {
        const g = content.children.find((c) => c.name === 'ground');
        if (g) g.material.color = srgb(turfColor(state.day));
      }
    } else {
      const keep = keepCamera ?? sameView;
      if (state.view === 'gallery') buildGallery(keep);
      else if (state.view === 'seasons') buildSeasons(keep && prev.species === state.species);
      else if (state.view === 'species') buildSpecies(keep && prev.species === state.species);
      else if (state.view === 'field') buildField(keep && prev.species === state.species);
      else buildScene(keep);
    }
  }
  if (prev.cam !== state.cam) setCamera(true);
  const w = windState();
  P.setWindUniforms(uniforms, w);
  if (field) {
    field.setWind(w);
    for (const [t, on] of Object.entries(state.tiers)) if (field.tiers[t].enabled !== on) field.setTier(t, { enabled: on });
  }
}

// ---------------------------------------------------------------- loop
let paused = false, clock = 0, last = performance.now(), fps = 0, frameMs = 0;
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
    renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
  }
}
const tmpV = new THREE.Vector3();
function drawLabels() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  for (const l of labels) {
    tmpV.copy(l.pos).project(camera);
    const vis = tmpV.z < 1 && Math.abs(tmpV.x) < 1.1 && Math.abs(tmpV.y) < 1.1 && camera.position.distanceTo(l.pos) < 30;
    l.el.style.display = vis ? '' : 'none';
    if (vis) { l.el.style.left = ((tmpV.x + 1) / 2 * w).toFixed(1) + 'px'; l.el.style.top = ((1 - tmpV.y) / 2 * h).toFixed(1) + 'px'; }
  }
}
function render(dt) {
  resize();
  clock += dt;
  uniforms.uTime.value = clock;
  walkStep(dt);
  if (controls.enabled) controls.update();
  renderer.info.reset();
  const t0 = performance.now();
  if (field) field.frame(camera, clock, dt);
  renderer.render(scene, camera);
  frameMs = frameMs * 0.9 + (performance.now() - t0) * 0.1;
  drawLabels();
  const i = renderer.info.render;
  let s = `${fps.toFixed(0)} fps  ${i.calls} draw calls  ${(i.triangles / 1000).toFixed(0)}k tris`;
  if (field) {
    const st = field.stats;
    s += `\n${st.plants.toLocaleString()} plants: walk ${st.walking} · near ${st.near} · mid ${st.mid} · seeds ${st.particles}`;
    s += `\nbuild ${st.buildMs} ms · atlas ${st.bakeMs} ms · scatter ${field.scatterMs ?? 0} ms`;
  }
  $('stats').textContent = s;
}
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  fps = fps ? fps * 0.95 + (1 / Math.max(1e-3, dt)) * 0.05 : 60;
  if (!paused) render(dt);
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- test hooks
window.demo = {
  species: P.SPECIES_KEYS, habitats: HABITAT_ORDER,
  set: (s, keepCamera) => set(s, keepCamera), state: () => ({ ...state }),
  pause: () => { paused = true; }, resume: () => { paused = false; last = performance.now(); },
  render: (dt = 1 / 60) => render(dt),
  advance: (seconds, dt = 1 / 30) => { for (let t = 0; t < seconds; t += dt) { clock += dt; if (field) field.frame(camera, clock, dt); } render(dt); },
  // average ms per frame over n frames, waiting for the GPU each frame (a 1-pixel readPixels)
  perf: (n = 20) => {
    const gl = renderer.getContext();
    const px = new Uint8Array(4);
    const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);   // blocks until the frame is drawn
    render(1 / 60); sync();
    const t0 = performance.now();
    for (let i = 0; i < n; i++) { render(1 / 60); sync(); }
    return (performance.now() - t0) / n;
  },
  info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, stats: field ? { ...field.stats, drawCalls: field.drawCalls() } : null }),
  gpu: () => { const gl = renderer.getContext(); const ext = gl.getExtension('WEBGL_debug_renderer_info'); return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); },
  camera: (pos, target, yaw, pitch) => {
    camera.position.set(...pos);
    if (state.cam === 'walk' && state.view === 'scene') { look.yaw = yaw ?? look.yaw; look.pitch = pitch ?? look.pitch; camera.rotation.set(look.pitch, look.yaw, 0, 'YXZ'); }
    else if (target) { controls.target.set(...target); controls.update(); }
  },
  // share of pixels that are plant: render once with the ground hidden and a flat background
  plantPixels: () => {
    const hidden = [];
    scene.traverse((o) => { if (o.name === 'ground' && o.visible) { o.visible = false; hidden.push(o); } });
    const bg = scene.background; scene.background = new THREE.Color(0xff00ff); const fog = scene.fog; scene.fog = null;
    renderer.render(scene, camera);
    const gl = renderer.getContext();
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    const px = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let n = 0, total = 0; const colors = new Set();
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * 4; total++;
      const r = px[i], g = px[i + 1], b = px[i + 2];
      if (r > 200 && g < 60 && b > 200) continue;
      if (r + g + b < 6) continue;
      n++; colors.add((r >> 3) << 10 | (g >> 3) << 5 | (b >> 3));
    }
    for (const o of hidden) o.visible = true;
    scene.background = bg; scene.fog = fog;
    renderer.render(scene, camera);
    return { share: n / total, colors: colors.size };
  },
};

sync();
set({}, false);
requestAnimationFrame(loop);
