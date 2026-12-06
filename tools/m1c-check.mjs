// M1c check: the engine loop with W perception replicas must give a bit-identical tank to W = 1, faster.
// usage: node tools/m1c-check.mjs <snapshot.json> <W> [steps=2560]
import { readFileSync } from 'node:fs';
const { importSnapshot } = await import('../js/persist.js');
const { keeper } = await import('../js/keeper.js');
const { startPool } = await import('../kiosk/perceive-pool.mjs');
const [snap, W = '1', STEPS = '2560'] = process.argv.slice(2);
const text = readFileSync(snap, 'utf8');
const sim = importSnapshot(text).sim;
let keepDay = sim.day;
const pool = +W > 1 ? startPool(sim, text, +W, keepDay, m => console.log(m)) : null;
sim.advance(64);                                   // warm-up: replicas finish loading at the first barrier
const t0 = Date.now();
for (let s = 64; s < +STEPS; s += 64) { sim.advance(64); if (sim.day - keepDay > 0.02) { keepDay = sim.day; keeper(sim); } }
const ms = Date.now() - t0;
const h = sim.biota.fish.reduce((a, f) => a + f.x * 7 + f.y * 13 + f.z * 3 + f.E, 0);
console.log(`W=${W} wall ${ms} ms  ${(+STEPS / 7200 / (ms / 3.6e6)).toFixed(1)} d/h  animals ${sim.biota.fish.length}  state ${h.toFixed(9)}`);
if (pool) { const st = pool.stats; console.log('main replica ms:', Object.entries(st).map(([k, v]) => k + ' ' + v.toFixed(0)).join('  ')); }
pool && pool.stop(); process.exit(0);
