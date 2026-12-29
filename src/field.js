// PlantField: many plants in a three.js scene, drawn in distance tiers.
//
//   walking  (0 .. ~25 m)   full procedural plants, one InstancedMesh per species variant, wind sway
//   near     (.. ~90 m)     crossed cards with an atlas baked from the walking meshes (same silhouette), sway
//   mid      (.. ~400 m)    one colored speckle per plant (a single Points draw call)
//   aerial   (beyond)       nothing drawn: the ground shader should use getAverageColor(habitat, date, zone)
//
// Plants are grouped into square chunks; each chunk gets a tier from its distance to the camera and is skipped when
// it is outside the view frustum. Every tier has an on/off switch, a far distance and an instance budget (closest
// chunks win; extra chunks drop to the next tier). Floating seeds (milkweed silk, dandelion and thistle down,
// goldenrod and aster fluff, cattail fluff) drift downwind from walking-tier plants in their release season.

import * as THREE from 'three';
import { SPECIES_TABLE, getSpecies } from './species.js';
import { generatePlant, plantSize } from './generator.js';
import { plantState, resolveDay, resolveSnow, lerp3 } from './phenology.js';
import { normalizeWind, downwind } from './wind.js';
import { plantColor } from './color.js';
import { VARIANTS } from './scatter.js';
import { plantGeometry, makeWindUniforms, setWindUniforms, makePlantMaterial, makeCardMaterial, cardGeometry } from './render.js';
import { mulberry32 } from './random.js';

export const TIER_DEFAULTS = {
  walking: { enabled: true, far: 14, max: 6000, maxTris: 1500000 },
  near: { enabled: true, far: 75, max: 60000 },
  mid: { enabled: true, far: 400, max: 300000, size: 1 },
  particles: { enabled: true, max: 400 },
};
export const TIER_NAMES = ['walking', 'near', 'mid'];

const CELL = 128, ATLAS = 2048, GRID = ATLAS / CELL;
const s2l = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

const MID_VERT = /* glsl */`
attribute vec3 color;
attribute float size;
uniform float uScale;
uniform float uFar;
varying vec3 vColor;
varying float vFade;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float d = max(0.001, -mv.z);
  gl_PointSize = clamp(size * uScale / d, 1.0, 16.0);
  vColor = color;
  vFade = 1.0 - smoothstep(uFar * 0.75, uFar, d);
}`;
const MID_FRAG = /* glsl */`
uniform vec3 uLight;
varying vec3 vColor;
varying float vFade;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r2 = dot(c, c);
  if (r2 > 0.25 || vFade < 0.02) discard;
  // dither the fade (no sorting needed)
  float h = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  if (h > vFade) discard;
  gl_FragColor = vec4(vColor * uLight * (1.0 - 0.6 * r2), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function grow(arr, n, Ctor = Float32Array) {
  if (arr && arr.length >= n) return arr;
  let cap = 256; while (cap < n) cap *= 2;
  const a = new Ctor(cap); if (arr) a.set(arr);
  return a;
}

export class PlantField {
  /**
   * options: renderer (needed for the near-tier atlas), date | dayOfYear | season, zone, latitude, elevation,
   * snow, wind ({ speed, direction, gustiness }), tiers (partial TIER_DEFAULTS), chunk (m, default 16),
   * lights ([HemisphereLight, DirectionalLight, ...] so the speckle matches lit plants), table
   */
  constructor(o = {}) {
    this.renderer = o.renderer || null;
    this.table = o.table || SPECIES_TABLE;
    this.group = new THREE.Group();
    this.group.name = 'avioweave-plants';
    this.wind = normalizeWind(o.wind);
    this.uniforms = makeWindUniforms(this.wind);
    this.walkMaterial = makePlantMaterial(this.uniforms);
    this.climate = { zone: o.zone, latitude: o.latitude, elevation: o.elevation ?? 200 };
    this.doy = resolveDay(o.dayOfYear ?? o.date ?? o.season ?? 'summer');
    this.snow = o.snow ?? resolveSnow(o.season ?? o.date);
    this.tiers = {};
    for (const k of Object.keys(TIER_DEFAULTS)) this.tiers[k] = { ...TIER_DEFAULTS[k], ...(o.tiers?.[k] || {}) };
    this.chunkSize = o.chunk ?? 8;
    this.lights = o.lights || [];
    this.patches = new Map();
    this.kinds = [];                // { key, sp, variant, u, state, gen, geo, mesh, cell, w, h, color, present, release }
    this.kindIndex = new Map();
    this.chunks = [];
    this.stats = { plants: 0, walking: 0, near: 0, mid: 0, culled: 0, particles: 0, walkingTris: 0, kinds: 0, rebuilds: 0, bakeMs: 0, buildMs: 0 };
    this._dirtyItems = true; this._dirtySeason = true; this._dirtyTiers = true;
    this._lastCam = new THREE.Vector3(1e9, 0, 0); this._lastQuat = new THREE.Quaternion();
    this._frustum = new THREE.Frustum(); this._m4 = new THREE.Matrix4();
    this._setupNear(); this._setupMid(); this._setupParticles();
  }

  // ---------------------------------------------------------------- instances
  /** Replace all instances (array from scatterPlants or your own: { x, y, z, species, variant?, rot?, scale? }). */
  setInstances(list) { this.patches.clear(); this.patches.set('default', list || []); this._dirtyItems = true; }
  /** Add or replace a named patch of instances (e.g. one per terrain tile). */
  addPatch(key, list) { this.patches.set(key, list || []); this._dirtyItems = true; }
  removePatch(key) { this.patches.delete(key); this._dirtyItems = true; }
  clear() { this.patches.clear(); this._dirtyItems = true; }

  // ---------------------------------------------------------------- inputs
  /** Change the date (day of year | Date | 'YYYY-MM-DD' | season key) and optionally the climate { zone, latitude, elevation, snow }. */
  setDate(date, climate) {
    const d = resolveDay(date);
    if (climate) Object.assign(this.climate, climate);
    if (climate && climate.snow != null) this.snow = climate.snow;
    else if (typeof date === 'string') this.snow = resolveSnow(date);
    if (d !== this.doy || climate) { this.doy = d; this._dirtySeason = true; }
  }
  setWind(w) { this.wind = normalizeWind({ ...this.wind, ...w }); setWindUniforms(this.uniforms, this.wind); }
  /** Partial tier settings, e.g. setTier('near', { enabled: false }) or setTier('walking', { far: 40 }). */
  setTier(name, opts) { Object.assign(this.tiers[name], opts); this._dirtyTiers = true; this._applyVisibility(); }

  // ---------------------------------------------------------------- setup of shared tier objects
  _setupNear() {
    this.cardGeo = cardGeometry();
    this.atlasTex = null;
    this.cardMaterial = makeCardMaterial(this.uniforms, null);
    this.cards = null; this.cardCap = 0;
  }
  _setupMid() {
    const g = new THREE.BufferGeometry();
    this.midMaterial = new THREE.ShaderMaterial({
      vertexShader: MID_VERT, fragmentShader: MID_FRAG,
      uniforms: { uScale: { value: 600 }, uFar: { value: this.tiers.mid.far }, uLight: { value: new THREE.Vector3(1, 1, 1) } },
    });
    this.midPoints = new THREE.Points(g, this.midMaterial);
    this.midPoints.frustumCulled = false; this.midPoints.visible = false; this.midPoints.name = 'plants-mid';
    this.group.add(this.midPoints);
    this.midCap = 0;
  }
  _setupParticles() {
    const max = this.tiers.particles.max;
    const g = new THREE.BufferGeometry();
    this.pPos = new Float32Array(max * 3); this.pVel = new Float32Array(max * 3); this.pLife = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.seedPoints = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xf4f1e8, size: 0.028, sizeAttenuation: true, transparent: true, opacity: 0.85, depthWrite: false }));
    this.seedPoints.frustumCulled = false; this.seedPoints.name = 'plants-seeds';
    this.group.add(this.seedPoints);
    this.pRand = mulberry32(0x5eed);
    this.emitters = [];
  }

  // ---------------------------------------------------------------- rebuilds
  _kind(spKey, variant) {
    const k = spKey + ':' + variant;
    let i = this.kindIndex.get(k);
    if (i === undefined) {
      const sp = getSpecies(spKey, this.table);
      if (!sp) return -1;
      i = this.kinds.length;
      this.kinds.push({ key: k, sp, variant, u: (variant + 0.5) / VARIANTS, mesh: null, cap: 0, count: 0, geo: null, cell: -1, present: false });
      this.kindIndex.set(k, i);
      this._dirtySeason = true;
    }
    return i;
  }

  _rebuildItems() {
    let n = 0;
    for (const list of this.patches.values()) n += list.length;
    const X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n), R = new Float32Array(n), S = new Float32Array(n), K = new Int32Array(n);
    let i = 0;
    for (const list of this.patches.values()) {
      for (const p of list) {
        const ki = this._kind(p.species, ((p.variant ?? 0) % VARIANTS + VARIANTS) % VARIANTS);
        if (ki < 0) continue;
        X[i] = p.x ?? p.e ?? 0; Z[i] = p.z ?? -(p.n ?? 0); Y[i] = p.y ?? 0; R[i] = p.rot ?? 0; S[i] = p.scale ?? 1; K[i] = ki; i++;
      }
    }
    this.items = { X, Y, Z, R, S, K, n: i };
    // chunks
    const cs = this.chunkSize, map = new Map();
    for (let j = 0; j < i; j++) {
      const cx = Math.floor(X[j] / cs), cz = Math.floor(Z[j] / cs);
      const key = cx * 73856093 ^ cz * 19349663;
      let c = map.get(key);
      if (!c) { c = { cx, cz, idx: [], tier: -1, x: (cx + 0.5) * cs, z: (cz + 0.5) * cs, y: 0, top: 0 }; map.set(key, c); }
      c.idx.push(j); c.y += Y[j];
    }
    this.chunks = [...map.values()];
    for (const c of this.chunks) { c.idx = Int32Array.from(c.idx); c.y /= c.idx.length; }
    this.stats.plants = i;
    if (!this._dirtySeason) this._chunkTris();
    this._dirtyItems = false; this._dirtyTiers = true;
  }

  _rebuildSeason() {
    const t0 = performance.now();
    const clim = this.climate;
    let tris = 0;
    for (const k of this.kinds) {
      k.state = plantState(k.sp, this.doy, clim.elevation, k.u, this.table, clim);
      k.present = !!k.state.present;
      k.release = k.state.release > 0.02 && k.sp.seedhead?.particle ? k.state.release : 0;
      const gen = generatePlant(k.sp, { seed: k.variant, state: k.state, snow: this.snow });
      k.size = plantSize(k.sp, k.variant);
      k.top = Math.max(0.05, gen.height); k.rad = Math.max(0.03, gen.radius, gen.height * 0.3);
      if (!gen.tris) k.present = false;
      if (k.geo) k.geo.dispose();
      k.geo = k.present ? plantGeometry(gen) : null;
      if (k.mesh) { k.mesh.geometry = k.geo || new THREE.BufferGeometry(); }
      k.tris = gen.tris; tris += gen.tris;
      let c = plantColor(k.sp, k.state);
      if (c && this.snow) c = lerp3(c, [0.92, 0.94, 0.97], 0.35 * this.snow);
      k.color = c ? [s2l(c[0]), s2l(c[1]), s2l(c[2])] : null;
    }
    this.stats.buildMs = Math.round(performance.now() - t0);
    this.stats.kinds = this.kinds.length;
    this._bakeAtlas();
    if (this.items) this._chunkTris();
    this._dirtySeason = false; this._dirtyTiers = true;
  }

  /** Render every present species variant into the card atlas (side view, unlit vertex colors). */
  _bakeAtlas() {
    const r = this.renderer;
    if (!r || !this.tiers.near.enabled) return;
    const t0 = performance.now();
    if (!this.atlasRT) {
      this.atlasRT = new THREE.WebGLRenderTarget(ATLAS, ATLAS, { depthBuffer: true, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    }
    const rt = this.atlasRT;
    const scene = new THREE.Scene();
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    scene.add(mesh);
    const cam = new THREE.OrthographicCamera(-1, 1, 1, 0, 0.01, 50);
    cam.position.set(0, 0, 20); cam.lookAt(0, 0, 0);
    const prevRT = r.getRenderTarget(), prevAuto = r.autoClear;
    const prevClear = new THREE.Color(); r.getClearColor(prevClear); const prevAlpha = r.getClearAlpha();
    r.setRenderTarget(rt); r.setClearColor(0x000000, 0);
    rt.scissorTest = false; rt.viewport.set(0, 0, ATLAS, ATLAS); r.setRenderTarget(rt); r.clear();
    r.autoClear = false;
    // two cells per kind, side by side in one row: side view (even cell), top view (odd cell)
    let cell = 0;
    const topCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 50);
    topCam.position.set(0, 20, 0); topCam.up.set(0, 0, -1); topCam.lookAt(0, 0, 0);
    for (const k of this.kinds) {
      k.cell = -1;
      if (!k.present || !k.geo || cell + 1 >= GRID * GRID) continue;
      k.cell = cell;
      const cx = cell % GRID, cy = Math.floor(cell / GRID);
      cell += 2;
      const R = Math.max(k.rad, k.top * 0.25), H = k.top * 1.03;
      k.w = 2 * R; k.h = H;
      mesh.geometry = k.geo;
      cam.left = -R; cam.right = R; cam.top = H; cam.bottom = 0; cam.updateProjectionMatrix();
      rt.viewport.set(cx * CELL, cy * CELL, CELL, CELL);
      rt.scissor.set(cx * CELL, cy * CELL, CELL, CELL); rt.scissorTest = true;
      r.setRenderTarget(rt);
      r.render(scene, cam);
      topCam.left = -R; topCam.right = R; topCam.top = R; topCam.bottom = -R; topCam.updateProjectionMatrix();
      rt.viewport.set((cx + 1) * CELL, cy * CELL, CELL, CELL);
      rt.scissor.set((cx + 1) * CELL, cy * CELL, CELL, CELL);
      r.setRenderTarget(rt);
      r.render(scene, topCam);
    }
    rt.scissorTest = false;
    r.autoClear = prevAuto;
    let tex = rt.texture;
    if (this.atlasReadback !== false) {
      // read back once, bleed colors into transparent texels (so mip edges stay plant-colored), build mipmaps
      const buf = new Uint8Array(ATLAS * ATLAS * 4);
      r.readRenderTargetPixels(rt, 0, 0, ATLAS, ATLAS, buf);
      dilate(buf, ATLAS, 2);
      if (this.atlasTex && this.atlasTex.isDataTexture) { this.atlasTex.image.data.set(buf); this.atlasTex.needsUpdate = true; }
      else {
        this.atlasTex = new THREE.DataTexture(buf, ATLAS, ATLAS, THREE.RGBAFormat);
        this.atlasTex.generateMipmaps = true; this.atlasTex.minFilter = THREE.LinearMipmapLinearFilter;
        this.atlasTex.magFilter = THREE.LinearFilter; this.atlasTex.anisotropy = 4; this.atlasTex.needsUpdate = true;
      }
      tex = this.atlasTex;
    }
    r.setRenderTarget(prevRT); r.setClearColor(prevClear, prevAlpha);
    mesh.geometry = new THREE.BufferGeometry(); mat.dispose();
    this.cardMaterial.map = tex; this.cardMaterial.needsUpdate = true;
    this.stats.bakeMs = Math.round(performance.now() - t0);
  }

  _walkMesh(k, need) {
    if (k.mesh && k.cap >= need) return k.mesh;
    let cap = 16; while (cap < need) cap *= 2;
    if (k.mesh) { this.group.remove(k.mesh); k.mesh.dispose(); }
    const m = new THREE.InstancedMesh(k.geo || new THREE.BufferGeometry(), this.walkMaterial, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; m.count = 0; m.visible = false; m.name = 'plants-walk:' + k.key;
    this.group.add(m);
    k.mesh = m; k.cap = cap;
    return m;
  }

  _chunkTris() {
    const K = this.items.K;
    for (const c of this.chunks) { let t = 0; for (const j of c.idx) { const k = this.kinds[K[j]]; if (k.present) t += k.tris; } c.tris = t; }
  }

  _assignTiers(camera) {
    const T = this.tiers;
    camera.updateMatrixWorld();
    this._m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._m4);
    const cp = camera.getWorldPosition(new THREE.Vector3());
    const cs = this.chunkSize, rad = cs * 0.7072 + 3;
    const sphere = new THREE.Sphere();
    const order = [];
    let culled = 0;
    for (const c of this.chunks) {
      const d = Math.max(0, Math.hypot(c.x - cp.x, c.y - cp.y, c.z - cp.z) - rad);
      sphere.center.set(c.x, c.y + 1, c.z); sphere.radius = rad;
      c.d = d;
      if (!this._frustum.intersectsSphere(sphere)) { c.want = -1; culled += c.idx.length; continue; }
      c.want = T.walking.enabled && d < T.walking.far ? 0 : T.near.enabled && d < T.near.far ? 1 : T.mid.enabled && d < T.mid.far ? 2 : -1;
      if (c.want >= 0) order.push(c);
    }
    order.sort((a, b) => a.d - b.d);
    const used = [0, 0, 0];
    const max = [T.walking.max, T.near.max, T.mid.max];
    let wtris = 0;
    const maxTris = T.walking.maxTris ?? Infinity;
    let changed = false;
    for (const c of this.chunks) if (c.want === -1 && c.tier !== -1) { c.tier = -1; changed = true; }
    for (const c of order) {
      let t = c.want;
      if (t === 0 && wtris + c.tris > maxTris) t = 1;
      while (t >= 0 && t <= 2 && (used[t] + c.idx.length > max[t] || !T[TIER_NAMES[t]].enabled)) t++;
      if (t > 2) t = -1;
      if (t >= 0) used[t] += c.idx.length;
      if (t === 0) wtris += c.tris;
      if (t !== c.tier) { c.tier = t; changed = true; }
    }
    this.stats.culled = culled;
    return changed;
  }

  _fillBuffers() {
    const { X, Y, Z, R, S, K } = this.items;
    const kinds = this.kinds;
    // count walking per kind
    for (const k of kinds) k.count = 0;
    let nNear = 0, nMid = 0;
    for (const c of this.chunks) {
      if (c.tier === 0) for (const j of c.idx) kinds[K[j]].count++;
      else if (c.tier === 1) nNear += c.idx.length;
      else if (c.tier === 2) nMid += c.idx.length;
    }
    // walking
    let walking = 0, wtris = 0;
    for (const k of kinds) {
      if (!k.present || !k.count) { if (k.mesh) { k.mesh.count = 0; k.mesh.visible = false; } k.fill = 0; continue; }
      this._walkMesh(k, k.count); k.fill = 0;
    }
    this.emitters.length = 0;
    for (const c of this.chunks) {
      if (c.tier !== 0) continue;
      for (const j of c.idx) {
        const k = kinds[K[j]];
        if (!k.present) continue;
        const a = k.mesh.instanceMatrix.array, o = k.fill * 16;
        const s = S[j], cr = Math.cos(R[j]) * s, sr = Math.sin(R[j]) * s;
        a[o] = cr; a[o + 1] = 0; a[o + 2] = -sr; a[o + 3] = 0;
        a[o + 4] = 0; a[o + 5] = s; a[o + 6] = 0; a[o + 7] = 0;
        a[o + 8] = sr; a[o + 9] = 0; a[o + 10] = cr; a[o + 11] = 0;
        a[o + 12] = X[j]; a[o + 13] = Y[j]; a[o + 14] = Z[j]; a[o + 15] = 1;
        k.fill++;
        if (k.release && this.emitters.length < 4000) this.emitters.push(X[j], Y[j] + k.top * s * 0.9, Z[j], k.release);
      }
    }
    for (const k of kinds) {
      if (!k.mesh || !k.present || !k.fill) continue;
      k.mesh.count = k.fill; k.mesh.visible = this.tiers.walking.enabled; k.mesh.instanceMatrix.needsUpdate = true;
      walking += k.fill; wtris += k.fill * k.tris;
    }
    // near: cards
    let near = 0;
    if (nNear && this.cardMaterial.map) {
      if (!this.cards || this.cardCap < nNear) {
        let cap = 256; while (cap < nNear) cap *= 2;
        if (this.cards) { this.group.remove(this.cards); this.cards.dispose(); }
        const geo = this.cardGeo.clone();
        this.cellAttr = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute('iCell', this.cellAttr);
        this.cards = new THREE.InstancedMesh(geo, this.cardMaterial, cap);
        this.cards.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.cards.frustumCulled = false; this.cards.name = 'plants-near';
        this.group.add(this.cards); this.cardCap = cap;
      }
      const a = this.cards.instanceMatrix.array, ca = this.cellAttr.array;
      const pad = 1 / ATLAS, span = CELL / ATLAS - 2 * pad;
      for (const c of this.chunks) {
        if (c.tier !== 1) continue;
        for (const j of c.idx) {
          const k = kinds[K[j]];
          if (!k.present || k.cell < 0) continue;
          const s = S[j], W = k.w * s, Hh = k.h * s, cr = Math.cos(R[j]), sr = Math.sin(R[j]);
          const o = near * 16;
          a[o] = cr * W; a[o + 1] = 0; a[o + 2] = -sr * W; a[o + 3] = 0;
          a[o + 4] = 0; a[o + 5] = Hh; a[o + 6] = 0; a[o + 7] = 0;
          a[o + 8] = sr * W; a[o + 9] = 0; a[o + 10] = cr * W; a[o + 11] = 0;
          a[o + 12] = X[j]; a[o + 13] = Y[j]; a[o + 14] = Z[j]; a[o + 15] = 1;
          const cx = k.cell % GRID, cy = Math.floor(k.cell / GRID);
          ca[near * 4] = cx * CELL / ATLAS + pad; ca[near * 4 + 1] = cy * CELL / ATLAS + pad; ca[near * 4 + 2] = span; ca[near * 4 + 3] = CELL / ATLAS;
          near++;
        }
      }
      this.cards.count = near; this.cards.instanceMatrix.needsUpdate = true; this.cellAttr.needsUpdate = true;
    }
    if (this.cards) this.cards.visible = near > 0 && this.tiers.near.enabled;
    // mid: speckle
    let mid = 0;
    if (nMid) {
      if (this.midCap < nMid) {
        let cap = 1024; while (cap < nMid) cap *= 2;
        const g = this.midPoints.geometry;
        this.midPos = new Float32Array(cap * 3); this.midCol = new Float32Array(cap * 3); this.midSize = new Float32Array(cap);
        g.setAttribute('position', new THREE.BufferAttribute(this.midPos, 3).setUsage(THREE.DynamicDrawUsage));
        g.setAttribute('color', new THREE.BufferAttribute(this.midCol, 3).setUsage(THREE.DynamicDrawUsage));
        g.setAttribute('size', new THREE.BufferAttribute(this.midSize, 1).setUsage(THREE.DynamicDrawUsage));
        this.midCap = cap;
      }
      const sz = this.tiers.mid.size ?? 1;
      for (const c of this.chunks) {
        if (c.tier !== 2) continue;
        for (const j of c.idx) {
          const k = kinds[K[j]];
          if (!k.present || !k.color) continue;
          const o = mid * 3, jit = 0.9 + 0.2 * ((j * 2654435761 >>> 0) / 4294967296);
          this.midPos[o] = X[j]; this.midPos[o + 1] = Y[j] + k.top * S[j] * 0.45; this.midPos[o + 2] = Z[j];
          this.midCol[o] = k.color[0] * jit; this.midCol[o + 1] = k.color[1] * jit; this.midCol[o + 2] = k.color[2] * jit;
          this.midSize[mid] = Math.max(k.w ?? k.rad * 2, k.top) * S[j] * 0.5 * sz;
          mid++;
        }
      }
      const g = this.midPoints.geometry;
      g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; g.attributes.size.needsUpdate = true;
      g.setDrawRange(0, mid);
    }
    this.midPoints.visible = mid > 0 && this.tiers.mid.enabled;
    Object.assign(this.stats, { walking, near, mid, walkingTris: wtris });
    this.stats.rebuilds++;
  }

  _applyVisibility() {
    for (const k of this.kinds) if (k.mesh) k.mesh.visible = this.tiers.walking.enabled && k.mesh.count > 0;
    if (this.cards) this.cards.visible = this.tiers.near.enabled && this.cards.count > 0;
    this.midPoints.visible = this.tiers.mid.enabled && this.midPoints.geometry.drawRange.count > 0;
    this.seedPoints.visible = this.tiers.particles.enabled;
  }

  _updateLight(camera, renderer) {
    // match the speckle to how Lambert lights an upward-facing surface under the given lights
    if (!this.lights.length) return;
    const L = new THREE.Vector3();
    for (const l of this.lights) {
      if (l.isHemisphereLight) L.add(new THREE.Vector3(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity * 0.85));
      else if (l.isDirectionalLight) {
        const d = new THREE.Vector3().subVectors(l.position, l.target.position).normalize();
        L.add(new THREE.Vector3(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity * Math.max(0.2, d.y * 0.75)));
      } else if (l.isAmbientLight) L.add(new THREE.Vector3(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity));
    }
    this.midMaterial.uniforms.uLight.value.copy(L.multiplyScalar(1 / Math.PI));
  }

  _particles(dt, t) {
    const P = this.tiers.particles;
    const n = Math.min(P.max, this.pLife.length);
    const em = this.emitters, ne = em.length / 4;
    if (!P.enabled || !ne) { this.seedPoints.geometry.setDrawRange(0, 0); this.stats.particles = 0; return; }
    const [dx, dz] = downwind(this.wind.direction);
    const sp = this.wind.speed;
    const r = this.pRand;
    const pos = this.pPos, vel = this.pVel, life = this.pLife;
    const target = Math.min(n, Math.round(n * Math.min(1, ne / 40)));
    for (let i = 0; i < target; i++) {
      if (life[i] <= 0) {
        const e = Math.floor(r() * ne) * 4;
        if (r() > em[e + 3]) { life[i] = 0.2 * r(); pos[i * 3 + 1] = -1000; continue; }
        pos[i * 3] = em[e] + (r() - 0.5) * 0.2; pos[i * 3 + 1] = em[e + 1]; pos[i * 3 + 2] = em[e + 2] + (r() - 0.5) * 0.2;
        vel[i * 3] = 0; vel[i * 3 + 1] = 0.1 + 0.2 * r(); vel[i * 3 + 2] = 0;
        life[i] = 4 + 8 * r();
      }
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      const turb = Math.sin(t * 1.3 + i * 1.7 + x * 0.5) * 0.4 + Math.sin(t * 2.1 + i * 0.9) * 0.25;
      const tx = dx * sp * 0.55 + turb * 0.3 * dz, tz = dz * sp * 0.55 - turb * 0.3 * dx;
      vel[i * 3] += (tx - vel[i * 3]) * Math.min(1, dt * 1.5);
      vel[i * 3 + 2] += (tz - vel[i * 3 + 2]) * Math.min(1, dt * 1.5);
      vel[i * 3 + 1] += ((0.12 * Math.sin(t * 0.7 + i) - 0.05) - vel[i * 3 + 1]) * Math.min(1, dt);
      pos[i * 3] = x + vel[i * 3] * dt; pos[i * 3 + 1] = Math.max(0.02, y + vel[i * 3 + 1] * dt); pos[i * 3 + 2] = z + vel[i * 3 + 2] * dt;
      life[i] -= dt;
    }
    this.seedPoints.geometry.attributes.position.needsUpdate = true;
    this.seedPoints.geometry.setDrawRange(0, target);
    this.stats.particles = target;
  }

  /**
   * Call every frame. camera: the view camera; t: clock in seconds (drives wind); dt: seconds since last frame.
   */
  frame(camera, t = 0, dt = 1 / 60) {
    if (this._dirtyItems) this._rebuildItems();
    if (this._dirtySeason) this._rebuildSeason();
    this.uniforms.uTime.value = t;
    const r = this.renderer;
    if (r) {
      const h = r.getDrawingBufferSize(new THREE.Vector2()).y;
      const fov = camera.isPerspectiveCamera ? camera.fov : 50;
      this.midMaterial.uniforms.uScale.value = h / (2 * Math.tan((fov * Math.PI) / 360));
    }
    this.midMaterial.uniforms.uFar.value = this.tiers.mid.far;
    this._updateLight(camera, r);
    const cp = camera.getWorldPosition(new THREE.Vector3());
    const q = camera.getWorldQuaternion(new THREE.Quaternion());
    if (this._dirtyTiers || cp.distanceTo(this._lastCam) > 1.0 || q.angleTo(this._lastQuat) > 0.06) {
      this._lastCam.copy(cp); this._lastQuat.copy(q);
      const changed = this._assignTiers(camera);
      if (changed || this._dirtyTiers) this._fillBuffers();
      this._dirtyTiers = false;
    }
    this._particles(Math.min(0.1, dt), t);
  }

  /** Draw calls this field adds (visible meshes). */
  drawCalls() {
    let n = 0;
    for (const k of this.kinds) if (k.mesh && k.mesh.visible && k.mesh.count) n++;
    if (this.cards && this.cards.visible) n++;
    if (this.midPoints.visible) n++;
    if (this.seedPoints.visible && this.stats.particles) n++;
    return n;
  }

  dispose() {
    for (const k of this.kinds) { if (k.mesh) k.mesh.dispose(); if (k.geo) k.geo.dispose(); }
    if (this.cards) this.cards.dispose();
    this.atlasRT?.dispose(); this.atlasTex?.dispose();
    this.walkMaterial.dispose(); this.cardMaterial.dispose(); this.midMaterial.dispose();
    this.midPoints.geometry.dispose(); this.seedPoints.geometry.dispose();
  }
}

// bleed RGB of opaque texels into transparent neighbors (alpha stays 0)
function dilate(buf, size, passes) {
  for (let p = 0; p < passes; p++) {
    const src = buf.slice();
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        if (src[i + 3] > 0 || (p > 0 && (src[i] | src[i + 1] | src[i + 2]))) continue;
        let r = 0, g = 0, b = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
          const j = (yy * size + xx) * 4;
          if (src[j + 3] > 0 || (src[j] | src[j + 1] | src[j + 2])) { r += src[j]; g += src[j + 1]; b += src[j + 2]; n++; }
        }
        if (n) { buf[i] = r / n; buf[i + 1] = g / n; buf[i + 2] = b / n; }
      }
    }
  }
}
