// Open dataset export (docs/dataset/*.csv + datasheet): census, chemistry, lineages, lab notebook and tests of the real
// Halocline tank, from data/dash.json and data/lab.json at full stored resolution. usage: node tools/dataset-export.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const R = new URL('..', import.meta.url).pathname, O = R + 'docs/dataset/';
const d = JSON.parse(readFileSync(R + 'data/dash.json', 'utf8')), lab = JSON.parse(readFileSync(R + 'data/lab.json', 'utf8'));
const q = v => v == null ? '' : typeof v === 'string' ? `"${v.replace(/"/g, '""')}"` : Number.isFinite(v) ? +v.toFixed(6) : '';
const csv = (f, head, rows) => { writeFileSync(O + f, head.join(',') + '\n' + rows.map(r => r.map(q).join(',')).join('\n') + '\n'); return rows.length; };
const P = d.pop.length > 2 && d.pop[1].t - d.pop[0].t > 300 ? d.pop.slice(1) : d.pop;
const ids = [...new Set(P.flatMap(p => Object.keys(p.c)))].sort((a, b) => a - b), nm = id => d.phylo.find(x => String(x.id) === id)?.name || id;
const n1 = csv('census.csv', ['day', ...ids.map(i => `lineage_${i}`)], P.map(p => [p.t, ...ids.map(i => p.c[i] || 0)]));
const K = d.series.keys.map(k => k.k), si = d.series.t.map((t, i) => i).filter(i => d.series.t[i] >= P[0].t);
const n2 = csv('chemistry.csv', ['day', ...K], si.map(i => [d.series.t[i], ...K.map(k => d.series.s[k]?.[i])]));
const n3 = csv('lineages.csv', ['id', 'name', 'alive_members', 'agents', 'generation', 'sessile', 'length_cm', 'mass_g', 'diet', 'armour', 'toxicity', 'vision', 'organs', 'synapses', 'swim_cm_s'],
  d.species.map(s => [s.id, s.name, s.lh?.members ?? s.n, s.n, s.gen, s.sessile ? 1 : 0, s.L, s.M, s.diet, s.armour, s.toxic, s.vision, s.organs, s.syn, s.swim]));
const n4 = csv('lab-notebook.csv', ['entry', 'is_update', 'date', 'kind', 'title', 'verdict', 'text'], lab.notebook.map(e => [e.n, e.upd ? 1 : 0, e.date, e.kind, e.title, e.verdict, e.text]));
const nEntries = new Set(lab.notebook.map(e => e.n)).size;
const n5 = csv('tests.csv', ['test', 'name', 'question', 'statistic', 'control', 'verdict'], lab.tests.map(t => [t.T, t.name, t.q, t.stat, t.ctrl, t.verdict]));
// M8 founding experiments (notebooks 63-65): daily animals / lineages / O2 under each founding rule, failures included
const FOUND = [['adults-4plus', 'diagnose-12d.txt'], ['juvenile-pairs', 'diagnose-pairs-juv-20d.txt'], ['juvenile-six', 'diagnose-six-juv-20d.txt'],
  ['pairs-predator-wave', 'diagnose-pairs-waves7-20d.txt'], ['wave-plus-refuge', 'diagnose-waves-refuge-20d.txt'], ['wave-60d', 'diagnose-v3rule-60d.txt'],
  ['subset-60x6-60d', 'diagnose-sub60x6-60d.txt'], ['equal-biomass-10g-60d', 'diagnose-budget10-60d.txt']];
const fr = [];
for (const [rule, f] of FOUND) {
  const path = new URL('../data/m8/' + f, import.meta.url); if (!existsSync(path)) continue;
  for (const l of readFileSync(path, 'utf8').split('\n')) {
    const m = l.match(/^day (\d+): animals (\d+)(?: · lineages (\d+))?.*O2 min\/mean (\d+)\/(\d+)/); if (m) fr.push([rule, +m[1], +m[2], m[3] ?? '', +m[4], +m[5]]);
  }
}
{ const path = new URL('../data/m8/run-20d.txt', import.meta.url);         // first rule's 20-day run: every 5 days, no O2 logged
  if (existsSync(path)) for (const l of readFileSync(path, 'utf8').split('\n')) {
    const m = l.match(/^day (\d+): animals (\d+), species(?: alive)? (\d+)/); if (m && +m[1] > 3) fr.push(['adults-4plus', +m[1], +m[2], +m[3], '', '']);
  } }
fr.sort((a, b) => FOUND.findIndex(x => x[0] === a[0]) - FOUND.findIndex(x => x[0] === b[0]) || a[1] - b[1]);
const n6 = csv('founding.csv', ['rule', 'day', 'animals', 'lineages', 'o2_min_uM', 'o2_mean_uM'], fr);
const units = d.series.keys.map(k => `| ${k.k} | ${k.l} | ${k.u || ''} |`).join('\n');
writeFileSync(O + 'README.md', `# Halocline open dataset (snapshot of ${new Date().toLocaleDateString('en-CA')})

Census, water chemistry, lineage traits and the full lab record of the real Halocline tank, an evolving reef ecosystem
simulated from physics, chemistry and genomes (hc.poyraz.us). Regenerate with \`node tools/dataset-export.mjs\`.

## Files
| File | Rows | Content |
|---|---|---|
| census.csv | ${n1} | agents per lineage at each census, day ${Math.round(P[0].t)} to ${Math.round(P[P.length - 1].t)} |
| chemistry.csv | ${n2} | water chemistry and community totals over the same period |
| lineages.csv | ${n3} | traits of each living lineage at the last save |
| lab-notebook.csv | ${n4} | all ${nEntries} lab notebook entries, failures included (rows with is_update = 1 are later updates to an entry) |
| tests.csv | ${n5} | the preregistered emergence tests and their current verdicts |
| founding.csv | ${n6} | M8 founding experiments with 202 lineages: daily animals, lineages alive and dissolved O2 under each founding rule, including the one that went extinct (lab notebook 63-66; blank where not logged: the first rule's run logged every 5 days without O2) |

Lineage ids: ${ids.map(i => `${i} = ${nm(i)}`).join('; ')}.

## Chemistry columns
| Column | Meaning | Unit |
|---|---|---|
${units}

## Datasheet (after Gebru et al., "Datasheets for Datasets")
- **Motivation.** To let others study long-run eco-evolutionary dynamics in a mass-conserving simulated reef, and to
  check the claims made about Halocline.
- **Composition.** Simulation output only: no people, no personal data. Agents are simulated animals; large
  populations are represented by super-individuals, so \`alive_members\` (represented animals) exceeds \`agents\`.
- **Collection.** Written by the engine's observatory export at each save; the census thins older records, so the
  detailed census starts at day ${Math.round(P[0].t)}. A collapse branch (days 3,118 to 3,220 of a discarded timeline) is
  absent because the tank was restored from its last healthy save (notebook entries 54 and 55).
- **Known issues.** Phytoplankton sits at its numerical floor (chl near 0) because filter feeding exceeds growth at
  this stocking; nitrate is eutrophic. Both are model outcomes, not data errors.
- **Uses.** Time-series analysis, community ecology metrics, teaching. Not a substitute for field data.
- **License.** CC BY-NC 4.0 (noncommercial use with credit). Credit "Halocline, Poyraz Bahcivan".
`);
console.log('dataset:', n1, 'censuses ·', n2, 'chemistry rows ·', n3, 'lineages ·', n4, 'notebook ·', n5, 'tests');
