// Organ-type observatory (master plan P2-D, emergence test E1 in the live tank). Every organ of every living animal
// is a point in organ space (js/evo/organ.organVector: shape, cavity, joints, branching, placement, tissue
// composition at base and tip; f.orgV, set in organism.grow). Types are found by online DP-means clustering
// (Kulis & Jordan 2012): an organ farther than LAMBDA from every known type founds a new one. The types present at
// the organ switch-over (organism.migrateTank) are frozen as founder types; everything after is an invention.
// A novel type is ESTABLISHED once carried by >= 5 % of animals for >= 30 sim days. State lives on the sim
// (sim.orgTypes, plain data) so it is saved with the tank; updates are throttled to one per MIN_MS of wall time.
import { TISSUES } from './evo/organ.js';
export const LAMBDA = 1.1, NV = 13 + 2 * TISSUES.length;
const MIN_MS = 10000, MAX_TYPES = 400, EST_FRAC = 0.05, EST_DAYS = 30;
const d2 = (a, ao, b) => { let s = 0; for (let i = 0; i < NV; i++) { const d = a[ao + i] - b[i]; s += d * d; } return s; };

export function labelOf(v) {
  const tis = TISSUES.map((t, i) => [t, (v[13 + 2 * i] + v[14 + 2 * i]) / 2]).filter(x => x[1] > 0.06).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const shape = [v[2] > 0.6 ? 'flat' : 'round', v[3] > 0.05 ? (v[4] ? 'open cavity' : 'closed cavity') : '', v[5] > 0 ? 'jointed' : '', v[6] > 0 ? 'branched' : ''].filter(Boolean).join(' ');
  return `${shape}, ${tis.join('+') || 'EPI'}`;
}
function assign(T, a, o) { let bi = -1, bd = LAMBDA * LAMBDA; for (let k = 0; k < T.types.length; k++) { const d = d2(a, o, T.types[k].v); if (d < bd) { bd = d; bi = k; } } return bi; }
function addType(T, a, o, founder, day) {
  if (T.types.length >= MAX_TYPES) return -1;
  T.types.push({ id: T.next++, v: Array.from(a.subarray(o, o + NV)), founder, first: day, carriers: 0, peak: 0, since: null, est: null, label: labelOf(a.subarray(o, o + NV)) });
  return T.types.length - 1;
}

/** Freeze the organ types of the current population as founder types (called once at switch-over). */
export function seedOrganTypes(sim) {
  const T = sim.orgTypes = { types: [], next: 1, day0: sim.day, at: 0, n: 0, nOrg: 0 };
  for (const f of sim.biota.fish) { if (f.dead || !f.orgV) continue; for (let o = 0; o + NV <= f.orgV.length; o += NV) if (assign(T, f.orgV, o) < 0) addType(T, f.orgV, o, true, sim.day); }
  return T;
}

/** Census of the living (throttled). Returns sim.orgTypes or null when the tank has no organ bodies. */
export function updateOrganTypes(sim, force = false, now = Date.now()) {
  if (!sim.biota.fish.some(f => f.orgV)) return null;
  const T = sim.orgTypes || seedOrganTypes(sim);
  if (!force && now - (T.wall || 0) < MIN_MS) return T;
  T.wall = now;
  const held = new Map(); let n = 0, nOrg = 0;
  for (const f of sim.biota.fish) {
    if (f.dead || !f.orgV) continue; n++;
    const mine = new Set();
    for (let o = 0; o + NV <= f.orgV.length; o += NV) {
      nOrg++;
      let k = assign(T, f.orgV, o);
      if (k < 0) k = addType(T, f.orgV, o, false, sim.day);
      if (k >= 0) mine.add(k);
    }
    for (const k of mine) held.set(k, (held.get(k) || 0) + 1);
  }
  T.n = n; T.nOrg = nOrg;
  for (let k = 0; k < T.types.length; k++) {
    const t = T.types[k], c = held.get(k) || 0; t.carriers = c; t.peak = Math.max(t.peak, c);
    if (t.founder) continue;
    if (c >= EST_FRAC * n) { if (t.since === null) t.since = sim.day; if (t.est === null && sim.day - t.since >= EST_DAYS) t.est = sim.day; }
    else t.since = null;
  }
  return T;
}
