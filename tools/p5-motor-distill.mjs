// P5 C3: distillation of the legacy STEERING into the core motor outputs (thrust, yaw rate, pitch rate).
// 1. Record: a COPY of <record snapshot> runs H sim hours with every organ-genome brain rebuilt from its genome (so it
//    has organ ports and motor outputs). At each decision it records the physical inputs the physical pass sees
//    (organ ports + internal core inputs; prey/threat/crowd/mate are silent there) and the legacy velocity command of
//    that moment, expressed in motor terms (biota MOTOR_H, PITCH_RATE): thrust = |v| / Umax; yaw = heading error /
//    (turn capacity x horizon); pitch = pitch error / (pitch capacity x horizon); clipped to +-0.95 and mapped through
//    atanh (the output neurons are tanh: thrust = (a + 1) / 2).
// 2. Fit: per species and target, ridge least squares on the first 70 % of the record, test R² on the last 30 % vs a
//    shuffled-input control. The intercept (mean command) is always kept; the input weights only where test R² >= 0.05
//    and >= control + 0.05.
// 3. Write (only with an output path): into <apply snapshot> (default: the record snapshot), every organ genome of the
//    species gets conn genes into the motor ports: from the core 'bias' input (intercept) and, where the fit holds,
//    from each recorded port. Ordinary heritable, mutable genes (fresh innovation ids shared within a species).
//    Living brains are untouched; newborns develop motor outputs wired this way, and the gate g decides how much of
//    the executed steering they carry.
// usage: node tools/p5-motor-distill.mjs <record snapshot> [out.json] [hours=6] [apply snapshot]
import { readFileSync, writeFileSync } from 'node:fs';
const [SNAP, OUT, HOURS = '6', APPLY] = process.argv.slice(2);
const { importSnapshot, exportSnapshot } = await import('../js/persist.js');
const { express, portRef, connGene } = await import('../js/evo/genome.js');
const { buildBrain } = await import('../js/evo/brain.js');
const { addGates } = await import('../js/evo/organism.js');
const { CORE_OUT, CORE_MOT } = await import('../js/evo/develop.js');
const { MOTOR_H, PITCH_RATE } = await import('../js/biota.js');
const { P } = await import('../js/params.js');
const { RNG } = await import('../js/rng.js');
const CORE_X = [0, 5, 6, 7, 8, 9, 10, 11, 12], BIAS_IN = 13, MIN_R2 = 0.05, LAMBDA = 0.03, NM = CORE_MOT.length;
const MOT_REF = m => portRef(0, 32 + CORE_OUT.length + m);
const atanh = x => 0.5 * Math.log((1 + x) / (1 - x)), clip = x => Math.max(-0.95, Math.min(0.95, x));
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// ---- 1. record
const sim = importSnapshot(readFileSync(SNAP, 'utf8')).sim, B = sim.biota;
if (!P.organGenomes) { console.log('snapshot is not in organ mode'); process.exit(1); }
addGates(sim);
for (const f of B.fish) if (!f.dead && f.g?.dev && f.brain) f.brain = buildBrain(express(f.g.dev));
const rec = new Map(), due = new Set();
const dec = B.decide;
B.decide = function (f, day, hour, slot) { dec.call(this, f, day, hour, slot); if (f.brain?.inOwner && f.portIn && !f.sessile) due.add(f); };
B.recVL = (f, vx, vy, vz, Umax) => {
  if (!due.has(f)) return; due.delete(f);
  const b = f.brain, p = f.portIn; if (!(Umax > 0)) return;
  let r = rec.get(f.sp); if (!r) rec.set(f.sp, r = { keys: new Map(), rows: [], n: new Set() });
  const x = new Map();
  for (let i = 0; i < b.nIn; i++) if (b.inOwner[i]) x.set(b.inOwner[i] * 64 + b.inSlot[i], p[i]);
  for (const k of x.keys()) r.keys.set(k, (r.keys.get(k) || 0) + 1);
  r.n.add(f.id);
  const h = Math.hypot(vx, vz), thrust = Math.hypot(vx, vy, vz) / Umax;
  const yawC = h > 1e-5 ? wrap(Math.atan2(vz, vx) - f.yaw) / (f.agility * 1.2 * MOTOR_H) : 0;
  const pitC = (Math.max(-0.7, Math.min(0.7, Math.atan2(vy, h + 1e-9))) - f.pitch) / (PITCH_RATE * MOTOR_H);
  r.rows.push({ x, core: CORE_X.map(i => f.lastIn[i]), y: [atanh(clip(2 * Math.min(1, thrust) - 1)), atanh(clip(yawC)), atanh(clip(pitC))] });
};
const d0 = sim.day; while (sim.day - d0 < +HOURS / 24) sim.advance(64);

// ---- 2. fit
function solve(A, k) {
  for (let i = 0; i < k; i++) { let p = i; for (let r = i + 1; r < k; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; const d = A[i][i] || 1e-12; for (let r = 0; r < k; r++) if (r !== i) { const m = A[r][i] / d; for (let c = i; c <= k; c++) A[r][c] -= m * A[i][c]; } }
  return A.map((r, i) => r[k] / (r[i] || 1e-12));
}
function fit(X, y) {
  const k = X[0].length, A = Array.from({ length: k }, () => new Float64Array(k + 1));
  X.forEach((x, n) => { for (let i = 0; i < k; i++) { for (let j = 0; j < k; j++) A[i][j] += x[i] * x[j]; A[i][k] += x[i] * y[n]; } });
  for (let i = 1; i < k; i++) A[i][i] += LAMBDA * X.length;
  return solve(A, k);
}
const pred = (w, x) => { let s = 0; for (let i = 0; i < w.length; i++) s += w[i] * x[i]; return s; };
function r2(w, X, y) { const my = y.reduce((a, b) => a + b, 0) / y.length; let ss = 0, st = 0; X.forEach((x, n) => { ss += (y[n] - pred(w, x)) ** 2; st += (y[n] - my) ** 2; }); return st > 1e-12 ? 1 - ss / st : 0; }
const rng = new RNG(7), shuf = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = rng.int(i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const models = new Map();
console.log('species  animals  decisions  ports | test R² (shuffled control) per motor target');
for (const [sp, r] of [...rec].sort((a, b) => a[0] - b[0])) {
  if (r.rows.length < 200) continue;
  const keys = [...r.keys].filter(([, c]) => c >= 0.8 * r.rows.length).map(([k]) => k);
  const X = r.rows.map(row => [1, ...keys.map(k => row.x.get(k) || 0), ...row.core]);
  const cut = Math.floor(X.length * 0.7), fits = [];
  for (let t = 0; t < NM; t++) {
    const y = r.rows.map(row => row.y[t]), mean = y.reduce((a, b) => a + b, 0) / y.length;
    const w = fit(X.slice(0, cut), y.slice(0, cut)), R = r2(w, X.slice(cut), y.slice(cut));
    const wn = fit(shuf(X.slice(0, cut)), y.slice(0, cut)), Rn = r2(wn, X.slice(cut), y.slice(cut));
    fits.push({ t, w, r2: R, ctrl: Rn, mean, ok: R >= MIN_R2 && R >= Rn + 0.05 });
  }
  models.set(sp, { keys, fits });
  console.log(`${String(sp).padStart(7)} ${String(r.n.size).padStart(8)} ${String(r.rows.length).padStart(10)} ${String(keys.length).padStart(6)} | ` +
    fits.map(o => `${CORE_MOT[o.t]} ${o.r2.toFixed(2)} (${o.ctrl.toFixed(2)})${o.ok ? '' : ' mean ' + o.mean.toFixed(2)}`).join('  '));
}
if (!OUT) process.exit(0);

// ---- 3. write
const sim2 = importSnapshot(readFileSync(APPLY || SNAP, 'utf8')).sim, B2 = sim2.biota;
addGates(sim2);
const ids = new Map(), idOf = key => { if (!ids.has(key)) ids.set(key, sim2.innov.id()); return ids.get(key); };
let genomes = 0, genes = 0;
for (const f of [...B2.fish, ...B2.eggs]) {
  const m = models.get(f.sp); if (!m || !f.g?.dev || !f.g.dev.a.some(g => g.t === 'org')) continue;
  let touched = false;
  for (const h of [f.g.dev.a, f.g.dev.b]) {
    for (const o of m.fits) {
      const to = MOT_REF(o.t), add = (key, from, w) => { const id = idOf(key); if (Math.abs(w) > 1e-3 && !h.some(g => g.id === id)) { h.push(connGene(id, from, to, w)); genes++; touched = true; } };
      if (!o.ok) { add(`m${f.sp}:${o.t}:bias`, portRef(0, BIAS_IN), o.mean); continue; }
      add(`m${f.sp}:${o.t}:bias`, portRef(0, BIAS_IN), o.w[0]);
      m.keys.forEach((key, j) => add(`m${f.sp}:${o.t}:${key}`, portRef(Math.floor(key / 64), key % 64), o.w[1 + j]));
      CORE_X.forEach((ci, j) => add(`m${f.sp}:${o.t}:core${ci}`, portRef(0, ci), o.w[1 + m.keys.length + j]));
    }
    h.sort((a, b) => a.id - b.id);
  }
  if (touched) genomes++;
}
writeFileSync(OUT, exportSnapshot(sim2));
console.log(`wrote ${OUT}: motor synapses in ${genomes} genomes (${genes} gene insertions, ${ids.size} innovation ids)`);
