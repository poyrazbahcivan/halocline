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
// broad digest: every animal's state, all water fields, the living surfaces, plants, eggs and pellets, rng position
const b = sim.biota, mix = (a, v) => (a * 31 + (Number.isFinite(v) ? v : 7.77)) % 1e15;
let h = 0;
for (const f of b.fish) for (const k of ['id', 'x', 'y', 'z', 'vx', 'vy', 'vz', 'E', 'M', 'gut', 'repro', 'health', 'age', 'ate', 'met', 'infected', 'immune']) h = mix(h, f[k]);
for (const k of Object.keys(sim.env.f)) { const arr = sim.env.f[k]; let s = 0; for (let i = 0; i < arr.length; i++) s += arr[i] * (1 + (i % 7)); h = mix(h, s); }
const bn = sim.benthos; if (bn) for (const arr of [bn.turf, bn.cca, bn.mat, bn.def]) { let s = 0; for (let i = 0; i < arr.length; i++) s += arr[i] * (1 + (i % 5)); h = mix(h, s); }
for (const pl of b.plants) { h = mix(h, pl.C); h = mix(h, pl.blades.length); }
for (const e of b.eggs) h = mix(h, e.E + e.x);
for (const p of b.pellets) h = mix(h, p.E + p.y);
h = mix(h, sim.rng.f());
console.log(`W=${W} wall ${ms} ms  ${(+STEPS / 7200 / (ms / 3.6e6)).toFixed(1)} d/h  animals ${sim.biota.fish.length}  state ${h}`);
if (pool) { const st = pool.stats; console.log('main replica ms:', Object.entries(st).map(([k, v]) => k + ' ' + v.toFixed(0)).join('  ')); }
pool && pool.stop(); process.exit(0);
