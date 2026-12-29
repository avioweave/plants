// Deterministic random numbers and location seeds. Pure: no three.js, no DOM.
// mulberry32 and hash32 are the same functions as AvioWeave Trees (generator.js), so a seed means the same thing in
// both libraries.

/** Small, fast seeded PRNG. Returns a function giving floats in [0, 1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hash any number of 32-bit integers into one unsigned 32-bit integer (FNV-1a with murmur-style mixing). */
export function hash32(...xs) {
  let h = 2166136261 >>> 0;
  for (const x of xs) {
    h ^= x >>> 0; h = Math.imul(h, 16777619) >>> 0;
    h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; h ^= h >>> 15;
  }
  return h >>> 0;
}

/** Stable 32-bit hash of a string (species keys, habitat names, salts). */
export function hashString(s) {
  const str = String(s ?? '');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return hash32(h, str.length);
}

const toKey = (v) => (typeof v === 'number' ? v >>> 0 : hashString(v));
/** Integer-cell seed (scatter uses world-anchored cells so overlapping areas agree). */
export function cellSeed(ix, iz, salt = 0) {
  return hash32(0x43454c4c, ix | 0, iz | 0, toKey(salt));               // 'CELL'
}

/** Seeded 2D value noise in [0, 1], smooth, lattice spacing 1 (scale the inputs). */
export function valueNoise2(x, z, seed = 0) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const h = (i, j) => hash32(seed >>> 0, ix + i, iz + j) / 4294967296;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = h(0, 0) + (h(1, 0) - h(0, 0)) * sx;
  const b = h(0, 1) + (h(1, 1) - h(0, 1)) * sx;
  return a + (b - a) * sz;
}
