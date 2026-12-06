// P5 C1 check: the brain is a true CTRNN (Beer 1995) integrated exactly, with heritable time constants in seconds.
// 1. step response of a slow neuron = analytic u(t) = x (1 - e^(-t/tau)) at every tick (exact integrator)
// 2. tau = 0 neurons and non-slow brains: a = f(net) bit-identical to the plain update
// 3. a 2-neuron tanh CTRNN with self-excitation and antisymmetric coupling (Hopf: eigenvalues (w-1 ± i c)/tau) is a
//    sustained oscillator (a central pattern generator) whose period scales linearly with tau
// 4. the physical (alt) pass keeps its own membrane state
// 5. [snapshot] migration of the old tick-unit genes and brains; short run without NaN
// usage: node tools/p5-ctrnn-check.mjs [organ-mode snapshot]
const { think } = await import('../js/evo/brain.js');
const { TAU0, TAU_MIN, TAU_MAX } = await import('../js/evo/genome.js');
let fails = 0; const check = (ok, s) => { console.log((ok ? 'PASS ' : 'FAIL ') + s); if (!ok) fails++; };
const DT = 1 / 15;
function brain(nIn, nHid, nOut, conns, act, tauS) {
  const N = nIn + nHid + nOut, C = conns.length;
  const b = { nIn, nHid, nOut, N, src: Int32Array.from(conns, c => c[0]), dst: Int32Array.from(conns, c => c[1]), w: Float32Array.from(conns, c => c[2]),
    w0: Float32Array.from(conns, c => c[2]), eta: new Float32Array(C), bias: new Float32Array(N), act: Uint8Array.from(act), a: new Float32Array(N), nx: new Float32Array(N),
    tauS: Float32Array.from(tauS), slow: tauS.some(t => t > 0) ? 1 : 0 };
  return b;
}
// 1. step response: input -> hidden (ramp act: f(x) = x/4 on [0,4]) -> output
{
  const tau = 0.8, b = brain(1, 1, 1, [[0, 1, 1], [1, 2, 1]], [0, 1, 1], [0, tau, 0]);
  think(b, [0], 0, false, false, DT);                     // rest
  let err = 0;
  for (let k = 1; k <= 60; k++) { think(b, [2], 0, false, false, DT); err = Math.max(err, Math.abs(b.u[1] - 2 * (1 - Math.exp(-k * DT / tau)))); }
  check(err < 2e-6, `step response matches 2(1-e^(-t/tau)) over 4 s (max error ${err.toExponential(1)})`);
  const b2 = brain(1, 1, 1, [[0, 1, 1], [1, 2, 1]], [0, 1, 1], [0, tau, 0]); think(b2, [0], 0, false, false, 4 * DT);
  for (let k = 1; k <= 15; k++) think(b2, [2], 0, false, false, 4 * DT);
  check(Math.abs(b2.u[1] - 2 * (1 - Math.exp(-60 * DT / tau))) < 2e-6, 'same physical time with a 4x longer tick (sessile) gives the same state');
}
// 2. instant neurons
{
  const conns = [[0, 2, 0.7], [1, 2, -1.3], [2, 3, 2.1], [3, 2, 0.4], [3, 4, 1.1]];
  const fast = brain(2, 2, 1, conns, [0, 0, 0, 2, 0], [0, 0, 0, 0, 0]), mixed = brain(2, 2, 1, conns, [0, 0, 0, 2, 0], [0, 0, 0, 0, 0]);
  mixed.slow = 1;                                        // forces the CTRNN path with every tau = 0
  let same = true;
  for (let k = 0; k < 200; k++) { const x = [Math.sin(k * 0.3), Math.cos(k * 0.17)]; const o1 = think(fast, x, 0, false, false, DT), o2 = think(mixed, x, 0, false, false, DT); if (o1[0] !== o2[0]) same = false; }
  check(same, 'tau = 0 neurons are bit-identical to the plain update');
}
// 3. CPG
function period(tau) {
  const b = brain(1, 2, 1, [[0, 1, 1], [1, 1, 1.5], [2, 2, 1.5], [2, 1, 1], [1, 2, -1], [1, 3, 1]], [0, 0, 0, 0], [0, tau, tau, 0]);
  const tr = [];
  for (let k = 0; k < 3000; k++) { think(b, [k < 3 ? 0.5 : 0], 0, false, false, DT); tr.push(b.a[1]); }
  const up = []; for (let k = 1500; k < tr.length; k++) if (tr[k - 1] < 0 && tr[k] >= 0) up.push(k - 1 + (-tr[k - 1]) / (tr[k] - tr[k - 1]));
  const amp = Math.max(...tr.slice(1500)) - Math.min(...tr.slice(1500));
  return { T: up.length > 2 ? (up[up.length - 1] - up[0]) / (up.length - 1) * DT : NaN, amp, n: up.length };
}
{
  const p1 = period(0.25), p2 = period(0.5), p4 = period(1.0), p8 = period(2.0);
  console.log(`  oscillator periods: tau 0.25 s ${p1.T.toFixed(2)} s · 0.5 s ${p2.T.toFixed(2)} s · 1 s ${p4.T.toFixed(2)} s · 2 s ${p8.T.toFixed(2)} s`);
  const r = [p2.T / p1.T, p4.T / p2.T, p8.T / p4.T];
  console.log(`  doubling ratios ${r.map(x => x.toFixed(3)).join(' -> ')} (continuous system: 2; the 15 Hz behaviour clock samples fast rhythms coarsely)`);
  check([p1, p2, p4, p8].every(p => p.amp > 0.5), 'self-excited pair sustains a limit cycle (no input after the first ticks)');
  check(r[0] < r[1] && r[1] < r[2] && Math.abs(r[2] - 2) < 0.05, 'period scales with tau and converges to linear scaling as dt/tau -> 0');
  const b = brain(1, 2, 1, [[0, 1, 1], [1, 1, 1.5], [2, 2, 1.5], [2, 1, 1], [1, 2, -1], [1, 3, 1]], [0, 0, 0, 0], [0, 0, 0, 0]);
  const tr = []; for (let k = 0; k < 3000; k++) { think(b, [k < 3 ? 0.5 : 0], 0, false, false, DT); tr.push(b.a[1]); }
  console.log(`  same wiring with instant neurons: late range ${(Math.max(...tr.slice(1500)) - Math.min(...tr.slice(1500))).toFixed(3)} (discrete map, no smooth rhythm control)`);
}
// 4. alt pass independence
{
  const b = brain(1, 1, 1, [[0, 1, 1], [1, 2, 1]], [0, 1, 1], [0, 1.0, 0]);
  think(b, [0], 0, false, false, DT); for (let k = 0; k < 10; k++) think(b, [2], 0, false, false, DT);
  const u = b.u[1]; for (let k = 0; k < 10; k++) think(b, [4], 0, true, false, DT);
  check(b.u[1] === u && b.u2[1] !== u, 'physical pass keeps its own membrane state');
  check(Object.keys(b).includes('u') && !Object.keys(b).includes('u2'), 'main state is saved with the brain, the alt state is not');
}
check(TAU0 === 0.02 && TAU_MIN === 0.005 && TAU_MAX === 120, `bounds: new neurons ${TAU0} s, range ${TAU_MIN}-${TAU_MAX} s`);
// 5. snapshot migration
if (process.argv[2]) {
  const { readFileSync } = await import('node:fs');
  const { importSnapshot } = await import('../js/persist.js');
  const { addGates } = await import('../js/evo/organism.js');
  const sim = importSnapshot(readFileSync(process.argv[2], 'utf8')).sim, B = sim.biota;
  addGates(sim);
  const all = [...B.fish, ...B.eggs];
  const oldGenes = all.reduce((n, f) => n + (f.g?.dev ? [...f.g.dev.a, ...f.g.dev.b].filter(g => g.t === 'node' && g.tau !== undefined).length : 0), 0);
  const nodes = all.reduce((n, f) => n + (f.g?.dev ? [...f.g.dev.a, ...f.g.dev.b].filter(g => g.t === 'node').length : 0), 0);
  const withS = all.reduce((n, f) => n + (f.g?.dev ? [...f.g.dev.a, ...f.g.dev.b].filter(g => g.t === 'node' && g.tauS >= TAU_MIN).length : 0), 0);
  const oldBrains = B.fish.filter(f => f.brain && f.brain.tau).length, slow = B.fish.filter(f => f.brain && f.brain.slow).length;
  check(oldGenes === 0, `no tick-unit node genes left (${nodes} node genes, ${withS} with tauS in seconds)`);
  check(oldBrains === 0, `living brains converted (${slow} CTRNN brains)`);
  const d0 = sim.day; while (sim.day - d0 < 2 / 24) sim.advance(64);
  const bad = B.fish.filter(f => !f.dead && f.dr && Array.from(f.dr).some(x => !Number.isFinite(x))).length;
  check(bad === 0, `2 h run: ${B.fish.filter(f => !f.dead).length} animals, no non-finite drives`);
}
console.log(fails ? `CTRNN CHECK: ${fails} FAIL` : 'CTRNN CHECK PASS');
process.exit(fails ? 1 : 0);
