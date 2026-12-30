// Climate input: USDA plant hardiness zones, latitude and elevation, turned into a shift of the phenology
// calendar. Pure: no three.js, no DOM.
//
// The real implementation now lives in @avioweave/growth (extracted so AvioWeave Trees, Garden and anything
// else with a growing season share one shift calculation) -- see https://github.com/avioweave/growth. This file
// is a thin re-export so every existing import of '@avioweave/plants' (and any direct `./climate.js` import,
// including this repo's own tests) keeps working completely unchanged.
export { zoneValue, zoneName, zoneMinTempF, zoneFromLatitude, climateShift, inZone, REFERENCE } from '@avioweave/growth';
