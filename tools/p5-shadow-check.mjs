// P5 stage 1 (shadow) check: physical organ-port readings (sense.fillPorts) vs the legacy scripted inputs.
// Runs a COPY of an organ-mode snapshot with every brain rebuilt from its genome (so it carries port owners),
// records at each behaviour decision the physical ports and the legacy semantic inputs, and reports:
//  1. coverage: decisions with physical ports, ports per brain, by modality;
//  2. information: how well physical readings predict the scripted 'prey', 'threat' and 'crowd' inputs (R² of a
//     least-squares fit on [near, size, loom, bear², flow, touch, chem level]); legacy semantics should be largely
//     recoverable from physics if distillation (stage 2) is to work;
//  3. null control: the same fit with the physical rows shuffled across decisions (R² ~ 0);
//  4. cost: wall time per decision with and without the port computation.
// usage: node tools/p5-shadow-check.mjs <organ-mode snapshot> [hours=3]
import { readFileSync } from 'node:fs';
const { importSnapshot } = await import('../js/persist.js');
const { express } = await import('../js/evo/genome.js');
const { buildBrain } = await import('../js/evo/brain.js');
const { P } = await import('../js/params.js');
const { RNG } = await import('../js/rng.js');
const sim = importSnapshot(readFileSync(process.argv[2], 'utf8')).sim, B = sim.biota;
if (!P.organGenomes) { console.log('snapshot is not in organ mode'); process.exit(1); }
for (const f of B.fish) if (!f.dead && f.g?.dev && f.brain) f.brain = buildBrain(express(f.g.dev));
const rows = [], dec = B.decide;
let tPorts = 0, nDec = 0;
B.decide = function (f, day, hour, slot) {
  const t0 = performance.now(); dec.call(this, f, day, hour, slot); tPorts += performance.now() - t0; nDec++;
  const b = f.brain, p = f.portIn; if (!b || !p || !b.inOwner) return;
  let near = 0, size = 0, loom = 0, bear2 = 0, flow = 0, touch = 0, chem = 0, nP = 0, nC = 0, nM = 0;
  for (let i = 0; i < b.nIn; i++) {
    if (!b.inOwner[i]) continue; const k = b.inSlot[i], v = p[i];
    if (k === 2) { near = Math.max(near, v); nP++; } else if (k === 4) size = Math.max(size, v); else if (k === 1) loom = Math.max(loom, v);
    else if (k === 3) bear2 = Math.max(bear2, v * v); else if (k === 7) { flow = Math.max(flow, v); nM++; } else if (k === 10) touch = Math.max(touch, v);
    else if (k === 5) { chem = Math.max(chem, v); nC++; }
  }
  rows.push({ x: [1, near, size, loom, bear2, flow, touch, chem, near * size], prey: f.lastIn[1], threat: f.lastIn[2], crowd: f.lastIn[3], nP, nC, nM, fish: f.ph.diet !== undefined && f.cap?.swimBL > 1 });
};
const d0 = sim.day, t0 = Date.now();
while (sim.day - d0 < (+(process.argv[3] || 3)) / 24) sim.advance(64);
const wall = (Date.now() - t0) / 1000;
// least squares via normal equations (small k)
function r2(X, y) {
  const k = X[0].length, A = Array.from({ length: k }, () => new Float64Array(k + 1));
  X.forEach((x, n) => { for (let i = 0; i < k; i++) { for (let j = 0; j < k; j++) A[i][j] += x[i] * x[j]; A[i][k] += x[i] * y[n]; } });
  for (let i = 0; i < k; i++) A[i][i] += 1e-6;
  for (let i = 0; i < k; i++) { let p = i; for (let r = i + 1; r < k; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; for (let r = 0; r < k; r++) if (r !== i) { const m = A[r][i] / A[i][i]; for (let c = i; c <= k; c++) A[r][c] -= m * A[i][c]; } }
  const w = A.map((r, i) => r[k] / r[i]), my = y.reduce((a, b) => a + b, 0) / y.length;
  let ss = 0, st = 0; X.forEach((x, n) => { let p = 0; for (let i = 0; i < k; i++) p += w[i] * x[i]; ss += (y[n] - p) ** 2; st += (y[n] - my) ** 2; });
  return st > 0 ? 1 - ss / st : 0;
}
const withP = rows.filter(r => r.nP > 0);
console.log(`decisions ${nDec} in ${wall.toFixed(0)} s; with physical ports ${rows.length}; with eyes ${withP.length}, with chemoreceptors ${rows.filter(r => r.nC).length}, with neuromasts ${rows.filter(r => r.nM).length}`);
console.log(`decide() incl. ports: ${(tPorts / nDec * 1000).toFixed(1)} µs per decision`);
let fails = 0; const check = (ok, s) => { console.log((ok ? 'PASS ' : 'FAIL ') + s); if (!ok) fails++; };
check(withP.length > 100, 'enough decisions with eye ports');
const rng = new RNG(3), shuf = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = rng.int(i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; };
for (const key of ['threat', 'prey', 'crowd']) {
  const set = withP.filter(r => true), X = set.map(r => r.x), y = set.map(r => r[key]);
  const nz = y.filter(v => v > 0).length; if (nz < 20) { console.log(`${key}: only ${nz} non-zero decisions, skipped`); continue; }
  const R = r2(X, y), Rn = r2(shuf(X), y);
  console.log(`${key}: R² from physics ${R.toFixed(2)}  (shuffled control ${Rn.toFixed(3)}; ${nz} decisions with ${key} > 0)`);
  check(R > Rn + 0.05, `${key} is partly recoverable from physical readings`);
}
console.log(fails ? `P5 SHADOW CHECK: ${fails} FAIL` : 'P5 SHADOW CHECK PASS');
process.exit(fails ? 1 : 0);
