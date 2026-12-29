// Colors for the far tiers: the dominant color of one plant on a day (mid-distance speckle), the average color a
// habitat contributes from the air (aerial tier), and blooming color patches for meadows. Pure: no three.js.

import { SPECIES, SPECIES_TABLE } from './species.js';
import { plantState, resolveDay, lerp3, hexRgb } from './phenology.js';
import { inZone } from './climate.js';

// share of a plant's silhouette that is flower when in full bloom, by flower type (estimates)
export const FLOWER_SHARE = {
  ray: 0.3, cone: 0.2, umbel: 0.35, dome: 0.4, cyme: 0.35, plume: 0.45, head: 0.3, thistle: 0.2, spike: 0.25,
  rat_tail: 0.05, bell: 0.35, cup: 0.3, violet: 0.25, pouch: 0.12, raceme: 0.15, trumpet: 0.25, honeysuckle: 0.25,
  cattail: 0.1, rush_tuft: 0.05, panicle: 0.15, oats: 0.2, haze: 0.6, fertile: 0.15, none: 0, none_small: 0.02,
};
// how much ground a plant of each form covers, seen from above (estimates; grass clumps hide the soil best)
export const COVER = { upright: 0.45, rosette: 0.6, creeping: 0.85, clump: 0.75, fern: 0.8, trillium: 0.5, umbrella: 0.9, vine: 0.7 };

/**
 * Dominant sRGB color of one plant in a given state (what a few pixels of it look like), or null when nothing shows.
 */
export function plantColor(sp, st) {
  if (!st || !st.present) return null;
  const share = (FLOWER_SHARE[sp.flower?.type] ?? 0.2) * st.flower;
  let c = st.leafAmt < 0.5 ? lerp3(st.stem, st.leaf, st.leafAmt * 2) : st.leaf;
  if (st.form === 'stalk') c = lerp3(st.stem, st.leaf, 0.5);
  if (st.seed > 0.3 && sp.seedhead?.type && sp.seedhead.type !== 'none') c = lerp3(c, st.seedColor, 0.15 * st.seed);
  return lerp3(c, st.flowerColor, Math.min(0.75, share));
}

/** Species growing in a habitat (and zone), with weights. Earlier habitats in a species' list weigh more. */
export function communityWeights(habitat, zone, table = SPECIES_TABLE) {
  const out = [];
  for (const sp of table.species) {
    const i = sp.habitats.indexOf(habitat);
    if (i < 0 || !inZone(sp, zone)) continue;
    out.push({ sp, w: (sp.abundance || 1) / (1 + 0.5 * i) });
  }
  return out;
}

const toHex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');

/**
 * Average color a habitat's plants give a patch of ground seen from the air, by date and climate.
 *  habitat: 'meadow' | 'roadside' | 'lawn' | 'woodland' | 'woodland_edge' | 'wetland' | 'dune' | 'garden'
 *  date: day of year | Date | 'YYYY-MM-DD' | season key | { dayOfYear | date | season }
 *  zone: USDA zone ('7a', 8, ...) or null; options: { latitude, elevation, ground: sRGB under the plants
 *  (default a dormant tan-brown), density: 0..1 how full the plant layer is (default 1) }
 * Returns { color: [r, g, b] sRGB 0..1, hex, bloom: 0..1 share of the color that is flowers, cover: 0..1 }.
 */
export function getAverageColor(habitat, date, zone, o = {}) {
  const doy = resolveDay(date);
  const ground = o.ground || [0.42, 0.36, 0.27];
  const list = communityWeights(habitat, zone, o.table || SPECIES_TABLE);
  let wsum = 0, cover = 0, bloom = 0; const acc = [0, 0, 0];
  for (const { sp, w } of list) {
    const st = plantState(sp, doy, o.elevation ?? 200, 0.5, o.table || SPECIES_TABLE, { zone, latitude: o.latitude });
    wsum += w;
    const c = plantColor(sp, st);
    if (!c) continue;
    const cv = (COVER[sp.form] ?? 0.5) * (st.form === 'stalk' ? 0.6 : 0.4 + 0.6 * st.grow) * w;
    cover += cv;
    bloom += cv * (FLOWER_SHARE[sp.flower?.type] ?? 0.2) * st.flower;
    acc[0] += c[0] * cv; acc[1] += c[1] * cv; acc[2] += c[2] * cv;
  }
  if (!wsum) return { color: ground.slice(), hex: toHex(ground), bloom: 0, cover: 0 };
  const cov = Math.min(1, (cover / wsum) * (o.density ?? 1) * 1.25);
  const plant = cover > 0 ? [acc[0] / cover, acc[1] / cover, acc[2] / cover] : ground;
  const color = lerp3(ground, plant, cov);
  return { color, hex: toHex(color), bloom: cover > 0 ? bloom / cover : 0, cover: cov };
}

export { hexRgb, toHex };
export const ALL_SPECIES = SPECIES;
