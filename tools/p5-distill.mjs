// P5 stage 2: distillation of the legacy semantic inputs into physical-input neurons (master plan C4 step 2).
// 1. Record: a COPY of the snapshot runs H sim hours with every brain rebuilt from its genome (so organ ports exist);
//    at each decision it records, per species, the physical organ ports + internal core inputs (x) and the four
//    scripted inputs prey, threat, crowd, mate (y).
// 2. Fit: per species and target, ridge least squares y ~ b0 + b.x on the first 70 % of the record (time split),
//    scored on the last 30 % (test R²) against a shuffled-x control.
// 3. Write (only with an output path): into the ORIGINAL snapshot (living brains untouched, so learning is kept),
//    every genome of the species gets, per target with test R² >= MIN_R2, one ramp neuron (act 1: clamp(net/4, 0, 1))
//    with synapses from the ports (weights 4b, bias 4b0) and copies of that haplotype's synapses leaving the scripted
//    input, now leaving the neuron. Ordinary node/conn genes with fresh innovation ids: heritable and mutable.
//    Every organ genome also gets the gate gene (start 0.1). Newborns develop the neurons; the gate then lets
//    selection decide how much behaviour the physical controller carries.
// usage: node tools/p5-distill.mjs <snapshot> [out.json] [hours=6]
import { readFileSync, writeFileSync } from 'node:fs';
const [SNAP, OUT, HOURS = '6'] = process.argv.slice(2);
const { importSnapshot, exportSnapshot } = await import('../js/persist.js');
const { express, portRef, nodeRef, nodeGene, connGene } = await import('../js/evo/genome.js');
const { buildBrain } = await import('../js/evo/brain.js');
const { addGates } = await import('../js/evo/organism.js');
const { P } = await import('../js/params.js');
const { RNG } = await import('../js/rng.js');
const TARGETS = [[1, 'prey'], [2, 'threat'], [3, 'crowd'], [4, 'mate']], CORE_X = [0, 5, 6, 7, 8, 9, 10, 11, 12], MIN_R2 = 0.05, LAMBDA = 0.03;

// ---- 1. record
const text = readFileSync(SNAP, 'utf8');
const sim = importSnapshot(text).sim, B = sim.biota;
if (!P.organGenomes) { console.log('snapshot is not in organ mode'); process.exit(1); }
addGates(sim);
for (const f of B.fish) if (!f.dead && f.g?.dev && f.brain) f.brain = buildBrain(express(f.g.dev));
const rec = new Map();                                   // sp -> { keys: Map(key -> count), rows: [] }
const dec = B.decide;
B.decide = function (f, day, hour, slot) {
  dec.call(this, f, day, hour, slot);
  const b = f.brain, p = f.portIn; if (!b || !p || !b.inOwner) return;
  let r = rec.get(f.sp); if (!r) rec.set(f.sp, r = { keys: new Map(), rows: [], n: new Set() });
  const x = new Map();
  for (let i = 0; i < b.nIn; i++) if (b.inOwner[i]) { const key = b.inOwner[i] * 64 + b.inSlot[i]; x.set(key, p[i]); }
  for (const k of x.keys()) r.keys.set(k, (r.keys.get(k) || 0) + 1);
  r.n.add(f.id);
  r.rows.push({ x, core: CORE_X.map(i => f.lastIn[i]), y: TARGETS.map(([i]) => f.lastIn[i]) });
};
const d0 = sim.day; while (sim.day - d0 < +HOURS / 24) sim.advance(64);

// ---- 2. fit
function solve(A, k) {                                    // Gauss-Jordan on augmented k x (k+1)
  for (let i = 0; i < k; i++) { let p = i; for (let r = i + 1; r < k; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; const d = A[i][i] || 1e-12; for (let r = 0; r < k; r++) if (r !== i) { const m = A[r][i] / d; for (let c = i; c <= k; c++) A[r][c] -= m * A[i][c]; } }
  return A.map((r, i) => r[k] / (r[i] || 1e-12));
}
function fit(X, y) {
  const k = X[0].length, A = Array.from({ length: k }, () => new Float64Array(k + 1));
  X.forEach((x, n) => { for (let i = 0; i < k; i++) { for (let j = 0; j < k; j++) A[i][j] += x[i] * x[j]; A[i][k] += x[i] * y[n]; } });
  for (let i = 1; i < k; i++) A[i][i] += LAMBDA * X.length;
  return solve(A, k);
}
const pred = (w, x) => { let s = 0; for (let i = 0; i < w.length; i++) s += w[i] * x[i]; return Math.max(0, Math.min(1, s)); };
function r2(w, X, y) { const my = y.reduce((a, b) => a + b, 0) / y.length; let ss = 0, st = 0; X.forEach((x, n) => { ss += (y[n] - pred(w, x)) ** 2; st += (y[n] - my) ** 2; }); return st > 1e-12 ? 1 - ss / st : 0; }
const rng = new RNG(5), shuf = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = rng.int(i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const models = new Map();                                 // sp -> { keys, fits: [{t, w, r2}] }
console.log('species  animals  decisions  ports | test R² (shuffled control) per target');
for (const [sp, r] of [...rec].sort((a, b) => a[0] - b[0])) {
  if (r.rows.length < 200) continue;
  const keys = [...r.keys].filter(([, c]) => c >= 0.8 * r.rows.length).map(([k]) => k);
  const X = r.rows.map(row => [1, ...keys.map(k => row.x.get(k) || 0), ...row.core]);
  const cut = Math.floor(X.length * 0.7), out = [];
  for (let t = 0; t < TARGETS.length; t++) {
    const y = r.rows.map(row => row.y[t]); if (y.slice(cut).filter(v => v > 0.05).length < 30 || y.slice(0, cut).filter(v => v > 0.05).length < 30) { out.push(null); continue; }
    const w = fit(X.slice(0, cut), y.slice(0, cut)), R = r2(w, X.slice(cut), y.slice(cut));
    const wn = fit(shuf(X.slice(0, cut)), y.slice(0, cut)), Rn = r2(wn, X.slice(cut), y.slice(cut));
    out.push({ t, w, r2: R, ctrl: Rn });
  }
  models.set(sp, { keys, fits: out });
  console.log(`${String(sp).padStart(7)} ${String(r.n.size).padStart(8)} ${String(r.rows.length).padStart(10)} ${String(keys.length).padStart(6)} | ` +
    out.map((o, t) => `${TARGETS[t][1]} ${o ? `${o.r2.toFixed(2)} (${o.ctrl.toFixed(2)})` : '–'}`).join('  '));
}
if (!OUT) process.exit(0);

// ---- 3. write into the original snapshot
const sim2 = importSnapshot(text).sim, B2 = sim2.biota;
const gates = addGates(sim2);
const ids = new Map(), idOf = key => { if (!ids.has(key)) ids.set(key, sim2.innov.id()); return ids.get(key); };
let genomes = 0, neurons = 0;
for (const f of [...B2.fish, ...B2.eggs]) {
  const m = models.get(f.sp); if (!m || !f.g?.dev) continue;
  let touched = false;
  for (const h of [f.g.dev.a, f.g.dev.b]) {
    for (const o of m.fits) {
      if (!o || o.r2 < MIN_R2 || o.r2 < o.ctrl + 0.05) continue;
      const nid = idOf(`n${f.sp}:${o.t}`), tIn = portRef(0, TARGETS[o.t][0]);
      if (h.some(g => g.id === nid)) continue;
      h.push(nodeGene(nid, 4 * o.w[0], 1));
      m.keys.forEach((key, j) => { const wj = 4 * o.w[1 + j]; if (Math.abs(wj) > 1e-3) h.push(connGene(idOf(`c${f.sp}:${o.t}:${key}`), portRef(Math.floor(key / 64), key % 64), nodeRef(nid), wj)); });
      CORE_X.forEach((ci, j) => { const wj = 4 * o.w[1 + m.keys.length + j]; if (Math.abs(wj) > 1e-3) h.push(connGene(idOf(`c${f.sp}:${o.t}:core${ci}`), portRef(0, ci), nodeRef(nid), wj)); });
      for (const c of h.filter(g => g.t === 'conn' && g.on && g.from === tIn)) h.push(connGene(idOf(`o${f.sp}:${o.t}:${c.to}`), nodeRef(nid), c.to, c.w, c.plast));
      neurons++; touched = true;
    }
    h.sort((a, b) => a.id - b.id);
  }
  if (touched) genomes++;
}
writeFileSync(OUT, exportSnapshot(sim2));
console.log(`wrote ${OUT}: gate gene added to ${gates} genomes; distillation neurons in ${genomes} genomes (${neurons} haplotype insertions, ${ids.size} innovation ids)`);
