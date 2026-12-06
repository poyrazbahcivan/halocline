// Organs from tissues (master plan A1-A2): an organ is a growth recipe (geometry) plus a tissue composition that
// varies from base to tip. Nothing here knows what a fin, eye or claw is: capabilities are computed from the
// descriptors below by biomech2 (js/evo/biomech.js), and organ types are discovered by clustering (js/novelty.js).
//
// Shadow mode (P2 stage A): organs are produced from the current named parts by js/evo/translate.js and nothing
// in the simulation reads them yet.
//
// Gene arrays (all values in [0, 1]):
//   g[12]  recipe: 0 length, 1 base radius, 2 tip/base radius ratio, 3 mid swell (bulb), 4 flatness, 5 curvature,
//          6 twist, 7 joints (0-8), 8 tip branches (0-3), 9 branch angle, 10 hollowness, 11 cavity open (>0.5)
//   a[4]   attachment: 0 position along parent, 1 azimuth (0 dorsal .. 0.5 lateral .. 1 ventral), 2 elevation,
//          3 orientation (0 backward .. 0.5 perpendicular .. 1 forward)
//   gp[5]  gland product, read only where GLA tissue is present: 0 toxin, 1 mucus/cement, 2 odour signature,
//          3 luciferin, 4 digestive enzyme (master plan A1)
//   tb[12], tt[12]  tissue fractions at base and tip (the gene form stores logits; see toLogits/softmax)
export const TISSUES = ['MUS', 'MIN', 'EPI', 'CHR', 'PHO', 'CHE', 'MEC', 'CIL', 'GLA', 'SYM', 'LIN', 'NRV'];
export const T = Object.fromEntries(TISSUES.map((t, i) => [t, i]));
export const NT = TISSUES.length, NG = 12, NA = 4;
// tissue density (g cm^-3): mineralised skeleton (aragonite/calcite composites) vs hydrated soft tissue
export const T_DENS = Float32Array.from(TISSUES, t => t === 'MIN' ? 2.6 : t === 'MUS' ? 1.06 : 1.04);
// maintenance relative to resting fish tissue (master plan A3; Mink et al. 1981, Niven & Laughlin 2008 for nerve)
export const T_MAINT = Float32Array.from([1.0, 0.1, 0.3, 0.6, 2.0, 2.0, 2.0, 0.8, 1.5, 0.3, 0.3, 10]);
// surface tissues act through their area, bulk tissues through their volume
export const T_SURFACE = Uint8Array.from(TISSUES, t => ['EPI', 'CHR', 'PHO', 'CHE', 'MEC', 'CIL', 'SYM', 'LIN'].includes(t) ? 1 : 0);

const RINGS = 8, BR_SCALE = 0.6, BR_DEPTH = 2;

/** Physical recipe (lengths in body lengths) from the gene arrays. */
export function decode(g) {
  const r0 = 0.002 + 0.12 * g[1];
  return {
    len: 0.02 + 1.2 * g[0], r0, rT: r0 * (0.02 + 1.98 * g[2]), swell: 2 * (g[3] - 0.25), flat: g[4],
    curv: (g[5] - 0.5) * Math.PI, twist: g[6], joints: Math.round(8 * g[7]), branch: Math.round(3 * g[8]),
    bAng: g[9] * Math.PI / 2, hollow: g[10], open: g[11] > 0.5,
  };
}
/** Inverse of decode for the translator (values clamped to the gene range). */
export function encode(r) {
  const c = v => v < 0 ? 0 : v > 1 ? 1 : v;
  return Float32Array.from([
    c((r.len - 0.02) / 1.2), c((r.r0 - 0.002) / 0.12), c((r.rT / r.r0 - 0.02) / 1.98), c((r.swell ?? 0) / 2 + 0.25),
    c(r.flat ?? 0), c((r.curv ?? 0) / Math.PI + 0.5), c(r.twist ?? 0), c((r.joints ?? 0) / 8), c((r.branch ?? 0) / 3),
    c((r.bAng ?? 0) / (Math.PI / 2)), c(r.hollow ?? 0), r.open ? 1 : 0]);
}
export const softmax = (l, out = new Float32Array(NT)) => {
  let m = -Infinity; for (let i = 0; i < NT; i++) m = Math.max(m, l[i]);
  let s = 0; for (let i = 0; i < NT; i++) s += (out[i] = Math.exp(l[i] - m));
  for (let i = 0; i < NT; i++) out[i] /= s; return out;
};
export const toLogits = f => Float32Array.from(f, v => Math.log(v + 1e-7));   // absent tissue ~1e-7: truly absent

/**
 * Descriptors of one organ (body-length units; computed once per development, so cost is irrelevant per frame).
 * tb, tt are tissue FRACTIONS. Branches recurse from the tip at 0.6x scale and inherit the tip tissue.
 */
export const GP = { TOX: 0, MUC: 1, ODO: 2, LUC: 3, ENZ: 4 };
export function describeOrgan(g, a, tb, tt, gp = new Float32Array(5)) {
  const r = decode(g);
  const d = { r, a, Ap: 0, As: 0, V: 0, Vw: 0, Vc: 0, St: new Float32Array(NT), Vt: new Float32Array(NT),
    tb, tt, gp, len: r.len, AR: 0, frontal: 0, mass: 0, maint: 0, rbar: 0 };
  const mix = new Float32Array(NT);
  const seg = (scale, count, tBase, tTip, depth) => {
    const L = r.len * scale, ds = L / RINGS;
    for (let i = 0; i < RINGS; i++) {
      const s = (i + 0.5) / RINGS;
      const rad = scale * (r.r0 + (r.rT - r.r0) * s) * Math.max(0.05, 1 + r.swell * Math.sin(Math.PI * s));
      const ea = rad * (1 + 2 * r.flat), eb = rad * (1 - 0.9 * r.flat);
      const ap = 2 * ea * ds, per = Math.PI * (3 * (ea + eb) - Math.sqrt((3 * ea + eb) * (ea + 3 * eb))), as = per * ds;
      const v = Math.PI * ea * eb * ds;
      const wall = r.hollow > 0 ? v * (1 - (1 - r.hollow) ** 2) : v, cav = v - wall;
      for (let t = 0; t < NT; t++) mix[t] = tBase[t] + (tTip[t] - tBase[t]) * s;
      d.Ap += count * ap; d.As += count * as * (r.hollow > 0 && r.open ? 2 : 1); d.V += count * v; d.Vw += count * wall; d.Vc += count * cav;
      for (let t = 0; t < NT; t++) { d.St[t] += count * as * mix[t]; d.Vt[t] += count * wall * mix[t]; }
    }
    if (depth < BR_DEPTH && r.branch > 0) seg(scale * BR_SCALE, count * r.branch, tTip, tTip, depth + 1);
  };
  seg(1, 1, tb, tt, 0);
  d.rbar = (r.r0 + r.rT) / 2   // mean radius of the main shaft
    * Math.max(0.05, 1 + 0.64 * r.swell);
  d.AR = r.len * r.len / Math.max(1e-9, d.Ap / (1 + (r.branch ? r.branch * 0.36 : 0)));
  const side = 1 - Math.abs(2 * a[3] - 1);                 // perpendicular organs face the flow, axial ones do not
  d.frontal = d.Ap * side * 0.5 + Math.PI * d.rbar * d.rbar;
  for (let t = 0; t < NT; t++) { d.mass += d.Vt[t] * T_DENS[t]; d.maint += (T_SURFACE[t] ? d.St[t] * 0.02 : d.Vt[t]) * T_MAINT[t]; }
  // mean fractions at base, tip and overall (convenient for the capability rules)
  d.fb = tb; d.ft = tt; d.fm = Float32Array.from(tb, (v, t) => (v + tt[t]) / 2);
  return d;
}

/** Fractions from a sparse object {MUS: 0.4, MIN: 0.2, ...}; the remainder is epidermis. */
export function tissues(o) {
  const f = new Float32Array(NT); let s = 0;
  for (const k in o) { const v = Math.max(0, o[k]); f[T[k]] = v; s += v; }
  if (s > 0.98) { for (let t = 0; t < NT; t++) f[t] *= 0.98 / s; s = 0.98; }
  f[T.EPI] += 1 - s; return f;
}

/** ~30-dim standardised-ish descriptor for organ-type clustering (master plan I). */
export function organVector(d) {
  const r = d.r, v = [Math.log(r.len / 0.05), Math.log(Math.max(0.05, d.AR)), r.flat, r.hollow, r.open ? 1 : 0, r.joints / 8, r.branch / 3,
    r.curv / Math.PI, Math.log(r.rT / r.r0) / 3, r.swell, d.a[1], d.a[2], d.a[3]];
  for (let t = 0; t < NT; t++) v.push(d.fb[t], d.ft[t]);
  return v;
}
