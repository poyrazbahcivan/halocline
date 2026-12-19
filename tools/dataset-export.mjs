// Open dataset export (docs/dataset/*.csv + datasheet): census, chemistry, lineages, lab notebook and tests of the real
// Halocline tank, from data/dash.json and data/lab.json at full stored resolution. usage: node tools/dataset-export.mjs
import { readFileSync, writeFileSync } from 'node:fs';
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
- **License.** CC BY 4.0 (recommended; confirm before publishing). Credit "Halocline / Poyraz".
`);
console.log('dataset:', n1, 'censuses ·', n2, 'chemistry rows ·', n3, 'lineages ·', n4, 'notebook ·', n5, 'tests');
