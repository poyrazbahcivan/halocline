// Verdicts for E3-E6 from data/emerge/*.json: a seed passes when the test run beats its control on the test's
// statistic (final 30 days averaged); a test passes in at least 3 of 5 seeds (master plan K).
import { readFileSync, readdirSync } from 'node:fs';
const dir = new URL('../../data/emerge/', import.meta.url), runs = {};
for (const f of readdirSync(dir)) if (f.endsWith('.json')) { const r = JSON.parse(readFileSync(new URL(f, dir))); (runs[r.TEST] ||= {})[r.SEED] ||= {}; runs[r.TEST][r.SEED][r.COND] = r; }
const tail = (r, k) => { const rows = r.rows.filter(o => o.day >= r.rows[r.rows.length - 1].day - 30 && o[k] != null); return rows.length ? rows.reduce((s, o) => s + o[k], 0) / rows.length : null; };
const RULE = {
  E2: (t, c) => [tail(t, 'rcvEx'), tail(c, 'rcvEx'), (a, b) => tail(t, 'sndEx') > 0 && a > 0 && a > b],
  E3: (t, c) => [tail(t, 'grouped'), tail(c, 'grouped'), (a, b) => a > b + 0.05],
  E4: (t, c) => [tail(t, 'rSpecies'), tail(c, 'rSpecies'), (a, b) => a > 0.3 && a > b + 0.2],
  E5: (t, c) => [tail(t, 'cleaners'), tail(c, 'cleaners'), (a, b) => a >= 3 && a > b],
  E6: (t, c) => [tail(t, 'tolerantFrac'), tail(c, 'tolerantFrac'), (a, b) => a > 0.02 && a > b],
  E7: (t, c) => [tail(t, 'alarm'), tail(c, 'alarm'), (a, b) => a > 0 && a > b],
  E8: (t, c) => [tail(t, 'aggr') - t.rows[0].aggr, tail(c, 'aggr') - c.rows[0].aggr, (a, b) => tail(t, 'contests') > 0 && a > b + 0.02],
  E9: (t, c) => [tail(t, 'care'), tail(c, 'care'), (a, b) => a > b + 0.1],
};
for (const T of Object.keys(RULE)) {
  const seeds = runs[T] || {}; let pass = 0, done = 0; const lines = [];
  for (const [s, o] of Object.entries(seeds)) { if (!o.test?.wallMin || !o.ctrl?.wallMin) continue; done++; const [a, b, ok] = RULE[T](o.test, o.ctrl); const p = a != null && b != null && ok(a, b); pass += p; lines.push(`seed ${s}: test ${a?.toFixed(3)} ctrl ${b?.toFixed(3)} ${p ? 'PASS' : 'fail'}`); }
  console.log(`${T}: ${pass}/${done} seeds pass${done >= 5 ? (pass >= 3 ? ' -> ACCEPTED' : ' -> NOT shown') : ''}`); lines.forEach(l => console.log('  ' + l));
}
// E10 sensory drive: per seed, hue divergence between tinted (test) and clear (ctrl) water must exceed the median drift
// between two clear-water runs of different seeds (same start, so their difference is drift alone)
{
  const seeds = runs.E10 || {}, hd = (a, b) => { const d = Math.abs(a - b); return Math.min(d, 1 - d); };
  const fin = r => tail(r, 'hue'), clear = Object.values(seeds).filter(o => o.ctrl?.wallMin).map(o => fin(o.ctrl)).filter(v => v != null);
  const drift = []; for (let i = 0; i < clear.length; i++) for (let j = i + 1; j < clear.length; j++) drift.push(hd(clear[i], clear[j]));
  drift.sort((a, b) => a - b); const med = drift.length ? drift[Math.floor(drift.length / 2)] : null;
  let pass = 0, done = 0; const lines = [];
  for (const [sd, o] of Object.entries(seeds)) { if (!o.test?.wallMin || !o.ctrl?.wallMin || med == null) continue; done++; const d = hd(fin(o.test), fin(o.ctrl)), p = d > med; pass += p; lines.push(`seed ${sd}: tinted vs clear ${d.toFixed(3)} vs clear-clear drift ${med.toFixed(3)} ${p ? 'PASS' : 'fail'}`); }
  console.log(`E10: ${pass}/${done} seeds pass${done >= 5 ? (pass >= 3 ? ' -> ACCEPTED' : ' -> NOT shown') : ''}`); lines.forEach(l => console.log('  ' + l));
}
