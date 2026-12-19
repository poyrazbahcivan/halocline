// M8 founder radiation: about 200 founding lineages from the 17 body templates (master plan P9, M8).
// A real reef's species come in clades: many congeners and confamilial genera per body plan (e.g. ~4000 reef fishes,
// hundreds of Acropora-like corals). Each generated lineage is a relative of one template:
//   - divergence age: 30 % congeneric (5-20 My, same genus) and 70 % confamilial (20-80 My, new genus); the age feeds
//     founderDivergence, so pathogen host jumps and hybrid barriers see a real phylogeny;
//   - body: the template's parameters perturbed (fish shape, coral growth form, toxicity...) plus a fixed per-lineage
//     shift of every organ-gene parameter, so its body differs in organ genes, not just in labels;
//   - size: log10 adult mass +- 0.45 (sd), with allometric life history: age at maturity ~ M^0.25, senescence
//     (adult mortality) ~ M^-0.25 (Gillooly et al. 2002; Brown et al. 2004), egg energy ~ M^0.2;
//   - niche: thermal optimum and breadth, hypoxia and ammonia tolerance, diet and depth (mobile), behaviour,
//     batch interval, larval duration and settlement choosiness all drawn around the template;
//   - colour: a new colour morph (congeners differ most in colour; McMillan et al. 1999).
// Deterministic (fixed seed, independent of the tank seed), so a saved radiation tank always rebuilds the same founders.
// Only active when P.radiation is set; the 17 templates keep their indices 0-16.
import { RNG } from '../rng.js';
import { P } from '../params.js';
import { FOUNDERS, registerTaxon } from '../genome.js';
import { TEMPLATE_PARAMS, TEMPLATE_BUILDER, registerVariant, founderDevGenome, VARIANT_SPECS } from './founders.js';
import { express } from './genome.js';
import { develop } from './develop.js';
import { biomech } from './biomech.js';

// lineages per template: weighted toward the diverse reef clades (fishes, corals, molluscs, crustaceans)
export const RADIATION_N = { prima: 16, fulvus: 15, ferox: 14, shrimp: 12, crab: 12, snail: 14, worm: 12, fanworm: 8, bivalve: 10,
  urchin: 6, anemone: 8, acropora: 14, platygyra: 12, sponge: 12, softcoral: 8, zoanthid: 6, tunicate: 6 };
const BASE_N = 17;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// a relative keeps its clade's way of life: sessile or mobile, with or without photosymbionts (redrawn otherwise)
const life = key => { const c = biomech(develop(express(founderDevGenome(key, { gauss: () => 0 }, 0)))); return [c.sessile > 0.5, c.symb > 0.3]; };
const SYL = ['ca', 'lo', 'mi', 'ra', 'te', 'nu', 'si', 'por', 'thal', 'cyr', 'del', 'phy', 'mar', 'ven', 'cor', 'gal', 'ster', 'lith', 'pha', 'neo', 'eu', 'chro', 'zan', 'hal', 'pel', 'ty', 'bra', 'ce', 'do', 'ri'];
const GEN_END = ['ella', 'ina', 'opsis', 'ia', 'odes', 'ura', 'idium', 'aster', 'ichthys', 'aria'];
const EPI = ['aurea', 'minor', 'maxima', 'rosea', 'caerulea', 'striata', 'punctata', 'fusca', 'nana', 'gracilis', 'robusta', 'lucida', 'obscura', 'varia', 'pulchra', 'rubra', 'virens', 'nigra', 'alba', 'ornata',
  'australis', 'borealis', 'profunda', 'litoralis', 'tenuis', 'crassa', 'elegans', 'fasciata', 'maculata', 'cornuta', 'spinosa', 'lobata', 'serrata', 'oculata', 'pallida', 'flava', 'viridula', 'cinerea', 'splendens', 'timida'];
// body parameters that vary between relatives, with their sd (others stay at the template value)
const BODY_SD = { elong: 0.1, depth: 0.1, gut: 0.12, eye: 0.1, jaw: 0.12, bite: 0.12, teeth: 0.12, beak: 0.1, pect: 0.12, caudal: 0.1, aspect: 0.12, flat: 0.1, spines: 0.12,
  thick: 0.2, compact: 0.2, branch: 0.2, pig: 0.15, stiff: 0.15, tox: 0.15, calcite: 0.12, claw: 0.12 };
const MOBILE = new Set(['prima', 'fulvus', 'ferox', 'shrimp', 'crab', 'snail', 'worm', 'urchin']);

let done = false;
export function ensureRadiation() {
  if (!P.radiation || done || FOUNDERS.length > BASE_N) return;
  done = true;
  const r = new RNG(90001), g = s => r.gauss() * s, used = new Set(FOUNDERS.map(f => f.genus + ' ' + f.epithet)), genera = new Set(FOUNDERS.map(f => f.genus));
  const newGenus = (tplGenus) => { for (let t = 0; t < 200; t++) { const n = r.pick(SYL) + r.pick(SYL) + r.pick(GEN_END), G = n[0].toUpperCase() + n.slice(1); if (!genera.has(G) && G !== tplGenus) { genera.add(G); return G; } } return tplGenus + 'oides'; };
  const epithet = G => { for (let t = 0; t < 200; t++) { const e = r.pick(EPI); if (!used.has(G + ' ' + e)) { used.add(G + ' ' + e); return e; } } const e = r.pick(EPI) + (used.size % 97); used.add(G + ' ' + e); return e; };
  for (let k = 0; k < BASE_N; k++) {
    const base = FOUNDERS[k], tpl = base.key, n = RADIATION_N[tpl] || 0, mob = MOBILE.has(tpl);
    for (let i = 0; i < n; i++) {
      const cong = r.f() < 0.3, age = cong ? 5 + 15 * r.f() : 20 + 60 * r.f();
      const genus = cong ? base.genus : newGenus(base.genus), ep = epithet(genus), key = `${tpl}~${i + 1}`;
      const t = { ...base.t };
      const dl = clamp(g(0.4), -0.8, 0.8), mr = Math.pow(10, dl);
      t.logMmax = base.t.logMmax + dl;
      if (base.t.ageMat) t.ageMat = base.t.ageMat * Math.pow(mr, 0.25) * Math.exp(g(0.1));
      if (base.t.senesc) t.senesc = base.t.senesc * Math.pow(mr, -0.25) * Math.exp(g(0.1));
      if (base.t.eggE) t.eggE = base.t.eggE * Math.pow(mr, 0.2) * Math.exp(g(0.15));
      t.Topt = clamp(base.t.Topt + g(1), 22, 30); t.Tbreadth = clamp(base.t.Tbreadth * Math.exp(g(0.15)), 2.5, 10);
      t.pcrit = clamp(base.t.pcrit + g(6), 20, 85); t.nh3Tol = clamp(base.t.nh3Tol * Math.exp(g(0.12)), 0.5, 2.5); t.metab = clamp(base.t.metab * Math.exp(g(0.08)), 0.3, 1.6);
      if (mob) { if (base.t.diet != null) t.diet = clamp(base.t.diet + g(0.15), 0, 1); t.depthPref = clamp(base.t.depthPref + g(0.15), 0, 1); }
      for (const b of ['aggr', 'bold', 'school', 'choosy']) if (base.t[b] != null) t[b] = clamp(base.t[b] + g(0.12), 0, 1);
      t.batch = clamp(2.5 * Math.exp(g(0.4)), 0.5, 15); t.pld = clamp(4 * Math.exp(g(0.5)), 0.5, 30); t.settle = clamp(0.4 + g(0.15), 0, 1);
      // colour: a new morph
      const hue = (base.t.hue + g(0.18) + 1) % 1, hue2 = (hue + g(0.12) + 1) % 1, sat = clamp(base.t.sat + g(0.15), 0.08, 1), lum = clamp(base.t.lum + g(0.1), 0.15, 0.85);
      Object.assign(t, { hue, hue2, sat, lum, finHue: hue2, prefHue: hue });
      for (const p of ['bars', 'stripes', 'spots', 'contrast', 'ornament', 'irid']) if (base.t[p] != null && !base.invert) t[p] = clamp(base.t[p] + g(0.2), 0, 1);
      // body: template parameters perturbed, size from the new mass, plus a fixed organ-gene shift
      const tp = TEMPLATE_PARAMS[tpl], body = { size: clamp((t.logMmax + 2.5) / 6, 0.02, 0.98) };
      for (const [p, v] of Object.entries(tp)) if (BODY_SD[p] != null) body[p] = clamp(v + g(BODY_SD[p]), 0, 1);
      const shift = Array.from({ length: 64 }, () => g(0.05));
      registerVariant(key, { tpl, body, shift });
      const L0 = life(tpl), L1 = life(key);
      if (L0[0] !== L1[0] || L0[1] !== L1[1]) { VARIANT_SPECS.delete(key); i--; continue; }   // left its clade's way of life: redraw
      registerTaxon(key, tpl, age);
      // founding size (P.radCount, notebook 63): the first rule (>= 4 adults each, 0.45 x the template's count) stocked
      // 9.9x a normal tank's biomass and the water went anoxic in a day; a breeding pair per relative is the default
      const count = P.radCount > 0 ? P.radCount : Math.max(4, Math.round(base.count * 0.45 * Math.pow(mr, -0.2)));
      FOUNDERS.push({ ...base, key, tpl, genus, epithet: ep, count, t, morphs: base.invert ? [[hue, hue2, sat, lum]] : base.morphs, spId: undefined, age, builder: TEMPLATE_BUILDER[tpl] });
    }
  }
}
// M8 founding subset (P.radLineages, notebook 65): stock only N of the generated relatives, spread evenly over the
// templates (relatives are stored template by template); the rest stay in the catalogue, unstocked. 0 = all.
export function radStocked(k) {
  if (k < BASE_N || !(P.radLineages > 0)) return true;
  const R = FOUNDERS.length - BASE_N, M = Math.min(P.radLineages, R), j = k - BASE_N;
  return Math.floor((j + 1) * M / R) > Math.floor(j * M / R);
}
// M8 equal-biomass founding (P.radBudget grams per relative, notebook 66): a relative whose adults are small enough
// settles as a group of adults (2-12, mean founding adult mass 0.55 x maximum) that can breed at once; larger ones
// settle as juveniles (P.radCount, P.radJuv). Returns null when the budget rule is off.
export function radFounding(fd) {
  if (!(P.radBudget > 0)) return null;
  const mAd = 0.55 * Math.pow(10, fd.t.logMmax), n = Math.min(12, Math.floor(P.radBudget / mAd));
  return n >= 2 ? { n, adult: true } : { n: fd.count, adult: !P.radJuv };
}
export const radiationSize = () => BASE_N + Object.values(RADIATION_N).reduce((a, b) => a + b, 0);
