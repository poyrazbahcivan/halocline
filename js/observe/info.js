// P7 information observer (master plan D): does a display carry information about the sender's situation, and does
// seeing one change what the receiver does? Display only: it reads animals, never changes them, never draws from sim.rng.
//   sender:   I(display level ; context) for contexts threat near, mate ready, recently fed, kin near
//   receiver: I(display level of the target in view ; change in the receiver's own display + motor command)
// Mutual information from 4x2 (or 4x4) contingency tables, in bits, with a shuffled baseline (same marginals, random
// pairing from a private LCG). Communication is "established" when both exceed the shuffled 95th percentile.
const NB = 4, CTX = ['threat', 'mate', 'fed', 'kin'];
const bin = v => Math.min(NB - 1, Math.max(0, Math.floor(v * NB)));
function state(sim) {
  if (!sim.info) Object.defineProperty(sim, 'info', { value: { snd: CTX.map(() => []), rcv: [], n: 0, act: new WeakMap() }, writable: true, enumerable: false, configurable: true });
  return sim.info;
}
const push = (a, v, max = 4000) => { a.push(v); if (a.length > max) a.splice(0, a.length - max); };
export function observeSignal(sim, f, biota, day, sl) {
  const S = state(sim); S.n++;
  const d = bin(f.disp);
  const ctx = [f.threat && !f.threat.dead ? 1 : 0, biota.ready(f, day) ? 1 : 0, f.ate > 0 ? 1 : 0, f.sch && f.sch[0] > 0 ? 1 : 0];
  for (let i = 0; i < CTX.length; i++) push(S.snd[i], d * 2 + ctx[i]);
  if (sl && sl.vD > 0) { const act = f.mot ? Math.abs(f.mot[0]) + Math.abs(f.mot[1]) : 0, prev = S.act.get(f) ?? act; push(S.rcv, bin(sl.vC) * NB + bin(Math.min(1, Math.abs(act - prev)))); S.act.set(f, act); }
}
function mi(codes, nx, ny) {
  const n = codes.length; if (n < 50) return null;
  const j = new Float64Array(nx * ny), px = new Float64Array(nx), py = new Float64Array(ny);
  for (const c of codes) { j[c]++; px[Math.floor(c / ny)]++; py[c % ny]++; }
  let I = 0; for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) { const p = j[x * ny + y] / n; if (p > 0) I += p * Math.log2(p / (px[x] / n * py[y] / n)); }
  return I;
}
function shuffled(codes, nx, ny, reps = 20) {
  const xs = codes.map(c => Math.floor(c / ny)), ys = codes.map(c => c % ny); let s = 12345; const out = [];
  for (let r = 0; r < reps; r++) {
    for (let i = ys.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) >>> 0; const k = s % (i + 1); const t = ys[i]; ys[i] = ys[k]; ys[k] = t; }
    out.push(mi(xs.map((x, i) => x * ny + ys[i]), nx, ny));
  }
  out.sort((a, b) => a - b); return out[Math.floor(0.95 * (out.length - 1))];
}
/** Summary for the rail and the dashboard. */
export function infoSummary(sim) {
  const S = sim.info; if (!S) return null;
  const snd = CTX.map((k, i) => ({ k, I: mi(S.snd[i], NB, 2), I0: shuffled(S.snd[i], NB, 2), n: S.snd[i].length }));
  const rcv = { I: mi(S.rcv, NB, NB), I0: shuffled(S.rcv, NB, NB), n: S.rcv.length };
  const best = snd.filter(o => o.I != null).sort((a, b) => (b.I - b.I0) - (a.I - a.I0))[0];
  return { snd, rcv, established: !!(best && best.I > best.I0 && rcv.I != null && rcv.I > rcv.I0), obs: S.n };
}
