// M1c check: the engine loop with W perception replicas must give a bit-identical tank to W = 1, faster.
// usage: node tools/m1c-check.mjs <snapshot.json> <W> [steps=2560]
import { readFileSync } from 'node:fs';
globalThis.HALOCLINE_PINS = { solidBodies: 0, prodModel: 0, finPhys: 0, rockSupport: 0 };   // baseline physics (notebook 77)
const { importSnapshot } = await import('../js/persist.js');
const { keeper } = await import('../js/keeper.js');
const { stateDigest } = await import('../js/digest.js');
const { startPool } = await import('../kiosk/perceive-pool.mjs');
const [snap, W = '1', STEPS = '2560'] = process.argv.slice(2);
const text = readFileSync(snap, 'utf8');
const sim = importSnapshot(text).sim;
// the golden digest (438972670397300) predates solid bodies (notebook 69); SOLID=1 checks the new physics instead
const { P } = await import('../js/params.js'); P.solidBodies = +(process.env.SOLID || 0); P.finPhys = 0;   // notebook 77: pinned off (predates honest fins)
let keepDay = sim.day;
const pool = +W > 1 ? startPool(sim, text, +W, keepDay, m => console.log(m)) : null;
sim.advance(64);                                   // warm-up: replicas finish loading at the first barrier
const t0 = Date.now();
for (let s = 64; s < +STEPS; s += 64) { sim.advance(64); if (sim.day - keepDay > 0.02) { keepDay = sim.day; keeper(sim); } }
const ms = Date.now() - t0;
const h = stateDigest(sim);   // js/digest.js (moved there unchanged, 2026-12-19)
console.log(`W=${W} wall ${ms} ms  ${(+STEPS / 7200 / (ms / 3.6e6)).toFixed(1)} d/h  animals ${sim.biota.fish.length}  state ${h}`);
if (pool) { const st = pool.stats; console.log('main replica ms:', Object.entries(st).map(([k, v]) => k + ' ' + v.toFixed(0)).join('  ')); }
pool && pool.stop(); process.exit(0);
