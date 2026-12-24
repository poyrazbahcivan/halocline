// Emergence-suite verdict rules, shared by tools/emerge/score.mjs (console) and js/lab-export.js (Observatory Lab view).
// A seed passes when the test run beats its control on the test's statistic (final 30 days averaged);
// a test is ACCEPTED when at least 3 of 5 seeds pass (master plan K).
export const tail = (r, k) => { const rows = r.rows.filter(o => o.day >= r.rows[r.rows.length - 1].day - 30 && o[k] != null); return rows.length ? rows.reduce((s, o) => s + o[k], 0) / rows.length : null; };

// [statistic key plotted, test value, control value, pass(a, b)]
export const RULE = {
  E2: { k: 'rcvEx', f: (t, c) => [tail(t, 'rcvEx'), tail(c, 'rcvEx'), (a, b) => tail(t, 'sndEx') > 0 && a > 0 && a > b] },
  E3: { k: 'grouped', f: (t, c) => [tail(t, 'grouped'), tail(c, 'grouped'), (a, b) => a > b + 0.05] },
  E4: { k: 'rSpecies', f: (t, c) => [tail(t, 'rSpecies'), tail(c, 'rSpecies'), (a, b) => a > 0.3 && a > b + 0.2] },
  E5: { k: 'cleaners', f: (t, c) => [tail(t, 'cleaners'), tail(c, 'cleaners'), (a, b) => a >= 3 && a > b] },
  E6: { k: 'tolerantFrac', f: (t, c) => [tail(t, 'tolerantFrac'), tail(c, 'tolerantFrac'), (a, b) => a > 0.02 && a > b] },
  E7: { k: 'alarm', f: (t, c) => [tail(t, 'alarm'), tail(c, 'alarm'), (a, b) => a > 0 && a > b] },
  E8: { k: 'aggr', f: (t, c) => [tail(t, 'aggr') - t.rows[0].aggr, tail(c, 'aggr') - c.rows[0].aggr, (a, b) => tail(t, 'contests') > 0 && a > b + 0.02] },
  E9: { k: 'care', f: (t, c) => [tail(t, 'care'), tail(c, 'care'), (a, b) => a > b + 0.1] },
  E10: { k: 'hue' },
  E11: { k: 'wiredFrac', f: (t, c) => [tail(t, 'wiredFrac'), tail(c, 'wiredFrac'), (a, b) => a > b + 0.03] },   // both arms seeded (run.mjs): the informative arm must end higher
};

// tests left out of the released suite: E11 never entered the queue (its only seed was lost at day 145, notebook 73)
export const NOT_RUN = new Set(['E11']);

// runs: { TEST: { SEED: { test, ctrl } } } of finished or partial run files. Returns one record per test.
export function scoreAll(runs) {
  const out = [];
  for (const T of Object.keys(RULE)) {
    const seeds = runs[T] || {}, rec = { T, k: RULE[T].k, seeds: [], pass: 0, done: 0 };
    let med = null;
    if (T === 'E10') {   // sensory drive: tinted-vs-clear hue divergence must exceed the median clear-clear drift between seeds
      const hd = (a, b) => { const d = Math.abs(a - b); return Math.min(d, 1 - d); }, fin = r => tail(r, 'hue');
      const clear = Object.values(seeds).filter(o => o.ctrl?.wallMin).map(o => fin(o.ctrl)).filter(v => v != null), drift = [];
      for (let i = 0; i < clear.length; i++) for (let j = i + 1; j < clear.length; j++) drift.push(hd(clear[i], clear[j]));
      drift.sort((a, b) => a - b); med = drift.length ? drift[Math.floor(drift.length / 2)] : null; rec.drift = med;
      for (const [sd, o] of Object.entries(seeds)) {
        const fin2 = !!(o.test?.wallMin && o.ctrl?.wallMin && med != null), s = { seed: +sd, test: o.test || null, ctrl: o.ctrl || null, finished: fin2 };
        if (fin2) { s.a = hd(fin(o.test), fin(o.ctrl)); s.b = med; s.pass = s.a > med; rec.done++; rec.pass += s.pass; }
        rec.seeds.push(s);
      }
    } else {
      for (const [sd, o] of Object.entries(seeds)) {
        const fin2 = !!(o.test?.wallMin && o.ctrl?.wallMin), s = { seed: +sd, test: o.test || null, ctrl: o.ctrl || null, finished: fin2 };
        if (fin2) { const [a, b, ok] = RULE[T].f(o.test, o.ctrl); s.a = a; s.b = b; s.pass = a != null && b != null && ok(a, b); rec.done++; rec.pass += s.pass; }
        rec.seeds.push(s);
      }
    }
    rec.verdict = rec.done >= 5 ? (rec.pass >= 3 ? 'ACCEPTED' : 'NOT SHOWN') : rec.done || rec.seeds.length ? 'RUNNING' : 'QUEUED';
    if (NOT_RUN.has(T)) { rec.verdict = 'NOT RUN'; rec.seeds = []; rec.done = rec.pass = 0; }   // left out of this release (notebook 81)
    out.push(rec);
  }
  return out;
}
