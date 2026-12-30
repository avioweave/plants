// Seasonal state of a plant from its species phenology (species.json). Pure: no three.js, no DOM.
//
// The real implementation now lives in @avioweave/growth (extracted so AvioWeave Trees, Garden and anything
// else with a growing season share one engine instead of a divergent copy) -- see
// https://github.com/avioweave/growth. This file is a thin re-export so every existing import of
// '@avioweave/plants' (and any direct `./phenology.js` import, including this repo's own tests) keeps working
// completely unchanged.
export { plantState, phaseName, dayOfYear, parseDate, resolveDay, resolveSnow, hexRgb, SEASONS, lerp3 } from '@avioweave/growth';
