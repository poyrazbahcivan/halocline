// P6 shadow: run a COPY of a snapshot for H hours; at every predator strike record the legacy probability and the
// interaction-kernel factors (js/evo/interact.js). Reports the calibration constant K that matches the mean legacy
// strike success, then per predator-prey pair the expected kills legacy vs kernel (acceptance: within +-20 % overall).
// usage: node tools/p6-shadow.mjs <snapshot> [hours=12]
import { readFileSync } from 'node:fs';
const [SNAP, HOURS = '12'] = process.argv.slice(2);
const { importSnapshot } = await import('../js/persist.js');
const { strike } = await import('../js/evo/interact.js');
const sim = importSnapshot(readFileSync(SNAP, 'utf8')).sim, B = sim.biota;
const rec = [], name = sp => String(sim.species.byId.get(sp)?.name || sp).split(' ')[0];
B.interShadow = (pred, prey, pL, ctx) => { const k = strike(pred, prey); rec.push({ a: pred.sp, b: prey.sp, pL, q: Math.min(1, k.p * ctx), k }); };
const d0 = sim.day; while (sim.day - d0 < +HOURS / 24) sim.advance(64);
if (!rec.length) { console.log('no strikes'); process.exit(0); }
const sumL = rec.reduce((s, r) => s + r.pL, 0), sumQ = rec.reduce((s, r) => s + r.q, 0);
// K so expected kills match (cap 0.9 per strike as legacy): bisection
const kills = K => rec.reduce((s, r) => s + Math.min(0.9, K * r.q), 0);
let lo = 0, hi = 50; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (kills(m) < sumL) lo = m; else hi = m; }
const K = (lo + hi) / 2;
console.log(`strikes ${rec.length}  legacy expected kills ${sumL.toFixed(1)}  kernel raw ${sumQ.toFixed(1)}  -> K ${K.toFixed(3)}`);
const mean = f => (rec.reduce((s, r) => s + r.k[f], 0) / rec.length).toFixed(3);
console.log('mean factors  S', mean('S'), ' G', mean('G'), ' C', mean('C'), ' A', mean('A'), ' D', mean('D'));
const pairs = new Map(); for (const r of rec) { const key = name(r.a) + ' -> ' + name(r.b); const o = pairs.get(key) || { n: 0, L: 0, Q: 0 }; o.n++; o.L += r.pL; o.Q += Math.min(0.9, K * r.q); pairs.set(key, o); }
console.log('pair                                   strikes  kills legacy  kernel  ratio');
for (const [k, o] of [...pairs].sort((a, b) => b[1].n - a[1].n).slice(0, 25)) console.log(k.padEnd(38), String(o.n).padStart(7), o.L.toFixed(1).padStart(13), o.Q.toFixed(1).padStart(7), (o.Q / Math.max(1e-9, o.L)).toFixed(2).padStart(6));
process.exit(0);
