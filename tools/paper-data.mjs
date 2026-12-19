// Data tables for the technical report (docs/paper/data/*.dat), from site/data/story.json (pgfplots reads them).
import { readFileSync, writeFileSync } from 'node:fs';
const R = new URL('..', import.meta.url).pathname, S = JSON.parse(readFileSync(R + 'site/data/story.json', 'utf8'));
const P = S.pop.length > 2 && S.pop[1].t - S.pop[0].t > 300 ? S.pop.slice(1) : S.pop;
const top = [...S.species].sort((a, b) => b.members - a.members).slice(0, 5);
writeFileSync(R + 'docs/paper/data/pop.dat', 't total ' + top.map((s, i) => 's' + i).join(' ') + '\n' + P.map(p => [p.t.toFixed(1), Object.values(p.c).reduce((a, b) => a + b, 0), ...top.map(s => p.c[s.id] || 0)].join(' ')).join('\n') + '\n');
writeFileSync(R + 'docs/paper/data/pop-legend.tex', top.map((s, i) => `\\def\\spname${'ABCDE'[i]}{${s.name.replace(/\s*\(.*\)/, '')}}`).join('\n') + '\n');
const c = S.chem, ks = ['T', 'O2', 'pH', 'NO3', 'PO4'];
const rows = c.t.map((t, i) => [t, ...ks.map(k => c.s[k]?.[i])]).filter(r => r[0] >= P[0].t && r.every(v => Number.isFinite(v)));
writeFileSync(R + 'docs/paper/data/chem.dat', 't ' + ks.join(' ') + '\n' + rows.map(r => r.map(v => (+v).toFixed(3)).join(' ')).join('\n') + '\n');
const sp = [...S.species].sort((a, b) => b.members - a.members);
writeFileSync(R + 'docs/paper/data/species.tex', '\\newcommand{\\speciesrows}{' + sp.map(s => `\\textit{${s.name.replace(/\s*\(.*\)/, '')}} & ${s.plan} & ${s.members.toLocaleString('en-US')} & ${s.gen} & ${s.sessile ? '--' : (+s.L).toFixed(1)} & ${(+s.diet).toFixed(2)} & ${s.organs ?? '--'} & ${s.syn ?? '--'} \\\\`).join('\n') + '}\n');
const T = S.tank;
writeFileSync(R + 'docs/paper/data/facts.tex', [['day', Math.floor(T.day).toLocaleString('en-US')], ['gen', T.gen], ['animals', T.animals.toLocaleString('en-US')], ['agents', T.agents.toLocaleString('en-US')], ['nspecies', S.species.length], ['loc', S.code.loc.toLocaleString('en-US')], ['commits', S.code.commits], ['nparams', S.code.params], ['nbentries', S.lab.total], ['nbkinds', (K => [[K.pass, 'passed'], [K.bug, 'bugs found and fixed'], [K.fail, 'failed'], [K.finding, 'findings'], [K.partial, 'partial'], [K.open, 'open'], [K.abandoned, 'abandoned']].filter(x => x[0]).sort((a, b) => b[0] - a[0]).map(([n, w]) => `${n} ${w}`).join(', '))(S.lab.kinds)], ['censusfrom', Math.round(P[0].t).toLocaleString('en-US')], ['built', S.built], ['strains', T.strains]].map(([k, v]) => `\\newcommand{\\f${k}}{${v}}`).join('\n') + '\n');
console.log('paper data:', P.length, 'censuses,', rows.length, 'chem rows');
// M8 founding experiments (notebooks 63-66): lineages alive per day under each rule, from docs/dataset/founding.csv
{
  const f = R + 'docs/dataset/founding.csv';
  let rows = [];
  try { rows = readFileSync(f, 'utf8').trim().split('\n').slice(1).map(l => l.split(',').map(x => x.replace(/"/g, ''))); } catch { }
  const rules = { 'adults-4plus': 'old', 'juvenile-pairs': 'pairs', 'wave-60d': 'wave', 'subset-60x6-60d': 'subset', 'equal-biomass-10g-60d': 'budget' };
  for (const [rule, short] of Object.entries(rules)) {
    const r = rows.filter(x => x[0] === rule && x[3] !== '');
    if (rule === 'adults-4plus') r.unshift([rule, '0', '1482', '202']);
    writeFileSync(R + `docs/paper/data/found-${short}.dat`, 'd lin\n' + (r.length ? r.map(x => `${x[1]} ${x[3]}`).join('\n') : '0 202') + '\n');
  }
}
