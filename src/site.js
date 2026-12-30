// Prototype: a per-tile moisture/shade field and species site-affinity, for patchier, more realistic scatter.
// Pure: no three.js. See docs/CLUSTERING-DESIGN.md for the reasoning; this is a minimal first pass, not a final
// ecological model — real moisture should come from terrain (low ground, streams) and real shade from a canopy
// (AvioWeave Trees), which a host can supply via the `site` option instead of this noise proxy.

import { valueNoise2 } from './random.js';

/**
 * Build a default moisture/shade sampler from noise, keyed by the scatter seed so it's stable per place.
 * Moisture and shade are independent fields (a sunny wet spot and a dry shaded spot both exist), each in [0, 1],
 * sampled at a much coarser scale than plant spacing so "wet ground" and "shade" read as patches of meters, not
 * per-cell noise. A host with real terrain/canopy data should pass its own `site(x, z)` to scatterPlants instead.
 *  seed: the scatter seed (so two scatters with the same seed/area get the same field)
 *  scale: field patch size in meters (default 28 for moisture, 18 for shade: shade pools tighter, under trees)
 */
export function siteField(seed, { moistureScale = 28, shadeScale = 18 } = {}) {
  const ms = (seed >>> 0) ^ 0x6d4f4953; // 'MOIS'
  const ss = (seed >>> 0) ^ 0x53484144; // 'SHAD'
  return function site(x, z) {
    const moisture = valueNoise2(x / moistureScale, z / moistureScale, ms);
    const shade = valueNoise2(x / shadeScale, z / shadeScale, ss);
    return { moisture, shade };
  };
}

/**
 * How well a species' site preference matches a sampled site, as a multiplier on its scatter weight.
 *  sp.site: { moisture, shade, tolerance } (0..1 preferred value, 0..1 tolerance = how picky; absent = no
 *    preference, multiplier 1 everywhere, so untagged species scatter exactly as before)
 *  s: { moisture, shade } from siteField (or a host's own sampler)
 * Returns a multiplier > 0 (never exactly 0, so a species can still turn up outside its favored ground, just
 * rarely) that peaks at 1 when both fields match the preference and falls off smoothly outside `tolerance`.
 */
export function siteAffinity(sp, s) {
  const pref = sp && sp.site;
  if (!pref || !s) return 1;
  const tol = Math.max(0.05, pref.tolerance ?? 0.3);
  const d2 = pref.moisture != null ? ((s.moisture - pref.moisture) / tol) ** 2 : 0;
  const d1 = pref.shade != null ? ((s.shade - pref.shade) / tol) ** 2 : 0;
  const falloff = Math.exp(-0.5 * (d2 + d1));
  return 0.08 + 0.92 * falloff; // floor keeps a trace presence outside the preferred band, not a hard cutoff
}
