# Wiring AvioWeave Plants into a host

Nothing here is wired into AvioWeave Sim or Surfaces yet; this is the plan. Don't change the sim until Lewis
approves it.

## AvioWeave Sim (Warren County, Virginia)

1. **Where plants grow:** the sim already knows land cover per tile (fields, pasture, road verges, forest, water).
   Map it to habitats: pasture / hay / old field -> `meadow`; road verge (a band 4-25 m from road centerlines) ->
   `roadside`; residential yards -> `lawn`; forest -> `woodland` (under trees, low density) and the outer 10-20 m of
   forest polygons -> `woodland_edge`; stream banks, wetlands (NWI) and pond shores -> `wetland`.
2. **Per tile:** `scatterPlants({ area: tileBounds, habitat, date: 'YYYY-MM-DD', zone: '7a', density, seed:
   worldSeed, ground: (x, z) => heightAt(x, z) (null on roads, water, buildings), includeDormant: true })`, then
   `field.addPatch(tileKey, list)`; `removePatch(tileKey)` when the tile unloads. Cells are world-anchored, so tiles
   meet without seams and a revisit draws the same plants. Keep tiles to a few hundred thousand plants each (or
   lower the density away from the airport and roads).
3. **One `PlantField`** for the whole scene: `new PlantField({ renderer, date, zone: '7a', elevation, wind, lights:
   [hemi, sun] })`; `field.frame(camera, clock, dt)` every frame; `field.setDate()` when the sim date changes;
   `field.setWind(simWind)` (the sim's wind is the same `{ speed, direction, gustiness }` state as Trees' `Wind`).
4. **From the air:** beyond the mid tier (400 m) plants draw nothing. Tint the terrain's meadow / roadside / lawn
   texture with `getAverageColor(habitat, date, zone)` (one color per habitat per date: cache it), and optionally
   splash `bloomPatches()` into a low-resolution overlay for goldenrod gold in September and chicory blue along roads.
5. **Budgets:** defaults keep the walking tier under 1.5 M triangles. For a low-end preset: `setTier('walking', {
   far: 8, maxTris: 500000 })`, `setTier('near', { far: 40 })`, `setTier('particles', { enabled: false })`.
6. **Elevation:** pass the tile's mean elevation (`elevation` in meters) so ridge-top meadows green up later
   (Hopkins' law, the same rule Trees uses).

## AvioWeave Surfaces

* Surfaces owns ground materials and mass turf. A meadow material can take `getAverageColor()` as its plant-layer
  color and `bloomPatches()` for blooming color, and leave individual plants to this library.
* If Surfaces draws its own grass blades for turf, scatter this library's plants on top at a lower density
  (`density: 1`) so flowers stand above the turf.

## AvioWeave Trees

* Plants follows Trees' calendar (day of year at Front Royal), `pheno` names, `colors` keys, zone format (numbers,
  .5 = b), `seedFromLocation`, `SEASONS` / `resolveDay` and wind state, so one date, one zone and one wind drive both.
* Woodland-floor plants belong under Trees' canopies: scatter `woodland` plants at a lower density where Trees has
  dense crowns, and `woodland_edge` where a forest polygon meets open ground.
