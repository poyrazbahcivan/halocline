// M4 acceptance: a marine heatwave bleaches and kills corals ranked by thermal tolerance, and tolerance rises after.
// Forces a heatwave (amp °C, dur days) now, then follows the symbiont-bearing animals.
// usage: node tools/m4-heatwave.mjs <root> <snapshot.json> [amp=3] [dur=14] [after=30]
import { readFileSync } from 'node:fs';
const [root = process.cwd(), snapPath, AMP = '3', DUR = '14', AFTER = '30'] = process.argv.slice(2);
const { importSnapshot } = await import(root + '/js/persist.js');
const { sim } = importSnapshot(readFileSync(snapPath, 'utf8'));
const hosts = () => sim.biota.fish.filter(f => f.cap && f.cap.symb > 0.3);
const tol = f => f.ph.Topt + 1.5 * (f.symTol ?? 0.2);              // bleaching threshold minus 1 °C
const h0 = hosts(); const ids = new Map(h0.map(f => [f.id, tol(f)]));
const mean = a => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
console.log(`hosts ${h0.length}  mean tolerance ${mean([...ids.values()]).toFixed(2)} °C`);
sim.nextHeat = 1e9; sim.heat = { amp: +AMP, until: sim.day + +DUR }; sim.env.heatOffset = +AMP;
const d0 = sim.day; let maxBleach = new Map();
while (sim.day < d0 + +DUR + +AFTER) {
  sim.advance(64);
  if (sim.heat && sim.day > sim.heat.until) { sim.heat = null; sim.env.heatOffset = 0; }
  for (const f of hosts()) maxBleach.set(f.id, Math.max(maxBleach.get(f.id) || 0, f.bleach || 0));
  if (Math.floor(sim.day - d0) % 5 === 0 && !this?.[Math.floor(sim.day - d0)]) {}
}
const alive = new Set(sim.biota.fish.map(f => f.id));
const orig = [...ids].sort((a, b) => a[1] - b[1]); const q = Math.floor(orig.length / 3);
const groups = [['least tolerant third', orig.slice(0, q)], ['middle third', orig.slice(q, 2 * q)], ['most tolerant third', orig.slice(2 * q)]];
for (const [name, g] of groups) {
  const surv = g.filter(([id]) => alive.has(id)).length / Math.max(1, g.length);
  const bl = mean(g.map(([id]) => maxBleach.get(id) || 0));
  console.log(`${name.padEnd(22)} tol ${mean(g.map(x => x[1])).toFixed(2)} °C  peak bleaching ${(bl * 100).toFixed(0)}%  survival ${(surv * 100).toFixed(0)}%`);
}
const h1 = hosts();
console.log(`after: hosts ${h1.length}  mean tolerance ${mean(h1.map(tol)).toFixed(2)} °C (before ${mean([...ids.values()]).toFixed(2)})  T now ${sim.env.diag.T.toFixed(2)} °C`);
