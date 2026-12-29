// Data validation: every species has zones, a bloom window (or is a fern/grass with its own calendar), sources
// that resolve, and fields the generator understands.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SPECIES, SPECIES_TABLE, getSpecies, HABITATS } from '../src/species.js';
import { OUTLINES } from '../src/generator.js';

const json = JSON.parse(fs.readFileSync(new URL('../src/species.json', import.meta.url), 'utf8'));
const hex = /^#[0-9a-f]{6}$/i;
const FORMS = ['upright', 'rosette', 'creeping', 'clump', 'fern', 'trillium', 'umbrella', 'vine'];
const WINTER = ['stalk', 'rosette', 'evergreen', 'gone', 'bare'];
const GROUPS = ['wildflower', 'weed', 'fern', 'grass', 'rush', 'vine'];

test('species.js is generated from species.json (run npm run species)', () => {
  assert.deepEqual(SPECIES_TABLE, json);
});

test('at least 35 species with unique keys and ids', () => {
  assert.ok(SPECIES.length >= 35, `${SPECIES.length} species`);
  assert.equal(new Set(SPECIES.map((s) => s.key)).size, SPECIES.length);
  assert.equal(new Set(SPECIES.map((s) => s.id)).size, SPECIES.length);
  for (const s of SPECIES) assert.equal(getSpecies(s.key), s);
});

test('every species has zones, heights, habitats, colors, form and winter form', () => {
  for (const s of SPECIES) {
    const m = `${s.key}`;
    assert.ok(Array.isArray(s.zones) && s.zones.length === 2 && s.zones[0] >= 1 && s.zones[1] <= 13.5 && s.zones[0] <= s.zones[1], m + ' zones');
    assert.ok(s.zones.every((z) => (z * 2) % 1 === 0), m + ' zones are whole or half (b) zones like Trees');
    assert.ok(s.height_m[0] > 0 && s.height_m[1] >= s.height_m[0], m + ' height');
    assert.ok(s.spread_m[0] > 0 && s.spread_m[1] >= s.spread_m[0], m + ' spread');
    assert.ok(s.habitats.length && s.habitats.every((h) => HABITATS.includes(h)), m + ' habitats');
    assert.ok(FORMS.includes(s.form), m + ' form');
    assert.ok(GROUPS.includes(s.group), m + ' group');
    assert.ok(WINTER.includes(s.pheno.winter), m + ' winter');
    assert.ok(typeof s.native === 'boolean', m + ' native');
    assert.ok(s.invasive === false || ['high', 'medium', 'low'].includes(s.invasive), m + ' invasive');
    assert.ok(s.abundance >= 1 && s.abundance <= 5, m + ' abundance');
    for (const k of ['spring', 'summer', 'winter']) assert.match(s.colors[k], hex, m + ' ' + k);
    assert.ok(s.colors.fall.length >= 1 && s.colors.fall.every((c) => hex.test(c)), m + ' fall');
    if (s.colors.flower) assert.match(s.colors.flower, hex);
    for (const c of s.colors.flower_variants || []) assert.match(c, hex);
    if (s.leaf?.shape && !['pinnate', 'palmate5', 'trifoliate', 'peltate', 'frond', 'rush', 'blade'].includes(s.leaf.shape)) assert.ok(OUTLINES[s.leaf.shape], m + ' leaf outline ' + s.leaf.shape);
  }
});

test('every flowering species has a bloom window inside the year; seed windows follow bloom', () => {
  for (const s of SPECIES) {
    const p = s.pheno;
    assert.ok(p.bud >= 1 && p.bud <= 365 && p.leaf > p.bud, s.key + ' bud/leaf');
    assert.ok(p.color <= p.peak && p.peak <= p.drop, s.key + ' fall order');
    if (s.group === 'fern' && s.flower.type === 'none') { assert.equal(p.flower, undefined); continue; }
    assert.ok(Array.isArray(p.flower) && p.flower[0] >= 1 && p.flower[1] <= 365 && p.flower[1] > p.flower[0], s.key + ' bloom window');
    if (p.seed) assert.ok(p.seed[0] >= p.flower[0], s.key + ' seed after bloom');
  }
});

test('every species cites USDA PLANTS plus at least one more source, and names its estimates', () => {
  const refs = Object.keys(SPECIES_TABLE.references);
  for (const s of SPECIES) {
    assert.ok(s.sources.length >= 2, s.key + ' sources');
    assert.ok(s.sources.some((x) => x.ref === 'usda' && /plants\.usda\.gov\/plant-profile\//.test(x.url)), s.key + ' usda');
    for (const x of s.sources) { assert.ok(refs.includes(x.ref), s.key + ' ref ' + x.ref); assert.match(x.url, /^https:\/\//); }
    assert.ok(Array.isArray(s.estimates) && s.estimates.includes('pheno'), s.key + ' estimates');
    if (s.invasive) assert.ok(s.sources.some((x) => x.ref === 'va_dcr'), s.key + ' invasive source');
  }
});

test('docs/SOURCES.md lists every species and is up to date', () => {
  const md = fs.readFileSync(new URL('../docs/SOURCES.md', import.meta.url), 'utf8');
  for (const s of SPECIES) assert.ok(md.includes(s.latin), s.key + ' in SOURCES.md');
});

test('invasive and non-native flags match the Virginia DCR list we cite', () => {
  assert.equal(getSpecies('japanese_honeysuckle').invasive, 'high');
  assert.equal(getSpecies('bull_thistle').invasive, 'medium');
  for (const k of ['queen_annes_lace', 'chicory', 'dandelion', 'white_clover', 'broadleaf_plantain']) {
    assert.equal(getSpecies(k).native, false, k);
    assert.equal(getSpecies(k).invasive, false, k);
  }
});

test('the requested families are all present', () => {
  const groups = new Set(SPECIES.map((s) => s.group));
  for (const g of GROUPS) assert.ok(groups.has(g), g);
  const south = SPECIES.filter((s) => s.habitats.includes('dune'));
  assert.ok(south.length >= 4, 'southern / coastal species');
});
