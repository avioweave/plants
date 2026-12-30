// Location-seeded placement: which plants grow where. Pure: no three.js.
//
// Placement runs on a world-anchored grid of cells (default 1 m). Every cell draws from its own random stream
// (cellSeed(ix, iz, seed)), so the same place always gets the same plants: scattering an area twice, or two
// overlapping areas, or one big area in tiles, gives identical instances where they overlap. Species come from the
// habitat's community (species.json habitats, abundance), filtered by USDA zone, and grouped into colonies with
// per-species value noise (mayapple and hay-scented fern carpets, goldenrod stands).

import { SPECIES_TABLE, getSpecies } from './species.js';
import { mulberry32, hash32, hashString, cellSeed, valueNoise2 } from './random.js';
import { plantState, resolveDay } from './phenology.js';
import { communityWeights, plantColor, FLOWER_SHARE } from './color.js';
import { siteField, siteAffinity } from './site.js';

export const VARIANTS = 4;

function areaBounds(a) {
  if (!a) throw new Error('avioweave-plants: scatterPlants needs an area');
  if (a.radius != null || a.r != null) {
    const r = a.radius ?? a.r, x = a.x ?? 0, z = a.z ?? 0;
    return { x0: x - r, z0: z - r, x1: x + r, z1: z + r, inside: (px, pz) => (px - x) ** 2 + (pz - z) ** 2 <= r * r };
  }
  const x0 = Math.min(a.x0, a.x1), x1 = Math.max(a.x0, a.x1), z0 = Math.min(a.z0, a.z1), z1 = Math.max(a.z0, a.z1);
  return { x0, z0, x1, z1, inside: (px, pz) => px >= x0 && px < x1 && pz >= z0 && pz < z1 };
}

function weightsFor(habitat, zone, species, table) {
  if (species) {
    // explicit list: keys, or { key: weight }
    const list = Array.isArray(species) ? species.map((k) => [k, 1]) : Object.entries(species);
    return list.map(([k, w]) => ({ sp: getSpecies(k, table), w: +w })).filter((x) => x.sp && x.w > 0);
  }
  return communityWeights(habitat, zone, table);
}

/**
 * Scatter plants over an area.
 *  area: { x0, z0, x1, z1 } (meters, +x east, +z south) or { x, z, radius }
 *  habitat: a species.json habitat ('meadow', 'roadside', 'lawn', 'woodland', 'woodland_edge', 'wetland', 'dune',
 *    'garden'); or species: ['dandelion', ...] / { dandelion: 3, white_clover: 1 } to choose the mix yourself
 *  date: day of year | Date | 'YYYY-MM-DD' | season key (used only to skip plants with nothing above ground)
 *  zone: USDA zone ('7a') (species outside their zones are left out); latitude, elevation: climate inputs
 *  density: plants per square meter (default 3); seed: world salt (default 0); cell: grid size in m (default 1)
 *  ground(x, z): optional; returns the ground height, or null / NaN where nothing may grow (roads, water)
 *  includeDormant: keep plants that show nothing on this date (default false); max: cap on instances (200000;
 *    cells are visited row by row from z0, so a capped area is cut off at the far rows: size areas to fit)
 *  site(x, z): optional; returns { moisture, shade } (0..1) at a point, used against each species' own
 *    `site` preference (species.json) so cardinal-flower/jewelweed-style wet-shade species and little-bluestem-
 *    style dry-sun species sort toward the ground they actually favor. Defaults to a noise field keyed off `seed`
 *    (see site.js); pass `false` to turn affinity off and scatter exactly as before. Species without a `site`
 *    preference are unaffected either way.
 * Returns an array of { id, x, y, z, species, variant, rot, scale, u } (u: per-plant random for phenology).
 */
export function scatterPlants(o = {}) {
  const table = o.table || SPECIES_TABLE;
  const B = areaBounds(o.area);
  const cell = o.cell ?? 1;
  const density = o.density ?? 3;
  const seed = (typeof o.seed === 'number' ? o.seed : hashString(o.seed ?? '')) >>> 0;
  const comm = weightsFor(o.habitat, o.zone, o.species, table);
  const out = [];
  if (!comm.length || density <= 0) return out;
  const site = o.site === false ? null : (o.site || siteField(seed));
  const doy = o.date != null ? resolveDay(o.date) : null;
  const climate = { zone: o.zone, latitude: o.latitude };
  const max = o.max ?? 200000;
  const colonySeeds = comm.map((c) => hash32(seed, hashString(c.sp.key), 0x434f4c));
  const colonyScale = comm.map((c) => (c.sp.form === 'fern' || c.sp.form === 'umbrella' || c.sp.form === 'creeping' ? 5 : c.sp.form === 'clump' ? 7 : 9));
  const presentCache = new Map();
  const present = (sp, u) => {
    if (doy == null || o.includeDormant) return true;
    const k = sp.key + ':' + Math.floor(u * 8);
    let v = presentCache.get(k);
    if (v === undefined) { v = plantState(sp, doy, o.elevation ?? 200, (Math.floor(u * 8) + 0.5) / 8, table, climate).present; presentCache.set(k, v); }
    return v;
  };
  const ix0 = Math.floor(B.x0 / cell), ix1 = Math.floor((B.x1 - 1e-9) / cell);
  const iz0 = Math.floor(B.z0 / cell), iz1 = Math.floor((B.z1 - 1e-9) / cell);
  const ws = new Float64Array(comm.length);
  for (let iz = iz0; iz <= iz1; iz++) {
    for (let ix = ix0; ix <= ix1; ix++) {
      const r = mulberry32(cellSeed(ix, iz, seed));
      const cx = ix * cell, cz = iz * cell;
      // patchy density: open spots and thick spots
      const patch = 0.35 + 1.3 * valueNoise2(cx / 11, cz / 11, seed ^ 0x9e3779b9);
      const expect = density * cell * cell * patch;
      let n = Math.floor(expect); if (r() < expect - n) n++;
      for (let k = 0; k < n; k++) {
        // every draw happens before any rejection, so rejections never shift later plants
        const px = cx + r() * cell, pz = cz + r() * cell;
        const pick = r(), variant = Math.floor(r() * VARIANTS), rot = r() * Math.PI * 2, scale = 0.85 + 0.3 * r(), u = r();
        if (!B.inside(px, pz)) continue;
        let wsum = 0;
        const s = site ? site(px, pz) : null;
        for (let i = 0; i < comm.length; i++) {
          const col = valueNoise2(px / colonyScale[i], pz / colonyScale[i], colonySeeds[i]);
          let w = comm[i].w * (0.05 + col * col * 3);
          if (s) w *= siteAffinity(comm[i].sp, s);
          ws[i] = w; wsum += w;
        }
        let t = pick * wsum, si = 0;
        for (; si < comm.length - 1; si++) { t -= ws[si]; if (t <= 0) break; }
        const sp = comm[si].sp;
        let y = 0;
        if (o.ground) { y = o.ground(px, pz); if (y == null || !Number.isFinite(y)) continue; }
        if (!present(sp, u)) continue;
        out.push({ id: hash32(cellSeed(ix, iz, seed), k), x: px, y, z: pz, species: sp.key, variant, rot, scale, u });
        if (out.length >= max) return out;
      }
    }
  }
  return out;
}

/**
 * Blooming color patches for meadows (for a terrain/surfaces shader at mid distance): one patch per coarse cell
 * where something is in flower, colored by the dominant bloom there.
 *  Same options as scatterPlants plus patch (cell size, default 8 m).
 * Returns [{ x, z, radius, color: [r, g, b] sRGB, amount: 0..1, species }].
 */
export function bloomPatches(o = {}) {
  const table = o.table || SPECIES_TABLE;
  const B = areaBounds(o.area);
  const size = o.patch ?? 8;
  const seed = (typeof o.seed === 'number' ? o.seed : hashString(o.seed ?? '')) >>> 0;
  const comm = weightsFor(o.habitat, o.zone, o.species, table);
  const doy = resolveDay(o.date);
  const states = comm.map((c) => plantState(c.sp, doy, o.elevation ?? 200, 0.5, table, { zone: o.zone, latitude: o.latitude }));
  const colonySeeds = comm.map((c) => hash32(seed, hashString(c.sp.key), 0x434f4c));
  const colonyScale = comm.map((c) => (c.sp.form === 'fern' || c.sp.form === 'umbrella' || c.sp.form === 'creeping' ? 5 : c.sp.form === 'clump' ? 7 : 9));
  const out = [];
  for (let z = Math.floor(B.z0 / size) * size; z < B.z1; z += size) {
    for (let x = Math.floor(B.x0 / size) * size; x < B.x1; x += size) {
      const px = x + size / 2, pz = z + size / 2;
      if (!B.inside(px, pz)) continue;
      let best = -1, bw = 0, wsum = 0;
      for (let i = 0; i < comm.length; i++) {
        const col = valueNoise2(px / colonyScale[i], pz / colonyScale[i], colonySeeds[i]);
        const w = comm[i].w * (0.05 + col * col * 3);
        wsum += w;
        const bloom = w * states[i].flower * (FLOWER_SHARE[comm[i].sp.flower?.type] ?? 0.2) * (states[i].present ? 1 : 0);
        if (bloom > bw) { bw = bloom; best = i; }
      }
      if (best < 0 || bw <= 0) continue;
      const amount = Math.min(1, (bw / wsum) * 4);
      if (amount < 0.05) continue;
      out.push({ x: px, z: pz, radius: size * 0.6, color: states[best].flowerColor.slice(), amount, species: comm[best].sp.key });
    }
  }
  return out;
}

export { plantColor };
