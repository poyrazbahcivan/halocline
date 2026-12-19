// Title, chapter and end cards for the film, rendered in the site's typography as transparent 1280x720 PNGs.
// usage: node tools/film-cards.mjs <outdir>
import { createRequire } from 'module'; import os from 'os'; import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require(os.homedir() + '/.local/lib/node_modules/@playwright/cli/node_modules/playwright-core');
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const glob = fs.readdirSync(os.homedir() + '/.cache/ms-playwright').filter(d => /^chromium-\d+$/.test(d)).sort().pop();
const b = await chromium.launch({ executablePath: `${os.homedir()}/.cache/ms-playwright/${glob}/chrome-linux64/chrome`, headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const head = `<link href="https://fonts.googleapis.com/css2?family=Geist:wght@300..800&family=JetBrains+Mono:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>html,body{margin:0;width:1280px;height:720px;background:transparent;color:#dfe8e6;font-family:"Geist";-webkit-font-smoothing:antialiased}
.c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;background:radial-gradient(ellipse at center,rgba(3,7,9,.55),rgba(3,7,9,.2) 60%,transparent)}
h1{font:700 140px/.92 "Geist";letter-spacing:-.055em;background:linear-gradient(100deg,#f1faf8 0%,#bfe6ee 38%,#7fd0de 72%,#4fb0c8 100%);-webkit-background-clip:text;color:transparent;margin:0;padding-bottom:.04em;filter:drop-shadow(0 4px 30px rgba(0,0,0,.6))}
.sub{font:450 30px "Geist";letter-spacing:-.02em;margin-top:18px;text-shadow:0 2px 16px #000}
.eb{font:500 13px "JetBrains Mono";letter-spacing:.2em;text-transform:uppercase;color:#8fc1d8;margin-bottom:26px;text-shadow:0 1px 10px #000}
.lt{position:absolute;left:64px;bottom:64px;padding:18px 26px 18px 22px;border-left:2px solid #8fc1d8;background:linear-gradient(to right,rgba(3,7,9,.72),rgba(3,7,9,0))}
.lt i{display:block;font:500 14px "JetBrains Mono";letter-spacing:.14em;color:#8fc1d8;margin-bottom:4px}.lt b{font:700 46px/1.05 "Geist";letter-spacing:-.045em}
.url{font:400 22px "JetBrains Mono";margin-top:30px;color:#dfe8e6}.by{font:400 15px "Geist";color:rgba(223,232,230,.62);margin-top:12px}
.facts{display:flex;gap:56px;margin-top:40px}.facts div b{display:block;font:400 34px "JetBrains Mono"}.facts small{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:rgba(223,232,230,.55)}
</style>`;
const S = JSON.parse(fs.readFileSync(new URL('../site/data/story.json', import.meta.url)));
const f = v => Math.round(v).toLocaleString('en-US');
const cards = {
  title: `<div class="c"><div class="eb">A film about an evolving reef</div><h1>Halocline</h1><div class="sub">A sea that writes itself.</div></div>`,
  end: `<div class="c" style="background:rgba(3,7,9,.78)"><h1 style="font-size:96px">Halocline</h1><div class="facts"><div><b>${f(S.tank.day)}</b><small>days running</small></div><div><b>${f(S.tank.gen)}</b><small>generations</small></div><div><b>${f(S.tank.animals)}</b><small>animals</small></div><div><b>${S.lab.total}</b><small>experiments logged</small></div></div><div class="url">hc.poyraz.us</div><div class="by">Designed, built and run by Poyraz · narration and score generated on the same machine</div></div>`,
};
const CH = [['box', 'I', 'The box'], ['bodies', 'II', 'Grown, not drawn'], ['minds', 'III', 'Minds'], ['chemistry', 'IV', 'The books balance'], ['history', 'V', 'Four thousand days'], ['lab', 'VI', 'Everything is an experiment'], ['habitats', 'VII', 'A bigger world'], ['machine', 'VIII', 'The machine'], ['yours', 'IX', 'This one is yours']];
for (const [id, n, t] of CH) cards['ch-' + id] = `<div class="lt"><i>${n}</i><b>${t}</b></div>`;
for (const [k, html] of Object.entries(cards)) {
  await p.setContent(`<!doctype html><html><head>${head}</head><body>${html}</body></html>`, { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: `${out}/${k}.png`, omitBackground: true });
}
console.log(Object.keys(cards).length, 'cards'); await b.close();
