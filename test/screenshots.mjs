// README screenshots (real GPU recommended): NODE_PATH=<playwright> node test/screenshots.mjs [baseUrl] [--gpu]
// Writes docs/screenshots/*.jpg (896 x 504, JPEG q76) via a PNG in test/out.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const base = (args.find((a) => !a.startsWith('--')) || 'http://127.0.0.1:18963').replace(/\/$/, '');
const gpu = args.includes('--gpu');
const browser = await chromium.launch({ args: gpu ? ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(base + '/docs/#view=species', { waitUntil: 'load' });
await page.waitForFunction(() => window.demo, null, { timeout: 180000 });
await page.evaluate(() => window.demo.pause());
const shots = [
  ['meadow-walk', { view: 'scene', habitat: 'meadow', day: 196, cam: 'walk', wind: 3 }],
  ['roadside-walk', { view: 'scene', habitat: 'roadside', day: 175, cam: 'walk', wind: 3 }],
  ['edge-september', { view: 'scene', habitat: 'woodland_edge', day: 262, cam: 'walk', wind: 3 }],
  ['wetland-august', { view: 'scene', habitat: 'wetland', day: 230, cam: 'walk', wind: 3 }],
  ['meadow-winter', { view: 'scene', habitat: 'meadow', day: 20, cam: 'walk', wind: 3 }],
  ['woodland-april', { view: 'gallery', habitat: 'woodland', day: 112 }],
  ['seasons-milkweed', { view: 'seasons', species: 'common_milkweed' }],
];
const out = path.resolve('test/out'); fs.mkdirSync(out, { recursive: true });
for (const [name, s] of shots) {
  await page.evaluate((s) => { window.demo.set(s, false); window.demo.advance(1, 1 / 15); window.demo.render(1 / 30); window.demo.render(1 / 30); }, s);
  const png = path.join(out, name + '.png');
  await page.screenshot({ path: png });
  execFileSync('python3', ['-c', `from PIL import Image; im = Image.open('${png}').convert('RGB').resize((896, 504), Image.LANCZOS); im.save('docs/screenshots/${name}.jpg', quality=76, optimize=True, progressive=True)`]);
  console.log(name, fs.statSync(`docs/screenshots/${name}.jpg`).size);
}
await browser.close();
