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
