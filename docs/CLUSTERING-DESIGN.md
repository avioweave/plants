# Clumping and site affinity in `scatterPlants` — design + prototype

Lewis's observation: real wildflower/weed stands grow in clumps (same-species and mixed-species), and some
species clearly favor wet/shaded ground (cardinal flower, jewelweed) or dry/sunny ground (little bluestem,
broomsedge), but the scene looks "randomly mixed" when walking or flying it.

## What the scatter code already does (read before designing)

`src/scatter.js` (`scatterPlants`) already has one clumping mechanism: for every candidate point it samples
`valueNoise2(px / colonyScale[i], pz / colonyScale[i], colonySeeds[i])` **per species**, independently seeded
(`hash32(seed, speciesKey, 0x434f4c)`), and uses `0.05 + col*col*3` to bias that species' pick weight up or down.
`colonyScale` is 5 (fern/umbrella/creeping forms), 7 (clump forms) or 9 m (everything else). This is real,
working same-species patchiness ("mayapple and hay-scented fern carpets, goldenrod stands" per the file's own
header comment) — it is **not** nothing.

What it does *not* have, confirmed by reading `scatter.js`, `color.js` and `species.json` in full:

- **No moisture/shade field at all.** The only per-cell randomness besides the per-species colony noise is one
  density-patchiness noise (`patch = 0.35 + 1.3*valueNoise2(cx/11, cz/11, seed^...)`) that thins/thickens the
  whole cell uniformly — it doesn't distinguish wet from dry or sun from shade, and every species in a habitat's
  community is weighted by it identically.
- **No per-species moisture/shade preference data.** `species.json` has `habitats` (coarse: `wetland`,
  `woodland`, ...) and `abundance`, but nothing finer. Two species in the same habitat (cardinal_flower and
  jewelweed are both tagged `wetland, woodland_edge`) get the exact same treatment inside that habitat — the
  system can put a species in the right habitat but not in the right *spot* within it.
- **No mixed-species correlation.** Because each species' colony noise is independently seeded, two species that
  *should* co-occur (both want wet shade) have statistically uncorrelated patches — they'll never reliably
  clump together, only separately. This is almost certainly why it reads as "randomly mixed": the existing
  per-species noise creates within-species texture, but nothing pulls ecologically similar species into the
  same patches or pushes dissimilar ones apart.

So the gap is real and specific: add a shared site field that several species can respond to (gets mixed-species
clumping for free, since species with similar preferences respond to the same field), without touching the
existing colony-noise mechanism (keep the same-species texture it already gives).

## What was prototyped (this branch, not merged)

- **`src/site.js`** (new, pure, no three.js): `siteField(seed, { moistureScale, shadeScale })` returns a
  `(x, z) => { moisture, shade }` sampler built from two independently-seeded `valueNoise2` fields at a coarser
  scale (28 m / 18 m default) than plant spacing, so moisture and shade read as meter-scale patches, not per-cell
  noise. `siteAffinity(sp, site)` turns a species' `site` preference (`{ moisture, shade, tolerance }`, 0..1) and
  a sampled site into a weight multiplier: a Gaussian-ish falloff around the preferred value, floored at 0.08 (a
  species can still turn up off its favored ground, just rarely — real stands aren't fenced).
- **`species.json`**: added a `site` field to 10 species spanning the spectrum, as a worked example, not a full
  pass: `cardinal_flower`, `jewelweed`, `virginia_bluebells`, `mayapple`, `christmas_fern`, `cinnamon_fern`
  (wet/shaded) vs. `little_bluestem`, `broomsedge`, `blanket_flower`, `sea_oats` (dry/sunny), plus `soft_rush`
  (wet/sunny, to show the two fields are independent). Each is added to that species' `estimates` array (it's an
  editorial judgment call, not sourced from the Toolbox/USDA/LBJ references the rest of the data cites).
- **`scatterPlants`** takes a new optional `site(x, z)` option (defaults to `siteField(seed)`; pass `false` to
  get the exact old behavior). Where present, each species' colony-noise weight is multiplied by
  `siteAffinity(comm[i].sp, site(px, pz))` before the weighted pick — species without a `site` tag are
  unaffected (multiplier 1), so this is additive, not a rewrite of existing species' placement.
- **`src/index.js`** exports `siteField`, `siteAffinity`.
- All 29 existing tests still pass unmodified (`npm test`); `npm run species` was re-run so `species.js` and
  `docs/SOURCES.md` stay generated from `species.json` per the repo's own rule.

### Measured effect

`node --input-type=module` script (see `test/site-affinity-demo.mjs`), scattering
`['cardinal_flower', 'jewelweed', 'little_bluestem', 'broomsedge']` together over a 120x120 m area, seed 42,
bucketed by whether each instance's `site(x,z).moisture` was above/below 0.5:

| species | preference | wet-side share, old (site:false) | wet-side share, with affinity |
| --- | --- | --- | --- |
| jewelweed | wet 0.85 | 35.9% | 54.0% |
| cardinal_flower | wet 0.90 | 34.5% | 53.5% |
| little_bluestem | dry 0.15 | 38.4% | 19.2% |
| broomsedge | dry 0.20 | 37.8% | 21.9% |

Wet-preferring species roughly flip from under-represented to over-represented on the wet side, and dry
preferring species' wet-side share drops by about half — a real, measurable shift in the expected direction,
not just a different random draw (instance counts are identical between the two runs: 28,823 both times, since
`site` only reweights which species wins a slot, never how many slots exist).

## What was *not* built (scoped as follow-up, not abandoned)

- **Site data for the other 31 species.** The 10 tagged here were picked to span the spectrum and prove the
  mechanism; filling in the rest (most species probably want a wide/neutral `tolerance` rather than a strong
  preference — e.g. dandelion and white clover are genuine generalists) is real editorial work, not a code
  change. Tracked as a follow-up issue (see below) rather than guessed at here.
- **Real terrain-driven moisture/shade.** `siteField`'s noise is an explicit placeholder; a host with actual
  low-ground/stream data or a Trees canopy density map should pass its own `site(x, z)` sampler (the option is
  built to take one) instead of relying on the noise proxy forever. That integration is sim-side, not this
  library's to build blind.
- **A true Poisson-disc / jittered-grid pass.** The weight-multiplier approach reuses the existing per-cell
  random draw (every draw still happens before any rejection, so the scatter's "revisits and overlaps agree"
  determinism guarantee — tested in `determinism.test.mjs` — is untouched). A geometric clustering pass
  (explicit cluster centers with Poisson-disc spacing between them) would give tighter, more bounded clumps than
  a continuous noise reweight, but it's a bigger architectural change to a function three other things
  (`bloomPatches`, `getAverageColor` via `communityWeights`) already depend on; worth a dedicated design pass of
  its own rather than folding into this prototype.

## Follow-up issue

Filed on the tracker: fill in `site` preference data for the remaining species, and evaluate real terrain/canopy
integration once AvioWeave Sim has ground moisture or Trees exposes canopy density at a point.
