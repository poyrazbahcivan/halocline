// Public showcase data (site/data/story.json): a distilled, privacy-safe view of the real tank, its history, the lab
// record and the code base. Only simulation content: no hostnames, addresses or personal data.
// usage: node tools/site-data.mjs [root]
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const ROOT = process.argv[2] || new URL('..', import.meta.url).pathname;
const J = f => JSON.parse(readFileSync(join(ROOT, f), 'utf8'));
const { labExport } = await import(pathToFileURL(resolve(ROOT, 'js/lab-export.js')).href);
const d = J('data/dash.json'), lab = labExport(ROOT);   // parsed fresh: the engine's data/lab.json can lag the notebook
const r = (v, k = 3) => v == null || !Number.isFinite(+v) ? null : +(+v).toFixed(k);
const thin = (a, n) => { if (a.length <= n) return a; const s = a.length / n, o = []; for (let i = 0; i < n; i++) o.push(a[Math.floor(i * s)]); o.push(a[a.length - 1]); return o; };
const sh = c => { try { return execSync(c, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };

// species, newest census
const species = d.species.map(s => ({ id: s.id, name: s.name, c: s.c, n: s.n, members: s.lh?.members ?? s.n, gen: s.gen, sessile: !!s.sessile,
  L: r(s.L, 1), M: r(s.M, 3), diet: r(s.diet, 2), swim: r(s.swim, 1), armour: r(s.armour, 2), toxic: r(s.toxic, 2), vision: r(s.vision, 2),
  organs: r(s.organs, 1), syn: r(s.syn, 0), modes: s.modes, tis: s.tis, lh: s.lh ? { batch: r(s.lh.batch, 2), pld: r(s.lh.pld, 2), clonal: r(s.lh.clonal, 2), aggr: r(s.lh.aggr, 2), care: r(s.lh.care, 2) } : null }))
  .sort((a, b) => b.members - a.members);
// body plan of each lineage: walk the phylogeny to its founder, then match the founder's genus to the templates in genome.js
const plans = Object.fromEntries([...readFileSync(join(ROOT, 'js/genome.js'), 'utf8').matchAll(/inv\('(\w+)', '(\w+)'/g)].map(m => [m[2], m[1]]));
const phy = Object.fromEntries((d.phylo || []).map(x => [x.id, x]));
const planOf = id => { let x = phy[id], k = 0; while (x && x.p != null && phy[x.p] && k++ < 500) x = phy[x.p]; const nm = (x?.name || '').split(' ')[0]; return plans[nm] || plans[(phy[id]?.name || '').split(' ')[0]] || 'fish'; };
for (const s of species) s.plan = planOf(s.id);
// populations through the whole history (thinned), per species id
const ids = [...new Set(d.pop.flatMap(p => Object.keys(p.c)))];
const pop = thin(d.pop, 360).map(p => ({ t: r(p.t, 1), c: Object.fromEntries(Object.entries(p.c).map(([k, v]) => [k, v])) }));
// chemistry (thinned history)
const SER = ['T', 'O2', 'pH', 'NO3', 'PO4', 'NH4', 'chl', 'fishN', 'fishB', 'omega', 'PATH', 'plantC'];
const ix = thin(d.series.t.map((_, i) => i), 300);
const chem = { t: ix.map(i => d.series.t[i]), keys: d.series.keys.filter(k => SER.includes(k.k)), s: Object.fromEntries(SER.filter(k => d.series.s[k]).map(k => [k, ix.map(i => d.series.s[k][i])])) };
// lab record
// one entry per number: an "(update)" line replaces the entry it updates
const byN = new Map(); for (const e of lab.notebook) if (!byN.has(e.n) || e.upd) byN.set(e.n, byN.has(e.n) && e.upd ? { ...e, title: byN.get(e.n).title } : e);
const entries = [...byN.values()].sort((a, b) => a.n - b.n);
const kinds = {}; for (const e of entries) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
const notebook = entries.map(e => ({ n: e.n, date: e.date, title: e.title, verdict: e.verdict, kind: e.kind, text: e.text.length > 420 ? e.text.slice(0, 417).replace(/\s+\S*$/, '') + '…' : e.text }));
const tests = lab.tests.map(t => ({ T: t.T, name: t.name, q: t.q, stat: t.stat, ctrl: t.ctrl, verdict: t.verdict, seeds: t.seeds }));
// code base
const SRC = "git ls-files -- '*.js' '*.mjs' '*.html' '*.css' '*.py' '*.sh'";
const loc = +sh(SRC + ' | xargs cat | wc -l') || null, bytes = +sh(SRC + ' | xargs cat | wc -c') || null;
const code = { bytes, commits: +sh('git rev-list --count HEAD') || null, loc, jsFiles: +sh("git ls-files -- '*.js' '*.mjs' | wc -l") || null, tools: +sh("git ls-files -- 'tools/*' | wc -l") || null,
  first: sh('git log --reverse --format=%cs | head -1'), last: sh('git log -1 --format=%cs'), params: (readFileSync(join(ROOT, 'js/params.js'), 'utf8').match(/^\s*\['/gm) || []).length };
// the real tank right now
const tank = { day: r(d.day, 2), gen: d.gen, animals: d.lh?.members ?? d.animals.length, agents: d.animals.length, species: d.species.length, daysPerHour: r(d.daysPerHour, 1),
  T: r(d.diag.T, 2), O2: r(d.diag.O2, 0), pH: r(d.diag.pH, 2), NO3: r(d.diag.NO3, 1), PO4: r(d.diag.PO4, 2), at: d.at,
  strains: d.balance?.nStrains ?? null, effSpecies: r(d.balance?.hist?.at?.(-1)?.eff, 1) };
const brain = d.brain || null;
// key moments, from the lab notebook and the history (curated: the story of the tank, failures included)
const moments = [
  { t: 0, title: 'First water', text: 'A fresh tank: 17 founding lineages, a sand bed, two reef formations, a sump with skimmer and refugium.' },
  ...notebook.filter(e => ['bug', 'finding'].includes(e.kind)).slice(-8).map(e => ({ n: e.n, date: e.date, title: e.title, text: e.verdict })),
];
// M11 reality check (newest data/m11/run-*.txt): the model's whole-tank rates against reef literature, fails included
const real = (() => {
  const dir = join(ROOT, 'data/m11'); if (!existsSync(dir)) return null;
  const f = readdirSync(dir).filter(x => /^run-.*\.txt$/.test(x)).map(x => join(dir, x)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
  if (!f) return null;
  const want = { 'Gross primary production (planform)': 'Photosynthesis', 'GPP : R ratio': 'Production : respiration', 'Biogenic calcification (coral+CCA+Halimeda), per planform m2': 'Limestone laid down', 'Net community production (GPP - R)': 'Net production' };
  const rows = [];
  for (const l of readFileSync(f, 'utf8').split('\n')) { const c = l.split(' | '); if (c.length >= 5 && want[c[0]]) rows.push({ q: want[c[0]], model: c[1], range: c[2], unit: c[3], status: c[4] }); }
  const head = readFileSync(f, 'utf8').match(/M11 validation: ([\d.]+) sim-days/);
  return rows.length ? { days: head ? +head[1] : null, rows } : null;
})();
const out = { v: 1, built: new Date().toLocaleDateString('en-CA'), tank, species, phylo: d.phylo, pop, popIds: ids, chem, brain, lab: { kinds, total: entries.length, notebook, tests, real }, code, moments, lh: d.lh };
mkdirSync(join(ROOT, 'site/data'), { recursive: true });
writeFileSync(join(ROOT, 'site/data/story.json'), JSON.stringify(out));
console.log('story.json', (JSON.stringify(out).length / 1024).toFixed(0), 'KB · day', tank.day, '· gen', tank.gen, '· species', species.length, '· notebook', out.lab.total, '· commits', code.commits, '· loc', code.loc);
