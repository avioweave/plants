// Prototype proof for docs/CLUSTERING-DESIGN.md: shows siteField()/siteAffinity() shifting species toward their
// preferred moisture, compared to the same scatter with `site: false` (old behavior). Not part of `npm test`;
// run directly:  node test/site-affinity-demo.mjs
import { scatterPlants } from '../src/scatter.js';
import { siteField } from '../src/site.js';

const area = { x0: 0, z0: 0, x1: 120, z1: 120 };
const seed = 42;
const site = siteField(seed);
const list = ['cardinal_flower', 'jewelweed', 'little_bluestem', 'broomsedge'];
const common = { area, species: list, seed, density: 2, includeDormant: true, max: 200000 };
const withAffinity = scatterPlants(common);
const noAffinity = scatterPlants({ ...common, site: false });

function bucket(instances) {
  const rows = { wet: {}, dry: {} };
  for (const key of list) { rows.wet[key] = 0; rows.dry[key] = 0; }
  for (const p of instances) {
    const m = site(p.x, p.z).moisture;
    (m > 0.5 ? rows.wet : rows.dry)[p.species]++;
  }
  return rows;
}

const w = bucket(withAffinity), n = bucket(noAffinity);
console.log('species         preference   wet-share (old)   wet-share (with affinity)');
for (const key of list) {
  const oldShare = n.wet[key] / (n.wet[key] + n.dry[key]);
  const newShare = w.wet[key] / (w.wet[key] + w.dry[key]);
  console.log(key.padEnd(16), String((oldShare * 100).toFixed(1) + '%').padEnd(19), (newShare * 100).toFixed(1) + '%');
}
console.log('total instances unchanged:', withAffinity.length === noAffinity.length, withAffinity.length);
