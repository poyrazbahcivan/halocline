// M9: the 2.5D world. The tank is S coupled 2D water sections along z (front lagoon -> back reef); each is a full
// Environment with its own terrain cross-section. Neighbouring sections exchange every scalar and momentum by lateral
// eddy diffusion; pairwise, equal-volume relaxation, so every pool is conserved exactly. The back section carries the
// equipment (sump, pumps, heater).
import { P } from './params.js';
import { Environment, FIELDS, N, LZ } from './env.js';

export const secCount = () => Math.max(1, Math.min(4, Math.round(P.sections || 1)));

export function buildSections(sim, S) {
  const envs = [], eq = S - 1;
  for (let s = 0; s < S; s++) {
    const e = new Environment(sim.ter.sectionTer(s, S), { S, s, equip: s === eq });
    e.jetScale = Math.max(0.2, 1 - 0.3 * (eq - s));       // the jet spreads forward: back 1, crest 0.7, lagoon 0.4
    e.init(sim.rng);
    envs.push(e);
  }
  const vol = envs.reduce((a, e) => a + e.volume, 0);
  for (const e of envs) e.tankVolume = vol;
  return envs;
}

// relax neighbour pairs toward their mean: per pair m = (1 - e^(-2 dt / tau)) / 2, tau = dz^2 / (2 Kh)
function pairFrac(dt) {
  const dz = LZ / secCount(), tau = dz * dz / (2 * Math.max(1e-9, P.secKh || 3e-4));
  return 0.5 * (1 - Math.exp(-2 * dt / tau));
}

export function exchangeScalars(envs, dtBio) {
  if (envs.length < 2) return;
  const m = pairFrac(dtBio);
  for (let s = 0; s + 1 < envs.length; s++) {
    const A = envs[s], B = envs[s + 1], sa = A.solid, sb = B.solid;
    for (const k of FIELDS) {
      const a = A.f[k], b = B.f[k];
      for (let c = 0; c < N; c++) {
        if (sa[c] || sb[c]) continue;
        const d = (b[c] - a[c]) * m; a[c] += d; b[c] -= d;
      }
    }
  }
}

export function exchangeMomentum(envs, dtReal) {
  if (envs.length < 2) return;
  const m = pairFrac(dtReal);
  for (let s = 0; s + 1 < envs.length; s++) {
    const A = envs[s], B = envs[s + 1], sa = A.solid, sb = B.solid;
    for (const [a, b] of [[A.u, B.u], [A.v, B.v]]) {
      for (let c = 0; c < N; c++) {
        if (sa[c] || sb[c]) continue;
        const d = (b[c] - a[c]) * m; a[c] += d; b[c] -= d;
      }
    }
  }
}

const MIN = new Set(['minO2', 'absMinO2']), MAX = new Set(['maxSpeed']);
const OWN = new Set(['sumpNH4', 'sumpAOB', 'refZ', 'heater', 'chiller', 'lamp', 'surfPAR']);

// the equipment section's diag becomes the tank-wide view (volume-weighted means); each section keeps its own in secDiag
export function aggregateDiag(envs) {
  if (envs.length < 2) return;
  for (const e of envs) e.secDiag = Object.assign(e.secDiag || {}, e.diag);
  const eq = envs.find(e => e.equip), d = eq.diag, V = envs.reduce((a, e) => a + e.volume, 0);
  for (const k in eq.secDiag) {
    const v0 = eq.secDiag[k];
    if (typeof v0 !== 'number' || OWN.has(k)) continue;
    if (MIN.has(k)) d[k] = Math.min(...envs.map(e => e.secDiag[k]));
    else if (MAX.has(k)) d[k] = Math.max(...envs.map(e => e.secDiag[k]));
    else { let s = 0; for (const e of envs) s += (e.secDiag[k] ?? v0) * e.volume; d[k] = s / V; }
  }
  return d;
}

// total of a field over all sections (+ the sump once), in µmol: for ledgers and tests
export function poolOf(envs, k) {
  let t = 0;
  for (const e of envs) { const a = e.f[k]; for (const c of e.water) t += a[c] * e.VC; if (e.equip) t += a[N] * P.filterVol; }
  return t;
}

export { FIELDS };
