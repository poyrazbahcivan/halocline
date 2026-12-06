// Behaviour observer (master plan C6, P5): behaviour labels for the DISPLAY ONLY, learned from what animals do and
// sense, not from the controller's drive names. Each decision of a mobile organ-genome animal gives a feature vector
//   0 speed (body lengths s^-1, log), 1 turning (rad s^-1 / turn capacity), 2 climb (vertical velocity share),
//   3 height above the bed (fraction of the water column), 4 neighbours in contact range (/8),
//   5 nearest visible object: closeness (1 - d/R), 6 its looming (tanh), 7 recent feeding (eaten in the last decision),
//   8 time of day (light), 9 touch.
// Online k-means (MacQueen 1967) with K clusters and a decaying learning rate keeps centroids that follow the
// population's behavioural repertoire as it evolves. Each cluster is NAMED from its centroid by the features that set it
// apart (z-score against the population mean), e.g. "fast · turning · near object". Nothing here feeds back into the
// simulation: the observer reads, it never steers (sim.behav is plain data so it saves with the tank).
export const K = 7, NF = 10;
const NAMES = [['fast', 'slow'], ['turning', 'straight'], ['climbing', 'sinking'], ['high', 'on the bed'], ['grouped', 'alone'],
  ['near object', 'nothing near'], ['object closing', 'object receding'], ['feeding', ''], ['day', 'night'], ['touching', '']];

function state(sim) {
  let S = sim.behav;
  if (!S) S = sim.behav = { c: Array.from({ length: K }, () => new Array(NF).fill(NaN)), n: new Array(K).fill(0), mean: new Array(NF).fill(0), m2: new Array(NF).fill(1), N: 0, names: new Array(K).fill('') };
  return S;
}

/** Feature vector of animal f at its decision (slot = its perception slot). */
export function features(f, slot, light, hRel) {
  const L = Math.max(0.005, f.L), U = Math.hypot(f.vx, f.vy, f.vz);
  const R = slot.R || 1, x = new Array(NF);
  x[0] = Math.log10(0.05 + U / L); x[1] = Math.min(2, Math.abs(f.turn || 0) / Math.max(0.5, (f.agility || 3) * 1.2));
  x[2] = U > 1e-4 ? f.vy / U : 0; x[3] = hRel;
  x[4] = Math.min(1, (f.sch?.[0] || 0) / 8); x[5] = slot.vD > 0 ? Math.max(0, 1 - slot.vD / R) : 0; x[6] = slot.vD > 0 ? Math.tanh(slot.vLoom || 0) : 0;
  x[7] = f.ate > 0 ? 1 : 0; x[8] = Math.min(1, light / 200); x[9] = slot.touch ? 1 : 0;
  return x;
}

/** Feed one observation; returns the cluster index. */
export function observe(sim, x) {
  const S = state(sim);
  S.N++; const a = 1 / Math.min(S.N, 20000);
  for (let i = 0; i < NF; i++) { const d = x[i] - S.mean[i]; S.mean[i] += a * d; S.m2[i] += a * (d * (x[i] - S.mean[i]) - S.m2[i]); }
  let bi = -1, bd = Infinity;
  for (let k = 0; k < K; k++) {
    const c = S.c[k]; if (c[0] !== c[0]) { bi = k; bd = -1; break; }      // an empty cluster takes the first new point
    let d = 0; for (let i = 0; i < NF; i++) { const z = (x[i] - c[i]) / Math.sqrt(S.m2[i] + 1e-6); d += z * z; }
    if (d < bd) { bd = d; bi = k; }
  }
  const c = S.c[bi]; S.n[bi]++;
  if (bd < 0) for (let i = 0; i < NF; i++) c[i] = x[i];
  else { const lr = 1 / Math.min(S.n[bi], 5000); for (let i = 0; i < NF; i++) c[i] += lr * (x[i] - c[i]); }
  return bi;
}

/** Descriptive names of all clusters (recomputed on demand; cheap). */
export function nameClusters(sim) {
  const S = state(sim);
  for (let k = 0; k < K; k++) {
    const c = S.c[k]; if (c[0] !== c[0]) { S.names[k] = ''; continue; }
    const z = c.map((v, i) => (v - S.mean[i]) / Math.sqrt(S.m2[i] + 1e-6));
    const parts = z.map((v, i) => [Math.abs(v), v > 0 ? NAMES[i][0] : NAMES[i][1]]).filter(([a, n]) => a > 0.6 && n).sort((p, q) => q[0] - p[0]).slice(0, 3).map(p => p[1]);
    S.names[k] = parts.length ? parts.join(' · ') : 'typical';
  }
  return S.names;
}
