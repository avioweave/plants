// Seasons, climate, wind and colors: the calendar behaves like the plants it models.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SPECIES, SPECIES_TABLE, getSpecies } from '../src/species.js';
import { plantState, phaseName, resolveDay, SEASONS, dayOfYear } from '../src/phenology.js';
import { climateShift, zoneValue, zoneName, inZone, zoneFromLatitude, zoneMinTempF } from '../src/climate.js';
import { BEAUFORT, beaufortWind, beaufortForce, windSway, normalizeWind, downwind } from '../src/wind.js';
import { getAverageColor, plantColor } from '../src/color.js';

const st = (k, d, c = {}) => plantState(getSpecies(k), d, 200, 0.5, SPECIES_TABLE, c);

test('resolveDay takes the same inputs as Trees (season keys, dates, day numbers)', () => {
  assert.equal(resolveDay('summer'), 190);
  assert.equal(resolveDay({ season: 'fall' }), 295);
  assert.equal(resolveDay('2026-03-01'), 60);
  assert.equal(resolveDay({ dayOfYear: 400 }), 35);
  assert.equal(resolveDay(new Date(2026, 6, 9)), 190);
  assert.equal(dayOfYear('2026-12-31'), 365);
  assert.deepEqual(SEASONS.map((s) => s.key), ['bloom', 'spring', 'summer', 'fall', 'late-fall', 'winter', 'snow']);
});

test('northern Virginia calendar: who is in flower when', () => {
  assert.ok(st('dandelion', 110).flower > 0.5, 'dandelions in April');
  assert.ok(st('bloodroot', 80).flower > 0.5, 'bloodroot in March');
  assert.ok(st('virginia_bluebells', 110).flower > 0.5, 'bluebells in April');
  assert.ok(st('large_flowered_trillium', 118).flower > 0.5, 'trillium late April');
  assert.ok(st('common_milkweed', 182).flower > 0.5, 'milkweed early July');
  assert.ok(st('canada_goldenrod', 265).flower > 0.5, 'goldenrod in September');
  assert.ok(st('new_england_aster', 275).flower > 0.5, 'asters in early October');
  assert.equal(st('canada_goldenrod', 190).flower, 0, 'no goldenrod in July');
  assert.equal(st('chicory', 20).flower, 0, 'nothing in January');
});

test('spring ephemerals are gone by midsummer; annuals die at frost; evergreens stay', () => {
  for (const k of ['virginia_bluebells', 'large_flowered_trillium', 'mayapple']) assert.equal(st(k, 230).present, false, k);
  assert.equal(st('jewelweed', 330).present, false);
  assert.equal(st('christmas_fern', 20).present, true);
  assert.equal(st('christmas_fern', 20).form, 'evergreen');
  assert.ok(st('christmas_fern', 20).flop > 0.3, 'christmas fern lies flat in winter');
  assert.equal(st('japanese_honeysuckle', 20).form, 'evergreen');
});

test('winter skeletons: dried stalks with seed heads, copper bluestem, orange broomsedge, cattail fluff', () => {
  const g = st('canada_goldenrod', 20);
  assert.equal(g.form, 'stalk'); assert.equal(g.seed, 1);
  const lb = st('little_bluestem', 20);
  assert.equal(lb.form, 'stalk');
  assert.ok(lb.leaf[0] > lb.leaf[1] && lb.leaf[1] > lb.leaf[2], 'little bluestem is copper in winter');
  assert.equal(st('broomsedge', 20).form, 'stalk');
  assert.ok(st('broadleaf_cattail', 20).release > 0, 'cattail heads fluff out in winter');
  assert.equal(st('poison_ivy', 20).form, 'bare');
  assert.ok(st('poison_ivy', 20).seed > 0.5, 'poison ivy berries hang on in winter');
  assert.equal(st('dandelion', 20).form, 'rosette');
  // stalks fall over by late spring
  assert.equal(st('canada_goldenrod', 130).form, 'growing');
});

test('floating seeds in their season: milkweed silk, dandelion clocks, thistledown', () => {
  assert.ok(st('common_milkweed', 285).release > 0);
  assert.ok(st('dandelion', 125).release > 0);
  assert.ok(st('dandelion', 150).released > 0.5);
  assert.ok(st('bull_thistle', 240).release > 0);
  assert.equal(st('common_milkweed', 182).release, 0);
});

test('every species gives a valid state every day of the year', () => {
  for (const sp of SPECIES) for (let d = 1; d <= 365; d += 4) {
    const s = plantState(sp, d, 200, 0.37, SPECIES_TABLE, {});
    for (const k of ['grow', 'leafAmt', 'flower', 'seed', 'release', 'progress', 'dry']) assert.ok(s[k] >= 0 && s[k] <= 1, `${sp.key} ${d} ${k}=${s[k]}`);
    for (const c of [s.leaf, s.stem, s.flowerColor, s.seedColor]) assert.ok(c.every((v) => v >= 0 && v <= 1));
    assert.equal(typeof phaseName(s), 'string');
  }
});

test('zones and latitude shift the calendar the right way', () => {
  assert.equal(zoneValue('7a'), 7); assert.equal(zoneValue('8b'), 8.5); assert.equal(zoneName(9.5), '9b');
  assert.equal(zoneMinTempF('7a'), 0);
  assert.equal(zoneMinTempF('8b'), 15);
  assert.deepEqual(climateShift({ zone: '7a' }).spring, 0);
  assert.ok(climateShift({ zone: '9a' }).spring < -10, 'spring comes earlier in Florida');
  assert.ok(climateShift({ zone: '5a' }).spring > 10, 'later in zone 5');
  assert.ok(climateShift({ zone: '9a' }).fall > 0, 'fall later in the south');
  assert.ok(climateShift({ latitude: 30 }).spring < -30);
  assert.ok(climateShift({ elevation: 1200 }).spring > 25, 'Hopkins: later up on the ridges');
  assert.equal(zoneFromLatitude(38.92), 7);
  // dandelions bloom earlier further south
  assert.ok(st('dandelion', 75, { zone: '9a' }).flower > st('dandelion', 75, { zone: '7a' }).flower);
  assert.ok(inZone(getSpecies('sea_oats'), '8b') && !inZone(getSpecies('sea_oats'), '6b'));
  assert.ok(inZone(getSpecies('black_eyed_susan'), '8b') && !inZone(getSpecies('black_eyed_susan'), '9a'));
});

test('wind: NWS Beaufort bands, normalization and sway', () => {
  assert.equal(BEAUFORT.length, 13);
  assert.deepEqual(BEAUFORT[4].kt, [11, 16]);
  assert.equal(beaufortForce(beaufortWind(5).speed), 5);
  const w = normalizeWind({ speed: 8, direction: 270 });
  assert.equal(w.gustiness, 0.35);
  const [dx, dz] = downwind(270);           // wind from the west blows toward the east (+x)
  assert.ok(Math.abs(dx - 1) < 1e-9 && Math.abs(dz) < 1e-9);
  const calm = windSway({ speed: 0, direction: 270, gustiness: 0 }, 1, 0, 0, 1, 1);
  const gale = windSway({ speed: 18, direction: 270, gustiness: 0 }, 1, 0, 0, 1, 1);
  assert.ok(Math.abs(gale[0]) > Math.abs(calm[0]) * 5, 'stronger wind bends more');
  assert.ok(gale[0] > 0, 'bends downwind');
  assert.deepEqual(windSway(w, 0, 0, 0, 1, 0), [0, 0, 0], 'rigid base does not move');
  // shader and JS agree: the GLSL text implements the same constants
  const src = fs.readFileSync(new URL('../src/wind.js', import.meta.url), 'utf8');
  for (const c of ['0.3', '1.2 + 0.15', '0.21', '0.43', '1.7', '0.75', '1.6', '0.12 + 0.25', '9.0', '31.0', '0.015']) assert.ok(src.split(c).length >= 3, 'constant ' + c + ' in both versions');
});

test('aerial average color: green summer meadow, gold in September, tan in winter, zone aware', () => {
  const jul = getAverageColor('meadow', 190, '7a');
  const sep = getAverageColor('meadow', 265, '7a');
  const jan = getAverageColor('meadow', 20, '7a');
  assert.ok(jul.color[1] > jul.color[0] && jul.color[1] > jul.color[2], 'summer is green');
  assert.ok(sep.bloom > jul.bloom * 0.5 && sep.color[0] > jul.color[0], 'September goldenrod warms it');
  assert.ok(jan.color[0] > jan.color[2] && jan.color[0] >= jan.color[1] * 0.95, 'winter is tan');
  assert.match(jul.hex, /^#[0-9a-f]{6}$/);
  const dune = getAverageColor('dune', 190, '9a');
  assert.ok(dune.cover > 0);
  assert.equal(plantColor(getSpecies('mayapple'), st('mayapple', 250)), null);
});

test('pure modules stay pure: no three.js, DOM, fetch or URLs in src (except the three.js layer)', () => {
  const dir = new URL('../src/', import.meta.url);
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.js')) continue;
    const s = fs.readFileSync(new URL(f, dir), 'utf8');
    assert.ok(!/\bfetch\(|XMLHttpRequest|document\.|window\.|localStorage/.test(s), f + ' touches the network or DOM');
    if (!['render.js', 'field.js', 'index.js'].includes(f)) assert.ok(!/from 'three'/.test(s), f + ' imports three');
  }
});
