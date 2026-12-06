// Ecosystem trial on a COPY of a snapshot: runs D sim days and reports tank-mean plankton and nutrients, animals,
// species and suspension feeders every 2 days. Never writes the snapshot. usage: node tools/eco-trial.mjs <snap> <days>
// Parameter overrides for the trial: environment variables P_<key>=<value> (e.g. P_maxFish=3000).
import { readFileSync } from 'node:fs';
const [snapPath, DAYS = '20'] = process.argv.slice(2);
const { importSnapshot } = await import('../js/persist.js');
const { keeper } = await import('../js/keeper.js');
const sim = importSnapshot(readFileSync(snapPath, 'utf8')).sim, F = sim.env.f, W = sim.env.water;
const { P } = await import('../js/params.js');
for (const [k, v] of Object.entries(process.env)) if (k.startsWith('P_') && k.slice(2) in P) { P[k.slice(2)] = +v; console.log('override', k.slice(2), '=', +v); }
const m = k => { let s = 0; for (const c of W) s += F[k][c]; return s / W.length; };
const d0 = sim.day, t0 = Date.now(); let keepDay = d0, next = d0;
const report = () => {
  const live = sim.biota.fish.filter(f => !f.dead), ff = live.filter(f => f.cap && f.cap.filter > 0.3);
  const gated = live.filter(f => f.brain && f.brain.inOwner && f.gateG != null), gm = gated.length ? gated.reduce((s, f) => s + f.gateG, 0) / gated.length : NaN;
  console.log(`day ${(sim.day - d0).toFixed(1)} PHY ${m('PHY').toFixed(4)} ZOO ${m('ZOO').toFixed(3)} BAC ${m('BAC').toFixed(2)} NO3 ${m('NO3').toFixed(1)} PO4 ${m('PO4').toFixed(2)} | animals ${live.length} species ${new Set(live.map(f => f.sp)).size} suspension feeders ${ff.length} gated ${gated.length} (g ${gm.toFixed(3)}) | ${((Date.now() - t0) / 60000).toFixed(1)} min`);
  const by = {}; for (const f of live) { const n = sim.species.byId.get(f.sp)?.name.split(' ')[0] ?? f.sp; by[n] = (by[n] || 0) + 1; }
  console.log('   ' + Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ') + ` | eggs ${sim.biota.eggs.length}`);
};
report();
while (sim.day - d0 < +DAYS) {
  sim.advance(64);
  if (sim.day - keepDay > 0.02) { keepDay = sim.day; keeper(sim); }
  if (sim.day >= next) { next += +(process.env.EVERY || 2); report(); }
}
report(); process.exit(0);
