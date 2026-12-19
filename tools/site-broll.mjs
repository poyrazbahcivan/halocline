// B-roll of the site's data visuals for the film: opens one chapter, animates it (hover sweeps, card taps), and writes
// JPEG frames at a constant rate to stdout. usage: node tools/site-broll.mjs <site url> <chapter id> <seconds> [w] [h]
import { createRequire } from 'module'; import os from 'os'; import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require(os.homedir() + '/.local/lib/node_modules/@playwright/cli/node_modules/playwright-core');
const [url, ch, SEC = '12', W = '1280', H = '720'] = process.argv.slice(2), fps = 30, w = +W, h = +H;
const glob = fs.readdirSync(os.homedir() + '/.cache/ms-playwright').filter(d => /^chromium-\d+$/.test(d)).sort().pop();
const b = await chromium.launch({ executablePath: `${os.homedir()}/.cache/ms-playwright/${glob}/chrome-linux64/chrome`, headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-gl=angle', '--use-angle=gl-egl'] });
const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1.5 });
await p.goto(url + '?film', { waitUntil: 'networkidle' });
await p.addStyleTag({ content: 'header,.listen{display:none!important}.reveal{opacity:1!important;transform:none!important}html{scroll-behavior:auto!important}' });
await p.evaluate(id => { const e = document.getElementById(id); scrollTo(0, e.getBoundingClientRect().top + scrollY - (innerHeight - Math.min(innerHeight, e.offsetHeight)) / 2); }, ch);
await p.waitForTimeout(2500);
const cdp = await p.context().newCDPSession(p); let last = null;
cdp.on('Page.screencastFrame', async f => { last = Buffer.from(f.data, 'base64'); try { await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); } catch {} });
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: w, maxHeight: h });
// choreography per chapter
const box = async sel => (await p.$(sel))?.boundingBox();
(async () => {
  await p.waitForTimeout(600);
  if (ch === 'ch-history') { const r = await box('#vis-history > canvas'); if (r) for (let i = 0; i <= 140; i++) { await p.mouse.move(r.x + r.width * (0.05 + 0.9 * i / 140), r.y + r.height * 0.5); await p.waitForTimeout(+SEC * 1000 / 170); } }
  if (ch === 'ch-bodies') { const cards = await p.$$('.card'); for (const i of [0, 2]) { await cards[i]?.hover(); await p.waitForTimeout(500); } await cards[0]?.click(); await p.waitForTimeout(+SEC * 1000 * 0.45); await p.keyboard.press('Escape'); await p.waitForTimeout(400); await cards[7]?.hover(); }
  if (ch === 'ch-lab') { await p.waitForTimeout(1500); await p.click('#nbchips button[data-k=bug]'); await p.waitForTimeout(1500); const s = await p.$$('#nb summary'); await s[1]?.click(); await p.waitForTimeout(2500); await p.click('#nbchips button[data-k=pass]'); }
})().catch(() => {});
const t0 = Date.now(), n = +SEC * fps; let k = 0;
await new Promise(res => { const iv = setInterval(() => { if (last) { process.stdout.write(last); k++; } if (k >= n || Date.now() - t0 > +SEC * 1000 + 8000) { clearInterval(iv); res(); } }, 1000 / fps); });
await b.close();
