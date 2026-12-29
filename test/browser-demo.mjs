// Headless browser check + screenshots for the demo.
//   NODE_PATH=<dir with playwright> node test/browser-demo.mjs [baseUrl] [outDir] [--gpu] [--quick]
// Serve the repo root first (python3 -m http.server 18963 --bind 127.0.0.1). Checks: no console errors; every
// species draws pixels in four seasons (or correctly draws nothing when it has nothing above ground); every
// habitat gallery and scene draws; the near cards and mid speckle draw on their own; tier counts; frame times
// with tiers on and off. Screenshots go to outDir.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const pos = args.filter((a) => !a.startsWith('--'));
const base = (pos[0] || 'http://127.0.0.1:18963').replace(/\/$/, '');
const out = pos[1] || path.resolve('test/out');
const gpu = args.includes('--gpu'), quick = args.includes('--quick');
fs.mkdirSync(out, { recursive: true });

const launchArgs = gpu
  ? ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--enable-gpu']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ args: launchArgs });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(base + '/docs/#view=species', { waitUntil: 'load' });
await page.waitForFunction(() => window.demo, null, { timeout: 180000 });
await page.evaluate(() => window.demo.pause());
const meta = await page.evaluate(() => ({ gpu: window.demo.gpu(), species: window.demo.species }));
console.log('renderer:', meta.gpu);
const fails = [];
const snap = async (name) => {
  const img = await page.evaluate(() => document.getElementById('scene').toDataURL('image/png'));
  fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(img.split(',')[1], 'base64'));
};

// 1. every species x four seasons (one plant, close up)
const seasons = quick ? [[200, 'summer'], [20, 'winter']] : [[125, 'spring'], [200, 'summer'], [285, 'fall'], [20, 'winter']];
let n = 0, blankOk = 0;
for (const sp of meta.species) {
  for (const [day, label] of seasons) {
    const r = await page.evaluate(async ([sp, day]) => {
      const P = await import(new URL('../src/index.js', location.href).href);
      window.demo.set({ view: 'species', species: sp, day, zone: '7a' }, false);
      window.demo.render(0.03);
      const st = P.plantState(P.getSpecies(sp), day, 200, 0.5, P.SPECIES_TABLE, { zone: '7a' });
      return { present: st.present, px: window.demo.plantPixels() };
    }, [sp, day]);
    n++;
    if (r.present && (r.px.share < 0.0015 || r.px.colors < 6)) fails.push(`${sp} ${label}: blank (${r.px.share.toFixed(4)}, ${r.px.colors} colors)`);
    if (!r.present) { blankOk++; if (r.px.share > 0.0005) fails.push(`${sp} ${label}: should be dormant but drew ${r.px.share}`); }
  }
}
console.log(`species x season: ${n} renders (${blankOk} correctly dormant)`);

// 2. galleries per habitat
for (const h of ['meadow', 'roadside', 'lawn', 'woodland', 'woodland_edge', 'wetland', 'dune']) {
  const px = await page.evaluate((h) => { window.demo.set({ view: 'gallery', habitat: h, day: 200 }, false); window.demo.render(0.03); return window.demo.plantPixels(); }, h);
  if (px.share < 0.01) fails.push(`gallery ${h}: blank ${px.share}`);
  if (h === 'meadow') await snap('gallery-meadow');
}
console.log('galleries ok');
await page.evaluate(() => { window.demo.set({ view: 'gallery', habitat: 'woodland', day: 112 }, false); window.demo.render(0.03); });
await snap('gallery-woodland-april');
await page.evaluate(() => { window.demo.set({ view: 'seasons', species: 'common_milkweed' }, false); window.demo.render(0.03); });
await snap('seasons-common-milkweed');
await page.evaluate(() => { window.demo.set({ view: 'seasons', species: 'little_bluestem' }, false); window.demo.render(0.03); });
await snap('seasons-little-bluestem');

// 3. scenes: walk and fly per habitat, tier counts
const scenes = quick ? [['meadow', 200]] : [['meadow', 200], ['roadside', 175], ['woodland_edge', 262], ['wetland', 230], ['lawn', 110], ['dune', 200], ['woodland', 112], ['meadow', 20]];
const perf = [];
for (const [h, day] of scenes) {
  for (const cam of ['walk', 'fly']) {
    const r = await page.evaluate(([h, day, cam]) => {
      window.demo.set({ view: 'scene', habitat: h, day, cam, wind: 3, tiers: { walking: true, near: true, mid: true, particles: true } }, false);
      window.demo.advance(1.5, 1 / 15);
      return { info: window.demo.info(), px: window.demo.plantPixels() };
    }, [h, day, cam]);
    const s = r.info.stats;
    console.log(`scene ${h} ${day} ${cam}: ${s.plants} plants, walk ${s.walking} near ${s.near} mid ${s.mid} seeds ${s.particles}, ${r.info.calls} calls, ${(r.info.triangles / 1e6).toFixed(2)}M tris, px ${(r.px.share * 100).toFixed(1)}%`);
    if (r.px.share < 0.01) fails.push(`scene ${h} ${cam}: blank`);
    if (cam === 'walk' && (!s.walking || !s.near || !s.mid)) fails.push(`scene ${h} walk: a tier is empty (${s.walking}/${s.near}/${s.mid})`);
    await snap(`scene-${h}-${day}-${cam}`);
  }
}

// 4. tiers on their own (cards and speckle draw), and frame times with tiers on/off
const tierRuns = [
  ['all', { walking: true, near: true, mid: true, particles: true }],
  ['no walking', { walking: false, near: true, mid: true, particles: true }],
  ['no near', { walking: true, near: false, mid: true, particles: true }],
  ['no mid', { walking: true, near: true, mid: false, particles: true }],
  ['walking only', { walking: true, near: false, mid: false, particles: false }],
  ['near only', { walking: false, near: true, mid: false, particles: false }],
  ['mid only', { walking: false, near: false, mid: true, particles: false }],
  ['all off', { walking: false, near: false, mid: false, particles: false }],
];
for (const cam of ['walk', 'fly']) {
  for (const [name, tiers] of tierRuns) {
    const r = await page.evaluate(([tiers, cam, frames]) => {
      window.demo.set({ view: 'scene', habitat: 'meadow', day: 200, cam, tiers }, false);
      window.demo.advance(0.5, 1 / 15);
      const ms = window.demo.perf(frames);
      return { ms, info: window.demo.info(), px: window.demo.plantPixels() };
    }, [tiers, cam, quick ? 3 : 10]);
    perf.push({ cam, tiers: name, ms: +r.ms.toFixed(1), calls: r.info.calls, tris: r.info.triangles, px: +(r.px.share * 100).toFixed(1) });
    if (name === 'near only' && cam === 'walk' && r.px.share < 0.01) fails.push('near cards alone draw nothing');
    if (name === 'mid only' && r.px.share < 0.005) fails.push(`mid speckle alone draws nothing (${cam})`);
    if (name === 'all off' && r.px.share > 0.002) fails.push('tiers off but plants drawn');
  }
}
console.table(perf);
fs.writeFileSync(path.join(out, 'perf.json'), JSON.stringify({ renderer: meta.gpu, perf }, null, 1));

console.log('console errors:', errors.length ? errors.slice(0, 10) : 'none');
if (errors.length) fails.push(`${errors.length} console errors`);
await browser.close();
if (fails.length) { console.log('FAIL\n' + fails.join('\n')); process.exit(1); }
console.log('PASS');
