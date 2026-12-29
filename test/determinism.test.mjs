// Determinism: seeds, location seeds, scatter stability, and structure that does not move with the season.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SPECIES, SPECIES_TABLE, getSpecies } from '../src/species.js';
import { mulberry32, hash32, cellSeed, valueNoise2 } from '../src/random.js';
import { seedFromLocation } from '../src/geoseed.js';
import { generatePlant } from '../src/generator.js';
import { plantState } from '../src/phenology.js';
import { scatterPlants, bloomPatches } from '../src/scatter.js';

function fp(g) {
  let h = 2166136261 >>> 0;
  const f = new Float32Array(g.position.buffer.slice(0));
  const u = new Uint32Array(f.buffer);
  for (let i = 0; i < u.length; i += 7) h = hash32(h, u[i]);
  return `${g.tris}:${h}`;
}

test('mulberry32 / hash32 match AvioWeave Trees', () => {
  // reference values checked against Trees' generator.js (shared seeds mean the same thing in both libraries)
  const r = mulberry32(1);
  assert.equal(Math.round(r() * 1e9), 627073941);
  assert.equal(hash32(1, 2, 3), 3034531621);
  assert.notEqual(hash32(1, 2, 3), hash32(3, 2, 1));
});

test('seedFromLocation is stable, quantized and sensitive to species and salt', () => {
  const a = seedFromLocation({ lat: 38.9187, lon: -78.1944 }, 'dandelion', 7);
  // golden value: changing it changes every revisit in every host, so it must never drift
  assert.equal(a, seedFromLocation({ lat: 38.918700000000001, lng: -78.19440000000002 }, 'dandelion', 7));
  assert.equal(a, seedFromLocation([-78.1944, 38.9187], 'dandelion', 7));
  assert.equal(a, seedFromLocation({ lat: 38.9187, lon: -78.1944 }, getSpecies('dandelion').id, 7), 'species key or id');
  assert.equal(a, 2907688038);
  assert.notEqual(a, seedFromLocation({ lat: 38.9188, lon: -78.1944 }, 'dandelion', 7));
  assert.notEqual(a, seedFromLocation({ lat: 38.9187, lon: -78.1944 }, 'chicory', 7));
  assert.notEqual(a, seedFromLocation({ lat: 38.9187, lon: -78.1944 }, 'dandelion', 8));
  const m = seedFromLocation({ x: 12.345, z: -7.5 }, 3, 1);
  assert.equal(m, seedFromLocation({ x: 12.3450001, z: -7.5 }, 3, 1));
  assert.equal(m, seedFromLocation({ e: 12.345, n: 7.5 }, 3, 1));
  assert.equal(m, seedFromLocation({ x: 12.345, y: 7.5 }, 3, 1));
  assert.equal(m, 1471352274);
  assert.notEqual(seedFromLocation({ x: 1, y: 2, cellId: 'tile-4' }), seedFromLocation({ x: 1, y: 2 }));
});

test('seedFromLocation gives the same base seed as AvioWeave Trees (when a Trees checkout sits beside this repo)', async (t) => {
  const p = new URL('../../avioweave-trees/src/geoseed.js', import.meta.url);
  if (!fs.existsSync(p)) return t.skip('no ../avioweave-trees checkout');
  const T = await import(p.href);
  for (const loc of [{ lat: 38.9187, lon: -78.1944 }, { x: 12.345, y: 7.5 }, { e: -400.27, n: 1033.9 }, { x: 3, z: -4, cellId: 'tile-9' }, { x: 3, y: 4, cellId: 12 }]) {
    assert.equal(seedFromLocation(loc), T.seedFromLocation(loc), JSON.stringify(loc));
    assert.equal(seedFromLocation(loc, null, 5), T.seedFromLocation(loc, null, 5));
  }
});

test('valueNoise2 and cellSeed are pure', () => {
  assert.equal(valueNoise2(3.3, -1.2, 9), valueNoise2(3.3, -1.2, 9));
  assert.equal(cellSeed(5, -3, 1), cellSeed(5, -3, 1));
  const v = valueNoise2(10.5, 3.25, 4); assert.ok(v >= 0 && v <= 1);
});

test('same species + seed + state = identical geometry; seeds differ', () => {
  for (const sp of SPECIES) {
    const st = plantState(sp, 200, 200, 0.5, SPECIES_TABLE);
    const a = fp(generatePlant(sp, { seed: 3, state: st }));
    const b = fp(generatePlant(sp, { seed: 3, state: st }));
    assert.equal(a, b, sp.key);
    if (st.present) assert.notEqual(a, fp(generatePlant(sp, { seed: 4, state: st })), sp.key + ' seeds should differ');
  }
});

test('structure does not move with the season: stems stand in the same place in June and September', () => {
  const sp = getSpecies('canada_goldenrod');
  const a = generatePlant(sp, { seed: 2, state: plantState(sp, 180, 200, 0.5, SPECIES_TABLE) });
  const b = generatePlant(sp, { seed: 2, state: plantState(sp, 260, 200, 0.5, SPECIES_TABLE) });
  // the first stem's base triangle is the first thing emitted in both
  for (let i = 0; i < 9; i++) assert.ok(Math.abs(a.position[i] - b.position[i]) < 1e-6);
});

test('triangle winding agrees with the normals (double-sided lighting stays right side up)', () => {
  for (const sp of SPECIES) for (const d of [110, 200, 290, 20]) {
    const g = generatePlant(sp, { seed: 1, state: plantState(sp, d, 200, 0.5, SPECIES_TABLE), climb: sp.form === 'vine' ? 1.4 : 0 });
    const P = g.position, N = g.normal;
    for (let t = 0; t < g.tris; t++) {
      const o = t * 9;
      const ax = P[o + 3] - P[o], ay = P[o + 4] - P[o + 1], az = P[o + 5] - P[o + 2];
      const bx = P[o + 6] - P[o], by = P[o + 7] - P[o + 1], bz = P[o + 8] - P[o + 2];
      const fx = ay * bz - az * by, fy = az * bx - ax * bz, fz = ax * by - ay * bx;
      const fl = Math.hypot(fx, fy, fz);
      if (fl < 1e-9) continue;
      const dd = fx * (N[o] + N[o + 3] + N[o + 6]) + fy * (N[o + 1] + N[o + 4] + N[o + 7]) + fz * (N[o + 2] + N[o + 5] + N[o + 8]);
      assert.ok(dd / fl > -1e-3, `${sp.key} day ${d} triangle ${t}`);
    }
    for (const v of P) assert.ok(Number.isFinite(v), sp.key + ' finite');
  }
});

test('scatter: same inputs give the same plants, revisits and overlaps agree', () => {
  const o = { area: { x0: -20, z0: -20, x1: 20, z1: 20 }, habitat: 'meadow', date: 200, zone: '7a', density: 2, seed: 11 };
  const a = scatterPlants(o), b = scatterPlants(o);
  assert.ok(a.length > 1000);
  assert.deepEqual(a, b);
  // an overlapping area: plants inside the overlap are identical
  const c = scatterPlants({ ...o, area: { x0: 0, z0: -5, x1: 35, z1: 30 } });
  const inside = (p) => p.x >= 0 && p.x < 20 && p.z >= -5 && p.z < 20;
  const key = (p) => `${p.id}:${p.species}:${p.x.toFixed(4)}:${p.z.toFixed(4)}:${p.variant}`;
  assert.deepEqual(a.filter(inside).map(key).sort(), c.filter(inside).map(key).sort());
  // tiles add up to the whole
  const t1 = scatterPlants({ ...o, area: { x0: -20, z0: -20, x1: 0, z1: 20 } }), t2 = scatterPlants({ ...o, area: { x0: 0, z0: -20, x1: 20, z1: 20 } });
  assert.equal(t1.length + t2.length, a.length);
  // a different world seed changes things
  assert.notDeepEqual(scatterPlants({ ...o, seed: 12 }).slice(0, 20), a.slice(0, 20));
});

test('scatter: positions do not change with the date, only which plants show', () => {
  const o = { area: { x: 0, z: 0, radius: 15 }, habitat: 'woodland', zone: '7a', density: 2, seed: 3 };
  const spring = scatterPlants({ ...o, date: 110 }), summer = scatterPlants({ ...o, date: 210 }), all = scatterPlants({ ...o, includeDormant: true });
  const ids = new Map(all.map((p) => [p.id, p]));
  for (const p of [...spring, ...summer]) assert.deepEqual(ids.get(p.id), p);
  assert.ok(spring.some((p) => p.species === 'virginia_bluebells'));
  assert.ok(!summer.some((p) => p.species === 'virginia_bluebells'), 'ephemerals are gone in summer');
});

test('scatter: zones filter species; ground() can exclude spots; species weights work', () => {
  const area = { x0: 0, z0: 0, x1: 30, z1: 30 };
  const cold = scatterPlants({ area, habitat: 'dune', zone: '6a', density: 1, includeDormant: true });
  assert.ok(!cold.some((p) => p.species === 'sea_oats'), 'sea oats are zones 7-11');
  const warm = scatterPlants({ area, habitat: 'dune', zone: '9a', density: 1, includeDormant: true });
  assert.ok(warm.some((p) => p.species === 'sea_oats'));
  const road = scatterPlants({ area, habitat: 'roadside', density: 1, ground: (x) => (x < 10 ? null : 0.5), includeDormant: true });
  assert.ok(road.every((p) => p.x >= 10 && p.y === 0.5));
  const mix = scatterPlants({ area, species: { dandelion: 1 }, density: 1, includeDormant: true });
  assert.ok(mix.length && mix.every((p) => p.species === 'dandelion'));
});

test('bloomPatches: goldenrod gold in September meadows, nothing in January', () => {
  const area = { x0: 0, z0: 0, x1: 200, z1: 200 };
  const sep = bloomPatches({ area, habitat: 'meadow', date: 265, zone: '7a' });
  assert.ok(sep.length > 20);
  assert.ok(sep.some((p) => p.species === 'canada_goldenrod'));
  assert.equal(bloomPatches({ area, habitat: 'meadow', date: 20, zone: '7a' }).length, 0);
});
