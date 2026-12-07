// Macrophyte genetics (seagrasses and macroalgae). Every shoot carries a small quantitative genome; its form AND its
// physiology come from the same genes, so every visible difference has a cost or a benefit:
//   len    blade/frond length        more canopy light, more drag and breakage, more self-shading of neighbours
//   wid    blade width / segment size more light per blade, more drag
//   nb     blades (fronds) per shoot  more leaf area, more maintenance
//   tough  structural carbohydrate + phenolics: grazers avoid tough tissue (Hay 1984), costs growth
//   pig    accessory pigments 0 chlorophyll-b green, 0.5 fucoxanthin brown, 1 phycoerythrin red: red/brown harvest
//          dim green-blue light better (lower I_k) but saturate at a lower maximum rate (sun-shade trade-off)
//   lum    pigment density (dark = more absorption in dim light, more costly in bright light)
//   branch branching order: more surface per biomass (faster nutrient uptake), more drag
//   curl   undulate / twisted blades: less drag (reconfiguration; Koehl 1984), slightly less light per area
//   calc   CaCO3 in the thallus (Halimeda): strongest grazing deterrent, slower growth, draws alkalinity
// Shoots spread clonally (rhizomes, runners, fragments: a mutated copy of the parent) and sometimes sexually
// (seed or spore from two nearby parents of the same form). Forms are fixed lineages (the growth form itself is
// the body plan of a plant; open-ended plant body plans are future work).
import { P } from './params.js';

export const PLANT_TRAITS = ['len', 'wid', 'nb', 'tough', 'pig', 'lum', 'branch', 'curl', 'calc'];

export const PLANT_FORMS = [
  { key: 'seagrass', name: 'Thalassiella', what: 'strap-leaved seagrass', rooted: true, dens: 15, lenScale: 1.0,
    g: { len: 0.45, wid: 0.35, nb: 0.6, tough: 0.45, pig: 0.0, lum: 0.5, branch: 0.0, curl: 0.15, calc: 0 } },
  { key: 'dictyota', name: 'Dictyotella', what: 'forked brown ribbon alga', rooted: false, dens: 34, lenScale: 0.6,
    g: { len: 0.4, wid: 0.45, nb: 0.4, tough: 0.25, pig: 0.5, lum: 0.45, branch: 0.7, curl: 0.45, calc: 0 } },
  { key: 'caulerpa', name: 'Caulerpella', what: 'feathery green runner alga', rooted: true, dens: 20, lenScale: 0.35,
    g: { len: 0.45, wid: 0.3, nb: 0.6, tough: 0.15, pig: 0.05, lum: 0.55, branch: 0.8, curl: 0.1, calc: 0 } },
  { key: 'halimeda', name: 'Halimedella', what: 'calcified segmented green alga', rooted: true, dens: 40, lenScale: 0.45,
    g: { len: 0.45, wid: 0.5, nb: 0.5, tough: 0.7, pig: 0.1, lum: 0.4, branch: 0.55, curl: 0.0, calc: 0.85 } },
  { key: 'gracilaria', name: 'Gracilariella', what: 'branched red alga', rooted: false, dens: 28, lenScale: 0.55,
    g: { len: 0.45, wid: 0.2, nb: 0.5, tough: 0.35, pig: 0.95, lum: 0.5, branch: 0.75, curl: 0.3, calc: 0 } },
];

const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;

/** Founder genome for a form, with standing variation (wild populations are not clones). */
export function founderPlantG(type, rng, sd = 0.07) {
  const g = {}, f = PLANT_FORMS[type].g;
  for (const k of PLANT_TRAITS) g[k] = k === 'calc' && f.calc === 0 ? 0 : clamp01(f[k] + rng.gauss() * sd);
  return g;
}
/** Clonal offspring: somatic mutation. */
export function clonePlantG(g, rng) {
  const c = {}; for (const k of PLANT_TRAITS) c[k] = k === 'calc' && g.calc === 0 ? 0 : clamp01(g[k] + rng.gauss() * P.plantMut * 0.5);
  return c;
}
/** Sexual offspring: mid-parent value + segregation variance + mutation (infinitesimal model). */
export function crossPlantG(a, b, rng) {
  const c = {}; for (const k of PLANT_TRAITS) c[k] = k === 'calc' && a.calc === 0 && b.calc === 0 ? 0 : clamp01((a[k] + b[k]) / 2 + rng.gauss() * (Math.abs(a[k] - b[k]) * 0.35 + P.plantMut));
  return c;
}

/** Genes -> form + physiology multipliers. */
export function plantPhen(type, g) {
  const F = PLANT_FORMS[type];
  const maxLen = (0.08 + 0.8 * g.len) * F.lenScale;
  const width = type === 3 ? 0.008 + 0.022 * g.wid : type === 2 || type === 4 ? 0.0015 + 0.004 * g.wid : 0.002 + 0.04 * Math.pow(g.wid, 1.3);
  const maxBlades = 2 + Math.round(7 * g.nb);
  // light: accessory pigments shift the P-I curve (shade adaptation); pigment density adds absorption
  const ikMult = (1.25 - 0.6 * g.pig) * (1.15 - 0.3 * g.lum);
  const muMult = (1.08 - 0.3 * g.pig) * (1 - 0.35 * g.tough) * (1 - 0.45 * g.calc) * (1 - 0.08 * g.curl) * (0.95 + 0.1 * (1 - g.lum));
  // drag-driven breakage: long, wide, branched blades break more; flexible-undulate and tough ones less
  const drag = (maxLen / 0.4) * Math.sqrt(width / 0.008) * (1 + 0.5 * g.branch) * (1 - 0.35 * g.curl);
  const lossMult = 0.55 + 0.6 * drag * (1 - 0.5 * g.tough);
  const ksMult = 1 - 0.4 * g.branch;                                   // more surface per volume
  const palat = (1 - 0.65 * g.tough) * (1 - 0.8 * g.calc);              // grazer preference
  return { maxLen, width, maxBlades, ikMult, muMult, lossMult, ksMult, palat, rooted: F.rooted, dens: F.dens };
}

/** Pigment colour (linear RGB) of living tissue from the pigment genes; used by the renderer. */
export function plantColour(type, g) {
  const green = [0.13, 0.36, 0.1], brown = [0.38, 0.27, 0.09], red = [0.42, 0.1, 0.13];
  const t = g.pig;
  let c = t < 0.5 ? green.map((v, i) => v + (brown[i] - v) * t * 2) : brown.map((v, i) => v + (red[i] - v) * (t - 0.5) * 2);
  const L = 1.25 - 0.5 * g.lum;                                         // dense pigment = darker tissue
  c = c.map(v => v * L);
  if (g.calc > 0.05) c = c.map((v, i) => v + ([0.72, 0.78, 0.66][i] - v) * 0.45 * g.calc);   // chalky calcified thallus
  return c;
}

/** Genetic distance between two shoots: summed absolute trait difference (0..9). */
export function plantDist(a, b) { let d = 0; for (const k of PLANT_TRAITS) d += Math.abs(a[k] - b[k]); return d; }

/** Plant varieties: shoots of one form grouped by genome (DP-means style: a shoot farther than plantIso from every
 *  centroid founds a new group (radius = half the compatibility distance); two refinement passes). A variety needs >= 3 shoots. Returns
 *  [{type, n, g (centroid)}], sorted by form then size. Observation only. */
export function plantVarieties(plants, iso = (P.plantIso ?? 1.2) * 0.5) {   // radius around a centroid: half the compatibility distance
  const out = [];
  for (let t = 0; t < PLANT_FORMS.length; t++) {
    const ps = plants.filter(p => p.type === t && p.g).sort((a, b) => a.id - b.id);
    if (!ps.length) continue;
    let C = [{ ...ps[0].g }];
    for (let pass = 0; pass < 3; pass++) {
      const sum = C.map(() => ({ n: 0, g: Object.fromEntries(PLANT_TRAITS.map(k => [k, 0])) }));
      for (const p of ps) {
        let bi = -1, bd = iso;
        for (let i = 0; i < C.length; i++) { const d = plantDist(p.g, C[i]); if (d < bd) { bd = d; bi = i; } }
        if (bi < 0) { C.push({ ...p.g }); sum.push({ n: 0, g: Object.fromEntries(PLANT_TRAITS.map(k => [k, 0])) }); bi = C.length - 1; }
        sum[bi].n++; for (const k of PLANT_TRAITS) sum[bi].g[k] += p.g[k];
      }
      const keep = sum.map((s, i) => [s, i]).filter(([s]) => s.n > 0);
      C = keep.map(([s]) => Object.fromEntries(PLANT_TRAITS.map(k => [k, s.g[k] / s.n])));
      if (pass === 2) for (const [s] of keep) if (s.n >= 3) out.push({ type: t, n: s.n, g: Object.fromEntries(PLANT_TRAITS.map(k => [k, +(s.g[k] / s.n).toFixed(3)])) });
    }
  }
  return out.sort((a, b) => a.type - b.type || b.n - a.n);
}

// ---------------------------------------------------------------- plant species (2026-12-07)
// A plant species is a variety (genetic cluster, plantVarieties) that has drifted at least P.plantIso x 0.75 from every
// living species of its form, so its gametes no longer fuse with theirs (plantIso). Named from the trait in which it
// differs most from its parent. Registry: { list: [{ id, type, name, g, parent, born, extinct, n, peak, last }], next }.
const ADJ = { len: ['longifolia', 'brevifolia'], wid: ['latifolia', 'angustifolia'], nb: ['multifida', 'pauciflora'], tough: ['coriacea', 'tenera'],
  pig: ['rubescens', 'pallida'], lum: ['lucida', 'obscura'], branch: ['ramosissima', 'simplex'], curl: ['crispa', 'plana'], calc: ['calcarea', 'mollis'] };
export function plantEpithet(g, ref, used) {
  let bk = 'len', bd = 0;
  for (const k of PLANT_TRAITS) { const d = g[k] - (ref ? ref[k] : 0.5); if (Math.abs(d) > Math.abs(bd)) { bd = d; bk = k; } }
  let e = ADJ[bk][bd >= 0 ? 0 : 1], n = 2, base = e;
  while (used.has(e)) e = base + ' ' + ['', '', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][Math.min(10, n++)];
  return e;
}
export function updatePlantSpecies(R, plants, vars, day, log) {
  const census = !R.init; R.init = true; const log0 = log; if (census) log = null;   // first call: register what exists, quietly
  const near = (t, g) => { let b = null, bd = 1e9; for (const s of R.list) if (s.type === t && s.extinct == null) { const d = plantDist(g, s.g); if (d < bd) { bd = d; b = s; } } return [b, bd]; };
  const used = t => new Set(R.list.filter(s => s.type === t).map(s => s.name.split(' ').slice(1).join(' ')));
  for (let t = 0; t < PLANT_FORMS.length; t++) {     // founders: the form's first species
    if (R.list.some(s => s.type === t && s.extinct == null)) continue;
    const ps = plants.filter(p => p.type === t && p.g); if (!ps.length) continue;
    const g = Object.fromEntries(PLANT_TRAITS.map(k => [k, ps.reduce((a, p) => a + p.g[k], 0) / ps.length]));
    R.list.push({ id: R.next++, type: t, name: PLANT_FORMS[t].name + ' prima', g, parent: 0, born: day, extinct: null, n: ps.length, peak: ps.length, last: day, founder: true });
  }
  for (const s of R.list) s.n = 0;
  for (const v of vars) {
    const [s, d] = near(v.type, v.g);
    if (s && d < P.plantIso * 0.75) { s.n += v.n; s.last = day; for (const k of PLANT_TRAITS) s.g[k] = 0.9 * s.g[k] + 0.1 * v.g[k]; continue; }
    if (v.n < 5) continue;
    const sp = { id: R.next++, type: v.type, name: PLANT_FORMS[v.type].name + ' ' + plantEpithet(v.g, s ? s.g : null, used(v.type)), g: { ...v.g }, parent: s ? s.id : 0, born: day, extinct: null, n: v.n, peak: v.n, last: day };
    R.list.push(sp);
    log && log(`A new plant species has formed: ${sp.name}, ${v.n} shoots, no longer interbreeding with ${s ? s.name : 'its relatives'}.`);
  }
  for (const s of R.list) s.n = 0;                      // shoot counts: each shoot belongs to the nearest living species of its form
  for (const p of plants) { if (!p.g) continue; const [s, d] = near(p.type, p.g); if (s && d < P.plantIso * 0.75) { s.n++; s.last = day; } }
  for (const s of R.list) {
    if (s.extinct != null) continue;
    if (s.n > s.peak) s.peak = s.n;
    if (day - s.last > 30 && !plants.some(p => p.type === s.type && p.g && plantDist(p.g, s.g) < P.plantIso * 0.75)) { s.extinct = day; log && log(`Plant species ${s.name} has died out.`); }
  }
  if (census && log0) { const L = R.list.filter(s => s.extinct == null); log0(`Plant census: ${L.length} plant species recognised across ${new Set(L.map(s => s.type)).size} forms; from now on new ones are logged as they form.`); for (const s of L) s.census = true; }
  return R;
}
