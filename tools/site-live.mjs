// Public live feed for the site: writes site/live/status.json with a few safe numbers from the real tank's last save.
// Run it after each engine save (or every few minutes) once the site is public; the page shows "Real tank live" while it is fresh.
// usage: node tools/site-live.mjs [root]
import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const ROOT = process.argv[2] || new URL('..', import.meta.url).pathname;
const d = JSON.parse(readFileSync(join(ROOT, 'data/dash.json'), 'utf8'));
const out = { at: d.at || Date.now(), day: +(+d.day).toFixed(2), gen: d.gen, animals: d.lh?.members ?? d.animals.length, species: d.species.length,
  daysPerHour: +(+d.daysPerHour || 0).toFixed(1), T: +(+d.diag.T).toFixed(2), pH: +(+d.diag.pH).toFixed(2), O2: Math.round(d.diag.O2) };
mkdirSync(join(ROOT, 'site/live'), { recursive: true });
const tmp = join(ROOT, 'site/live/.status.json'); writeFileSync(tmp, JSON.stringify(out)); renameSync(tmp, join(ROOT, 'site/live/status.json'));
console.log(JSON.stringify(out));
// emergence tests (site/tests.html): verdicts and thinned test/control series, refreshed with the live feed so the
// page fills in as the queue finishes (data/emerge/*.json, scored by tools/emerge/rules.mjs)
try {
  const { labExport } = await import(pathToFileURL(resolve(ROOT, 'js/lab-export.js')).href);
  const tests = labExport(ROOT).tests.map(t => ({ T: t.T, name: t.name, q: t.q, stat: t.stat, ctrl: t.ctrl, verdict: t.verdict, seeds: t.seeds }));
  // published only once tests.html is on the site; until then the feed goes to the unserved staging folder
  const dir = existsSync(join(ROOT, 'site/tests.html')) ? 'site/live' : 'site-staging/live'; mkdirSync(join(ROOT, dir), { recursive: true });
  const tt = join(ROOT, dir, '.tests.json'); writeFileSync(tt, JSON.stringify({ at: Date.now(), tests })); renameSync(tt, join(ROOT, dir, 'tests.json'));
} catch (e) { console.error('tests feed skipped: ' + e.message); }
