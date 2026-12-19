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
// the young reef (v3 tank, data-v3/, founded 2026-12-19 with 202 lineages): a second live feed with the lineage count
// since founding, so the site can show the founding filter as it happens. Absent data-v3 = no feed.
try {
  const V = join(ROOT, 'data-v3/dash.json');
  if (existsSync(V)) {
    const v = JSON.parse(readFileSync(V, 'utf8')), F = join(ROOT, 'site/live/v3.json');
    let hist = []; try { hist = JSON.parse(readFileSync(F, 'utf8')).hist || []; } catch {}
    const day = +(+v.day).toFixed(2), lin = v.species.length, ani = v.lh?.members ?? v.animals.length;
    if (!hist.length || day >= hist.at(-1)[0] + 0.25 || day < hist.at(-1)[0]) hist.push([day, lin, ani]);
    if (day < hist.at(-1)[0]) hist = [[day, lin, ani]];   // a refounded tank starts a new history
    while (hist.length > 1500) hist = hist.filter((_, i) => i % 2 === 0 || i === hist.length - 1);
    const out3 = { at: v.at || Date.now(), founded: '2026-12-19', founders: 202, predatorsDay: 7, day, gen: v.gen, lineages: lin, animals: ani,
      O2: Math.round(v.diag.O2), sections: v.sections?.length || 3, hist };
    const t3 = join(ROOT, 'site/live/.v3.json'); writeFileSync(t3, JSON.stringify(out3)); renameSync(t3, F);
  }
} catch (e) { console.error('v3 feed skipped: ' + e.message); }
