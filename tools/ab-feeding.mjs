import { readFileSync } from 'node:fs';
const [root, file, mode] = process.argv.slice(2);
const { importSnapshot } = await import(root + '/js/persist.js');
const { P } = await import(root + '/js/params.js');
const { keeper } = await import(root + '/js/keeper.js');
const { sim } = importSnapshot(readFileSync(file, 'utf8'));
const t0 = sim.day; let kd = sim.day, restock = 0;
const origLog = sim.log.bind(sim); sim.log = (k, m) => { if (k === 'keeper' && /restock/.test(m)) restock++; return origLog(k, m); };
while (sim.day < t0 + 90) {
  sim.advance(64);
  if (sim.day - kd > 0.02) { kd = sim.day;
    if (mode === 'adaptive') { const bm = sim.biota.fish.reduce((s, f) => s + f.M, 0); P.feedGrams = Math.max(1.8, Math.min(20, 0.03 * bm)); }
    keeper(sim); }
  if (sim.day >= (globalThis.nx ??= t0 + 15)) { globalThis.nx += 15; const g = sim.biota.fish.reduce((m, f) => Math.max(m, f.gen), 0); console.log(mode, 'day', sim.day.toFixed(0), 'fish', sim.biota.fish.length, 'eggs', sim.biota.eggs.length, 'gen', g, 'feed', P.feedGrams.toFixed(1), 'restocks', restock); }
}
