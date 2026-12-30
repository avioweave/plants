// Procedural plant geometry. Pure: no three.js, no DOM, so it runs in node (tests) and in workers.
//
// generatePlant(sp, { seed, state, height, spread, climb }) builds one plant as flat triangle arrays: position,
// normal, color (sRGB 0..1), flex (bend, flutter per vertex for the wind shader). Stems are thin tubes, leaves,
// petals and grass blades are bent ribbons with parametric outlines, flower centers are cones, florets, berries and
// seed puffs are small polyhedra. Structure comes only from (species, seed): every element draws from its own
// random stream, so the season (state) changes sizes, colors and which parts show, never where they are.

import { mulberry32, hash32, hashString } from './random.js';
import { hexRgb, lerp3 } from './phenology.js';

// ---------------------------------------------------------------- small vector helpers (arrays of 3)
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;
const UP = [0, 1, 0];
const TAU = Math.PI * 2;
// direction from azimuth (radians, 0 = +x) and elevation above horizontal (radians)
const dirAE = (az, el) => [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];
// rotate v around unit axis k by angle a (Rodrigues)
function rot(v, k, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)));
}
function perp(d) {
  const s = cross(d, UP);
  return len(s) < 1e-4 ? [1, 0, 0] : norm(s);
}
const shade = (c, f) => [c[0] * f, c[1] * f, c[2] * f];

// ---------------------------------------------------------------- leaf / petal outlines, t = 0 base .. 1 tip
export const OUTLINES = {
  lanceolate: (t) => Math.sin(Math.PI * Math.pow(t, 0.7)),
  ovate: (t) => Math.sin(Math.PI * Math.pow(t, 0.55)),
  heart: (t) => Math.sin(Math.PI * Math.pow(0.28 + 0.72 * t, 0.85)),
  blade: (t) => (t < 0.85 ? 1 - 0.25 * t : (1 - t) * 5.3),
  spiny: (t) => Math.sin(Math.PI * Math.pow(t, 0.7)) * (0.5 + 0.5 * Math.abs(Math.sin(t * 7 * Math.PI))),
  toothed: (t) => Math.sin(Math.PI * Math.pow(t, 1.35)) * (0.45 + 0.55 * Math.abs(Math.sin(t * 6 * Math.PI))),
  lobed: (t) => Math.sin(Math.PI * Math.pow(t, 0.75)) * (0.7 + 0.3 * Math.abs(Math.sin(t * 5 * Math.PI))),
  round: (t) => Math.sqrt(Math.max(0, Math.sin(Math.PI * t))),
  petal: (t) => Math.sin(Math.PI * Math.pow(t, 0.6)),
  strap: (t) => (t < 0.8 ? 1 : (1 - t) * 5),
  lacy: (t) => Math.sin(Math.PI * Math.pow(t, 0.7)) * (0.55 + 0.45 * Math.abs(Math.sin(t * 9 * Math.PI))),
  auricled: (t) => (t < 0.18 ? 0.75 + t : Math.sin(Math.PI * Math.pow(t, 0.6))),
};

// ---------------------------------------------------------------- geometry accumulator (non-indexed triangles)
class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; this.fl = []; }
  vert(p, n, c, fl) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.c.push(c[0], c[1], c[2]); this.fl.push(fl); }
  tri(a, b, c, na, nb, nc, ca, cb, cc, fl) {
    // keep the winding on the side the normals face: three.js flips normals of back faces on double-sided
    // materials, so a mismatch would light the triangle from behind (dark petals seen from above)
    const f = cross(sub(b, a), sub(c, a));
    if (f[0] * (na[0] + nb[0] + nc[0]) + f[1] * (na[1] + nb[1] + nc[1]) + f[2] * (na[2] + nb[2] + nc[2]) < 0) {
      this.vert(a, na, ca, fl); this.vert(c, nc, cc, fl); this.vert(b, nb, cb, fl);
      return;
    }
    this.vert(a, na, ca, fl); this.vert(b, nb, cb, fl); this.vert(c, nc, cc, fl);
  }
  get tris() { return this.p.length / 9; }
}

// strip along pts with half-widths ws in direction sides; normals ns; colors cs
function strip(g, pts, sides, ws, ns, cs, fl, fold = 0) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const L0 = sub(pts[i], mul(sides[i], ws[i])), R0 = add(pts[i], mul(sides[i], ws[i]));
    const L1 = sub(pts[i + 1], mul(sides[i + 1], ws[i + 1])), R1 = add(pts[i + 1], mul(sides[i + 1], ws[i + 1]));
    if (fold > 0) {
      // V-fold along the midrib: the midrib sits lower than the edges, two half strips
      const M0 = sub(pts[i], mul(ns[i], fold * ws[i])), M1 = sub(pts[i + 1], mul(ns[i + 1], fold * ws[i + 1]));
      g.tri(L0, M0, M1, ns[i], ns[i], ns[i + 1], cs[i], cs[i], cs[i + 1], fl);
      g.tri(L0, M1, L1, ns[i], ns[i + 1], ns[i + 1], cs[i], cs[i + 1], cs[i + 1], fl);
      g.tri(M0, R0, R1, ns[i], ns[i], ns[i + 1], cs[i], cs[i], cs[i + 1], fl);
      g.tri(M0, R1, M1, ns[i], ns[i + 1], ns[i + 1], cs[i], cs[i + 1], cs[i + 1], fl);
    } else {
      g.tri(L0, R0, R1, ns[i], ns[i], ns[i + 1], cs[i], cs[i], cs[i + 1], fl);
      g.tri(L0, R1, L1, ns[i], ns[i + 1], ns[i + 1], cs[i], cs[i + 1], cs[i + 1], fl);
    }
  }
}

/**
 * A bent ribbon leaf/petal/blade. base: start point; dir: initial unit direction; L: length; W: max half-width;
 * outline(t) 0..1; droop: tip drop as a share of L; color (and tip color); segs; side: optional width direction.
 */
function ribbon(g, base, dir, L, W, outline, o = {}) {
  const segs = o.segs ?? 4, droop = o.droop ?? 0.2, fl = o.flutter ?? 1;
  let side = o.side ? norm(o.side) : perp(dir);
  if (o.twist) side = rot(side, dir, o.twist);
  const c0 = o.color, c1 = o.tip || o.color;
  const pts = [], sides = [], ws = [], ns = [], cs = [];
  const curl = o.curl ?? 0;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    let p = add(add(base, mul(dir, L * t)), [0, -droop * L * t * t, 0]);
    if (curl) p = add(p, mul(cross(side, dir), curl * L * t * t));
    const tan = norm(add(mul(dir, L), [0, -2 * droop * L * t, 0]));
    let n = norm(cross(side, tan));
    if (n[1] < 0 && !o.keepNormal) n = mul(n, -1);
    pts.push(p); sides.push(side); ws.push(Math.max(0, W * outline(t))); ns.push(n);
    cs.push(lerp3(c0, c1, t));
  }
  strip(g, pts, sides, ws, ns, cs, fl, o.fold ?? 0);
  return pts[pts.length - 1];
}

/** Tube through points with radii, `sides` faces (3 = cheapest). */
function tube(g, pts, radii, color, sides = 3, fl = 0.05, color2 = null) {
  const rings = [];
  for (let i = 0; i < pts.length; i++) {
    const t = norm(i + 1 < pts.length ? sub(pts[i + 1], pts[i]) : sub(pts[i], pts[i - 1]));
    const a = perp(t), b = cross(t, a);
    const ring = [];
    for (let k = 0; k < sides; k++) {
      const ang = (k / sides) * TAU;
      const nrm = add(mul(a, Math.cos(ang)), mul(b, Math.sin(ang)));
      ring.push([add(pts[i], mul(nrm, radii[i])), nrm]);
    }
    rings.push(ring);
  }
  for (let i = 0; i + 1 < rings.length; i++) {
    const ca = color2 ? lerp3(color, color2, i / (rings.length - 1)) : color;
    const cb = color2 ? lerp3(color, color2, (i + 1) / (rings.length - 1)) : color;
    for (let k = 0; k < sides; k++) {
      const k2 = (k + 1) % sides;
      const [p00, n00] = rings[i][k], [p01, n01] = rings[i][k2], [p10, n10] = rings[i + 1][k], [p11, n11] = rings[i + 1][k2];
      g.tri(p00, p10, p11, n00, n10, n11, ca, cb, cb, fl);
      g.tri(p00, p11, p01, n00, n11, n01, ca, cb, ca, fl);
    }
  }
}

/** Octahedron blob (8 triangles): florets, berries, seed tufts. sy stretches it vertically. */
function blob(g, c, r, color, fl = 0.4, sy = 1, axis = null) {
  let v = [[r, 0, 0], [-r, 0, 0], [0, r * sy, 0], [0, -r * sy, 0], [0, 0, r], [0, 0, -r]];
  if (axis) {
    // align the y axis with `axis`
    const k = cross(UP, axis); const s = len(k);
    if (s > 1e-4) { const a = Math.atan2(s, dot(UP, axis)); const kk = mul(k, 1 / s); v = v.map((q) => rot(q, kk, a)); }
  }
  const P = v.map((q) => add(c, q));
  const F = [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5]];
  for (const [a, b, d] of F) {
    const n = norm(cross(sub(P[b], P[a]), sub(P[d], P[a])));
    g.tri(P[a], P[b], P[d], n, n, n, color, color, color, fl);
  }
}

/** Low UV sphere (puffs, globes). */
function sphere(g, c, r, color, fl = 0.3, seg = 6, rings = 4, sy = 1, color2 = null) {
  const pt = (i, j) => { const th = (j / rings) * Math.PI, ph = (i / seg) * TAU; const n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]; return [add(c, [n[0] * r, n[1] * r * sy, n[2] * r]), n]; };
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
    const [a, na] = pt(i, j), [b, nb] = pt(i + 1, j), [d, nd] = pt(i, j + 1), [e, ne] = pt(i + 1, j + 1);
    const ca = color2 ? lerp3(color, color2, j / rings) : color, cb = color2 ? lerp3(color, color2, (j + 1) / rings) : color;
    if (j > 0) g.tri(a, d, b, na, nd, nb, ca, cb, ca, fl);
    if (j < rings - 1) g.tri(b, d, e, nb, nd, ne, ca, cb, cb, fl);
  }
}

/** Cone or flared cup from base point along axis: r0 at base, r1 at the mouth (open). */
function cone(g, base, axis, L, r0, r1, color, sides = 6, fl = 0.5, color2 = null) {
  const t = norm(axis), a = perp(t), b = cross(t, a);
  const tip = add(base, mul(t, L));
  for (let k = 0; k < sides; k++) {
    const a0 = (k / sides) * TAU, a1 = ((k + 1) / sides) * TAU;
    const d0 = add(mul(a, Math.cos(a0)), mul(b, Math.sin(a0))), d1 = add(mul(a, Math.cos(a1)), mul(b, Math.sin(a1)));
    const p00 = add(base, mul(d0, r0)), p01 = add(base, mul(d1, r0)), p10 = add(tip, mul(d0, r1)), p11 = add(tip, mul(d1, r1));
    const cb = color2 || color;
    g.tri(p00, p10, p11, d0, d0, d1, color, cb, cb, fl);
    if (r0 > 1e-5) g.tri(p00, p11, p01, d0, d1, d1, color, cb, color, fl);
  }
}

/** Flower disc / cone center: a fan with a raised apex. */
function disc(g, c, up, r, h, color, sides = 7, fl = 0.4) {
  const a = perp(up), b = cross(up, a);
  const apex = add(c, mul(up, h));
  for (let k = 0; k < sides; k++) {
    const a0 = (k / sides) * TAU, a1 = ((k + 1) / sides) * TAU;
    const p0 = add(c, add(mul(a, Math.cos(a0) * r), mul(b, Math.sin(a0) * r)));
    const p1 = add(c, add(mul(a, Math.cos(a1) * r), mul(b, Math.sin(a1) * r)));
    const n = norm(cross(sub(p1, apex), sub(p0, apex)));
    const nn = dot(n, up) < 0 ? mul(n, -1) : n;
    g.tri(apex, p1, p0, nn, nn, nn, color, color, color, fl);
  }
}

// a curved path of n+1 points from base along dir with a gravity/bend term
function arc(base, dir, L, bend, n = 4, bendDir = [0, -1, 0]) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push(add(add(base, mul(dir, L * t)), mul(bendDir, bend * L * t * t))); }
  return pts;
}

// ---------------------------------------------------------------- defaults
const DEFAULT_STATE = {
  present: true, form: 'growing', grow: 1, leafAmt: 1, leaf: [0.32, 0.45, 0.2], stem: [0.32, 0.45, 0.2],
  flower: 1, budding: 0, flowerColor: [1, 1, 1], seed: 0, ripe: 0, seedColor: [0.45, 0.36, 0.25],
  release: 0, released: 0, progress: 0, dry: 0, flop: 0, age: 0,
};

const STIFF = { upright: 1.0, clump: 1.25, fern: 0.75, rosette: 0.45, creeping: 0.3, trillium: 0.8, umbrella: 0.7, vine: 0.35 };

/** Nominal size of a plant variant: { height, spread } in meters, from the species ranges and the seed. */
export function plantSize(sp, seed = 0) {
  const r = mulberry32(hash32(hashString(sp.key), seed >>> 0, 0x5153));
  const a = r(), b = r();
  if (sp.form === 'vine') return { height: sp.height_m[0] * (0.8 + 0.6 * a), spread: lerp(sp.spread_m[0], sp.spread_m[1], b) };
  return { height: lerp(sp.height_m[0], sp.height_m[1], a), spread: lerp(sp.spread_m[0], sp.spread_m[1], b) };
}

/**
 * Build one plant.
 *  sp: species entry; options: seed (variant), state (plantState(...) output; default: summer, in flower),
 *  height, spread (m; default plantSize), climb (vines: height in m to climb a post at the origin, 0 = sprawl on
 *  the ground), supportRadius (m, default 0.12), detail (0.4..1.5 element count multiplier), snow (0..1)
 * Returns { position, normal, color, flex (Float32Arrays: 3, 3, 3, 2 per vertex), tris, height, radius }.
 * Empty arrays when the plant has nothing above ground (state.present false).
 */
export function generatePlant(sp, o = {}) {
  const seed = (o.seed ?? 0) >>> 0;
  const st = { ...DEFAULT_STATE, ...(o.state || {}) };
  const size = plantSize(sp, seed);
  const H = o.height ?? size.height, Wd = o.spread ?? size.spread;
  const detail = Math.max(0.3, Math.min(2, o.detail ?? 1));
  const g = new Geo();
  const base = hash32(hashString(sp.key), seed);
  const rng = (...tags) => mulberry32(hash32(base, ...tags));
  const P = { sp, st, H, Wd, g, rng, detail, climb: o.climb ?? 0, supportRadius: o.supportRadius ?? 0.12 };
  if (st.present !== false) {
    const f = sp.form;
    if (f === 'upright') buildUpright(P);
    else if (f === 'rosette') buildRosette(P);
    else if (f === 'creeping') buildCreeping(P);
    else if (f === 'clump') buildClump(P);
    else if (f === 'fern') buildFern(P);
    else if (f === 'trillium') buildTrillium(P);
    else if (f === 'umbrella') buildUmbrella(P);
    else if (f === 'vine') buildVine(P);
    else throw new Error('avioweave-plants: unknown form ' + f);
  }
  return finish(g, sp, H, o.snow ?? 0, P.climb);
}

function finish(g, sp, H, snow, climb) {
  const n = g.p.length / 3;
  const position = new Float32Array(g.p), normal = new Float32Array(g.n), color = new Float32Array(g.c);
  const flex = new Float32Array(n * 2);
  let top = 0, rad = 0;
  for (let i = 0; i < n; i++) { top = Math.max(top, position[i * 3 + 1]); rad = Math.max(rad, Math.hypot(position[i * 3], position[i * 3 + 2])); }
  const Href = Math.max(0.2, climb > 0 ? Math.min(top, 1.2) : top);
  const stiff = STIFF[sp.form] ?? 1;
  const vineClimb = climb > 0;
  for (let i = 0; i < n; i++) {
    const y = position[i * 3 + 1];
    const h = clamp01(y / Href);
    flex[i * 2] = vineClimb ? 0.08 * g.fl[i] : Math.pow(h, 1.5) * stiff;
    flex[i * 2 + 1] = g.fl[i];
    // cheap ambient occlusion: lower parts of a clump are darker
    const ao = 0.62 + 0.38 * Math.pow(clamp01(y / Math.max(0.06, top * 0.7)), 0.7);
    let r = color[i * 3] * ao, gg = color[i * 3 + 1] * ao, b = color[i * 3 + 2] * ao;
    if (snow > 0) {
      const ny = normal[i * 3 + 1];
      const s = snow * clamp01((Math.abs(ny) - 0.35) * 1.6) * 0.85;
      r = lerp(r, 0.93, s); gg = lerp(gg, 0.95, s); b = lerp(b, 0.98, s);
    }
    color[i * 3] = r; color[i * 3 + 1] = gg; color[i * 3 + 2] = b;
  }
  return { position, normal, color, flex, tris: n / 3, height: top, radius: rad };
}

// ---------------------------------------------------------------- colors per element
function jitter(c, r, amt = 0.08) {
  const f = 1 - amt + 2 * amt * r();
  return [c[0] * f, c[1] * f * (1 - amt * 0.3 + amt * 0.6 * r()), c[2] * f];
}
const GREEN = [0.36, 0.5, 0.25];

// ---------------------------------------------------------------- leaves
function leafOutline(shape) {
  return OUTLINES[shape] || OUTLINES.lanceolate;
}

/** One leaf of the species' type at base going along dir. scale multiplies the species leaf length. */
function drawLeaf(P, base, dir, scale, r, o = {}) {
  const { sp, st, g } = P;
  const lf = sp.leaf || {};
  const L = (lf.length_m || 0.08) * scale;
  if (L < 0.003) return;
  const dried = st.form === 'stalk';
  let col = jitter(st.leaf, r);
  if (o.color) col = o.color;
  const tip = lf.glaucous ? shade(col, 1.08) : shade(col, 1.06);
  const droop = (o.droop ?? 0.25) + (dried ? 0.35 : 0);
  const shape = lf.shape;
  // species width = full leaf width / length; defaults by outline
  const W = (L * (lf.width ?? (shape === 'toothed' ? 0.3 : shape === 'ovate' ? 0.5 : shape === 'spiny' ? 0.45 : 0.3))) / 2;
  const fold = dried ? 0.5 : 0.25;
  const side = o.side;
  if (shape === 'pinnate') return pinnate(P, base, dir, L, r, col, droop, o);
  if (shape === 'palmate5') return compound(P, base, dir, L, r, col, 5, 'ovate', o);
  if (shape === 'trifoliate') return compound(P, base, dir, L, r, col, 3, lf.chevron ? 'round' : 'ovate', o);
  if (shape === 'peltate') return peltate(P, base, L * 0.5, r, col);
  const outline = leafOutline(shape === 'spiny' ? 'spiny' : shape === 'toothed' ? 'toothed' : shape === 'heart' ? 'heart' : shape === 'lobed' ? 'lobed' : shape === 'ovate' ? 'ovate' : 'lanceolate');
  const w = shape === 'heart' || shape === 'lobed' ? L * 0.5 : W;
  ribbon(g, base, dir, L * (dried ? 0.8 : 1), w * (dried ? 0.55 : 1), outline, { color: col, tip, droop, segs: L > 0.08 ? 4 : 3, fold, side, flutter: 1, curl: dried ? 0.25 : 0 });
}

function pinnate(P, base, dir, L, r, col, droop, o) {
  const { sp, g } = P;
  const fine = sp.key === 'queen_annes_lace' || sp.key === 'common_ragweed';
  const pairs = fine ? 5 : 4;
  const side = perp(dir);
  const up = norm(cross(side, dir));
  const pts = arc(base, dir, L, droop * 0.6, pairs + 1);
  tube(g, pts, pts.map((_, i) => 0.0012 * (1 - i / (pts.length))), shade(col, 0.85), 3, 0.6);
  for (let k = 1; k <= pairs; k++) {
    const p = pts[k];
    const t = k / (pairs + 1);
    const ll = L * (fine ? 0.32 : 0.36) * (1 - 0.45 * t);
    for (const s of [-1, 1]) {
      const d = norm(add(add(mul(side, s), mul(dir, 0.55)), mul(up, 0.1)));
      ribbon(g, p, d, ll, ll * (fine ? 0.3 : 0.3), fine ? OUTLINES.lacy : OUTLINES.ovate, { color: jitter(col, r, 0.05), droop: 0.15, segs: 2, side: dir, flutter: 1 });
    }
  }
  const tipP = pts[pts.length - 1];
  ribbon(g, tipP, dir, L * 0.3, L * 0.09, fine ? OUTLINES.lacy : OUTLINES.ovate, { color: col, droop: 0.15, segs: 2, flutter: 1 });
}

function compound(P, base, dir, L, r, col, n, shape, o) {
  const { g, sp } = P;
  // petiole then leaflets fanned in the leaf plane (facing up)
  const petiole = L * 0.6;
  const pd = o.petioleDir || norm(add(dir, [0, 0.6, 0]));
  const tip = add(base, mul(pd, petiole));
  tube(g, [base, add(base, mul(pd, petiole * 0.5)), tip], [0.0016, 0.0013, 0.001], shade(col, 0.8), 3, 0.5);
  const fwd = norm([dir[0], 0, dir[2]]);
  const sideA = perp(fwd);
  const spreadA = n === 5 ? 1.25 : 1.05;
  for (let k = 0; k < n; k++) {
    const a = n === 1 ? 0 : -spreadA + (2 * spreadA * k) / (n - 1);
    let d = rot(fwd, UP, a);
    const ll = L * (n === 3 ? (k === 1 ? 0.95 : 0.8) : 1 - 0.35 * Math.abs(a) / spreadA);
    let start = tip;
    if (n === 3 && k === 1 && !sp.leaf?.chevron) start = add(tip, mul(fwd, L * 0.12));     // poison ivy: middle leaflet on a longer stalk
    d = norm(add(d, [0, o.facing ?? -0.08, 0]));
    const c = sp.leaf?.chevron ? col : jitter(col, r, 0.06);
    ribbon(g, start, d, ll * (sp.leaf?.chevron ? 0.5 : 0.85), ll * (sp.leaf?.chevron ? 0.24 : 0.24), OUTLINES[shape] || OUTLINES.ovate,
      { color: c, tip: sp.leaf?.chevron ? shade(c, 1.25) : shade(c, 1.05), droop: 0.12, segs: 3, fold: 0.2, flutter: 1, side: rot(sideA, UP, a) });
  }
}

function peltate(P, c, R, r, col) {
  const { g } = P;
  const lobes = 7, N = lobes * 4;
  const ring = [];
  for (let i = 0; i <= N; i++) {
    const th = (i / N) * TAU;
    const rr = R * (0.55 + 0.45 * Math.pow(Math.abs(Math.cos((lobes * th) / 2)), 0.6)) * (0.92 + 0.16 * r());
    const droop = 0.35 * rr * rr / R;
    ring.push(add(c, [Math.cos(th) * rr, -droop, Math.sin(th) * rr]));
  }
  const top = add(c, [0, R * 0.04, 0]);
  for (let i = 0; i < N; i++) {
    const n = norm(cross(sub(ring[i + 1], top), sub(ring[i], top)));
    const nn = n[1] < 0 ? mul(n, -1) : n;
    g.tri(top, ring[i + 1], ring[i], nn, nn, nn, shade(col, 1.04), col, col, 1);
  }
}

// ---------------------------------------------------------------- flowers and seed heads
/**
 * Draw one inflorescence of the species at pos facing `up`. kind: 'flower' | 'bud' | 'seed'.
 * size: meters across. Returns nothing; adds triangles.
 */
function drawHead(P, pos, up, size, kind, r, o = {}) {
  const { sp, st, g } = P;
  const F = sp.flower || {}, SH = sp.seedhead || {};
  const fc = jitter(st.flowerColor, r, 0.05);
  const center = F.center ? hexRgb(F.center) : shade(fc, 0.6);
  const dried = st.form === 'stalk';
  const seedC = lerp3(lerp3(GREEN, st.seedColor, 0.5), st.seedColor, st.ripe);
  if (kind === 'bud') {
    const bc = sp.colors.bud ? hexRgb(sp.colors.bud) : lerp3(GREEN, fc, 0.25);
    if (F.type === 'bell') { for (let i = 0; i < 4; i++) blob(g, add(pos, [(r() - 0.5) * size * 2, -r() * size, (r() - 0.5) * size * 2]), size * 0.25, bc, 0.6); return; }
    blob(g, pos, Math.max(0.003, size * 0.12), bc, 0.5, 1.3, up);
    return;
  }
  const type = kind === 'seed' ? (SH.type || 'none') : F.type;
  const col = kind === 'seed' ? seedC : fc;
  switch (type) {
    case 'ray': {
      const petals = Math.min(F.petals || 12, Math.round(22 * P.detail));
      const dr = size * (F.cone > 0.5 ? 0.17 : 0.13);
      disc(g, pos, up, dr, size * (F.cone || 0) * 0.35, center, 7);
      const side = perp(up), fwd = cross(up, side);
      const droop = F.droop || 0;
      const pl = size * 0.5 - dr * 0.4;
      const pw = Math.min(pl * 0.33, (TAU * (dr + pl * 0.5)) / petals * 0.55);
      const tipC = F.bicolor ? hexRgb(F.bicolor) : shade(col, 1.06);
      for (let k = 0; k < petals; k++) {
        const a = (k / petals) * TAU + r() * 0.15;
        const radial = add(mul(side, Math.cos(a)), mul(fwd, Math.sin(a)));
        const d = norm(add(mul(radial, Math.cos(droop * 1.25)), mul(up, -Math.sin(droop * 1.25) + 0.08)));
        const b = add(pos, mul(radial, dr * 0.7));
        ribbon(g, b, d, pl * (0.9 + 0.2 * r()), pw, F.toothed ? OUTLINES.strap : OUTLINES.petal,
          { color: col, tip: tipC, droop: 0.06 + droop * 0.2, segs: 2, flutter: 0.8, side: cross(up, radial) });
      }
      return;
    }
    case 'cone': {
      const dr = size * (F.cone > 0.5 ? 0.2 : 0.15);
      disc(g, pos, up, dr, size * Math.max(0.25, (F.cone || 0.3)) * 0.45, dried ? shade(st.seedColor, 0.9) : seedC, 7);
      if (!dried && st.ripe < 0.6) {
        // a few withered rays hang on early
        const side = perp(up), fwd = cross(up, side);
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * TAU; const radial = add(mul(side, Math.cos(a)), mul(fwd, Math.sin(a)));
          ribbon(g, add(pos, mul(radial, dr * 0.7)), norm(add(radial, [0, -1.4, 0])), size * 0.25, size * 0.04, OUTLINES.petal, { color: lerp3(fc, [0.45, 0.35, 0.25], 0.7), droop: 0.1, segs: 2 });
        }
      }
      return;
    }
    case 'umbel': case 'nest': case 'bulbils': {
      if (type === 'bulbils') { for (let i = 0; i < 7; i++) blob(g, add(pos, [(r() - 0.5) * size * 0.5, r() * size * 0.25, (r() - 0.5) * size * 0.5]), size * 0.12, jitter(seedC, r), 0.4); return; }
      if (F.drooping && kind !== 'seed') {
        // milkweed: a loose ball of drooping florets on a short stalk
        const n = 14;
        for (let i = 0; i < n; i++) {
          const a = i * 2.39996, el = -0.2 - 0.9 * (i / n);
          const d = dirAE(a, el);
          blob(g, add(pos, mul(d, size * 0.36)), size * 0.11, jitter(col, r, 0.06), 0.5);
        }
        blob(g, pos, size * 0.24, shade(col, 0.85), 0.4);
        return;
      }
      if (F.dome > 0.5 && kind !== 'seed') {
        const n = 12;
        for (let i = 0; i < n; i++) { const d = dirAE(i * 2.39996, 0.15 + 1.2 * (i / n)); blob(g, add(pos, mul(d, size * 0.3)), size * 0.13, jitter(col, r, 0.06), 0.5); }
        return;
      }
      // flat lace umbel (Queen Anne's lace, butterfly weed) or the curled bird's nest in seed
      const n = Math.round(12 * P.detail);
      const side = perp(up), fwd = cross(up, side);
      const nest = type === 'nest';
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + r() * 0.3;
        const rr = size * 0.42 * (nest ? 0.55 : 0.6 + 0.4 * r());
        const radial = add(mul(side, Math.cos(a)), mul(fwd, Math.sin(a)));
        const h = nest ? size * 0.28 : (F.dome || 0) * size * 0.15 * (1 - rr / (size * 0.42));
        const c = add(add(pos, mul(radial, rr)), mul(up, h));
        const ucol = jitter(col, r, 0.04);
        disc(g, c, nest ? norm(add(up, mul(radial, -1.2))) : up, size * (nest ? 0.07 : 0.1), size * 0.03, ucol, 6, 0.5);
        if (!nest) tube(g, [pos, c], [0.0007, 0.0006], shade(GREEN, 0.9), 3, 0.4);
      }
      if (!nest) disc(g, add(pos, mul(up, size * 0.05)), up, size * 0.1, size * 0.04, jitter(col, r, 0.03), 6, 0.5);
      if (!nest && F.center && sp.key === 'queen_annes_lace' && r() < 0.6) blob(g, add(pos, mul(up, size * 0.07)), size * 0.03, center, 0.4);
      return;
    }
    case 'dome': {
      const n = Math.round(26 * P.detail);
      for (let i = 0; i < n; i++) {
        const d = dirAE(i * 2.39996, 0.25 + 1.25 * Math.sqrt(i / n));
        const c = add(pos, [d[0] * size * 0.45, d[1] * size * 0.22, d[2] * size * 0.45]);
        blob(g, c, size * (kind === 'seed' ? 0.07 : 0.08) * (0.8 + 0.4 * r()), jitter(col, r, 0.07), 0.5);
      }
      return;
    }
    case 'cyme': {
      const n = Math.round(16 * P.detail);
      for (let i = 0; i < n; i++) {
        const a = i * 2.39996, rr = size * 0.45 * Math.sqrt((i + 0.5) / n);
        const c = add(pos, [Math.cos(a) * rr, size * 0.06 * (1 - rr / (size * 0.45)) + r() * size * 0.04, Math.sin(a) * rr]);
        tube(g, [pos, c], [0.0008, 0.0006], shade(GREEN, 0.85), 3, 0.4);
        blob(g, c, size * 0.045, jitter(col, r, 0.06), 0.5, 1.2);
      }
      return;
    }
    case 'plume': {
      // goldenrod: arching branches with florets on the upper side
      const nb = Math.round(10 * P.detail);
      const stemDir = norm(up);
      for (let b = 0; b < nb; b++) {
        const t = b / nb;
        const a = b * 2.39996 + r() * 0.4;
        const bp = add(pos, mul(stemDir, -size * 0.55 * t));
        const out = dirAE(a, 0.65 - 0.35 * t);
        const L = size * (0.35 + 0.45 * t) * (0.85 + 0.3 * r());
        const pts = arc(bp, out, L, 0.45, 4);
        tube(g, pts, pts.map(() => 0.0012), shade(st.stem, 1.0), 3, 0.6);
        for (let k = 1; k <= 4; k++) {
          const q = pts[k];
          blob(g, add(q, [0, size * 0.03, 0]), size * (kind === 'seed' ? 0.055 : 0.045), jitter(col, r, 0.06), 0.6, 1.3);
          if (P.detail > 0.8) blob(g, add(q, [size * 0.03, size * 0.05, -size * 0.02]), size * 0.035, jitter(col, r, 0.06), 0.6);
        }
      }
      return;
    }
    case 'puffs': {
      blob(g, pos, size * 0.22, jitter(col, r, 0.05), 0.5);
      return;
    }
    case 'head': {
      if (F.globe || (kind === 'seed' && sp.key === 'white_clover')) {
        sphere(g, pos, size * 0.5, col, 0.6, 6, 4, 0.9, kind === 'seed' ? shade(col, 0.8) : shade(col, 0.92));
        return;
      }
      // bergamot: a core with shaggy tubular florets
      blob(g, pos, size * 0.2, shade(col, 0.8), 0.4);
      const n = Math.round(12 * P.detail);
      for (let k = 0; k < n; k++) {
        const d = dirAE((k / n) * TAU + r() * 0.3, 0.15 + 0.7 * r());
        ribbon(g, add(pos, mul(d, size * 0.12)), d, size * 0.42, size * 0.035, OUTLINES.strap, { color: jitter(col, r, 0.06), droop: 0.3, segs: 2, flutter: 0.8 });
      }
      blob(g, add(pos, mul(up, -size * 0.12)), size * 0.18, lerp3(GREEN, col, 0.3), 0.3);
      return;
    }
    case 'ball': {
      sphere(g, pos, size * 0.22, dried ? st.seedColor : seedC, 0.4, 6, 4);
      return;
    }
    case 'thistle': {
      sphere(g, pos, size * 0.26, [0.36, 0.45, 0.28], 0.4, 6, 4, 1.1);
      const n = Math.round(16 * P.detail);
      for (let k = 0; k < n; k++) {
        const d = norm(add(up, mul(dirAE((k / n) * TAU, 0), 0.25 + 0.35 * r())));
        ribbon(g, add(pos, mul(up, size * 0.15)), d, size * 0.6, size * 0.07, OUTLINES.strap, { color: jitter(col, r, 0.06), droop: 0.05, segs: 2, flutter: 0.6 });
      }
      return;
    }
    case 'puff': {
      // Seed clock / thistledown. Lewis: this used to be one low-poly opaque sphere ("solid white ball"), which
      // can't look fuzzy/translucent and sways as one rigid lump. Instead draw the pappus as individual thin
      // filaments radiating from the receptacle (Fibonacci-sphere directions, so the silhouette stays a ball):
      // gaps between them let light through (no shrinking "fuzzy" sphere trick needed) and each filament's own
      // tip height feeds the shared wind shader's per-vertex height-based lean (src/wind.js plantSway: sway
      // grows with y), so filaments leaning up catch more wind than ones pointing down or sideways - the clock
      // visibly deforms in wind instead of translating as a unit. Detached seeds drifting away are the separate
      // floating-seed particle system (PlantField, seedhead.particle: 'pappus').
      const left = 1 - (st.released || 0) * 0.92;
      const isThistle = sp.key === 'bull_thistle';
      if (isThistle) sphere(g, pos, size * 0.3, [0.42, 0.42, 0.3], 0.4, 6, 4, 1.1);
      const headC = isThistle ? add(pos, mul(up, size * 0.35)) : pos;
      if (left > 0.08) {
        const base = dried ? [0.8, 0.78, 0.72] : [0.95, 0.94, 0.9];
        const R = size * 0.46;
        const n = Math.max(10, Math.round(26 * P.detail));
        for (let k = 0; k < n; k++) {
          // even coverage of the sphere so the shape doesn't depend on `left`, only how many filaments survive
          const t2 = (k + 0.5) / n;
          const phi = Math.acos(1 - 2 * t2), theta = k * 2.399963;
          const d = [Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta)];
          if (r() > left) continue;                                 // seeds blow away one by one, not shrink together
          const len = R * (0.8 + 0.35 * r());
          const stalk = add(headC, mul(d, size * 0.03));
          const tip = add(headC, mul(d, len));
          const c = jitter(base, r, 0.025);
          tube(g, [stalk, tip], [size * 0.007, size * 0.0009], c, 3, 1.3, c);
          blob(g, tip, size * 0.016, c, 1.5, 1, d);                  // the tiny parachute at the tip
        }
      } else blob(g, headC, size * 0.08, [0.5, 0.4, 0.3], 0.3);
      return;
    }
    case 'spike': {
      // a raceme of florets along the top of the stem, pointing out and up (cardinal flower) / green spikes (ragweed)
      const n = Math.round((F.green ? 6 : 16) * P.detail);
      const axis = norm(up);
      for (let k = 0; k < n; k++) {
        const t = k / n;
        const c = add(pos, mul(axis, -size * t));
        if (F.green || kind === 'seed') { blob(g, c, size * 0.04, jitter(col, r, 0.08), 0.6, 1.6, axis); continue; }
        const out = norm(add(dirAE(k * 2.39996, 0.4), mul(axis, 0.3)));
        ribbon(g, c, out, size * 0.14, size * 0.03, OUTLINES.petal, { color: jitter(col, r, 0.05), droop: 0.05, segs: 2, flutter: 0.6 });
        ribbon(g, c, norm(add(out, [0, 0.9, 0])), size * 0.1, size * 0.025, OUTLINES.petal, { color: jitter(col, r, 0.05), droop: 0.02, segs: 2, flutter: 0.6 });
      }
      return;
    }
    case 'rat_tail': {
      const axis = norm(up);
      const pts = [pos, add(pos, mul(axis, size * 0.5)), add(pos, mul(axis, size))];
      tube(g, pts, [0.0035, 0.003, 0.0012], jitter(col, r, 0.05), 4, 0.6);
      return;
    }
    case 'bell': {
      const n = Math.round(5 * P.detail);
      for (let k = 0; k < n; k++) {
        const a = k * 2.39996;
        const d = dirAE(a, -0.2);
        const attach = add(pos, mul(d, size * (0.6 + 0.8 * r())));
        tube(g, [pos, add(attach, [0, size * 0.3, 0]), attach], [0.0012, 0.001, 0.0008], shade(GREEN, 0.9), 3, 0.5);
        const axis = norm([d[0] * 0.3, -1, d[2] * 0.3]);
        const isBud = r() < 0.25 * (1 - st.flower) && sp.colors.bud;
        if (isBud) blob(g, attach, size * 0.3, hexRgb(sp.colors.bud), 0.5, 1.4, axis);
        else cone(g, attach, axis, size, size * 0.15, size * 0.38, shade(col, 0.92), 6, 0.6, col);
      }
      return;
    }
    case 'cup': {
      const n = F.petals || 5;
      const side = perp(up), fwd = cross(up, side);
      const lift = sp.key === 'large_flowered_trillium' ? 0.55 : sp.key === 'bloodroot' ? 0.35 : 0.5;
      const age = clamp01(st.age || 0);
      const c = sp.colors.age && age > 0.5 ? lerp3(col, hexRgb(sp.colors.age), (age - 0.5) * 1.6) : col;
      const wide = n <= 3 ? 0.42 : n <= 6 ? 0.3 : 0.16;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU + r() * 0.1;
        const radial = add(mul(side, Math.cos(a)), mul(fwd, Math.sin(a)));
        const d = norm(add(mul(radial, Math.cos(lift)), mul(up, Math.sin(lift))));
        ribbon(g, pos, d, size * 0.5, size * 0.5 * wide, OUTLINES.petal, { color: jitter(c, r, 0.03), droop: n <= 3 ? -0.15 : 0.02, segs: 3, fold: 0.15, flutter: 0.7, side: cross(up, radial), keepNormal: false });
      }
      if (n <= 3) {
        for (let k = 0; k < 3; k++) {
          const a = ((k + 0.5) / 3) * TAU;
          const radial = add(mul(side, Math.cos(a)), mul(fwd, Math.sin(a)));
          ribbon(g, pos, norm(add(radial, mul(up, 0.2))), size * 0.35, size * 0.06, OUTLINES.petal, { color: GREEN, droop: 0.05, segs: 2 });
        }
      }
      blob(g, add(pos, mul(up, size * 0.06)), size * 0.07, center, 0.4);
      return;
    }
    case 'violet': {
      const side = perp(up), fwd = norm(cross(up, side));
      const face = norm(add(fwd, mul(UP, 0.25)));
      const right = norm(cross(UP, face));
      const angles = [1.2, 1.9, 0.2, 2.9, -1.57];
      for (let k = 0; k < 5; k++) {
        const a = angles[k];
        const d = norm(add(add(mul(right, Math.cos(a)), mul(UP, Math.sin(a))), mul(face, 0.25)));
        ribbon(g, pos, d, size * (k === 4 ? 0.55 : 0.45), size * 0.18, OUTLINES.petal, { color: jitter(col, r, 0.04), tip: shade(col, 1.08), droop: 0.0, segs: 2, flutter: 0.7, side: cross(face, d), keepNormal: true });
      }
      blob(g, add(pos, mul(face, size * 0.03)), size * 0.06, center, 0.4);
      return;
    }
    case 'pouch': case 'capsule': {
      const axis = norm(add(up, [0, -1.6, 0]));
      if (type === 'capsule') { blob(g, pos, size * 0.25, seedC, 0.5, 2.2, norm(add(up, [0.3, 0, 0]))); return; }
      tube(g, [pos, add(pos, mul(axis, size * 0.25))], [0.0006, 0.0005], GREEN, 3, 0.7);
      cone(g, add(pos, mul(axis, size * 0.25)), norm(add(axis, [0.35, 0.4, 0])), size, size * 0.42, size * 0.15, col, 6, 0.8, shade(col, 1.1));
      return;
    }
    case 'raceme': case 'berries': {
      // pokeweed raceme (white flowers, then purple-black berries on a magenta stalk); vine berry clusters
      const stalkC = SH.stalk ? hexRgb(SH.stalk) : shade(GREEN, 0.8);
      if (sp.key === 'pokeweed') {
        const dir = norm(add(up, [0, kind === 'seed' ? -1.6 : -0.6, 0]));
        const pts = arc(pos, dir, size, 0.3, 5);
        tube(g, pts, pts.map(() => 0.0018), kind === 'seed' ? stalkC : shade(GREEN, 0.9), 3, 0.7);
        for (let k = 1; k <= Math.round(12 * P.detail); k++) {
          const t = k / (13 * P.detail);
          const q = pts[Math.min(5, Math.floor(t * 5))];
          const off = dirAE(k * 2.39996, 0);
          if (kind === 'seed') sphere(g, add(q, mul(off, size * 0.06)), size * 0.045, st.ripe > 0.6 ? jitter(hexRgb('#2a1030'), r, 0.1) : lerp3(GREEN, [0.5, 0.15, 0.35], st.ripe), 0.6, 5, 3);
          else blob(g, add(q, mul(off, size * 0.05)), size * 0.035, jitter(col, r, 0.03), 0.6);
        }
        return;
      }
      const n = sp.key === 'japanese_honeysuckle' ? 2 : 6;
      for (let k = 0; k < n; k++) {
        const off = add(dirAE(k * 2.39996, -0.6 - 0.4 * r()), [0, 0, 0]);
        const q = add(pos, mul(off, size * (0.25 + 0.2 * r())));
        if (n > 2) tube(g, [pos, q], [0.0009, 0.0007], stalkC, 3, 0.6);
        sphere(g, q, size * 0.1, jitter(seedC, r, 0.08), 0.5, 5, 3);
      }
      return;
    }
    case 'berry': {
      const isMay = sp.key === 'mayapple';
      sphere(g, pos, size * (isMay ? 0.4 : 0.22), lerp3(GREEN, st.seedColor, st.ripe), 0.4, 6, 4, isMay ? 1.25 : 1);
      return;
    }
    case 'pod': case 'pods': {
      // milkweed pods (warty, split to release silk) / trumpet creeper's long pods
      const long = type === 'pods';
      const L = long ? 0.13 : 0.09, R = long ? 0.008 : 0.016;
      const dir = norm(add(up, long ? [0.2, -1.4, 0] : [0.25, 0.2, 0]));
      const pts = arc(pos, dir, L, 0.1, 4);
      const radii = pts.map((_, i) => R * Math.sin(Math.PI * (0.12 + 0.76 * i / 4)));
      tube(g, pts, radii, lerp3([0.42, 0.5, 0.3], st.seedColor, st.ripe), 5, 0.4);
      if (!long && (st.released > 0.05 || st.release > 0.05)) {
        const fluff = (1 - (st.released || 0)) * 0.9 + 0.1;
        blob(g, pts[2], R * 1.8 * fluff, [0.96, 0.95, 0.92], 0.8, 1.6, dir);
      }
      return;
    }
    case 'trumpet': {
      const n = Math.round(5 * P.detail);
      for (let k = 0; k < n; k++) {
        const d = norm(add(dirAE(k * 2.39996 + r(), 0.35 + 0.4 * r()), mul(up, 0.2)));
        cone(g, add(pos, mul(d, size * 0.15)), d, size, size * 0.07, size * 0.22, shade(col, 0.85), 6, 0.6, col);
      }
      return;
    }
    case 'honeysuckle': {
      for (let k = 0; k < 2; k++) {
        const d = norm(add(dirAE(r() * TAU, 0.3), mul(up, 0.4)));
        const c = k === 0 ? col : lerp3(col, hexRgb('#f0dc8a'), 0.7 * r());
        ribbon(g, pos, d, size, size * 0.06, OUTLINES.strap, { color: c, droop: 0.2, segs: 2, flutter: 0.8 });
        ribbon(g, add(pos, mul(d, size * 0.8)), norm(add(d, [0, -0.8, 0])), size * 0.35, size * 0.08, OUTLINES.petal, { color: c, droop: 0.1, segs: 2, flutter: 0.8 });
      }
      return;
    }
    case 'cattail': {
      // female spike (green, then brown, then fluffing out), male spike above (pollen) early
      const axis = norm(up);
      const fluff = 1 + 0.6 * (st.released || 0) * (kind === 'seed' ? 1 : 0);
      const c = kind === 'seed' ? lerp3(st.seedColor, [0.86, 0.82, 0.74], (st.released || 0) * 0.8) : lerp3([0.35, 0.42, 0.22], [0.4, 0.33, 0.2], 0.4);
      const pts = [pos, add(pos, mul(axis, size * 0.5)), add(pos, mul(axis, size))];
      const R = size * 0.085 * fluff;
      tube(g, pts, [R * 0.8, R, R * 0.85], c, 6, 0.3);
      const capTop = add(pos, mul(axis, size));
      if (kind !== 'seed' && st.flower > 0.2) tube(g, [capTop, add(capTop, mul(axis, size * 0.15)), add(capTop, mul(axis, size * 0.7))], [0.004, 0.006, 0.004], F.pollen ? hexRgb(F.pollen) : col, 5, 0.4);
      else tube(g, [capTop, add(capTop, mul(axis, size * 0.6))], [0.002, 0.0008], shade(c, 0.8), 3, 0.4);
      return;
    }
    case 'rush_tuft': {
      for (let k = 0; k < 6; k++) blob(g, add(pos, [(r() - 0.5) * size, (r() - 0.3) * size, (r() - 0.5) * size]), size * 0.18, jitter(col, r, 0.1), 0.4, 1.4);
      return;
    }
    case 'panicle': {
      const fluffy = F.fluffy || SH.fluffy;
      const axis = norm(up);
      if (F.airy || SH.airy) {
        const nb = Math.round(9 * P.detail);
        for (let b = 0; b < nb; b++) {
          const t = b / nb;
          const bp = add(pos, mul(axis, -size * 0.7 * t));
          const d = norm(add(dirAE(b * 2.39996, 0), mul(axis, 1.2 + t)));
          const L = size * (0.25 + 0.35 * (1 - Math.abs(t - 0.4)));
          const pts = arc(bp, d, L, 0.2, 2);
          ribbon(g, bp, d, L, 0.0009, OUTLINES.strap, { color: shade(col, 0.8), droop: 0.2, segs: 2, flutter: 1 });
          for (let k = 1; k <= 2; k++) blob(g, pts[k], 0.004, jitter(col, r, 0.1), 1, 1.6, d);
        }
        return;
      }
      // little bluestem / broomsedge: fluffy tufts along the upper culm
      const n = 5;
      for (let k = 0; k < n; k++) {
        const c = add(pos, mul(axis, -size * k * 0.55));
        const d = norm(add(dirAE(k * 2.39996, 0.6), mul(axis, 0.6)));
        const tuftC = kind === 'seed' || fluffy ? lerp3(col, [0.9, 0.88, 0.84], kind === 'seed' ? 0.5 : 0.15) : col;
        blob(g, add(c, mul(d, size * 0.2)), size * (kind === 'seed' ? 0.16 : 0.1), jitter(tuftC, r, 0.06), 1, 3, d);
      }
      return;
    }
    case 'oats': {
      // nodding panicle of flat spikelets (sea oats)
      const axis = norm(add(up, [0.6, -0.9, 0]));
      const pts = arc(pos, axis, size, 0.25, 4);
      tube(g, pts, pts.map(() => 0.0012), shade(col, 0.8), 3, 1);
      for (let k = 1; k <= Math.round(14 * P.detail); k++) {
        const q = pts[Math.min(4, Math.ceil(k / 3.5))];
        const d = norm(add([0, -1, 0], mul(dirAE(k * 2.39996, 0), 0.5)));
        const sl = add(q, mul(dirAE(k * 2.39996, 0), 0.008));
        ribbon(g, sl, d, 0.032, 0.009, OUTLINES.ovate, { color: jitter(col, r, 0.06), droop: 0, segs: 2, flutter: 1, keepNormal: true, side: dirAE(k * 2.39996 + 1.57, 0) });
      }
      return;
    }
    case 'haze': {
      // muhly: a cloud of hair-fine panicle branches
      const n = Math.round(8 * P.detail);
      for (let k = 0; k < n; k++) {
        const d = norm(add(dirAE(k * 2.39996 + r(), 0.3 + 0.6 * r()), mul(up, 0.8)));
        const L = size * (0.5 + 0.5 * r());
        const tip = ribbon(g, pos, d, L, 0.0018, OUTLINES.strap, { color: jitter(col, r, 0.08), droop: 0.25, segs: 3, flutter: 1, twist: r() * 3 });
        blob(g, tip, 0.006, jitter(col, r, 0.08), 1);
      }
      return;
    }
    case 'fertile': case 'none': case 'none_small': default:
      return;
  }
}

/** Which kind of head to show at an inflorescence with random hr: 'flower' | 'bud' | 'seed' | null. */
function headKind(st, hr, sp) {
  if (st.form === 'stalk') return sp.seedhead?.type && sp.seedhead.type !== 'none' ? 'seed' : null;
  if (st.form === 'rosette' || st.form === 'bare') return null;
  if (st.flower > 0 && hr < Math.min(1, st.flower * 1.15)) return 'flower';
  if (st.seed > 0 && hr < Math.min(1, st.seed * 1.1) && sp.seedhead?.type !== 'none') return 'seed';
  if (st.budding > 0.05 && hr < st.budding * 1.2) return 'bud';
  if (st.flower > 0 && st.seed > 0) return 'seed';
  return null;
}

// ---------------------------------------------------------------- forms
function buildUpright(P) {
  const { sp, st, H, Wd, g, rng } = P;
  const lf = sp.leaf || {}, F = sp.flower || {};
  const R0 = rng(1);
  const stalk = st.form === 'stalk';
  const single = sp.key === 'pokeweed' || sp.key === 'joe_pye_weed' || sp.key === 'ironweed';
  const nStems = Math.max(single ? 1 : 2, Math.min(single ? 4 : 8, Math.round((Wd / (single ? 0.25 : 0.11)) * (0.7 + 0.6 * R0()))));
  const headsTotal = Math.round(lerp(F.heads?.[0] ?? 1, F.heads?.[1] ?? 1, R0()));
  const perStem = Math.max(1, Math.ceil(headsTotal / nStems));
  const basal = lf.arrangement === 'basal';
  const thick = sp.key === 'pokeweed' ? 0.011 : Math.min(0.007, Math.max(0.0016, H * 0.0035));
  // basal rosette leaves (chicory, coreopsis, cardinal flower's low leaves)
  if (basal || st.form === 'rosette') {
    const nb = Math.round(lerp(5, 9, R0()));
    for (let i = 0; i < nb; i++) {
      const r = rng(3, i);
      if (!stalk && r() > (st.form === 'rosette' ? 1 : st.leafAmt + 0.2)) continue;
      const d = dirAE(i * 2.39996 + r() * 0.5, 0.35 + 0.4 * r());
      drawLeaf(P, [d[0] * 0.01, 0.005, d[2] * 0.01], d, 1.3 * (0.8 + 0.4 * r()) * Math.max(0.5, st.grow), r, { droop: 0.3 });
    }
  }
  if (st.form === 'rosette') return;
  const grow = st.grow;
  for (let s = 0; s < nStems; s++) {
    const r = rng(2, s);
    const hs = H * (0.72 + 0.28 * r()) * grow;
    const az = r() * TAU;
    const lean = (0.04 + 0.16 * r()) * (nStems > 1 ? 1 : 0.4) + (stalk ? 0.05 : 0);
    const off = nStems > 1 ? Wd * 0.12 * r() : 0;
    const b0 = [Math.cos(az) * off, 0, Math.sin(az) * off];
    const bendAz = az + (r() - 0.5);
    const pts = [];
    const n = 5;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const sway = Math.sin(t * Math.PI) * 0.03 * hs * (r() - 0.5);
      pts.push([b0[0] + Math.cos(bendAz) * (Math.sin(lean) * hs * t * t + sway), hs * t * Math.cos(lean * t), b0[2] + Math.sin(bendAz) * (Math.sin(lean) * hs * t * t + sway)]);
    }
    const stemC = jitter(st.stem, r, 0.05);
    tube(P.g, pts, pts.map((_, i) => thick * (1 - 0.6 * (i / n))), stemC, thick > 0.006 ? 4 : 3, 0.1);
    const at = (t) => {
      const f = t * n, i = Math.min(n - 1, Math.floor(f)), u = f - i;
      return add(pts[i], mul(sub(pts[i + 1], pts[i]), u));
    };
    // stem leaves
    const L = (lf.length_m || 0.08);
    const internode = L * (lf.dense ? 0.38 : basal ? 1.1 : 0.62);
    const nodes = Math.max(2, Math.min(Math.round((lf.dense ? 26 : 16) * P.detail), Math.floor((H * 0.8) / internode)));
    const per = lf.arrangement === 'opposite' ? 2 : lf.arrangement === 'whorl' ? (lf.whorl || 3) : 1;
    for (let k = 0; k < nodes; k++) {
      const rk = rng(4, s, k);
      const t = 0.06 + 0.8 * (k / nodes);
      const p = at(t);
      for (let j = 0; j < per; j++) {
        const keep = rk();
        // lower leaves drop first in fall; dried stalks keep a few shriveled ones
        if (keep > st.leafAmt * 1.25 - (1 - t) * 0.35) continue;
        const phi = per === 1 ? k * 2.39996 + s : (j / per) * TAU + (k % 2) * (Math.PI / per);
        const el = 0.25 + 0.5 * t + (rk() - 0.5) * 0.2;
        const d = dirAE(phi + (rk() - 0.5) * 0.3, el);
        const scale = (basal ? 0.5 : lerp(1.25, 0.6, t)) * (0.5 + 0.5 * grow) * (0.85 + 0.3 * rk());
        drawLeaf(P, p, d, scale, rk, { droop: 0.25 + 0.2 * (1 - t) });
      }
    }
    // inflorescences
    if (grow < 0.55) continue;
    const top = pts[n];
    const topDir = norm(sub(pts[n], pts[n - 1]));
    if (F.type === 'plume' || F.type === 'dome' || F.type === 'cyme') {
      const hr = rng(5, s, 0)();
      const kind = headKind(st, hr, sp);
      if (kind) drawHead(P, kind === 'bud' ? top : add(top, mul(topDir, F.type === 'plume' ? 0 : 0.01)), topDir, (F.size_m || 0.2) * (kind === 'bud' ? 0.4 : 1), kind === 'bud' ? 'bud' : kind, rng(6, s, 0));
      continue;
    }
    if (F.type === 'spike') {
      const hr = rng(5, s, 0)();
      const kind = headKind(st, hr, sp);
      if (kind === 'bud') drawHead(P, top, topDir, 0.03, 'bud', rng(6, s, 0));
      else if (kind) drawHead(P, top, topDir, F.size_m || 0.2, kind, rng(6, s, 0));
      if (F.green && perStem > 1) {
        // ragweed: spikes on side branches too
        for (let h = 1; h < perStem; h++) {
          const rh = rng(7, s, h); const t = 0.55 + 0.4 * (h / perStem);
          const bp = at(t); const d = norm(add(dirAE(h * 2.39996, 0.9), [0, 0.6, 0]));
          const tip = add(bp, mul(d, H * 0.15));
          tube(g, [bp, tip], [thick * 0.5, thick * 0.3], stemC, 3, 0.3);
          const k2 = headKind(st, rh(), sp);
          if (k2 && k2 !== 'bud') drawHead(P, add(tip, mul(d, F.size_m * 0.9)), d, F.size_m * 0.9, k2, rh);
        }
      }
      continue;
    }
    if (F.type === 'raceme') {
      for (let h = 0; h < perStem; h++) {
        const rh = rng(7, s, h);
        const t = 0.6 + 0.38 * (h / perStem);
        const bp = at(t);
        const kind = headKind(st, rh(), sp);
        if (kind) drawHead(P, bp, dirAE(h * 2.39996 + s, 0.5), F.size_m, kind === 'bud' ? 'flower' : kind, rh);
      }
      continue;
    }
    // milkweed: umbels from the upper leaf axils, pods later
    if (F.axils) {
      for (let h = 0; h < perStem; h++) {
        const rh = rng(7, s, h);
        const t = 0.55 + 0.35 * (h / perStem);
        const bp = at(t);
        const d = norm(add(dirAE(h * 2.39996 + 1, 0.2), [0, 0.3, 0]));
        const kind = headKind(st, rh(), sp);
        if (!kind) continue;
        const hp = add(bp, mul(d, 0.05));
        tube(g, [bp, hp], [0.0015, 0.0012], stemC, 3, 0.3);
        if (kind === 'seed') { if (h < 3) drawHead(P, hp, d, F.size_m, 'seed', rh); }
        else drawHead(P, hp, d, kind === 'bud' ? 0.03 : F.size_m, kind, rh);
      }
      continue;
    }
    // heads on pedicels branching from the top (or sessile along the stem for chicory)
    for (let h = 0; h < perStem; h++) {
      const rh = rng(7, s, h);
      let hp, hd;
      if (h === 0 && !F.along) { hp = top; hd = topDir; }
      else if (F.along) {
        const t = 0.35 + 0.65 * ((h + rh()) / perStem);
        const bp = at(t);
        const out = dirAE(h * 2.39996 + s, 0.25);
        hp = add(bp, mul(out, 0.012));
        hd = norm(add(out, [0, 0.35, 0]));
      } else {
        const t = (F.long_stems ? 0.35 : 0.62) + 0.33 * (h / perStem) * rh();
        const bp = at(t);
        const out = dirAE(h * 2.39996 + s + rh() * 0.4, 0.75 + 0.3 * rh());
        const pl = H * (F.long_stems ? 0.3 : F.cluster ? 0.08 : 0.15) * (1 - 0.4 * h / perStem) * (0.7 + 0.5 * rh());
        const pts2 = arc(bp, out, pl, -0.08, 3);
        tube(g, pts2, pts2.map((_, i) => thick * 0.45 * (1 - 0.4 * i / 3)), stemC, 3, 0.3);
        hp = pts2[3]; hd = norm(add(sub(pts2[3], pts2[2]), [0, 0.6, 0]));
      }
      const kind = headKind(st, rh(), sp);
      if (!kind) continue;
      const sz = (F.size_m || 0.05) * (0.85 + 0.3 * rh());
      if (F.type === 'pouch' && kind !== 'seed') drawHead(P, hp, hd, sz, kind === 'bud' ? 'bud' : 'flower', rh);
      else if (F.type === 'bell') drawHead(P, hp, hd, kind === 'bud' ? sz * 0.8 : sz, kind === 'bud' ? 'bud' : kind, rh);
      else drawHead(P, hp, hd, kind === 'bud' ? sz : sz, kind, rh);
    }
  }
}

function buildRosette(P) {
  const { sp, st, H, g, rng } = P;
  const lf = sp.leaf || {}, F = sp.flower || {};
  const R0 = rng(1);
  const n = Math.round(lerp(lf.count?.[0] ?? 6, lf.count?.[1] ?? 10, R0()));
  const g0 = st.form === 'rosette' ? 0.8 : Math.max(0.35, st.grow);
  const winterFlat = st.form === 'rosette' ? 0.6 : 1;
  for (let i = 0; i < n; i++) {
    const r = rng(3, i);
    if (r() > st.leafAmt + 0.15) continue;
    const az = i * 2.39996 + r() * 0.4;
    if (sp.key === 'bloodroot') {
      // one leaf wrapped around the flower stalk, opening flat later
      const d = dirAE(az, 1.1 - 0.7 * clamp01(st.grow));
      drawLeaf(P, [0, 0.01, 0], d, 1.0 * g0, r, { droop: 0.1 });
      continue;
    }
    if (lf.shape === 'heart') {
      // violets: leaves on long petioles
      const pl = H * (0.45 + 0.4 * r()) * g0;
      const pd = dirAE(az, 1.0);
      const pts = arc([0, 0, 0], pd, pl, 0.15, 3);
      tube(g, pts, [0.0015, 0.0013, 0.0011, 0.001], jitter(st.leaf, r, 0.05), 3, 0.4);
      drawLeaf(P, pts[3], dirAE(az, 0.25), g0 * (0.8 + 0.4 * r()), r, { droop: 0.15 });
      continue;
    }
    const d = dirAE(az, (0.12 + 0.35 * r()) * winterFlat);
    drawLeaf(P, [0, 0.004, 0], d, g0 * (0.75 + 0.5 * r()), r, { droop: 0.15 });
  }
  if (st.form === 'rosette') return;
  // flower scapes
  const ns = Math.round(lerp(F.scapes?.[0] ?? 1, F.scapes?.[1] ?? 3, R0()));
  for (let s = 0; s < ns; s++) {
    const r = rng(8, s);
    const kind = headKind(st, r(), sp);
    if (!kind) continue;
    const az = s * 2.39996 + 0.7 + r();
    const tall = kind === 'seed' && sp.key === 'dandelion' ? 1.25 : 1;   // dandelion stalks stretch when going to seed
    const sh = H * (0.6 + 0.4 * r()) * tall * Math.max(0.4, st.grow) * (kind === 'bud' ? 0.5 : 1);
    const lean = 0.15 + 0.3 * r();
    const curve = F.type === 'violet' ? 0.25 : 0.05;
    const dir = dirAE(az, Math.PI / 2 - lean);
    const pts = arc([Math.cos(az) * 0.01, 0, Math.sin(az) * 0.01], dir, sh, curve, 4);
    tube(g, pts, pts.map((_, i) => 0.0018 * (1 - 0.4 * i / 4)), jitter(F.type === 'rat_tail' ? st.leaf : lerp3(st.leaf, st.stem, 0.5), r, 0.05), 3, 0.3);
    const tip = pts[4];
    const td = norm(sub(pts[4], pts[3]));
    if (F.type === 'rat_tail') drawHead(P, pts[2], norm(sub(pts[4], pts[2])), sh * 0.55, kind === 'seed' ? 'seed' : 'flower', r);
    else if (F.type === 'violet') drawHead(P, tip, norm([td[0], 0, td[2]]), F.size_m, kind === 'bud' ? 'bud' : 'flower', r);
    else drawHead(P, tip, norm(add(td, [0, 0.8, 0])), kind === 'bud' ? F.size_m * 0.6 : F.size_m * (kind === 'seed' ? 1.1 : 1), kind, r);
  }
}

function buildCreeping(P) {
  // white clover: trifoliate leaves on short petioles scattered over a mat, round heads on stalks above
  const { sp, st, H, Wd, g, rng } = P;
  const lf = sp.leaf || {}, F = sp.flower || {};
  const R0 = rng(1);
  const n = Math.round(lerp(lf.count?.[0] ?? 14, lf.count?.[1] ?? 30, R0()) * 2 * P.detail);
  const gs = st.form === 'rosette' ? 0.6 : Math.max(0.4, st.grow);
  for (let i = 0; i < n; i++) {
    const r = rng(3, i);
    if (r() > st.leafAmt + 0.2) continue;
    const a = r() * TAU, rr = Math.sqrt(r()) * Wd * 0.45;
    const b = [Math.cos(a) * rr, 0, Math.sin(a) * rr];
    const ph = H * (0.15 + 0.4 * r()) * gs;
    const top = add(b, [0, ph, 0]);
    tube(g, [b, top], [0.0008, 0.0007], jitter(st.leaf, r, 0.05), 3, 0.5);
    compound(P, top, dirAE(r() * TAU, 0), (lf.length_m || 0.02) * 2.2 * gs, r, jitter(st.leaf, r, 0.06), 3, 'round', { petioleDir: [0, 1, 0], facing: 0.05 });
  }
  if (st.form === 'rosette') return;
  const nh = Math.round(lerp(F.heads?.[0] ?? 2, F.heads?.[1] ?? 8, R0()));
  for (let h = 0; h < nh; h++) {
    const r = rng(8, h);
    const kind = headKind(st, r(), sp);
    if (!kind) continue;
    const a = r() * TAU, rr = Math.sqrt(r()) * Wd * 0.4;
    const b = [Math.cos(a) * rr, 0, Math.sin(a) * rr];
    const top = add(b, [0, H * (0.8 + 0.3 * r()), 0]);
    tube(g, [b, add(b, [0, H * 0.4, 0]), top], [0.001, 0.0009, 0.0008], jitter(lerp3(st.leaf, st.stem, 0.5), r, 0.05), 3, 0.5);
    drawHead(P, top, UP, kind === 'bud' ? F.size_m * 0.5 : F.size_m, kind, r);
  }
}

function buildClump(P) {
  const { sp, st, H, Wd, g, rng } = P;
  const lf = sp.leaf || {}, F = sp.flower || {};
  const R0 = rng(1);
  const stalk = st.form === 'stalk';
  const nb = Math.round(lerp(lf.blades?.[0] ?? 10, lf.blades?.[1] ?? 20, R0()) * P.detail);
  const rush = lf.shape === 'rush';
  const W = rush ? (sp.key === 'wild_onion' ? 0.0025 : 0.0016) : (lf.width_m || 0.006);
  const grassy = sp.group === 'grass' || sp.group === 'rush';
  const gscale = st.form === 'rosette' ? 0.6 : grassy && stalk ? 1 : Math.max(0.15, st.grow);
  const isCattail = sp.key === 'broadleaf_cattail';
  for (let i = 0; i < nb; i++) {
    const r = rng(3, i);
    if (r() > st.leafAmt + 0.1) continue;
    const az = r() * TAU;
    const off = Wd * 0.12 * Math.sqrt(r());
    const b = [Math.cos(az) * off, 0, Math.sin(az) * off];
    const upright = lf.upright ?? 0.7;
    const el = Math.PI / 2 - (1 - upright) * 1.2 * (0.4 + 0.8 * r()) - (stalk ? 0.12 : 0);
    const d = dirAE(az + (r() - 0.5) * 0.4, el);
    let L = (lf.length_m || 0.4) * (0.65 + 0.5 * r()) * gscale;
    if (isCattail) L = H * (0.75 + 0.3 * r()) * gscale;
    if (stalk && r() < 0.25) L *= 0.55;                                 // winter: some blades broken
    const arch = (lf.arch ?? 0.3) * (0.6 + 0.8 * r()) + (stalk ? 0.15 : 0);
    const col = jitter(st.leaf, r, 0.07);
    const tip = stalk ? shade(col, 1.12) : lerp3(col, shade(col, 1.15), 0.5);
    if (rush) {
      ribbon(g, b, d, L, W, OUTLINES.blade, { color: col, tip, droop: arch, segs: 4, flutter: 0.8 });
      ribbon(g, b, d, L, W, OUTLINES.blade, { color: col, tip, droop: arch, segs: 4, flutter: 0.8, side: cross(d, perp(d)) });
    } else {
      ribbon(g, b, d, L, W, OUTLINES.blade, { color: col, tip, droop: arch, segs: L > 0.6 ? 5 : 4, flutter: 1, twist: (r() - 0.5) * 0.8, fold: 0.3 });
    }
  }
  if (st.form === 'rosette') return;
  // flowering culms / scapes: appear when the plant is in bud, flower or seed (and stand on winter stalks)
  const showCulms = st.flower > 0 || st.seed > 0 || st.budding > 0 || (stalk && sp.seedhead?.type !== 'none');
  if (!showCulms) return;
  const nh = Math.round(lerp(F.heads?.[0] ?? 3, F.heads?.[1] ?? 8, R0()) * Math.min(1.3, P.detail));
  for (let h = 0; h < nh; h++) {
    const r = rng(8, h);
    const kind = headKind(st, r(), sp);
    if (!kind) continue;
    const az = r() * TAU;
    const off = Wd * 0.1 * Math.sqrt(r());
    const b = [Math.cos(az) * off, 0, Math.sin(az) * off];
    const ch = H * (0.85 + 0.25 * r()) * (kind === 'bud' ? 0.7 : 1);
    const lean = (0.04 + 0.2 * r()) * (sp.key === 'muhly_grass' ? 2 : 1);
    const d = dirAE(az, Math.PI / 2 - lean);
    const pts = arc(b, d, ch, 0.06 + (stalk ? 0.05 : 0), 4);
    const cc = jitter(lerp3(st.leaf, st.stem, 0.6), r, 0.05);
    tube(g, pts, pts.map((_, i) => (isCattail ? 0.006 : 0.0018) * (1 - 0.5 * i / 4)), cc, 3, 0.4);
    const tip = pts[4], td = norm(sub(pts[4], pts[3]));
    if (kind === 'bud') { blob(g, tip, F.type === 'cattail' ? 0.01 : 0.005, lerp3(cc, st.flowerColor, 0.3), 0.6, 2.5, td); continue; }
    const sz = F.size_m || 0.1;
    if (F.type === 'cattail') drawHead(P, sub(tip, mul(td, sz * 1.6)), td, sz, kind, r);
    else if (F.type === 'rush_tuft') drawHead(P, pts[3], td, sz, kind, r);
    else if (F.type === 'umbel') drawHead(P, tip, UP, sz, kind, r);
    else drawHead(P, tip, td, sz, kind, r);
  }
}

function buildFern(P) {
  const { sp, st, H, g, rng } = P;
  const lf = sp.leaf || {};
  const R0 = rng(1);
  const nf = Math.round(lerp(lf.fronds?.[0] ?? 6, lf.fronds?.[1] ?? 12, R0()) * Math.min(1.2, P.detail));
  const pinnaShape = lf.pinna === 'lacy' ? OUTLINES.lacy : lf.pinna === 'auricled' ? OUTLINES.auricled : OUTLINES.lobed;
  const stalk = st.form === 'stalk';
  const flop = st.flop || 0;
  const grow = stalk ? 1 : st.grow;
  // fertile fronds (cinnamon fern): upright cinnamon wands in the middle in spring
  if (lf.fertile && (st.flower > 0.02 || st.budding > 0.1)) {
    const nw = 3;
    for (let w = 0; w < nw; w++) {
      const r = rng(9, w);
      const d = dirAE(r() * TAU, 1.35);
      const L = H * 0.7 * Math.max(0.3, st.grow);
      const pts = arc([0, 0, 0], d, L, 0.02, 4);
      tube(g, pts, [0.003, 0.0028, 0.0024, 0.002, 0.001], shade(st.flowerColor, 0.8), 3, 0.3);
      for (let k = 2; k <= 4; k++) for (let q = 0; q < 3; q++) blob(g, add(pts[k], [(r() - 0.5) * 0.03, (r() - 0.5) * 0.05, (r() - 0.5) * 0.03]), 0.012, jitter(st.flowerColor, r, 0.1), 0.4, 1.8);
    }
  }
  for (let f = 0; f < nf; f++) {
    const r = rng(3, f);
    const az = f * 2.39996 + r() * 0.5;
    const vase = lf.vase ?? 0.5;
    const el = Math.PI / 2 - (0.25 + vase * 0.9) * (0.8 + 0.4 * r()) - flop * 0.9;
    const d = dirAE(az, Math.max(-0.1, el));
    const L = (lf.length_m || H) * (0.75 + 0.35 * r()) * (H / Math.max(0.1, sp.height_m[1])) * 1.3 * (0.25 + 0.75 * grow);
    const arch = 0.22 + 0.15 * r() + flop * 0.4 + (stalk ? 0.25 : 0);
    const nP = Math.round((lf.pinna === 'lacy' ? 14 : 12) * P.detail);
    const rach = arc([Math.cos(az) * 0.01, 0, Math.sin(az) * 0.01], d, L, arch, nP + 1);
    const col = jitter(st.leaf, r, 0.06);
    tube(g, rach, rach.map((_, i) => 0.0022 * (1 - 0.7 * i / (nP + 1))), shade(col, stalk ? 1 : 0.8), 3, 0.5);
    const side0 = perp(d);
    const curlYoung = grow < 0.45;                               // fiddleheads: pinnae tightly furled
    for (let k = 1; k <= nP; k++) {
      const t = k / (nP + 1);
      const p = rach[k];
      const tan = norm(sub(rach[Math.min(nP + 1, k + 1)], rach[k - 1]));
      const side = norm(cross(tan, cross(side0, tan)));
      const prof = Math.sin(Math.PI * Math.pow(0.12 + 0.88 * t, 0.85)) * (lf.pinna === 'auricled' ? 0.8 + 0.2 * (1 - t) : 1);
      const pl = L * (lf.pinna === 'lacy' ? 0.17 : 0.15) * prof * (curlYoung ? 0.35 : 1);
      if (stalk && r() > 0.7) continue;
      for (const s of [-1, 1]) {
        const pd = norm(add(add(mul(side0, s), mul(tan, 0.35)), [0, 0.12, 0]));
        ribbon(g, p, pd, pl, pl * (lf.pinna === 'auricled' ? 0.2 : 0.26), pinnaShape, { color: jitter(col, r, 0.04), tip: shade(col, 1.08), droop: 0.12 + (stalk ? 0.2 : 0), segs: 2, flutter: 1, side: tan, curl: stalk ? 0.3 : 0 });
      }
    }
  }
}

function buildTrillium(P) {
  const { sp, st, H, g, rng } = P;
  const r = rng(1);
  const hs = H * 0.78 * Math.max(0.3, st.grow);
  const lean = 0.08 * r();
  const top = [Math.sin(lean) * hs, hs, 0];
  tube(g, [[0, 0, 0], [top[0] * 0.3, hs * 0.5, 0], top], [0.004, 0.0035, 0.003], jitter(st.stem, r, 0.05), 4, 0.1);
  for (let k = 0; k < 3; k++) {
    if (r() > st.leafAmt + 0.2) continue;
    const d = dirAE((k / 3) * TAU + r() * 0.2, 0.05);
    drawLeaf(P, top, d, (0.6 + 0.4 * st.grow) * (0.9 + 0.2 * r()), r, { droop: 0.15 });
  }
  const kind = headKind(st, r(), sp);
  if (!kind) return;
  const fp = add(top, [0, 0.035, 0]);
  tube(g, [top, fp], [0.0018, 0.0015], jitter(st.stem, r, 0.05), 3, 0.2);
  drawHead(P, fp, norm([0.15, 1, 0.1]), kind === 'bud' ? 0.04 : sp.flower.size_m, kind, r);
}

function buildUmbrella(P) {
  const { sp, st, H, g, rng } = P;
  const r = rng(1);
  const twoLeaf = r() < 0.45;
  const hs = H * Math.max(0.3, st.grow) * (twoLeaf ? 1 : 0.92);
  const g0 = 0.3 + 0.7 * st.grow;
  const col = jitter(st.leaf, r, 0.05);
  if (!twoLeaf) {
    const top = [0, hs, 0];
    tube(g, [[0, 0, 0], [0.01, hs * 0.5, 0], top], [0.004, 0.0035, 0.003], jitter(st.stem, r, 0.05), 4, 0.1);
    if (st.leafAmt > 0.1) peltate(P, top, (sp.leaf.length_m * 0.5) * g0, r, col);
    return;
  }
  const fork = [0, hs * 0.82, 0];
  tube(g, [[0, 0, 0], [0.01, hs * 0.4, 0], fork], [0.004, 0.0035, 0.0032], jitter(st.stem, r, 0.05), 4, 0.1);
  for (let k = 0; k < 2; k++) {
    const a = k * Math.PI + r() * 0.4;
    const tip = add(fork, [Math.cos(a) * 0.08 * g0, hs * 0.18, Math.sin(a) * 0.08 * g0]);
    tube(g, [fork, tip], [0.003, 0.0025], jitter(st.stem, r, 0.05), 3, 0.2);
    if (st.leafAmt > 0.1) peltate(P, tip, (sp.leaf.length_m * 0.45) * g0, r, jitter(col, r, 0.03));
  }
  const kind = headKind(st, r(), sp);
  if (!kind) return;
  const fp = add(fork, [0.015, -0.03, 0]);
  tube(g, [fork, fp], [0.0015, 0.0012], jitter(st.stem, r, 0.05), 3, 0.2);
  drawHead(P, fp, norm([0.6, -0.6, 0.2]), kind === 'bud' ? 0.02 : sp.flower.size_m, kind, r);
}

function buildVine(P) {
  const { sp, st, H, Wd, g, rng, climb } = P;
  const lf = sp.leaf || {}, F = sp.flower || {};
  const R0 = rng(1);
  const nr = Math.round(lerp(3, 5, R0())) + (climb > 0 ? 2 : 0);
  const stemC = jitter(st.stem, R0, 0.05);
  const node = 0.12;
  const leafy = st.form !== 'bare';
  const opposite = lf.arrangement === 'opposite';
  const supR = P.supportRadius;
  for (let v = 0; v < nr; v++) {
    const r = rng(2, v);
    const pts = [];
    if (climb > 0) {
      // spiral up a post at the origin, wobbling
      const turns = climb / 0.9;
      const a0 = (v / nr) * TAU;
      const n = Math.max(6, Math.round(climb / node));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const a = a0 + t * turns * TAU * (v % 2 ? 1 : -1) * 0.35;
        const rr = supR + 0.015 + 0.02 * Math.sin(i * 1.7 + v);
        pts.push([Math.cos(a) * rr, t * climb * (0.85 + 0.15 * r()), Math.sin(a) * rr]);
      }
    } else {
      // sprawl over the ground, with a few erect shoots near the root
      let a = (v / nr) * TAU + r() * 0.6, p = [0, 0.02, 0];
      const Lr = Wd * (0.35 + 0.25 * r());
      const n = Math.max(4, Math.round(Lr / node));
      for (let i = 0; i <= n; i++) {
        const lift = i < 2 ? H * (i / 2) * 0.6 : H * (0.35 + 0.25 * Math.sin(i * 0.9 + v)) * Math.max(0, 1 - i / n);
        pts.push([p[0], 0.02 + lift, p[2]]);
        a += (r() - 0.5) * 0.7;
        p = add(p, [Math.cos(a) * node, 0, Math.sin(a) * node]);
      }
    }
    tube(g, pts, pts.map((_, i) => 0.006 * (1 - 0.6 * i / pts.length)), stemC, 3, 0.15);
    for (let i = 1; i < pts.length; i++) {
      const rn = rng(4, v, i);
      const p = pts[i];
      const tan = norm(sub(p, pts[i - 1]));
      const out = climb > 0 ? norm([p[0], 0, p[2]]) : norm(cross(tan, UP));
      const per = opposite ? 2 : 1;
      if (leafy) {
        for (let j = 0; j < per; j++) {
          if (rn() > st.leafAmt * 1.1) continue;
          const sgn = (i + j) % 2 ? 1 : -1;
          const d = climb > 0 ? norm(add(add(out, mul(tan, 0.2)), [0, 0.35, 0])) : norm(add(mul(out, sgn), [0, 0.5, 0]));
          const scale = (0.7 + 0.5 * rn()) * Math.max(0.3, st.grow);
          if (lf.shape === 'palmate5' || lf.shape === 'trifoliate') {
            compound(P, p, climb > 0 ? out : norm(add(mul(out, sgn), mul(tan, 0.3))), (lf.length_m || 0.1) * scale * 1.1, rn, jitter(st.leaf, rn, 0.07), lf.shape === 'palmate5' ? 5 : 3, 'ovate',
              { petioleDir: climb > 0 ? norm(add(out, [0, 0.4, 0])) : norm(add(mul(out, sgn * 0.6), [0, 1, 0])), facing: climb > 0 ? 0.3 : -0.05 });
          } else drawLeaf(P, p, d, scale, rn, { droop: 0.2 });
        }
      }
      // flowers and fruit at some nodes
      const kind = headKind({ ...st, form: st.form === 'bare' ? 'growing' : st.form }, rn(), sp);
      if (!kind || rn() > (F.type === 'trumpet' ? 0.35 : 0.45)) continue;
      if (kind === 'seed') {
        if (st.seed > 0.05) drawHead(P, add(p, [0, -0.01, 0]), UP, sp.seedhead.type === 'pods' ? 0.12 : 0.06, 'seed', rn);
      } else if (kind === 'flower' && F.type !== 'none_small' && F.type !== 'none') {
        drawHead(P, add(p, mul(climb > 0 ? out : UP, 0.02)), climb > 0 ? norm(add(out, [0, 0.5, 0])) : UP, F.size_m || 0.05, 'flower', rn);
      }
    }
  }
}
