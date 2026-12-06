// Evolving brains: a recurrent network whose topology and weights are encoded by node and conn genes
// (NEAT; Stanley & Miikkulainen 2002), wired to whatever ports the body grew (develop.portsOf), with
// neuromodulated Hebbian plasticity so individuals can also learn within a lifetime (Soltoggio et al. 2008).
//
// Update rule (synchronous, one step per behaviour tick): every hidden and output neuron reads the previous
// tick's activations, so any recurrent topology is well defined without sorting.
//   u_j(t+Δ) = u_j(t) + (1 − e^(−Δ/τ_j)) · ( b_j + Σ_i w_ij(t) · a_i(t) − u_j(t) ),   a_j = f_j(u_j)
// a continuous-time recurrent network (CTRNN; Beer 1995, τ du/dt = −u + Σ w a + b) integrated exactly for inputs held
// over one behaviour tick Δ (1/15 s for mobile animals, 4/15 s for sessile ones). u is the membrane potential, so the
// leak acts before the nonlinearity as in Beer's model. τ_j is in seconds and heritable (node gene `tauS`, 5 ms-120 s:
// from membrane time constants, Koch 1999, to slow behavioural integrators); τ_j = 0 means u_j = net input (instant).
//   w_ij(t+1) = w_ij(t) + η_ij · (m(t) − m̄) · a_i(t) · a_j(t+1)  − λ (w_ij(t) − w⁰_ij),   |w_ij − w⁰_ij| ≤ 1.5
// where η_ij is the gene's plasticity, m(t) a modulatory signal supplied by the ecology (reward: food eaten,
// punishment: pain), m̄ its running mean (so learning follows the prediction error), and λ a slow decay back to w⁰.
import { portsOf } from './develop.js';
import { portRef, nodeRef } from './genome.js';

const PLAST_RANGE = 1.5;
const ACT = [Math.tanh, x => x <= 0 ? 0 : x >= 4 ? 1 : x / 4, Math.sin];   // tanh, clipped ramp, periodic

/** Build a runnable network from expressed genes. Returns a plain object (serialisable). */
export function buildBrain(genes) {
  const { inputs, outputs } = portsOf(genes);
  const nodes = genes.filter(g => g.t === 'node' && g.on);
  const slot = new Map();
  inputs.forEach((p, i) => slot.set(p.ref, i));
  const nIn = inputs.length, nHid = nodes.length, nOut = outputs.length;
  nodes.forEach((g, i) => slot.set(nodeRef(g.id), nIn + i));
  outputs.forEach((p, i) => slot.set(p.ref, nIn + nHid + i));
  const conns = genes.filter(g => g.t === 'conn' && g.on && slot.has(g.from) && slot.has(g.to) && slot.get(g.to) >= nIn);
  const N = nIn + nHid + nOut, C = conns.length;
  const brain = {
    nIn, nHid, nOut, N,
    inNames: inputs.map(p => p.name), outNames: outputs.map(p => p.name),
    inOwner: Int32Array.from(inputs, p => p.owner), inSlot: Int8Array.from(inputs, p => p.ref % 64),   // organ gene id, port slot
    src: new Int32Array(C), dst: new Int32Array(C), w: new Float32Array(C), w0: new Float32Array(C), eta: new Float32Array(C),
    bias: new Float32Array(N), act: new Uint8Array(N), a: new Float32Array(N), nx: new Float32Array(N), tauS: new Float32Array(N), slow: 0,
  };
  conns.forEach((c, k) => { brain.src[k] = slot.get(c.from); brain.dst[k] = slot.get(c.to); brain.w[k] = brain.w0[k] = c.w; brain.eta[k] = c.plast; });
  nodes.forEach((g, i) => { brain.bias[nIn + i] = g.bias; brain.act[nIn + i] = g.act % ACT.length; if (g.tauS > 0) { brain.tauS[nIn + i] = g.tauS; brain.slow = 1; } });
  return brain;
}

/** One tick. `input` is a Float32Array (or array) of length >= brain.nIn; `mod` the modulatory signal. Returns outputs view. */
export function think(b, input, mod = 0, alt = false, learn = true, dt = 1 / 15) {
  const { nIn, N, src, dst, w, w0, eta, bias, act } = b, tauS = b.slow ? b.tauS : null;
  // P5 stage 2: the physical-input pass keeps its own activation state (recurrent memory of its own past), so the
  // two controllers sharing one genome-built network do not overwrite each other. Not saved (rebuilt from zero).
  if (alt && !b.a2) { Object.defineProperty(b, 'a2', { value: new Float32Array(N), writable: true, enumerable: false, configurable: true }); Object.defineProperty(b, 'nx2', { value: new Float32Array(N), writable: true, enumerable: false, configurable: true }); }
  const a = alt ? b.a2 : b.a, nx = alt ? b.nx2 : b.nx;
  // membrane potentials of the CTRNN (main pass saved with the brain; NaN = not yet set, starts at the net input)
  let u = null;
  if (tauS) {
    if (alt) { if (!b.u2) Object.defineProperty(b, 'u2', { value: new Float32Array(N).fill(NaN), writable: true, enumerable: false, configurable: true }); u = b.u2; }
    else { if (!b.u) b.u = new Float32Array(N).fill(NaN); u = b.u; }
  }
  for (let i = 0; i < nIn; i++) a[i] = input[i] || 0;
  for (let j = nIn; j < N; j++) nx[j] = bias[j];
  for (let k = 0; k < src.length; k++) nx[dst[k]] += w[k] * a[src[k]];
  // P5 CNS bound: hidden neurons beyond the nerve tissue's capacity (b.hCap, organ genomes) stay silent
  const hEnd = b.hCap === undefined ? N : nIn + b.hCap, oS = N - b.nOut;
  for (let j = nIn; j < N; j++) {                    // ACT inlined (same formulas; a call through the table cannot be)
    if (j >= hEnd && j < oS) { a[j] = 0; continue; }
    let x = nx[j];
    if (u) {                                         // CTRNN: exact exponential relaxation of the membrane potential
      const t = tauS[j];
      if (t > 0 && u[j] === u[j]) { u[j] += (1 - Math.exp(-dt / t)) * (x - u[j]); x = u[j]; } else u[j] = x;
    }
    const k = act[j];
    a[j] = k === 0 ? Math.tanh(x) : k === 1 ? (x <= 0 ? 0 : x >= 4 ? 1 : x / 4) : Math.sin(x);
  }
  // three-factor learning on the reward PREDICTION ERROR (Schultz 1998): a steady state of reward or pain teaches
  // nothing, only surprises do. Plastic weights stay within ±PLAST_RANGE of the inherited weight, so learning
  // modulates instincts but cannot erase or invert them (a starving animal never unlearns hunger -> forage).
  if (!learn) return a.subarray(N - b.nOut);
  b.mavg = (b.mavg || 0) * 0.995 + 0.005 * mod;
  const m = mod - b.mavg;
  if (m > 1e-4 || m < -1e-4) for (let k = 0; k < src.length; k++) {
    if (eta[k] === 0) continue;
    let nw = w[k] + eta[k] * m * a[src[k]] * a[dst[k]] - 0.001 * (w[k] - w0[k]);
    const lo = w0[k] - PLAST_RANGE, hi = w0[k] + PLAST_RANGE;
    w[k] = nw > hi ? hi : nw < lo ? lo : nw;
  }
  return a.subarray(N - b.nOut);
}

/** Network size summary (for analytics: behavioural complexity over evolutionary time). */
export const brainSize = b => ({ neurons: b.nHid, synapses: b.src.length, inputs: b.nIn, outputs: b.nOut, plastic: Array.from(b.eta).filter(x => x !== 0).length });

export { portRef };
