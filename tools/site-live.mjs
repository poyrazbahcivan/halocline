// Public live feed for the site: writes site/live/status.json with a few safe numbers from the real tank's last save.
// Run it after each engine save (or every few minutes) once the site is public; the page shows "Real tank live" while it is fresh.
// usage: node tools/site-live.mjs [root]
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
const ROOT = process.argv[2] || new URL('..', import.meta.url).pathname;
const d = JSON.parse(readFileSync(join(ROOT, 'data/dash.json'), 'utf8'));
const out = { at: d.at || Date.now(), day: +(+d.day).toFixed(2), gen: d.gen, animals: d.lh?.members ?? d.animals.length, species: d.species.length,
  daysPerHour: +(+d.daysPerHour || 0).toFixed(1), T: +(+d.diag.T).toFixed(2), pH: +(+d.diag.pH).toFixed(2), O2: Math.round(d.diag.O2) };
mkdirSync(join(ROOT, 'site/live'), { recursive: true });
const tmp = join(ROOT, 'site/live/.status.json'); writeFileSync(tmp, JSON.stringify(out)); renameSync(tmp, join(ROOT, 'site/live/status.json'));
console.log(JSON.stringify(out));
