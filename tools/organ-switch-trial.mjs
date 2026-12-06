// P2 stage C trial (master plan A): run a COPY of a tank snapshot for D sim days, either as-is (arm 0) or after the
// one-time organ switch-over (arm 1, organism.migrateTank). Compares the two: animals, species, births, deaths,
// per-group counts. Never writes the snapshot. usage: node tools/organ-switch-trial.mjs <snapshot> <arm 0|1> <days>
import { readFileSync } from 'node:fs';
const [snapPath, ARM = '1', DAYS = '30'] = process.argv.slice(2);
const { importSnapshot } = await import('../js/persist.js');
const { keeper } = await import('../js/keeper.js');
const { migrateTank } = await import('../js/evo/organism.js');
const { P } = await import('../js/params.js');
const sim = importSnapshot(readFileSync(snapPath, 'utf8')).sim;
if (+ARM) console.log('migrated', JSON.stringify(migrateTank(sim)), 'organGenomes', P.organGenomes);
const d0 = sim.day, t0 = Date.now(); let keepDay = d0, next = d0;
const report = () => {
  const live = sim.biota.fish.filter(f => !f.dead), sp = new Set(live.map(f => f.sp));
  const org = live.filter(f => f.body && f.body.parts.some(p => p.k === -1)).length;
  const caps = ['swimBL', 'walkBL', 'filter', 'vision', 'armour'].map(c => c + ' ' + (live.reduce((s, f) => s + (f.cap?.[c] || 0), 0) / Math.max(1, live.length)).toFixed(3)).join(' ');
  console.log(`arm ${ARM} day ${(sim.day - d0).toFixed(1)} animals ${live.length} (organ bodies ${org}) species ${sp.size} eggs ${sim.biota.eggs.length} | ${caps} | ${((Date.now() - t0) / 60000).toFixed(1)} min`);
};
report();
while (sim.day - d0 < +DAYS) {
  sim.advance(64);
  if (sim.day - keepDay > 0.02) { keepDay = sim.day; keeper(sim); }
  if (sim.day >= next) { next += 2; report(); }
}
report(); process.exit(0);
