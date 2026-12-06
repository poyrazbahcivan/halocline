// P4 stage 3 (shadow) check: lateral line / hydrodynamic sensing from organs (js/evo/sense.js).
// For every animal with neuromast organs (MEC tissue): detection range of a reference swimmer (3 cm fish at 1 body
// length per second, radius 4 mm) approaching from the side in still water, in the receiver's body lengths.
//  1. census: animals and species with MEC organs; canal vs superficial;
//  2. range: median within 0.5-3 BL (Coombs 1999; Coombs & Montgomery 1999: ~1-2 BL);
//  3. scaling: source radius x2 -> range x2 (dipole u ~ a³/d³ at a fixed threshold);
//  4. masking: in a 5 cm/s current superficial organs lose range, canal organs keep most of it (Engelmann et al. 2000);
//  5. side: a source on the right excites right-side organs more than left (> 80 % of paired animals);
//  6. null control: no source -> SNR 0 everywhere.
// usage: node tools/p4-lateral-check.mjs <snapshot>
import { readFileSync } from 'node:fs';
const { importSnapshot } = await import('../js/persist.js');
const { migrateTank } = await import('../js/evo/organism.js');
const { express } = await import('../js/evo/genome.js');
const { develop } = await import('../js/evo/develop.js');
const { organDescriptors, biomech2 } = await import('../js/evo/biomech2.js');
const { linesOf, lateralInputs } = await import('../js/evo/sense.js');
const { P } = await import('../js/params.js');
const sim = importSnapshot(readFileSync(process.argv[2], 'utf8')).sim;
if (!P.organGenomes) migrateTank(sim);
let fails = 0; const check = (ok, s) => { console.log((ok ? 'PASS ' : 'FAIL ') + s); if (!ok) fails++; };
const med = a => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };

const live = sim.biota.fish.filter(f => !f.dead && f.g?.dev);
for (const f of live) { const body = develop(express(f.g.dev)), org = organDescriptors(body); f._l = linesOf(org, f.L, biomech2(body, org).widthR || 0.2); }
const withL = live.filter(f => f._l.length), nCanal = withL.filter(f => f._l.some(n => n.canal)).length;
console.log(`animals ${live.length}, with neuromast organs ${withL.length} (${new Set(withL.map(f => f.sp)).size} species), with canal organs ${nCanal}`);
check(withL.length > 0, 'some animals carry mechanoreceptor organs');

// detection range: bisect the lateral distance where the best organ reaches SNR 1 (receiver at rest, facing +x)
function range(f, a = 0.004, U = 0.03, flow = 0, onlyCanal = null) {
  const lines = onlyCanal == null ? f._l : f._l.filter(n => n.canal === onlyCanal); if (!lines.length) return NaN;
  const g = { x: 0, y: 0, z: 0, yaw: 0, U: 0 };
  const best = d => Math.max(...lateralInputs(lines, g, [{ x: 0, y: 0, z: d, U, a }], flow).map(r => r.snr));
  let lo = 0.001, hi = 5; if (best(lo) < 1) return 0;
  for (let k = 0; k < 40; k++) { const m = Math.sqrt(lo * hi); if (best(m) >= 1) lo = m; else hi = m; }
  return lo;
}
const rBL = withL.map(f => range(f) / f.L);
console.log(`detection range of a 3 cm swimmer (receiver body lengths): median ${med(rBL).toFixed(2)}  (Coombs: ~1-2 BL)`);
check(med(rBL) > 0.5 && med(rBL) < 3, 'median detection range within 0.5-3 BL');
const r1 = med(withL.map(f => range(f))), r2 = med(withL.map(f => range(f, 0.008)));
console.log(`source radius x2: range x${(r2 / r1).toFixed(2)} (dipole theory 2.00)`);
check(Math.abs(r2 / r1 - 2) < 0.15, 'range scales with source radius (a³/d³ near field)');
const sup = withL.filter(f => f._l.some(n => !n.canal)), can = withL.filter(f => f._l.some(n => n.canal));
const sRet = med(sup.map(f => range(f, 0.004, 0.03, 0.05, false) / range(f, 0.004, 0.03, 0, false)));
const cRet = can.length ? med(can.map(f => range(f, 0.004, 0.03, 0.05, true) / range(f, 0.004, 0.03, 0, true))) : NaN;
console.log(`range kept in a 5 cm/s current: superficial ${(sRet * 100).toFixed(0)} %, canal ${can.length ? (cRet * 100).toFixed(0) + ' %' : 'n/a (no canal organs yet)'}`);
check(sRet < 0.9, 'current masks superficial neuromasts');
if (can.length) check(cRet > sRet, 'canal organs keep more range in current than superficial');
// side
const paired = withL.filter(f => f._l.some(n => n.side < 0) && f._l.some(n => n.side > 0));
let right = 0;
for (const f of paired) {
  const g = { x: 0, y: 0, z: 0, yaw: 0, U: 0 }, rd = lateralInputs(f._l, g, [{ x: 0, y: 0, z: 0.05, U: 0.03, a: 0.004 }]);   // +z is the right side at yaw 0
  let R = 0, Lf = 0; f._l.forEach((n, i) => { if (n.side > 0) R += rd[i].snr; else if (n.side < 0) Lf += rd[i].snr; });
  if (R > Lf) right++;
}
console.log(`source on the right: right-side organs stronger in ${right}/${paired.length} paired animals`);
check(!paired.length || right / paired.length > 0.8, 'paired organs tell the side of the source');
const nul = withL.flatMap(f => lateralInputs(f._l, { x: 0, y: 0, z: 0, yaw: 0, U: 0 }, [], 0).map(r => r.snr));
check(nul.every(s => s === 0), 'null control: no source, no signal');
console.log(fails ? `P4 LATERAL CHECK: ${fails} FAIL` : 'P4 LATERAL CHECK PASS');
process.exit(fails ? 1 : 0);
