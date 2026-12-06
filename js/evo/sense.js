// Senses from organs (master plan B, phase P4). SHADOW: computed by tools/p4-vision-check.mjs, not yet read by the
// simulation. Stage 1: vision.
//
// Eye physics (Land & Nilsson 2012): an organ with photoreceptor tissue at its tip is an eye. Aperture D = 2 rT
// (the tip diameter), cup depth = hollow fraction x length. A flat patch (no cup) senses light but not direction; a
// cup resolves direction with angular blur ~ aperture/depth (pinhole); a deep cup approaches an image-forming eye.
// Light gathering scales with aperture area and with the photoreceptor share of the tip (more receptors, more catch).
// Detection range (Aksnes & Giske 1993; Aksnes & Utne 1997): r^2 exp(c r) = |C0| A E' Eb / (Ke + Eb), with c the beam
// attenuation in the band (c = C_OVER_KD x Kd), A the target's projected area, E' the eye's capacity, Eb the local
// irradiance in the band and Ke the half-saturation irradiance of the eye [Ke ~ 25 µmol m⁻² s⁻¹, matching the light
// response the tank already uses]. Solved per band with a few Newton steps; the eye uses the band where it sees best.
// Body reflectance per band comes from the pigment genes (hue/sat/lum); inherent contrast against the water-leaving
// background C0 = rho / R_BG - 1 (R_BG 0.03, a typical water-leaving reflectance [A]).
import { T } from './organ.js';
import { BANDS, NB, C_OVER_KD } from '../env-signal.js';
import { N } from '../terrain.js';

export const KE = 25, R_BG = 0.03;
// achromatic receiver: one rhodopsin-like opsin, lambda max 500 nm (Govardovskii A1 template approximated by a
// Gaussian of sd 55 nm over the four bands) [RO: colour opponency comes with multiple opsins, a later stage]
export const OPSIN = BANDS.map(l => Math.exp(-0.5 * ((l - 500) / 55) ** 2));

/** Eye clusters of an organ body: organ descriptors d (biomech2.organDescriptors), body length L (m). */
export function eyesOf(org, L) {
  const eyes = [];
  for (const d of org) {
    const pho = d.ft[T.PHO]; if (pho < 0.02) continue;
    const r = d.r, D = 2 * r.rT * L, depth = Math.max(0, r.hollow) * r.len * L;
    const blur = depth > 1e-5 ? Math.min(Math.PI, D / depth) : Math.PI;     // pinhole blur (rad); flat patch: no direction
    eyes.push({ D, depth, pho: Math.min(1, pho / 0.3), blur, az: d.a[1], elev: d.a[2], fwd: d.a[3], paired: !!d.side });
  }
  return eyes;
}
/** Eye capacity E' (relative): aperture area x receptor share x (1 - blur/pi) for resolving a target. */
export function capacity(e) { return (e.D * e.D / 1e-6) * e.pho * Math.max(0.02, 1 - e.blur / Math.PI); }

const hsl = (h, s, l) => { const f = n => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; };
/** Body reflectance in the 4 bands from pigment phenotype (UV taken as 0.6 x blue [A]). */
export function reflectance(ph) {
  const [rr, gg, bb] = hsl(ph.hue ?? 0.1, 0.3 + 0.35 * (ph.sat ?? 0.5), 0.28 + 0.27 * (ph.lum ?? 0.5));
  return [0.6 * bb, bb, gg, rr];
}
/** Solve r^2 exp(c r) = rhs for r >= 0 (Newton on ln form). */
export function solveRange(rhs, c) {
  if (!(rhs > 0)) return 0;
  let r = Math.sqrt(rhs);                                   // clear-water guess
  for (let k = 0; k < 12; k++) { const g = 2 * Math.log(r) + c * r - Math.log(rhs), dg = 2 / r + c; const rn = r - g / dg; r = rn > 1e-6 ? rn : r * 0.5; if (Math.abs(g) < 1e-6) break; }
  return r;
}
/**
 * Detection range (m) of a target of projected area A (m²) and reflectance rho[4], for an animal with eyes, in cell c.
 * K: calibration constant (fitted once against the current tank radius in tools/p4-vision-check.mjs).
 */
export function visualRange(eyes, env, c, A, rho, K) {
  if (!eyes.length || !env.spec) return 0;
  let cap = 0; for (const e of eyes) cap = Math.max(cap, capacity(e));
  const nEye = Math.min(2, eyes.length);                    // a pair of eyes adds binocular summation (~sqrt 2)
  cap *= Math.sqrt(nEye);
  let best = 0;
  for (let b = 0; b < NB; b++) {
    const Eb = env.spec[b * N + c] * OPSIN[b] * 4, kd = env.kdB[b * N + c], cb = C_OVER_KD * kd;
    const C0 = Math.abs(rho[b] / R_BG - 1);
    const r = solveRange(K * C0 * A * cap * Eb / (KE + Eb), cb);
    if (r > best) best = r;
  }
  return best;
}
