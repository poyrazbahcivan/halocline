// Verdicts for E3-E6 from data/emerge/*.json: a seed passes when the test run beats its control on the test's
// statistic (final 30 days averaged); a test passes in at least 3 of 5 seeds (master plan K).
import { readFileSync, readdirSync } from 'node:fs';
const dir = new URL('../../data/emerge/', import.meta.url), runs = {};
for (const f of readdirSync(dir)) if (f.endsWith('.json')) { const r = JSON.parse(readFileSync(new URL(f, dir))); (runs[r.TEST] ||= {})[r.SEED] ||= {}; runs[r.TEST][r.SEED][r.COND] = r; }
const tail = (r, k) => { const rows = r.rows.filter(o => o.day >= r.rows[r.rows.length - 1].day - 30 && o[k] != null); return rows.length ? rows.reduce((s, o) => s + o[k], 0) / rows.length : null; };
const RULE = {
  E3: (t, c) => [tail(t, 'grouped'), tail(c, 'grouped'), (a, b) => a > b + 0.05],
  E4: (t, c) => [tail(t, 'rSpecies'), tail(c, 'rSpecies'), (a, b) => a > 0.3 && a > b + 0.2],
  E5: (t, c) => [tail(t, 'cleaners'), tail(c, 'cleaners'), (a, b) => a >= 3 && a > b],
  E6: (t, c) => [tail(t, 'tolerantFrac'), tail(c, 'tolerantFrac'), (a, b) => a > 0.02 && a > b],
};
for (const T of Object.keys(RULE)) {
  const seeds = runs[T] || {}; let pass = 0, done = 0; const lines = [];
  for (const [s, o] of Object.entries(seeds)) { if (!o.test?.wallMin || !o.ctrl?.wallMin) continue; done++; const [a, b, ok] = RULE[T](o.test, o.ctrl); const p = a != null && b != null && ok(a, b); pass += p; lines.push(`seed ${s}: test ${a?.toFixed(3)} ctrl ${b?.toFixed(3)} ${p ? 'PASS' : 'fail'}`); }
  console.log(`${T}: ${pass}/${done} seeds pass${done >= 5 ? (pass >= 3 ? ' -> ACCEPTED' : ' -> NOT shown') : ''}`); lines.forEach(l => console.log('  ' + l));
}
