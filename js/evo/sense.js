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
import { BANDS, NB, C_OVER_KD, NOD } from '../env-signal.js';
import { N, DX, VC } from '../terrain.js';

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

// ---------------------------------------------------------------------------------------------------------------
// Stage 2: chemoreception (master plan B2). SHADOW: computed by tools/p4-chemo-check.mjs, not read by the brain yet.
// A receptor organ is any organ with chemoreceptor tissue (CHE) on its surface. Each organ carries one receptor type
// tuned on the chemical axis s: centre = gp[2] (the same signature field a gland uses for its product, so senders and
// receivers evolve on one axis and mimicry/crosstalk are physical), width CHE_SIGMA [A: one bin spacing; vertebrate
// olfactory receptors are broadly tuned, Malnic et al. 1999; a width gene arrives with the P5 port rebuild].
// Response chain per organ:
//   1. tuned concentration c = sum over odour bins of C_b x exp(-((s_b - mu)/sigma)²/2), bilinear at the organ's
//      position (head-to-tail placement x, mirrored organs offset left/right);
//   2. counting noise: the Berg & Purcell (1977) limit for a receptor array of linear size a integrating for T:
//      relative error 1/sqrt(pi D a c T) (D = 1e-9 m² s⁻¹ small molecule); a = sqrt(CHE surface / pi), so a bigger
//      receptor surface hears fainter odours. Plume intermittency adds a multiplicative factor shared by the animal's receptors (Weissburg 2000) [A: sd 0.3];
//   3. receptor saturation c / (c + K_D), K_D = 1e-9 M (fish olfactory thresholds for amino acids 1e-9..1e-7 M,
//      Hara 1994): this is the "level" input.
//   Paired organs (side -1/+1 from one mirrored gene) also give a left-right difference (tropotaxis).
// Odour amounts are mmol C signal-equivalents per cell; a signal molecule carries ~5 C [A] -> mol/L via VC.
export const CHE_SIGMA = 1 / 7, D_MOL = 1e-9, K_D = 1e-9, T_INT = 1, PLUME_SD = 0.3, C_PER_MOL = 5;
const NA_ = 6.022e23;
/** Receptor organs of an organ body (descriptors from biomech2.organDescriptors), body length L (m), width ratio W. */
export function nosesOf(org, L, W = 0.2) {
  const out = [];
  for (const d of org) {
    const S = d.St[T.CHE] * L * L; if (!(S > 1e-8)) continue;          // CHE surface (m²); < 0.01 mm² is no organ
    out.push({ S, a: Math.sqrt(S / Math.PI), mu: d.gp[2] ?? 0.5, x: d.x ?? 0.5, side: d.side || 0,
      fwd: (0.5 - (d.x ?? 0.5)) * L + d.r.len * L * (d.a[3] - 0.5), lat: (d.side || 0) * (0.5 * W + 0.5 * d.r.len) * L });
  }
  return out;
}
/** Tuned odour concentration (mol/L) at world point (x, y) for tuning centre mu. */
export function tunedConc(env, x, y, mu, sigma = CHE_SIGMA) {
  if (!env.odour) return 0;
  const fx = x / DX - 0.5, fy = y / DX - 0.5;
  let c = 0;
  for (let b = 0; b < NOD; b++) {
    const w = Math.exp(-0.5 * ((b / (NOD - 1) - mu) / sigma) ** 2); if (w < 1e-3) continue;
    c += w * env.sampleIdx(env.odour.subarray(b * N, (b + 1) * N), fx, fy);
  }
  return Math.max(0, c) * 1e-3 / C_PER_MOL / (VC * 1000);       // mmol C per cell -> mol molecules per litre
}
/** Berg-Purcell relative noise of a receptor of linear size a (m) at concentration c (mol/L). */
export function bergPurcell(a, c) { const n = c * 1000 * NA_; return n > 0 ? 1 / Math.sqrt(Math.PI * D_MOL * a * n * T_INT) : Infinity; }
/** One noisy, saturating receptor reading at concentration c. plume: the animal's shared plume factor for this reading
 * (1 + PLUME_SD x z, drawn once per animal: receptors centimetres apart sit in the same odour filament, so plume
 * intermittency is common to them, Weissburg 2000); counting noise is independent per receptor. gauss: rng.gauss. */
export function receptor(a, c, gauss, plume = 1) {
  const rel = Math.min(10, bergPurcell(a, c));
  const cn = Math.max(0, c * plume * (1 + rel * (gauss ? gauss() : 0)));
  return cn / (cn + K_D);
}
/**
 * Chemosensory inputs of animal f (position x, y; yaw in the x-z plane) from its noses. Returns one entry per receptor
 * gene: { mu, level, diff } (diff only for mirrored pairs: right minus left reading). The grid is x-y and uniform in z,
 * so a left-right pair resolves the x gradient through its x separation (-sin(yaw) x lat).
 */
export function chemoInputs(noses, env, f, gauss) {
  const cy = Math.cos(f.yaw || 0), sy = Math.sin(f.yaw || 0), by = new Map(), plume = gauss ? Math.max(0, 1 + PLUME_SD * gauss()) : 1;
  for (const n of noses) {
    const px = f.x + cy * n.fwd - sy * n.lat, c = tunedConc(env, px, f.y, n.mu), r = receptor(n.a, c, gauss, plume);
    const key = n.mu.toFixed(4) + '|' + n.x.toFixed(4), e = by.get(key) || { mu: n.mu, level: 0, L: null, R: null, k: 0 };
    e.level += r; e.k++; if (n.side < 0) e.L = r; else if (n.side > 0) e.R = r;
    by.set(key, e);
  }
  return [...by.values()].map(e => ({ mu: e.mu, level: e.level / e.k, diff: e.L != null && e.R != null ? e.R - e.L : 0 }));
}
