// Location seeds: a stable integer seed for a plant (or a patch) at a place, so revisits draw exactly the same
// plants whatever the load order or tile boundaries. The same algorithm and quantization as AvioWeave Trees'
// geoseed.js, so one place gives one base seed across the AvioWeave scenery libraries. Pure (no three.js).
import { hash32, hashString } from './random.js';
import { getSpecies } from './species.js';

const toKey = (v) => (typeof v === 'number' ? v >>> 0 : hashString(v));
// Trees' string hash (FNV-1a without the final mix), used for species keys and cell ids exactly as Trees does
const strHash = (s) => { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; };
const q = (v, k) => Math.round(v * k) | 0;

/**
 * A stable seed for a place, so a revisit draws exactly the same plants. Same algorithm as AvioWeave Trees'
 * seedFromLocation (geoseed.js), so a place gives the same base seed in both libraries:
 *   { lat, lon } (or lng; or [lon, lat] GeoJSON order): degrees, quantized to 1e-7 deg (~1.1 cm)
 *   { x, y } | { x, z } | { e, n }: meters in your fixed local frame (x = east, y or n = north, or z = south),
 *     quantized to 1 cm; add cellId (integer or string) for meters inside a named tile
 *  species: species key, id or entry (mixed in when given); salt: integer (or string, hashed)
 * Returns an unsigned 32-bit integer.
 */
export function seedFromLocation(loc, species = null, salt = 0) {
  if (Array.isArray(loc)) loc = { lon: loc[0], lat: loc[1] };
  if (!loc || typeof loc !== 'object') throw new Error('avioweave-plants: seedFromLocation needs { lat, lon } or { x, y }');
  let h;
  const lon = loc.lon ?? loc.lng;
  if (Number.isFinite(loc.lat) && Number.isFinite(lon)) {
    h = hash32(q(loc.lat, 1e7), q(lon, 1e7), 11);
  } else {
    const x = loc.x ?? loc.e, y = loc.y ?? loc.n ?? (loc.z !== undefined ? -loc.z : undefined);
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('avioweave-plants: seedFromLocation needs finite coordinates');
    h = hash32(q(x, 100), q(y, 100), 7);
    if (loc.cellId !== undefined) h = hash32(typeof loc.cellId === 'string' ? strHash(loc.cellId) : loc.cellId >>> 0, h, 13);
  }
  if (species !== null && species !== undefined) {
    const id = typeof species === 'object' ? species.id : typeof species === 'number' ? species : (getSpecies(species)?.id ?? strHash(String(species)));
    h = hash32(h, id >>> 0, 17);
  }
  if (salt) h = hash32(h, toKey(salt), 19);
  return h >>> 0;
}

