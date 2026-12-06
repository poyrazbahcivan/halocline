// Physical signal channels (master plan P3). Stage 1: the spectral light field.
//
// Four bands replace the scalar PAR for senses (B1): UV 380, blue 460, green 530, red 610 nm. Per water cell and band:
// mean downwelling irradiance over the cell (µmol photons m⁻² s⁻¹ within the band's share) and the diffuse attenuation
// Kd (m⁻¹). Same geometry as env.computeLight (lamp footprint, rock shadows that refill with diffuse light, canopy).
//   Kd_band = Kw(λ) + kChl·Chl·sChl(λ) + kCDOM·DOC·sCDOM(λ) + kDet·(DET+BAC)·sDet(λ)
// Kw from pure-water absorption (Pope & Fry 1997) as Kd ≈ a/μd + bbw (μd 0.85, water backscatter, Morel 1974).
// Shape factors: phytoplankton specific absorption a*ph(λ) relative to its PAR mean (Bricaud et al. 1995 typical
// shape), CDOM exp(-0.017 (λ-440)) and non-algal particles exp(-0.011 (λ-440)) (Babin et al. 2003), each normalised
// so the mean over the three PAR bands is 1: the existing PAR coefficients keep their meaning, and the PAR sum of the
// bands stays close to env.light (tools/p3-light-check.mjs). Lamp spectrum: Planck radiator at P.lampCCT in photon
// units, PAR bands normalised to the scalar lamp PAR [A: reef LEDs are spikier]. Beam attenuation for detection range
// is c ≈ 1.6 Kd [A: coastal c/Kd 1.3-2]. SHADOW: nothing in the simulation reads it yet (phase P4 senses will).
import { NX, NY, N, DX, LX } from './terrain.js';
import { P } from './params.js';

export const BANDS = [380, 460, 530, 610], NB = 4, PARB = [1, 2, 3];
const AW = [0.01137, 0.00979, 0.0507, 0.2644], BBW = [0.0038, 0.0016, 0.0008, 0.0004];
export const KW = AW.map((a, i) => a / 0.85 + BBW[i]);
const norm = v => { const m = (v[1] + v[2] + v[3]) / 3; return v.map(x => x / m); };
const S_CHL = norm([0.78, 1.25, 0.45, 0.32]), S_CDOM = norm(BANDS.map(l => Math.exp(-0.017 * (l - 440)))), S_DET = norm(BANDS.map(l => Math.exp(-0.011 * (l - 440))));
export const C_OVER_KD = 1.6;
const smooth01 = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

/** Relative photon flux per band of a Planck radiator at T kelvin, PAR bands summing to 1. */
export function lampSpectrum(T) {
  const h = 6.626e-34, c = 2.998e8, k = 1.381e-23;
  const q = BANDS.map(l => { const L = l * 1e-9; return 1 / (L ** 4 * (Math.exp(h * c / (L * k * T)) - 1)); });   // photon radiance ∝ λ⁻⁴/(e^x-1)
  const s = q[1] + q[2] + q[3]; return q.map(x => x / s);
}

/** Fill env.spec (E per band, NB*N) and env.kdB (Kd per band, NB*N). Transient: not saved, recomputed each step. */
export function spectralLight(env) {
  if (!env.spec) {
    Object.defineProperty(env, 'spec', { value: new Float32Array(NB * N), enumerable: false, writable: true });
    Object.defineProperty(env, 'kdB', { value: new Float32Array(NB * N), enumerable: false, writable: true });
  }
  const F = env.f, E = env.spec, K = env.kdB, sp = env._lampSp && env._lampT === P.lampCCT ? env._lampSp : lampSpectrum(P.lampCCT);
  if (!env._lampSp || env._lampT !== P.lampCCT) { Object.defineProperty(env, '_lampSp', { value: sp, enumerable: false, writable: true, configurable: true }); Object.defineProperty(env, '_lampT', { value: P.lampCCT, enumerable: false, writable: true, configurable: true }); }
  const I0 = env.surfacePAR, I = new Float64Array(NB);
  for (let i = 0; i < NX; i++) {
    const x = (i + 0.5) * DX;
    const prof = smooth01((x - 0.05) / 0.4) * smooth01((LX - 0.05 - x) / 0.4) * 0.85 + 0.15;
    for (let b = 0; b < NB; b++) I[b] = I0 * prof * sp[b];
    let shade = 1;
    for (let j = NY - 1; j >= 0; j--) {
      const c = i + j * NX;
      if (env.solid[c]) { for (let b = 0; b < NB; b++) E[b * N + c] = 0; if (env.solid[c] === 2) shade = 0.18; continue; }
      const chl = F.PHY[c] * 12 * P.chlC, cd = P.kCDOM * F.DOC[c], de = P.kDet * (F.DET[c] + F.BAC[c]), ch = P.kChl * chl, can = P.kCanopy * env.canopy[c];
      for (let b = 0; b < NB; b++) {
        const kd = KW[b] + ch * S_CHL[b] + cd * S_CDOM[b] + de * S_DET[b];
        K[b * N + c] = kd;
        const tau = kd * DX + can, Ii = I[b] * shade;
        E[b * N + c] = tau > 1e-5 ? Ii * (1 - Math.exp(-tau)) / tau : Ii;
        I[b] *= Math.exp(-tau);
      }
      if (shade < 1) shade = Math.min(1, shade + 0.06);
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Stage 2: odour fields (master plan B2). A 1-D chemical axis s in [0, 1] (molecule identity) discretised into 8
// advected, diffusing, decaying fields on the env grid; bin k sits at s = k/7. Bins 0-3 are labile (half-life 10 min:
// alarm cues, kairomones, decay amines), bins 4-7 stable (3 h: pheromones, metabolite trails). A release at s splits
// linearly between the two nearest bins, so nearby signatures overlap (mimicry and crosstalk are physical).
// Units: signal-equivalents of carbon (mmol C); signal molecules are part of the DOC already released, so they carry
// no extra N or P and are not in the ledger [A]. Sources now: every animal leaks metabolites in proportion to its
// respiration at its lineage signature (MHC-linked odour, Milinski 2006), in the stable band; corpses release a
// labile decay cue (putrescine/cadaverine-like, s = 0.05). Later phases add alarm substance, gland products, prey cues.
// SHADOW: transient (not saved, not in the digest), nothing reads it yet (P4 chemoreceptors will).
export const NOD = 8, OD_HALF = [600, 600, 600, 600, 10800, 10800, 10800, 10800], OD_LEAK = 1e-3, S_DECAY = 0.05;
function odourArrays(env) {
  if (!env.odour) {
    Object.defineProperty(env, 'odour', { value: new Float32Array(NOD * N), enumerable: false, writable: true });
    Object.defineProperty(env, 'odDep', { value: new Float32Array(NOD * N), enumerable: false, writable: true });
  }
}
/** Lineage signature of an animal on the chemical axis (stable band 4/7..1), from its MHC genotype. */
export function signatureOf(ph) { const m1 = ((ph.mhcA || 0) + (ph.mhcB || 0)) / 126, m2 = ((ph.mhcC || 0) + (ph.mhcD || 0)) / 126; return 4 / 7 + 3 / 7 * Math.min(1, m1 * 0.85 + m2 * 0.15); }
/** Release amt (mmol C signal-equivalents) at signature s into cell c (deposited at the next odour step). */
export function emitOdour(env, c, s, amt) {
  if (!(amt > 0)) return;
  odourArrays(env);
  const x = Math.min(NOD - 1, Math.max(0, s * (NOD - 1))), k = Math.min(NOD - 2, x | 0), t = x - k;
  env.odDep[k * N + c] += amt * (1 - t); env.odDep[(k + 1) * N + c] += amt * t;
}
/** Deposit, advect (semi-Lagrangian, mass-conserving), diffuse (implicit, same eddy diffusivity) and decay. */
export function odourStep(env, dtReal, dtBio) {
  odourArrays(env);
  const O = env.odour, D = env.odDep, s = dtReal / DX, { u, v, water, wi, wj } = env, t = env.tmp;
  const a = P.kTurb * dtBio / (DX * DX);
  if (!env.rowSegs) env.buildSegments();
  for (let b = 0; b < NOD; b++) {
    const f = O.subarray(b * N, (b + 1) * N), d = D.subarray(b * N, (b + 1) * N);
    for (let c = 0; c < N; c++) f[c] += d[c];
    d.fill(0);
    let before = 0; for (const c of water) before += f[c];
    if (before <= 0) continue;
    env.fillSolids(f); t.set(f);
    for (let q = 0; q < water.length; q++) { const c = water[q]; f[c] = env.sampleIdx(t, wi[q] - u[c] * s, wj[q] - v[c] * s); }
    env.conserve(f, before, false);
    if (a > 0) { env.solveSegs(f, env.rowSegs, 1, a); env.solveSegs(f, env.colSegs, NX, a); }
    const k = Math.exp(-Math.LN2 * dtBio / OD_HALF[b]);
    for (const c of water) f[c] *= k;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Stage 3: mechanical channels (master plan B3). Evaluated at the receptor by the senses (P4); pure functions here.
// Hydrodynamic near field: a body of radius a moving at U is a dipole; the flow amplitude at distance d falls as
// u = U a³ / d³ (Kalmijn 1988; Coombs 1999), so the lateral-line range is ~1-2 body lengths for threshold
// ~1e-5..1e-4 m/s (Coombs & Montgomery 1999: canal neuromasts detect ~1e-5 m/s at the best frequency).
export function dipoleFlow(U, a, d) { const r = Math.max(d, a); return U * a * a * a / (r * r * r); }
// Sound (tank is acoustically small: wavelength at 500 Hz ~3 m, so the far field is a near-uniform reverberant level).
// Two bands, low (< 300 Hz: swimming, pumps, flow) and high (> 300 Hz: feeding crunches, stridulation, later signals).
// Levels in dB re 1 µPa. Ambient: aquarium pumps and flow 105-120 dB (Akamatsu et al. 2002, aquarium noise spectra);
// animals: swimming radiates mechanical power with acoustic efficiency ~1e-6 (low-frequency dipole) and a 1 W
// omnidirectional source is 171 dB re 1 µPa at 1 m, so SL = 10 log10(P) + 111 [A]; summed incoherently with ambient.
export function soundLevels(sim) {
  const pump = P.pumpOn ? P.pumpVel : 0;
  let low = 1e10 * (1 + 30 * pump), high = 1e9 * (1 + 10 * pump);          // µPa² equivalents: ~100 dB floor + pump
  for (const f of sim.biota.fish) {
    if (f.dead) continue;
    const U = Math.hypot(f.vx || 0, f.vy || 0, f.vz || 0), m = f.M || 0;       // swim power ~ ½ ρ Cd A U³ with A ~ m^(2/3)
    const pw = 0.5 * 1025 * 0.3 * Math.pow(m * 1e-3, 2 / 3) * U * U * U;
    if (pw > 0) low += Math.pow(10, (10 * Math.log10(pw) + 111) / 10);
  }
  return { low: 10 * Math.log10(low), high: 10 * Math.log10(high) };
}
