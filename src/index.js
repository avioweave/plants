// AvioWeave Plants: procedural wildflowers, weeds, ferns, clumping grasses, rushes and vines for three.js, with
// seasons driven by date and climate (USDA zone or latitude), distance tiers, wind and location seeds.
// Plain ES modules; `three` is a peer dependency (import map or bundler: 'three').
export const VERSION = '0.1.0';

// data
export { SPECIES_TABLE, SPECIES, SPECIES_KEYS, HABITATS, getSpecies } from './species.js';

// pure (no three.js: node, workers)
export { mulberry32, hash32, hashString, cellSeed, valueNoise2 } from './random.js';
export { seedFromLocation } from './geoseed.js';
export { zoneValue, zoneName, zoneMinTempF, zoneFromLatitude, climateShift, inZone, REFERENCE } from './climate.js';
export { plantState, phaseName, dayOfYear, parseDate, resolveDay, resolveSnow, hexRgb, SEASONS } from './phenology.js';
export { BEAUFORT, GROUND_WIND, beaufortWind, beaufortForce, normalizeWind, downwind, windLean, windSway, windUniforms, DEFAULT_WIND, WIND_GLSL } from './wind.js';
export { generatePlant, plantSize, OUTLINES } from './generator.js';
export { scatterPlants, bloomPatches, VARIANTS } from './scatter.js';
export { siteField, siteAffinity } from './site.js';
export { getAverageColor, plantColor, communityWeights, FLOWER_SHARE, COVER } from './color.js';

// three.js
export { createPlant, plantGeometry, makePlantMaterial, makeCardMaterial, cardGeometry, makeWindUniforms, setWindUniforms } from './render.js';
export { PlantField, TIER_DEFAULTS, TIER_NAMES } from './field.js';
