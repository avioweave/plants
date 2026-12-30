<a href="https://avioweave.github.io/"><img src="https://avioweave.github.io/brand/avioweave-icon-rounded.svg" width="32" alt="AvioWeave"></a>

# AvioWeave Plants

Procedural wildflowers, weeds, ferns, clumping grasses, rushes and vines for three.js: 41 species of Virginia, the
Mid-Atlantic and the Southeast, each going through its own year (green-up, buds, flowers, seed heads, floating
seeds, fall color, dried winter stalks, evergreen rosettes, or nothing at all once a spring ephemeral is gone),
driven by the date and the place (USDA hardiness zone or latitude, plus elevation). Plants are drawn in distance
tiers (full plants where you walk, baked cards nearby, a colored speckle further out, and an average color for the
ground from the air), they sway in the wind, and they are placed by location seeds so a place looks the same every
time you come back. Every plant is built from code: the library downloads nothing.

AvioWeave Plants. Part of the AvioWeave family of browser-based flight simulator projects. AvioWeave is a collection
of open-source libraries that connects physical flight simulator hardware to web browsers, enabling cross-platform
cockpit integration without manufacturer-specific desktop software. This library is the small vegetation: what grows
in meadows, along roads, at the woods' edge, in wetlands, lawns and coastal dunes.

**See the family together:** [AvioWeave Sim](https://github.com/avioweave/sim) is a browser sim where you drive and fly a real county (Warren County, Virginia). Live demo: https://avioweave.github.io/sim/
All AvioWeave libraries: https://github.com/avioweave (site: https://avioweave.github.io/)

**Live demo:** https://avioweave.github.io/plants/ (any browser with WebGL 2): every species by habitat with a date
slider through the year, one species on eight dates, and meadow / roadside / woodland-edge / wetland / lawn / dune /
woodland scenes to walk through or fly over, with a wind slider, tier switches and an fps readout.

Plain JavaScript modules, no build step. [three.js](https://threejs.org/) is the only thing it needs (a peer
dependency; tested with r187). Same species + seed + date + zone = the same plant, every time.

![A Virginia meadow in July at walking height: coneflowers, bergamot, Queen Anne's lace and black-eyed Susans among grasses](docs/screenshots/meadow-walk.jpg)

| | |
| --- | --- |
| ![The woods' edge in September](docs/screenshots/edge-september.jpg) | ![A road verge in late June](docs/screenshots/roadside-walk.jpg) |
| The woods' edge in mid-September: goldenrod, asters, Joe-Pye weed (the trees are simple stand-ins) | A road verge in late June: coneflowers, milkweed, chicory, Queen Anne's lace |
| ![Woodland floor species in April](docs/screenshots/woodland-april.jpg) | ![Common milkweed through the year](docs/screenshots/seasons-milkweed.jpg) |
| Woodland floor in late April: bluebells, trillium, mayapple, ferns, violets | Common milkweed on eight dates, April to January: shoots, flowers, pods, silk, stalks |
| ![A wetland in August](docs/screenshots/wetland-august.jpg) | ![The meadow in January](docs/screenshots/meadow-winter.jpg) |
| Wetland in August: cattails, soft rush, cardinal flower, jewelweed | The same meadow in January: tan stalks, seed heads, copper little bluestem |

## Quick start

```html
<script type="importmap">{ "imports": {
  "three": "https://unpkg.com/three@0.187.0/build/three.module.js"
} }</script>
<script type="module">
import * as THREE from 'three';
import { createPlant, PlantField, scatterPlants } from './src/index.js';

const scene = new THREE.Scene();
const sun = new THREE.DirectionalLight(0xfff2dc, 2.1);
scene.add(new THREE.HemisphereLight(0xd6e6ff, 0x6d6450, 1.35), sun);

// one plant: species key, seed (variant), date, climate
scene.add(createPlant({ species: 'purple_coneflower', seed: 2, date: '2026-07-10', zone: '7a' }));

// a meadow: scatter by habitat, draw in tiers
const field = new PlantField({ renderer, date: '2026-07-10', zone: '7a', wind: { speed: 5, direction: 270, gustiness: 0.4 }, lights: [sun] });
field.addPatch('tile-0', scatterPlants({ area: { x0: -100, z0: -100, x1: 100, z1: 100 }, habitat: 'meadow', density: 2, seed: 7, includeDormant: true }));
scene.add(field.group);
// every frame:
field.frame(camera, clockSeconds, dtSeconds);
</script>
```

With npm (not published yet): `npm install three` and add this repository as a dependency; the package name is
`@avioweave/plants`.

## API

Everything is exported from `src/index.js`. Coordinates: +y up, +x east, -z north, meters (the same frame as Trees'
`Forest`: `e` = x, `n` = -z).

**Pure (no three.js; node and workers)**

| export | what it does |
| --- | --- |
| `SPECIES`, `SPECIES_TABLE`, `getSpecies(key \| id)`, `HABITATS` | the species table (`src/species.json` is the source of truth) |
| `plantState(sp, doy, elevM, u, table, climate)` | the plant on a day: `present`, `form` (growing / stalk / rosette / evergreen / bare), `grow`, `leafAmt`, `flower`, `budding`, `seed`, `ripe`, `release` (seeds flying), `released`, `progress` (fall color), `dry`, `flop`, colors. Same shape as Trees' `treeState(sp, doy, elevM, u, table, phase)`; `climate` = `{ zone, latitude }` |
| `resolveDay(x)`, `SEASONS`, `phaseName(state)` | day of year from a number, `Date`, `'YYYY-MM-DD'`, a season key (`bloom`, `spring`, `summer`, `fall`, `late-fall`, `winter`, `snow`, the same keys as Trees and Surfaces) or `{ dayOfYear \| date \| season }` |
| `climateShift({ zone, latitude, elevation })`, `zoneValue`, `zoneName`, `inZone(sp, zone)`, `zoneFromLatitude` | calendar shift in days for a place (Hopkins' law for latitude and elevation; about 8 spring days per half zone, an estimate); zones as numbers with .5 = b, like Trees |
| `seedFromLocation(loc, species?, salt?)` | stable seed for `{ lat, lon }`, `[lon, lat]`, `{ x, y }`, `{ x, z }`, `{ e, n }` (+ `cellId`); the same algorithm as Trees, so a place gives one base seed in both |
| `scatterPlants({ area, habitat \| species, date, zone, latitude, density, seed, ground, includeDormant, max })` | instances `{ id, x, y, z, species, variant, rot, scale, u }` on a world-anchored 1 m grid: overlapping or tiled areas give identical plants; species come from the habitat's community, filtered by zone, grouped into colonies; `ground(x, z)` returns the height or `null` where nothing grows |
| `bloomPatches({ area, habitat, date, zone, patch })` | blooming color patches `{ x, z, radius, color, amount, species }` for a terrain or Surfaces meadow shader |
| `getAverageColor(habitat, date, zone, { latitude, ground, density })` | the aerial tier: `{ color, hex, bloom, cover }` a habitat's plants give the ground from the air on that date |
| `plantColor(sp, state)`, `communityWeights(habitat, zone)` | one plant's dominant color; a habitat's species weights |
| `generatePlant(sp, { seed, state, height, spread, climb, detail, snow })`, `plantSize(sp, seed)` | raw triangle arrays (position, normal, color, flex) for one plant |
| `BEAUFORT`, `beaufortWind(force, direction)`, `normalizeWind`, `windSway(...)`, `WIND_GLSL`, `GROUND_WIND` | wind: `{ speed (m/s at 10 m), direction (deg FROM), gustiness 0..1 }`, the same state as Trees' `Wind` (a Trees `Wind` can be passed directly) |

**three.js**

| export | what it does |
| --- | --- |
| `createPlant({ species, seed, date, zone, latitude, climb, wind \| uniforms })` | one plant as an `InstancedMesh` (1 instance) with wind sway |
| `PlantField({ renderer, date, zone, latitude, elevation, wind, tiers, chunk, lights })` | many plants in tiers. `addPatch(key, list)`, `removePatch`, `setInstances`, `setDate(date, climate)`, `setWind`, `setTier(name, { enabled, far, max })`, `frame(camera, t, dt)`, `stats`, `drawCalls()`, `dispose()` |
| `TIER_DEFAULTS` | `walking` (to 14 m, 6000 plants, 1.5 M triangles), `near` (to 75 m, 60000 cards), `mid` (to 400 m, 300000 points), `particles` (400 floating seeds); each has `enabled` |
| `makePlantMaterial`, `makeCardMaterial`, `cardGeometry`, `plantGeometry`, `makeWindUniforms`, `setWindUniforms` | the building blocks, for hosts with their own instancing |

### Distance tiers

| tier | distance (default) | drawn as | cost |
| --- | --- | --- | --- |
| walking | 0-14 m | full procedural plants: stems, leaves, petals, florets, seed heads; one `InstancedMesh` per species variant (4 variants each); wind sway; light through leaves | ~300-4000 triangles per plant, capped at 1.5 M |
| near | 14-75 m | three crossed cards (two side views, one top view) baked at run time from the walking meshes into one 2048 px atlas, so the silhouette matches; same sway | one draw call |
| mid | 75-400 m | one colored point per plant, colored by its state today (flowers, foliage, stalks), dithered fade | one draw call |
| aerial | beyond | nothing drawn: give the ground `getAverageColor(habitat, date, zone)` | 0 |

Plants are grouped into 8 m chunks; a chunk gets a tier from its distance and is skipped outside the view frustum;
the nearest chunks win the budgets and the rest drop to the next tier. Each tier and the floating seeds have an off
switch (`setTier('near', { enabled: false })`). Floating seeds (milkweed silk, dandelion and thistle down, goldenrod
and aster fluff, cattail fluff) drift downwind from walking-tier plants in their release season.

### Wind coverage

Every vertex the generator emits carries a `flex` (bend, flutter) pair (`finish()` in `src/generator.js`): `bend`
comes from the vertex's own height on the plant (so a tall stem tip leans more than its base, automatically, for
every species and form - no per-species opt-in needed) and `flutter` is whatever each primitive call (`tube`,
`ribbon`, `blob`, `sphere`, `disc`, `cone`) was given, deliberately higher for leaves/petals/florets/panicles
(0.6-1.4) than for stiff stems (0.1-0.3). Both tiers that draw real geometry (walking meshes and near cards) run the
same `plantSway()` (`src/wind.js`) in the vertex shader, so sway is consistent all the way out to ~75 m; the `mid`
tier is a single colored point per plant and does not sway (there is nothing to bend). Surveyed while fixing the
dandelion report:

* The dandelion/thistle seed-head fix (above) is the only species-specific gap found; every other seed head, petal,
  leaf and blade already gets bend + flutter from the primitives above.
* **Known limitation, not fixed here:** `plantSway()`'s gust phase (`along`/`across`/`plantPhase`) is computed once
  per plant instance (from its world position), not per vertex or per element. Two elements on the same plant with
  the same `flutter` value move in lockstep; only their different heights (`bend`) make them diverge. That's close
  enough for stems, leaves and petals (which differ in height anyway), but it is why the new pappus filaments still
  sway as a loose group rather than fully independently - true per-filament independence would need a per-vertex
  (or per-instance, for a particle approach) random phase threaded through `SWAY_VERTEX` in `src/render.js`, which
  touches the shared material every species uses, so it is left as follow-up rather than bundled into this fix.
* **Known limitation, not fixed here:** both tiers still use `MeshLambertMaterial` with a hand-rolled back-lit
  translucency boost (`TRANSLUCENT_FRAGMENT`), not a PBR material - no roughness/specular variation between a waxy
  leaf and a dry stalk, no real subsurface scattering. Moving to `MeshPhysicalMaterial` (or a custom PBR shader)
  would be a renderer-wide change affecting every species' look, not a dandelion-specific fix, so it's reported here
  as the follow-up Lewis asked about rather than attempted in this pass.

## Species

41 species. Zones, heights and bloom seasons from the NC State Extension Plant Toolbox, native status from USDA
PLANTS, bloom months from the Lady Bird Johnson Wildflower Center (natives), invasive ranks from the Virginia DCR
list; the day-by-day calendar is an estimate narrowed to northern Virginia. Per-species links and which numbers are
estimates: [docs/SOURCES.md](docs/SOURCES.md).

| group | species |
| --- | --- |
| meadow and roadside wildflowers | black-eyed Susan, purple coneflower, common milkweed, butterfly weed, Canada goldenrod, New England aster, wild bergamot, lanceleaf coreopsis, firewheel (blanket flower) |
| wet ground | hollow Joe-Pye weed, New York ironweed, cardinal flower, jewelweed, broadleaf cattail, soft rush |
| woodland floor (spring ephemerals and more) | Virginia bluebells, large-flowered trillium, mayapple, bloodroot, common blue violet |
| ferns | Christmas fern (evergreen), cinnamon fern, hay-scented fern |
| weeds | Queen Anne's lace, chicory, dandelion, white clover, broadleaf plantain (non-native, not on the VA invasive list); bull thistle (**invasive, VA Medium**); common ragweed, pokeweed, wild onion (native) |
| grasses | little bluestem, switchgrass, broomsedge, sea oats, pink muhly grass |
| vines and groundcovers | Virginia creeper, poison ivy, trumpet creeper, Japanese honeysuckle (**invasive, VA High**) |

Growth forms: upright forbs, basal rosettes, creeping mats, clumps (grasses, rushes, cattails, wild onion), ferns,
trillium, umbrella (mayapple) and vines (sprawling on the ground, or climbing a post with `climb`).

## What belongs where

* **avioweave/plants (this repo):** individual non-woody plants: wildflowers, weeds, ferns, clumping grasses,
  sedges and rushes, cattails, vines and groundcovers (woody vines included, as ground and fence plants), their
  seasons, seeds and placement.
* **[avioweave/trees](https://github.com/avioweave/trees):** trees and woody shrubs, their litter and leaf carpets.
  Plants mirrors its data model: day-of-year calendar at Front Royal, `pheno` field names (`bud`, `leaf`, `flower`,
  `color`, `peak`, `drop`), `colors` keys, zones as numbers with .5 = b, `seedFromLocation`, `mulberry32` / `hash32`,
  `SEASONS` / `resolveDay` and the wind state.
* **[avioweave/surfaces](https://github.com/avioweave/surfaces):** ground materials and mass turf / grass blades. A
  meadow material can take `bloomPatches()` or `getAverageColor()` from this library, or scatter plants with
  `scatterPlants()` over its own ground.

## Tests

* `npm test` (29): data validation (every species has zones, bloom window, heights, habitats and sources; species.js
  matches species.json; SOURCES.md is current), determinism (same seed = same plant, location seeds are golden and
  match Trees, scatter revisits / overlaps / tiles agree, the date never moves a plant), triangle winding vs normals,
  the calendar (who flowers when, ephemerals gone by summer, winter skeletons, floating seeds, zone shifts), wind
  and aerial colors, and that the pure modules stay pure.
* Browser: serve the repo root (`python3 -m http.server 18963 --bind 127.0.0.1`), then
  `NODE_PATH=<dir with playwright> node test/browser-demo.mjs http://127.0.0.1:18963 test/out [--gpu] [--quick]`:
  every species in four seasons draws (or correctly draws nothing when dormant), every habitat gallery and scene
  draws, near cards and the mid speckle draw on their own, no console errors, and frame times with each tier on and
  off (`test/out/perf.json`).

**Performance** (meadow, 229,000 plants, 1280 x 720; `test/out/perf.json`). On an RTX 3080 Ti that other jobs
were keeping at 100% (numbers are noisy; each frame waits for the GPU with a 1-pixel read):

| view | tiers | ms / frame | draw calls | triangles |
| --- | --- | --- | --- | --- |
| walking height | all on (780 full plants, 17,100 cards, 52,500 points) | 3.4 | 95 | 1.50 M |
| walking height | walking tier off | 3.0 | 4 | 0.11 M |
| walking height | near cards only | 2.8 | 2 | 0.11 M |
| walking height | all off (sky and ground) | 2.3 | 1 | 0 |
| fly, 100 m out | all on (3,300 cards, 137,000 points) | 4.3 | 4 | 0.02 M |

Building the 41 x 4 plant variants for a date takes about 0.6 s and baking the card atlas about 1 s (once per date
change). Under SwiftShader (software WebGL, used by the default test run) the same walking view takes seconds per
frame; the tiers still keep it drawable.

Integration notes for AvioWeave Sim, Surfaces and Trees: [docs/INTEGRATION.md](docs/INTEGRATION.md).

## Known issues

* Plants are stylized: low-poly ribbons and polyhedra with vertex colors, no textures. Up close, grass blades are
  flat strips and florets are small octahedra. Dandelion and bull thistle seed clocks are now individual pappus
  filaments (`drawHead()`'s `'puff'` case in `src/generator.js`), not a solid sphere, but they still share one
  wind phase per plant (see "Wind coverage" below) rather than swaying independently.
* A plant with several flower scapes/heads can legitimately show more than one lifecycle stage at once (e.g. a
  dandelion opening new flowers for weeks after its first scapes have gone to seed: `headKind()` in
  `src/generator.js` resolves 'flower' vs 'bud' vs 'seed' per scape from that scape's own random draw, not once
  per plant). Seeing both yellow flowers and white clocks on the same dandelion on the same day is realistic, not
  a bug - the demo's "one species through the year" labels now call this out (`stageLabel()` in `docs/demo.js`)
  instead of only ever printing one word.
* The near cards are crossed billboards: from some angles you can see the cross. The tier switch is per chunk
  without a cross-fade, so a careful eye sees plants change between full mesh and card at about 14 m.
* Vines either sprawl on the ground or climb a post at the plant's origin; they do not yet climb real trees, fences
  or walls (the host would pass a support).
* The calendar is calibrated to northern Virginia and shifted by zone or latitude with simple rules; it does not
  use growing degree days yet, and southern species' calendars in zones 9-10 are rough.
* The demo's ground, road, pond and tree line are simple stand-ins for AvioWeave Surfaces and Trees.

## Credits and licenses

* Code: MIT (see LICENSE).
* Species facts: USDA NRCS PLANTS Database (public domain); North Carolina Extension Gardener Plant Toolbox (NC State
  University); Lady Bird Johnson Wildflower Center Native Plant Database; Virginia DCR Invasive Plant Species List
  (2024). Facts are cited, no page text or images are copied; the short values each source gave are in
  `docs/research/source-facts.json`. Wind bands: NWS Beaufort scale. Details: [docs/SOURCES.md](docs/SOURCES.md).
* Demo: three.js r187 (MIT, `docs/vendor/three-LICENSE`) with its OrbitControls add-on. Scene layouts are seeded
  random, not real data. AvioWeave icon (`docs/brand/`): artwork by Lewis Moten.
