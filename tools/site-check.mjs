// Pre-deploy data check for the public site (no browser): story.json is complete and finite, every chapter in
// index.html has narration text and audio, every species body plan has a drawing, every species has a page.
// usage: node tools/site-check.mjs   (after tools/site-build.sh; pair with tools/site-links.mjs)
import { readFileSync, existsSync } from 'node:fs';
const SITE = new URL('../site/', import.meta.url).pathname;
const S = JSON.parse(readFileSync(SITE + 'data/story.json', 'utf8')), N = JSON.parse(readFileSync(SITE + 'data/narration.json', 'utf8'));
const html = readFileSync(SITE + 'index.html', 'utf8');
globalThis.devicePixelRatio ??= 1;   // bodies.js reads it at load (browser module)
const { PLAN } = await import(SITE + 'js/bodies.js');
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL ' + m); } };
// finite numbers everywhere
const walk = (o, p) => { if (typeof o === 'number') ok(Number.isFinite(o), `non-finite number at ${p}`); else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) walk(v, p + '.' + k); };
walk(S, 'story');
ok(S.tank?.day > 0 && S.tank?.animals > 0, 'tank day and animals present');
ok(S.species?.length > 0, 'species list present');
for (const s of S.species) {
  ok(s.plan in PLAN, `species ${s.name}: body plan "${s.plan}" has a drawing`);
  ok(/^#[0-9a-f]{6}$/i.test(s.c), `species ${s.name}: colour ${s.c}`);
}
const ts = S.pop.map(p => p.t); ok(ts.every((t, i) => !i || t > ts[i - 1]), 'census times strictly increase');
ok(S.lab?.total === S.lab?.notebook?.length, `notebook total ${S.lab?.total} = entries ${S.lab?.notebook?.length}`);
ok(new Set(S.lab.notebook.map(e => e.n)).size === S.lab.notebook.length, 'notebook entry numbers unique');
// chapters vs narration
const chapters = [...html.matchAll(/data-narr="([\w-]+)"/g)].map(m => m[1]), narr = new Map((N.chapters || N).map(c => [c.id, c]));
ok(chapters.length > 0, 'chapters found in index.html');
for (const id of new Set(chapters)) {
  ok(narr.has(id) && narr.get(id).text?.length > 40, `chapter ${id}: narration text`);
  ok(existsSync(SITE + `media/narration/${id}.m4a`), `chapter ${id}: audio file`);
}
// species pages
const slug = s => s.name.toLowerCase().replace(/\(.*?\)/g, '').trim().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');   // exactly as tools/site-species.mjs
for (const s of S.species) ok(existsSync(SITE + `species/${slug(s)}.html`), `species page for ${s.name} (species/${slug(s)}.html)`);
console.log(bad ? `${bad} problems` : `site data OK: ${S.species.length} species, ${new Set(chapters).size} narrated chapters, ${S.pop.length} censuses, notebook ${S.lab.total}`);
process.exit(bad ? 1 : 0);
