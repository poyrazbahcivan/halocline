// Verdicts for the emergence suite from data/emerge/*.json (rules in rules.mjs): a seed passes when the test run beats
// its control on the test's statistic (final 30 days averaged); a test passes in at least 3 of 5 seeds (master plan K).
import { readFileSync, readdirSync } from 'node:fs';
import { scoreAll } from './rules.mjs';
const dir = new URL('../../data/emerge/', import.meta.url), runs = {};
for (const f of readdirSync(dir)) if (f.endsWith('.json')) { const r = JSON.parse(readFileSync(new URL(f, dir))); (runs[r.TEST] ||= {})[r.SEED] ||= {}; runs[r.TEST][r.SEED][r.COND] = r; }
for (const rec of scoreAll(runs)) {
  const done = rec.seeds.filter(s => s.finished);
  console.log(`${rec.T}: ${rec.pass}/${rec.done} seeds pass${rec.done >= 5 ? (rec.pass >= 3 ? ' -> ACCEPTED' : ' -> NOT shown') : ''}`);
  for (const s of done) console.log(rec.T === 'E10' ? `  seed ${s.seed}: tinted vs clear ${s.a.toFixed(3)} vs clear-clear drift ${s.b.toFixed(3)} ${s.pass ? 'PASS' : 'fail'}` : `  seed ${s.seed}: test ${s.a?.toFixed(3)} ctrl ${s.b?.toFixed(3)} ${s.pass ? 'PASS' : 'fail'}`);
}
