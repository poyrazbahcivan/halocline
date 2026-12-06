// Body compiler (master plan P1): turns each developed organ into render parameters ONCE at birth, from its recipe
// and tissue composition only. The renderer (render-parts.packParts) draws these generically: no organ kinds, no
// templates. Colour and material follow tissue: mineral pale and hard, muscle fleshy, photoreceptor dark,
// symbiont-hosting tissue olive-brown, gland tissue in the animal's secondary (warning) hue, cilia pale and fuzzy.
// Functional ROLES are derived from geometry x tissue (the same rules biomech2 uses) and only decide which organs
// the trunk shader already draws (propulsive blades, the mouth lever, head eyes, covered gills) and how colonies
// are classified until colony genes exist (P1 S3).
import { T, NT } from './organ.js';

export const ROLE = { BLADE: 1, MOUTH: 2, EYE: 4, GILL: 8, TENTACLE: 16, FILTER: 32, PLATE: 64, SPINE: 128, ANCHOR: 256, LEG: 512, FLOAT: 1024, CHAMBER: 2048, FEELER: 4096 };
// tissue base colours (linear-ish sRGB, muted, natural)
const TC = {
  [T.MIN]: [0.84, 0.81, 0.74], [T.PHO]: [0.035, 0.03, 0.04], [T.SYM]: [0.40, 0.34, 0.17], [T.LIN]: [0.55, 0.42, 0.42],
  [T.NRV]: [0.78, 0.75, 0.68],
};
const hsl = (h, s, l) => { const f = n => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; };

/** Mixed colour of a tissue-fraction vector for an animal with pigment phenotype ph. */
function tissueColour(fr, ph) {
  const hue = ph.hue ?? 0.1, sat = 0.3 + 0.35 * (ph.sat ?? 0.5), lum = 0.28 + 0.27 * (ph.lum ?? 0.5);
  const epi = hsl(hue, sat, lum), mus = hsl((hue * 0.3 + 0.0) % 1, 0.35, 0.42), chr = hsl(hue, Math.min(0.8, sat + 0.2), lum * 0.9);
  const gla = hsl(ph.hue2 ?? (hue + 0.5) % 1, 0.5, 0.45), cil = hsl(hue, sat * 0.6, Math.min(0.75, lum + 0.18)), sen = hsl(hue, sat * 0.8, lum * 1.05);
  const col = [0, 0, 0];
  for (let t = 0; t < NT; t++) {
    const w = fr[t]; if (w < 1e-4) continue;
    // mineral is seen through pigmented cuticle/tissue (crustacean cuticle, mollusc periostracum): tinted by pigment
    const c = t === T.MIN ? [0.45 * 0.84 + 0.55 * epi[0], 0.45 * 0.81 + 0.55 * epi[1], 0.45 * 0.74 + 0.55 * epi[2]] : TC[t] || (t === T.MUS ? mus : t === T.CHR ? chr : t === T.GLA ? gla : t === T.CIL ? cil : (t === T.CHE || t === T.MEC) ? sen : epi);
    col[0] += w * c[0]; col[1] += w * c[1]; col[2] += w * c[2];
  }
  return col;
}

/** Roles from geometry x tissue (mirrors biomech2's functional readings). */
export function rolesOf(d) {
  const r = d.r, fb = d.fb, ft = d.ft, fm = d.fm, az = d.a[1], elev = d.a[2], fwd = d.a[3];
  let m = 0;
  const plate = r.flat > 0.8 && elev < 0.2 && fm[T.MIN] > 0.2, basal = az > 0.8 && elev < 0.2;
  if (!plate && !basal && fwd < 0.7 && r.flat > 0.6 && fb[T.MUS] > 0.04) m |= ROLE.BLADE;
  if (fwd >= 0.65 && ft[T.MIN] > 0.5 && fb[T.MUS] > 0.05) m |= ROLE.MOUTH;
  if (ft[T.PHO] > 0.3) m |= ROLE.EYE;
  if (fm[T.LIN] > 0.3 && !(r.hollow > 0.05)) m |= ROLE.GILL;
  if (fm[T.MIN] < 0.2 && ft[T.GLA] > 0.02 && d.gp[0] > 0.5 && r.len > 0.04) m |= ROLE.TENTACLE;
  if (fm[T.CIL] > 0.08) m |= ROLE.FILTER;
  if (plate) m |= ROLE.PLATE;
  if (r.rT / r.r0 < 0.2 && fb[T.MIN] > 0.4) m |= ROLE.SPINE;
  if (basal && fb[T.GLA] > 0.05) m |= ROLE.ANCHOR;
  if (d.depth === 1 && r.joints >= 1 && fm[T.MIN] > 0.15 && az >= 0.35 && fwd < 0.7 && r.flat < 0.5) m |= ROLE.LEG;
  if (r.hollow > 0.05 && !r.open && fm[T.LIN] > 0.05) m |= ROLE.FLOAT;
  if (r.hollow > 0.3 && r.open && fm[T.CIL] > 0.05) m |= ROLE.CHAMBER;
  if (ft[T.CHE] + ft[T.MEC] > 0.15 && r.len > 0.08 && r.r0 < 0.01) m |= ROLE.FEELER;
  return m;
}

/**
 * Render parameters of organ descriptor d (plain array, serialisable with the animal):
 *  0 len (BL)  1 r0 (BL)  2 rT (BL)  3 flat  4 curv  5 swell  6 joints  7 branch  8 bAng  9 hollow  10 open
 *  11 pos  12 azimuth  13 elevation  14 orientation  15-17 base rgb  18-20 tip rgb  21 roles  22 mineral  23 soft
 *  24 gland product (toxin)  25 mineral at tip
 */
export function compileOrgan(d, ph) {
  const r = d.r, col0 = tissueColour(d.fb, ph), col1 = tissueColour(d.ft, ph);
  return [r.len, r.r0, r.rT, r.flat, r.curv, r.swell, r.joints, r.branch, r.bAng, r.hollow, r.open ? 1 : 0,
    d.a[0], d.a[1], d.a[2], d.a[3], ...col0, ...col1, rolesOf(d), d.fm[T.MIN], 1 - Math.min(1, d.fm[T.MIN] * 2), d.gp[0], d.ft[T.MIN]];
}
export const O = { LEN: 0, R0: 1, RT: 2, FLAT: 3, CURV: 4, SWELL: 5, JOINTS: 6, BRANCH: 7, BANG: 8, HOLLOW: 9, OPEN: 10,
  POS: 11, AZ: 12, ELEV: 13, FWD: 14, C0: 15, C1: 18, ROLES: 21, MIN: 22, SOFT: 23, TOX: 24, MINT: 25 };

// morphospace vector for organ bodies (same length as develop.morphVector, 43): axis traits + per functional role
// log count, mean length and mean mineral fraction. Used by novelty.js (disparity) and species.js (distance).
const MORPH_ROLES = ['BLADE', 'MOUTH', 'EYE', 'GILL', 'TENTACLE', 'FILTER', 'PLATE', 'SPINE', 'ANCHOR', 'LEG', 'FLOAT', 'FEELER'];
export function morphVectorOrgans(body, org) {
  const v = new Float32Array(43), a = body.axis;
  v[0] = a.elong; v[1] = a.taper; v[2] = a.flat; v[3] = a.radial; v[4] = a.size; v[5] = a.gut; v[6] = Math.min(1, body.nSeg / 24);
  MORPH_ROLES.forEach((name, k) => {
    let n = 0, len = 0, min = 0;
    for (const d of org) if (rolesOf(d) & ROLE[name]) { n++; len += d.r.len; min += d.fm[T.MIN]; }
    v[7 + k * 3] = Math.log1p(n) / Math.log(97); v[8 + k * 3] = n ? Math.min(1, len / n / 0.6) : 0; v[9 + k * 3] = n ? min / n : 0;
  });
  return v;
}
