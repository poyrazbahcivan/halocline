// Screenshots of the public site for review. usage: node tools/site-shot.mjs <url> <outdir> [w] [h] [waitHeroMs]
import { createRequire } from 'module'; import os from 'os'; import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require(os.homedir() + '/.local/lib/node_modules/@playwright/cli/node_modules/playwright-core');
const [url, out, W = '1440', H = '900', WAIT = '14000'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const glob = fs.readdirSync(os.homedir() + '/.cache/ms-playwright').filter(d => /^chromium-\d+$/.test(d)).sort().pop();
const b = await chromium.launch({ executablePath: `${os.homedir()}/.cache/ms-playwright/${glob}/chrome-linux64/chrome`, headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-gl=angle', '--use-angle=gl-egl'] });
const p = await b.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1 });
const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => m.type() === 'error' && errs.push('console: ' + m.text()));
p.on('requestfailed', r => errs.push('failed: ' + r.url().replace(/^https?:\/\/[^/]+/, '')));
await p.goto(url, { waitUntil: 'networkidle' }).catch(e => errs.push('goto: ' + e.message));
await p.waitForTimeout(+WAIT);
await p.screenshot({ path: `${out}/00-hero.png` });
const ids = await p.$$eval('#story section', s => s.map(x => x.id));
for (const [i, id] of ids.entries()) {
  await p.evaluate(id => { document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, document.getElementById(id).getBoundingClientRect().top + scrollY); }, id);
  await p.waitForTimeout(2600);
  await p.screenshot({ path: `${out}/${String(i + 1).padStart(2, '0')}-${id}.png` });
}
await p.evaluate(() => scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(800);
await p.screenshot({ path: `${out}/99-footer.png` });
console.log(errs.length ? errs.join('\n') : 'no errors'); await b.close();
