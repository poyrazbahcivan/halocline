// Reference runs for the site's "reproduce this" page (site/reproduce.html). Founds a fresh tank (seed 4127) with the
// exact code the site serves (site/tank/js), steps it, and records the state digest plus two aggregates (animals, mean
// O2) at checkpoints. Two references: Node (this process) and headless Chromium (the page's own worker, via
// Playwright), because the two V8 versions round transcendental functions differently (notebook 67).
// usage: node tools/reproduce-ref.mjs [root] [steps=7168] [every=896]   ->  site/data/reproduce.json
import { writeFileSync, renameSync, readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { join, extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const ROOT = resolve(process.argv[2] || new URL('..', import.meta.url).pathname);
const STEPS = +(process.argv[3] || 7168), EVERY = +(process.argv[4] || 896), SEED = 4127, CHUNK = 64, KEEP = 0.02;
const T = join(ROOT, 'site/tank/js');
// code hash: every file the worker can import, so the page can tell a stale reference
const files = []; (function walk(d) { for (const f of readdirSync(d).sort()) { const p = join(d, f); if (statSync(p).isDirectory()) { if (!f.startsWith('.')) walk(p); } else if (f.endsWith('.js')) files.push(p); } })(T);
const hash = createHash('sha256'); for (const f of files) hash.update(f.slice(T.length) + '\0' + readFileSync(f)); const code = hash.digest('hex').slice(0, 12);

const { Simulation } = await import(pathToFileURL(join(T, 'sim.js')).href);
const { keeper } = await import(pathToFileURL(join(T, 'keeper.js')).href);
const { stateDigest, meanO2 } = await import(pathToFileURL(join(T, 'digest.js')).href);
const t1 = Date.now(), sim = new Simulation(SEED, 0), cps = []; let keepDay = sim.day;
for (let s = 0; s < STEPS; s += CHUNK) {
  sim.advance(CHUNK); if (sim.day - keepDay > KEEP) { keepDay = sim.day; keeper(sim); }
  if ((s + CHUNK) % EVERY === 0) cps.push({ step: s + CHUNK, day: +sim.day.toFixed(4), animals: sim.biota.fish.length, o2: meanO2(sim), digest: stateDigest(sim) });
}
const refs = [{ engine: 'Node ' + process.versions.node + ' (V8 ' + process.versions.v8.split('-')[0] + ')', ms: Date.now() - t1, checkpoints: cps }];
const job = { seed: SEED, steps: STEPS, every: EVERY, chunk: CHUNK, keeperEvery: KEEP };

// second reference: the page's worker in headless Chromium, served from site/ on a private port
let b = null, srv = null;
try {
  const pw = join(process.env.HOME, '.local/lib/node_modules/@playwright/cli/node_modules/playwright-core/index.mjs');
  const { chromium } = await import(pw);
  const base = join(process.env.HOME, '.cache/ms-playwright'), exe = readdirSync(base).filter(d => d.startsWith('chromium-')).sort().pop();
  const MIME = { '.html': 'text/html', '.txt': 'text/plain', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' };
  srv = createServer((q, r) => { const p = join(ROOT, 'site', decodeURIComponent(q.url.split('?')[0])); if (!p.startsWith(join(ROOT, 'site')) || !existsSync(p) || statSync(p).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[extname(p)] || 'application/octet-stream' }); r.end(readFileSync(p)); });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  b = await chromium.launch({ executablePath: join(base, exe, 'chrome-linux64/chrome'), chromiumSandbox: false });
  const p = await b.newPage(); if (process.env.DEBUG) { p.on('console', m => console.log('page:', m.text())); p.on('requestfailed', q => console.log('failed:', q.url())); p.on('response', q => q.status() >= 400 && console.log('http', q.status(), q.url())); p.on('worker', w => console.log('worker started', w.url())); }
  await p.goto(`http://127.0.0.1:${srv.address().port}/reproduce.html`);
  const ua = await p.evaluate(() => navigator.userAgent), t2 = Date.now();
  const bc = await p.evaluate(job => new Promise((ok, no) => {
    const w = new Worker('/js/reproduce-worker.js', { type: 'module' }), out = []; w.onerror = e => no(new Error(e.message));
    w.onmessage = ({ data: m }) => { if (m.type === 'ready') w.postMessage(job); if (m.type === 'cp') out.push({ step: m.step, day: +m.day.toFixed(4), animals: m.animals, o2: m.o2, digest: m.digest }); if (m.type === 'done') ok(out); };
  }), job);
  refs.push({ engine: 'Chromium ' + (ua.match(/Chrome\/(\d+)/) || [0, '?'])[1], ms: Date.now() - t2, checkpoints: bc });
} catch (e) { console.log('Chromium reference skipped: ' + e.message.split('\n')[0]); }
finally { await b?.close().catch(() => {}); srv?.close(); }

const out = { v: 2, ...job, code, built: new Date().toISOString().slice(0, 10), refs };
const f = join(ROOT, 'site/data/reproduce.json'); writeFileSync(f + '.tmp', JSON.stringify(out)); renameSync(f + '.tmp', f);
for (const r of refs) console.log(`${r.engine}: ${r.checkpoints.length} checkpoints, day ${r.checkpoints.at(-1).day}, ${r.checkpoints.at(-1).animals} animals, ${(r.ms / 1000).toFixed(0)} s, final ${r.checkpoints.at(-1).digest}`);
if (refs.length > 1) { const a = refs[0].checkpoints, c = refs[1].checkpoints; console.log(`Node vs Chromium: ${a.filter((x, i) => x.digest === c[i]?.digest).length}/${a.length} checkpoints identical`); }
console.log('code', code);
process.exit(0);
