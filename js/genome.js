// Diploid genome with linkage, meiotic recombination, mutation and expression.
// Every individual carries two haplotypes (maternal a, paternal b). Quantitative
// loci are additive (genotypic value = allele mean); phenotype adds developmental noise.
import { P } from './params.js';

export const LOCI = [];
export const L = {};            // name -> index
export const CHROMS = [
  { id: 'morph', name: 'Chr 1 · morphology', len: 1.0 },
  { id: 'pigment', name: 'Chr 2 · pigmentation', len: 1.0 },
  { id: 'physio', name: 'Chr 3 · physiology', len: 1.0 },
  { id: 'life', name: 'Chr 4 · life history', len: 0.8 },
  { id: 'behav', name: 'Chr 5 · behaviour & mate choice', len: 0.8 },
  { id: 'neural', name: 'Chr 6 · neural network', len: 2.5 },
  { id: 'neutral', name: 'Chr 7 · neutral microsatellites', len: 1.5 },
  { id: 'sex', name: 'Sex chromosome', len: 0 },
];

function add(name, chr, min, max, kind = 'q', label = name, unit = '', def) {
  LOCI.push({ name, chr, min, max, kind, label, unit, pos: 0, def: def ?? (min + max) / 2 });
}

// --- Chr 1 morphology
add('logMmax', 'morph', -0.5, 2.6, 'q', 'Asymptotic mass', 'log₁₀ g');
add('depthR', 'morph', 0.12, 0.6, 'q', 'Body depth / length');
add('widthR', 'morph', 0.07, 0.3, 'q', 'Body width / length');
add('head', 'morph', 0, 1, 'q', 'Snout pointedness');
add('depthPos', 'morph', 0.22, 0.55, 'q', 'Position of max depth');
add('peduncle', 'morph', 0.12, 0.6, 'q', 'Caudal peduncle depth');
add('fork', 'morph', 0, 1, 'q', 'Caudal fork');
add('caudal', 'morph', 0.12, 0.45, 'q', 'Caudal fin size');
add('dorsalH', 'morph', 0.04, 0.55, 'q', 'Dorsal fin height');
add('dorsalL', 'morph', 0.12, 0.6, 'q', 'Dorsal fin length');
add('analS', 'morph', 0.04, 0.45, 'q', 'Anal fin size');
add('pectS', 'morph', 0.06, 0.32, 'q', 'Pectoral fin size');
add('eye', 'morph', 0.035, 0.13, 'q', 'Eye diameter / length');
add('gape', 'morph', 0.1, 0.9, 'q', 'Gape (max prey depth / length)');
// --- Chr 2 pigmentation
add('hue', 'pigment', 0, 1, 'q', 'Body hue');
add('sat', 'pigment', 0.03, 1, 'q', 'Saturation');
add('lum', 'pigment', 0.12, 0.88, 'q', 'Lightness');
add('hue2', 'pigment', 0, 1, 'q', 'Pattern hue');
add('bars', 'pigment', 0, 1, 'q', 'Vertical bars');
add('stripes', 'pigment', 0, 1, 'q', 'Horizontal stripes');
add('spots', 'pigment', 0, 1, 'q', 'Spots');
add('patFreq', 'pigment', 2, 16, 'q', 'Pattern frequency');
add('contrast', 'pigment', 0, 1, 'q', 'Pattern contrast');
add('counter', 'pigment', 0, 1, 'q', 'Countershading');
add('irid', 'pigment', 0, 1, 'q', 'Iridophore density');
add('finHue', 'pigment', 0, 1, 'q', 'Fin hue');
add('ornament', 'pigment', 0, 1, 'q', 'Male ornament (sex-limited)');
// --- Chr 3 physiology
add('Topt', 'physio', 16, 33, 'q', 'Thermal optimum', '°C');
add('Tbreadth', 'physio', 1.5, 10, 'q', 'Thermal breadth', 'K');
add('pcrit', 'physio', 25, 110, 'q', 'Critical O₂ (P_crit)', 'µM');
add('nh3Tol', 'physio', 0.5, 3.5, 'q', 'Ammonia tolerance', '×');
add('metab', 'physio', 0.65, 1.45, 'q', 'Metabolic pace', '×');
add('diet', 'physio', 0, 1, 'q', 'Trophic strategy (0 herbivore → 1 carnivore)');
add('depthPref', 'physio', 0, 1, 'q', 'Preferred height above bed');
add('mhc1', 'physio', 0, 63, 'mhc', 'MHC class II-α');
add('mhc2', 'physio', 0, 63, 'mhc', 'MHC class II-β');
// --- Chr 4 life history
add('ageMat', 'life', 3, 45, 'q', 'Age at maturity', 'd');
add('eggE', 'life', 8, 180, 'q', 'Egg energy', 'J');
add('kappa', 'life', 0.3, 0.92, 'q', 'κ (soma vs reproduction)');
add('senesc', 'life', 0.3, 2.2, 'q', 'Senescence rate', '×');
add('growth', 'life', 0.5, 1.6, 'q', 'Growth capacity', '×');
// --- Chr 5 behaviour
add('prefHue', 'behav', 0, 1, 'q', 'Preferred mate hue');
add('choosy', 'behav', 0, 1, 'q', 'Choosiness');
add('aggr', 'behav', 0, 1, 'q', 'Aggression');
add('school', 'behav', 0, 1, 'q', 'Schooling tendency');
add('bold', 'behav', 0, 1, 'q', 'Boldness');
add('vision', 'behav', 0.5, 1.6, 'q', 'Visual acuity', '×');
add('spawnSite', 'behav', 0, 1, 'q', 'Spawning site (bed → vegetation)');

// --- Chr 6 neural network: 14 inputs -> 8 recurrent hidden -> 7 drives
export const NI = 14, NH = 8, NO = 7;
export const IN_NAMES = ['hunger', 'food', 'threat', 'crowding', 'mate', 'hypoxia', 'thermal', 'light', 'height', 'size', 'health', 'pain', 'circadian', 'bias'];
export const OUT_NAMES = ['forage', 'flee', 'school', 'court', 'explore', 'rest', 'speed'];
export const NN_START = LOCI.length;
for (let i = 0; i < NI * NH; i++) add('w_ih' + i, 'neural', -6, 6, 'nn');
for (let i = 0; i < NH; i++) add('w_rec' + i, 'neural', -3, 3, 'nn');
for (let i = 0; i < NH * NO; i++) add('w_ho' + i, 'neural', -6, 6, 'nn');
for (let i = 0; i < NO; i++) add('b_o' + i, 'neural', -6, 6, 'nn');
export const NN_COUNT = LOCI.length - NN_START;

// --- Chr 7 neutral microsatellites (repeat counts)
export const MS_START = LOCI.length;
export const N_MS = 12;
for (let i = 0; i < N_MS; i++) add('ms' + (i + 1), 'neutral', 4, 60, 'ms', 'Microsatellite ' + (i + 1));

// --- Sex: 0 = X, 1 = Y
add('sex', 'sex', 0, 1, 'sex', 'Sex chromosome');
// --- loci added after the tank was founded (appended so older genomes keep their indices; extendGenome fills them)
add('focus', 'behav', 0, 2.5, 'q', 'Search-image strength (prey specialisation after a catch)', '', 1.2);
add('care', 'behav', 0, 1.5, 'q', 'Paternal care (pull towards the clutch)', '', 1.0);
// P8 life history (2026-12-07): batch interval, larval competence age, settlement selectivity
add('batch', 'life', 0.5, 15, 'q', 'Inter-spawn interval', 'd', 2.5);
add('pld', 'life', 0.5, 30, 'q', 'Larval competence age', 'd', 4);
add('settle', 'life', 0, 1, 'q', 'Settlement selectivity', '', 0.4);
add('clonal', 'life', 0, 1, 'q', 'Clonal investment (fission, fragmentation)', '', 0.3);

export const NL = LOCI.length;
LOCI.forEach((l, i) => { L[l.name] = i; });

// Linkage map: loci spread evenly with jitter along each chromosome.
for (const c of CHROMS) {
  const idx = LOCI.map((l, i) => i).filter(i => LOCI[i].chr === c.id);
  idx.forEach((i, k) => { LOCI[i].pos = (k + 0.5) / idx.length; });
  c.loci = idx;
}
export const Q_LOCI = LOCI.map((l, i) => i).filter(i => LOCI[i].kind === 'q');
// Loci used for species clustering & compatibility (exclude ornament: sex-limited).
export const DIST_LOCI = Q_LOCI.filter(i => !['ornament', 'focus', 'care', 'batch', 'pld', 'settle', 'clonal'].includes(LOCI[i].name));   // focus, care: added 2026-12-07, kept out so species clusters do not jump

/** Bring a genome saved before loci were appended up to NL: each new allele gets the locus default with standing
 *  variation (sd 4 % of the range) so selection has something to act on. Returns true if it changed anything. */
export function extendGenome(g, rng) {
  if (!g || !g.a || g.a.length >= NL) return false;
  for (const k of ['a', 'b']) {
    const o = g[k], h = new Float32Array(NL); h.set(o);
    for (let i = o.length; i < NL; i++) { const l = LOCI[i]; h[i] = Math.min(l.max, Math.max(l.min, l.def + (rng ? rng.gauss() : 0) * 0.04 * (l.max - l.min))); }
    g[k] = h;
  }
  return true;
}

// ---------------------------------------------------------------- operations
export function newGenome() { return { a: new Float32Array(NL), b: new Float32Array(NL) }; }

// Meiosis: one recombinant haplotype from a diploid genome.
const coBuf = new Float32Array(64);
export function meiosis(g, rng, out) {
  const h = out || new Float32Array(NL);
  for (const c of CHROMS) {
    const loci = c.loci;
    let strand = rng.f() < 0.5 ? 0 : 1;
    const nco = c.len > 0 ? Math.min(63, rng.poisson(P.mapLen * c.len)) : 0;
    for (let k = 0; k < nco; k++) coBuf[k] = rng.f();
    // insertion sort the few crossover positions
    for (let i = 1; i < nco; i++) { const v = coBuf[i]; let j = i - 1; while (j >= 0 && coBuf[j] > v) { coBuf[j + 1] = coBuf[j]; j--; } coBuf[j + 1] = v; }
    let k = 0;
    for (let n = 0; n < loci.length; n++) {
      const li = loci[n];
      const pos = LOCI[li].pos;
      while (k < nco && coBuf[k] < pos) { strand ^= 1; k++; }
      h[li] = (strand ? g.b[li] : g.a[li]) ?? LOCI[li].def;
    }
  }
  return h;
}

// Mutation in place; returns number of mutations.
export function mutate(h, rng, mult = 1) {
  let n = 0;
  for (let i = 0; i < NL; i++) {
    const l = LOCI[i];
    let mu;
    switch (l.kind) {
      case 'q': mu = P.muQ; break;
      case 'nn': mu = P.muN; break;
      case 'ms': mu = P.muS; break;
      case 'mhc': mu = P.muQ * 0.4; break;
      default: mu = 0;
    }
    if (mu <= 0 || rng.f() >= mu * mult) continue;
    n++;
    const range = l.max - l.min;
    if (l.kind === 'ms') {
      h[i] = Math.min(l.max, Math.max(l.min, h[i] + (rng.f() < 0.5 ? -1 : 1)));
    } else if (l.kind === 'mhc') {
      h[i] = rng.int(64);
    } else {
      const big = rng.f() < P.bigMut ? 6 : 1;
      const sd = P.mutSD * range * big * (l.kind === 'nn' ? 0.6 : 1);
      let v = h[i] + rng.gauss() * sd;
      // reflecting boundaries keep the allele inside the physiological range
      if (v < l.min) v = l.min + (l.min - v);
      if (v > l.max) v = l.max - (v - l.max);
      h[i] = Math.min(l.max, Math.max(l.min, v));
    }
  }
  return n;
}

export const gval = (g, i) => 0.5 * (g.a[i] + g.b[i]);
export const isMale = g => g.a[L.sex] > 0.5 || g.b[L.sex] > 0.5;

// RMS genotypic distance over normalised quantitative loci.
export function geneticDistance(g1, g2) {
  let s = 0;
  for (let k = 0; k < DIST_LOCI.length; k++) {
    const i = DIST_LOCI[k], l = LOCI[i];
    const d = (gval(g1, i) - gval(g2, i)) / (l.max - l.min);
    s += d * d;
  }
  return Math.sqrt(s / DIST_LOCI.length);
}

export function genoVector(g, out) {
  const v = out || new Float32Array(DIST_LOCI.length);
  for (let k = 0; k < DIST_LOCI.length; k++) {
    const i = DIST_LOCI[k], l = LOCI[i];
    v[k] = (gval(g, i) - l.min) / (l.max - l.min);
  }
  return v;
}

// Expression: genotype -> phenotype (developmental noise on quantitative loci).
export function express(g, rng) {
  const ph = {};
  for (const i of Q_LOCI) {
    const l = LOCI[i];
    const v = gval(g, i) + rng.gauss() * P.devNoise * (l.max - l.min);
    ph[l.name] = Math.min(l.max, Math.max(l.min, v));
  }
  ph.male = isMale(g);
  ph.mhcA = g.a[L.mhc1]; ph.mhcB = g.b[L.mhc1];
  ph.mhcC = g.a[L.mhc2]; ph.mhcD = g.b[L.mhc2];
  ph.mhcHet = (ph.mhcA !== ph.mhcB ? 0.5 : 0) + (ph.mhcC !== ph.mhcD ? 0.5 : 0);
  const w = new Float32Array(NN_COUNT);
  for (let k = 0; k < NN_COUNT; k++) w[k] = gval(g, NN_START + k);
  ph.nn = w;
  return ph;
}

// ---------------------------------------------------------------- founders
// Innate wiring of the behavioural network shared by all founders (a sensible
// motivational architecture); evolution then rewires it.
function nnTemplate() {
  const w = new Float32Array(NN_COUNT);
  const ih = (i, h, v) => { w[h * NI + i] = v; };
  const rec = (h, v) => { w[NI * NH + h] = v; };
  const ho = (h, o, v) => { w[NI * NH + NH + o * NH + h] = v; };
  const bo = (o, v) => { w[NI * NH + NH + NH * NO + o] = v; };
  const I = Object.fromEntries(IN_NAMES.map((n, i) => [n, i]));
  // h0 appetite
  ih(I.hunger, 0, 2.6); ih(I.food, 0, 1.4); ih(I.bias, 0, -1.0); rec(0, 0.4);
  // h1 fear
  ih(I.threat, 1, 3.2); ih(I.pain, 1, 1.6); ih(I.bias, 1, -0.6); rec(1, 0.8);
  // h2 libido
  ih(I.mate, 2, 2.4); ih(I.hunger, 2, -1.4); ih(I.health, 2, 0.8); ih(I.bias, 2, -0.9);
  // h3 discomfort (hypoxia / thermal)
  ih(I.hypoxia, 3, 2.8); ih(I.thermal, 3, 1.2); ih(I.bias, 3, -0.4);
  // h4 sociality
  ih(I.threat, 4, 1.4); ih(I.crowding, 4, 0.6); ih(I.light, 4, 0.5); ih(I.bias, 4, 0.2);
  // h5 night
  ih(I.light, 5, -2.6); ih(I.bias, 5, 0.6);
  // h6 restlessness
  ih(I.circadian, 6, 1.2); ih(I.hunger, 6, 0.6); ih(I.bias, 6, -0.2); rec(6, 0.6);
  // h7 size-dependent boldness
  ih(I.size, 7, 1.2); ih(I.health, 7, 0.8); ih(I.bias, 7, -0.5);
  // outputs
  ho(0, 0, 3.2); ho(1, 0, -2.2); ho(5, 0, -1.0); ho(7, 0, 0.5); bo(0, 0.3);
  ho(1, 1, 4.2); ho(7, 1, -0.8); bo(1, -2.0);
  ho(4, 2, 2.0); ho(0, 2, -0.8); bo(2, -0.2);
  ho(2, 3, 3.4); ho(1, 3, -1.8); bo(3, -1.0);
  ho(3, 4, 2.0); ho(6, 4, 1.0); ho(0, 4, -0.4); bo(4, -0.6);
  ho(5, 5, 2.8); ho(0, 5, -1.2); ho(3, 5, -0.8); bo(5, -1.2);
  ho(1, 6, 1.8); ho(0, 6, 0.9); ho(5, 6, -1.4); ho(3, 6, 0.6); bo(6, 0.1);
  return w;
}
const NN_TEMPLATE = nnTemplate();

export const FOUNDERS = [
  {
    key: 'prima', genus: 'Halocora', epithet: 'prima', count: 46,
    t: { logMmax: 0.42, depthR: 0.27, widthR: 0.13, head: 0.55, depthPos: 0.36, peduncle: 0.24, fork: 0.85, caudal: 0.27, dorsalH: 0.16, dorsalL: 0.26, analS: 0.13, pectS: 0.14, eye: 0.085, gape: 0.24,
      hue: 0.56, sat: 0.32, lum: 0.62, hue2: 0.6, bars: 0.05, stripes: 0.55, spots: 0.05, patFreq: 3, contrast: 0.35, counter: 0.85, irid: 0.85, finHue: 0.5, ornament: 0.35,
      Topt: 25.5, Tbreadth: 5.5, pcrit: 62, nh3Tol: 1.0, metab: 1.12, diet: 0.66, depthPref: 0.65,
      ageMat: 11, eggE: 26, kappa: 0.6, senesc: 1.25, growth: 1.1,
      prefHue: 0.56, choosy: 0.45, aggr: 0.12, school: 0.9, bold: 0.35, vision: 1.1, spawnSite: 0.75 },
  },
  {
    key: 'fulvus', genus: 'Psammogobius', epithet: 'fulvus', count: 24,
    t: { logMmax: 0.85, depthR: 0.2, widthR: 0.17, head: 0.25, depthPos: 0.3, peduncle: 0.38, fork: 0.05, caudal: 0.24, dorsalH: 0.3, dorsalL: 0.42, analS: 0.2, pectS: 0.26, eye: 0.09, gape: 0.3,
      hue: 0.1, sat: 0.38, lum: 0.55, hue2: 0.04, bars: 0.15, stripes: 0.05, spots: 0.75, patFreq: 9, contrast: 0.55, counter: 0.25, irid: 0.15, finHue: 0.08, ornament: 0.45,
      Topt: 24.5, Tbreadth: 6.5, pcrit: 45, nh3Tol: 1.4, metab: 0.85, diet: 0.32, depthPref: 0.05,
      ageMat: 16, eggE: 60, kappa: 0.68, senesc: 0.9, growth: 0.95,
      prefHue: 0.1, choosy: 0.35, aggr: 0.55, school: 0.08, bold: 0.6, vision: 0.95, spawnSite: 0.1 },
  },
  {
    key: 'ferox', genus: 'Lucidraco', epithet: 'ferox', count: 6,
    t: { logMmax: 1.55, depthR: 0.22, widthR: 0.12, head: 0.85, depthPos: 0.42, peduncle: 0.3, fork: 0.45, caudal: 0.3, dorsalH: 0.12, dorsalL: 0.2, analS: 0.12, pectS: 0.12, eye: 0.075, gape: 0.62,
      hue: 0.42, sat: 0.28, lum: 0.42, hue2: 0.2, bars: 0.8, stripes: 0.1, spots: 0.0, patFreq: 7, contrast: 0.65, counter: 0.7, irid: 0.35, finHue: 0.02, ornament: 0.25,
      Topt: 25, Tbreadth: 5, pcrit: 70, nh3Tol: 0.9, metab: 1.0, diet: 0.95, depthPref: 0.5,
      ageMat: 26, eggE: 110, kappa: 0.72, senesc: 0.7, growth: 1.0,
      prefHue: 0.42, choosy: 0.3, aggr: 0.7, school: 0.0, bold: 0.85, vision: 1.3, spawnSite: 0.5 },
  },
  // ---- invertebrate founders (v2, M1). Bodies come from js/evo/founders.js (key = body template); these loci set
  //      physiology, life history, colour and behaviour. Diet and morphology are overwritten by the grown body.
  inv('crab', 'Petrocarcinus', 'rubens', 8, { logMmax: 1.0, hue: 0.02, sat: 0.7, lum: 0.45, hue2: 0.08, spots: 0.4, Topt: 25, Tbreadth: 7, pcrit: 40, nh3Tol: 1.3, metab: 0.8, depthPref: 0.0, ageMat: 22, eggE: 6, kappa: 0.7, senesc: 0.7, aggr: 0.6, bold: 0.7, vision: 0.8, spawnSite: 0.1 , morphs: [[0.02,0.08,0.8,0.45],[0.06,0.12,0.85,0.5],[0.78,0.9,0.6,0.4],[0.98,0.14,0.75,0.5],[0.12,0.02,0.7,0.55]]}),
  inv('shrimp', 'Lysmatella', 'pellucida', 14, { logMmax: 0.2, hue: 0.98, sat: 0.75, lum: 0.62, hue2: 0.0, stripes: 0.7, Topt: 25.5, Tbreadth: 5, pcrit: 50, nh3Tol: 1.0, metab: 1.0, depthPref: 0.1, ageMat: 14, eggE: 2, kappa: 0.65, senesc: 1.0, aggr: 0.1, bold: 0.4, school: 0.1, vision: 0.9, spawnSite: 0.2 , morphs: [[0.98,0.0,0.85,0.6],[0.02,0.55,0.8,0.65],[0.12,0.98,0.8,0.6],[0.55,0.02,0.6,0.7],[0.9,0.14,0.7,0.6]]}),
  inv('snail', 'Cerithella', 'fusca', 14, { logMmax: 0.6, hue: 0.08, sat: 0.3, lum: 0.42, hue2: 0.12, bars: 0.4, Topt: 24.5, Tbreadth: 8, pcrit: 35, nh3Tol: 1.5, metab: 0.7, depthPref: 0.0, ageMat: 20, eggE: 1.5, kappa: 0.7, senesc: 0.6, aggr: 0.0, bold: 0.5, vision: 0.4, spawnSite: 0.1 , morphs: [[0.08,0.12,0.35,0.42],[0.12,0.3,0.4,0.5],[0.04,0.1,0.5,0.35],[0.25,0.1,0.3,0.45],[0.95,0.08,0.4,0.55]]}),
  inv('worm', 'Nereidella', 'flammea', 16, { logMmax: -0.3, hue: 0.95, sat: 0.6, lum: 0.5, hue2: 0.9, stripes: 0.3, Topt: 25, Tbreadth: 8, pcrit: 30, nh3Tol: 1.6, metab: 0.9, depthPref: 0.0, ageMat: 12, eggE: 0.8, kappa: 0.6, senesc: 1.1, aggr: 0.2, bold: 0.3, vision: 0.3, spawnSite: 0.0 , morphs: [[0.95,0.9,0.7,0.5],[0.02,0.12,0.8,0.5],[0.3,0.4,0.6,0.5],[0.12,0.98,0.75,0.55],[0.62,0.85,0.6,0.55]]}),
  inv('anemone', 'Actinella', 'viridis', 6, { logMmax: 1.2, hue: 0.33, sat: 0.6, lum: 0.5, hue2: 0.85, Topt: 26, Tbreadth: 6, pcrit: 45, nh3Tol: 1.2, metab: 0.6, depthPref: 0.0, ageMat: 30, eggE: 4, kappa: 0.75, senesc: 0.4, aggr: 0.3, bold: 0.9, vision: 0.2, spawnSite: 0.0 , morphs: [[0.33,0.85,0.7,0.5],[0.9,0.33,0.75,0.6],[0.78,0.12,0.7,0.5],[0.08,0.95,0.8,0.55],[0.5,0.9,0.65,0.55],[0.15,0.33,0.75,0.6]]}),
  inv('urchin', 'Diadematella', 'nigra', 6, { logMmax: 1.5, hue: 0.78, sat: 0.4, lum: 0.25, hue2: 0.7, Topt: 25.5, Tbreadth: 5, pcrit: 55, nh3Tol: 0.9, metab: 0.7, depthPref: 0.0, ageMat: 35, eggE: 3, kappa: 0.75, senesc: 0.4, aggr: 0.1, bold: 0.8, vision: 0.3, spawnSite: 0.0 , morphs: [[0.78,0.7,0.5,0.25],[0.98,0.02,0.7,0.35],[0.85,0.6,0.4,0.18],[0.08,0.98,0.6,0.4],[0.3,0.78,0.4,0.35]]}),
  inv('acropora', 'Acroporella', 'ramosa', 10, { logMmax: 2.2, hue: 0.62, sat: 0.55, lum: 0.55, hue2: 0.75, Topt: 26.5, Tbreadth: 3.5, pcrit: 60, nh3Tol: 0.8, metab: 0.5, depthPref: 0.0, ageMat: 60, eggE: 2, kappa: 0.8, senesc: 0.15, aggr: 0.4, bold: 1, vision: 0.1, spawnSite: 0.0, sessileSp: 1 , morphs: [[0.78,0.92,0.8,0.55],[0.62,0.5,0.85,0.55],[0.33,0.15,0.85,0.5],[0.9,0.78,0.85,0.62],[0.15,0.33,0.85,0.55],[0.5,0.62,0.8,0.55],[0.05,0.15,0.8,0.55]]}),
  inv('platygyra', 'Platygyrella', 'cerebra', 8, { logMmax: 2.6, hue: 0.22, sat: 0.45, lum: 0.45, hue2: 0.08, Topt: 27, Tbreadth: 4.5, pcrit: 55, nh3Tol: 1.0, metab: 0.45, depthPref: 0.0, ageMat: 80, eggE: 2.5, kappa: 0.82, senesc: 0.12, aggr: 0.6, bold: 1, vision: 0.1, spawnSite: 0.0, sessileSp: 1 , morphs: [[0.3,0.08,0.75,0.45],[0.08,0.3,0.85,0.5],[0.0,0.33,0.8,0.45],[0.75,0.33,0.7,0.45],[0.45,0.9,0.75,0.5],[0.14,0.62,0.8,0.55]]}),
  inv('sponge', 'Spongiella', 'aurantia', 8, { logMmax: 1.6, hue: 0.07, sat: 0.75, lum: 0.55, hue2: 0.1, Topt: 25.5, Tbreadth: 7, pcrit: 40, nh3Tol: 1.4, metab: 0.4, depthPref: 0.0, ageMat: 40, eggE: 1.5, kappa: 0.8, senesc: 0.2, aggr: 0, bold: 1, vision: 0.05, spawnSite: 0.0, sessileSp: 1 , morphs: [[0.07,0.1,0.9,0.55],[0.98,0.05,0.85,0.45],[0.14,0.08,0.9,0.6],[0.8,0.85,0.7,0.45],[0.6,0.55,0.75,0.5],[0.9,0.98,0.85,0.55]]}),
  inv('fanworm', 'Sabellina', 'pavonia', 12, { logMmax: 0.3, hue: 0.85, sat: 0.65, lum: 0.6, hue2: 0.95, stripes: 0.6, Topt: 25.5, Tbreadth: 6, pcrit: 45, nh3Tol: 1.2, metab: 0.7, depthPref: 0.0, ageMat: 20, eggE: 0.8, kappa: 0.7, senesc: 0.6, aggr: 0, bold: 0.2, vision: 0.2, spawnSite: 0.0, sessileSp: 1 , morphs: [[0.85,0.95,0.75,0.6],[0.02,0.14,0.85,0.55],[0.14,0.98,0.85,0.6],[0.62,0.78,0.7,0.6],[0.33,0.85,0.6,0.65],[0.5,0.02,0.2,0.85]]}),
  // ---- M5 filter feeders and soft sessile invertebrates (bodies in js/evo/founders.js; `hard` = seeded on rock)
  inv('softcoral', 'Sarcophytella', 'lobata', 8, { logMmax: 1.9, hue: 0.14, sat: 0.4, lum: 0.5, hue2: 0.2, Topt: 26, Tbreadth: 4, pcrit: 55, nh3Tol: 1.0, metab: 0.5, depthPref: 0.0, ageMat: 50, eggE: 2, kappa: 0.8, senesc: 0.15, aggr: 0.3, bold: 1, vision: 0.1, spawnSite: 0.0, sessileSp: 1, hard: 1, morphs: [[0.14,0.2,0.5,0.5],[0.12,0.3,0.4,0.55],[0.1,0.16,0.55,0.45],[0.3,0.14,0.4,0.5],[0.08,0.12,0.45,0.58]]}),
  inv('zoanthid', 'Palythoella', 'viridis', 12, { logMmax: 0.9, hue: 0.3, sat: 0.6, lum: 0.5, hue2: 0.1, Topt: 26, Tbreadth: 5, pcrit: 50, nh3Tol: 1.2, metab: 0.5, depthPref: 0.0, ageMat: 25, eggE: 1, kappa: 0.8, senesc: 0.2, aggr: 0.2, bold: 1, vision: 0.1, spawnSite: 0.0, sessileSp: 1, hard: 1, morphs: [[0.3,0.12,0.7,0.5],[0.08,0.3,0.75,0.55],[0.12,0.5,0.8,0.6],[0.85,0.1,0.7,0.5],[0.55,0.1,0.65,0.5],[0.02,0.12,0.8,0.55]]}),
  inv('tunicate', 'Phallusiella', 'mamillata', 10, { logMmax: 0.9, hue: 0.12, sat: 0.35, lum: 0.62, hue2: 0.08, Topt: 25, Tbreadth: 6, pcrit: 45, nh3Tol: 1.0, metab: 0.7, depthPref: 0.0, ageMat: 20, eggE: 1.5, kappa: 0.7, senesc: 0.8, aggr: 0, bold: 1, vision: 0.05, spawnSite: 0.0, sessileSp: 1, hard: 1, morphs: [[0.12,0.1,0.35,0.65],[0.98,0.05,0.6,0.55],[0.1,0.9,0.3,0.7],[0.62,0.4,0.4,0.55],[0.17,0.08,0.5,0.6]]}),
  inv('bivalve', 'Pteriella', 'margarita', 10, { logMmax: 1.3, hue: 0.62, sat: 0.18, lum: 0.4, hue2: 0.1, Topt: 25, Tbreadth: 6, pcrit: 40, nh3Tol: 1.3, metab: 0.6, depthPref: 0.0, ageMat: 30, eggE: 2, kappa: 0.75, senesc: 0.3, aggr: 0, bold: 1, vision: 0.05, spawnSite: 0.0, sessileSp: 1, hard: 1, morphs: [[0.62,0.1,0.2,0.4],[0.1,0.12,0.25,0.45],[0.08,0.55,0.3,0.35],[0.7,0.1,0.15,0.3],[0.15,0.5,0.35,0.5]]}),
];
function inv(key, genus, epithet, count, t) {
  const morphs = t.morphs; delete t.morphs;
  const hard = !!t.hard; delete t.hard;
  return { key, genus, epithet, count, invert: true, hard, morphs, t: { depthR: 0.3, widthR: 0.3, head: 0.4, depthPos: 0.35, peduncle: 0.5, fork: 0, caudal: 0.05, dorsalH: 0, dorsalL: 0.1, analS: 0, pectS: 0.05, eye: 0.04, gape: 0.2,
    bars: 0, stripes: 0, spots: 0, patFreq: 5, contrast: 0.3, counter: 0.2, irid: 0, finHue: t.hue, ornament: 0.1, choosy: 0.2, school: 0, prefHue: t.hue, growth: 1.0, ...t } };
}

// Founder genome with standing variation; microsatellite & MHC drawn from founder-specific pools.
export function founderGenome(f, rng, pools) {
  const g = newGenome();
  for (const h of [g.a, g.b]) {
    for (const i of Q_LOCI) {
      const l = LOCI[i];
      const mean = f.t[l.name] ?? l.def ?? (l.min + l.max) / 2;   // a locus with a declared default starts there
      const v = mean + rng.gauss() * 0.035 * (l.max - l.min);
      h[i] = Math.min(l.max, Math.max(l.min, v));
    }
    for (let k = 0; k < NN_COUNT; k++) {
      const l = LOCI[NN_START + k];
      h[NN_START + k] = Math.min(l.max, Math.max(l.min, NN_TEMPLATE[k] + rng.gauss() * 0.25));
    }
    for (let k = 0; k < N_MS; k++) h[MS_START + k] = rng.pick(pools.ms[k]);
    h[L.mhc1] = rng.pick(pools.mhc1);
    h[L.mhc2] = rng.pick(pools.mhc2);
  }
  // colour morphs (fluorescent proteins and carotenoid pigments are polymorphic within species: Dove et al. 2001,
  // Alieva et al. 2008): each founder draws one morph, inherited and free to evolve from there
  if (f.morphs) {
    const m = rng.pick(f.morphs);
    for (const h of [g.a, g.b]) {
      h[L.hue] = (m[0] + rng.gauss() * 0.015 + 1) % 1; h[L.hue2] = (m[1] + rng.gauss() * 0.02 + 1) % 1;
      h[L.sat] = Math.min(1, Math.max(0.03, m[2] + rng.gauss() * 0.04)); h[L.lum] = Math.min(0.88, Math.max(0.12, m[3] + rng.gauss() * 0.03));
      h[L.finHue] = h[L.hue2];
    }
  }
  g.a[L.sex] = 0;
  g.b[L.sex] = rng.f() < 0.5 ? 1 : 0;
  return g;
}

export function founderPools(rng) {
  const ms = [];
  for (let k = 0; k < N_MS; k++) {
    const base = 12 + rng.int(20), n = 3 + rng.int(4), pool = [];
    for (let j = 0; j < n; j++) pool.push(base + rng.int(9) - 4);
    ms.push(pool);
  }
  const mk = () => { const s = new Set(); while (s.size < 4 + rng.int(3)) s.add(rng.int(64)); return [...s]; };
  return { ms, mhc1: mk(), mhc2: mk() };
}

// ---- deep phylogeny of the founders (2026-12-07). Founders model real taxa, so their real divergence times are input
// data like their body sizes. Ages in million years, approximate (TimeTree; Kumar et al. 2022). Used for pathogen host
// jumps, which fall off steeply with host phylogenetic distance (Longdon et al. 2014). Within one founder's in-tank
// lineage the genome distance does that job instead.
const TAXA = [750, ['sponge'], [680, [600, ['softcoral'], [500, ['anemone'], [480, ['zoanthid'], [400, ['acropora'], ['platygyra']]]]],
  [600, [590, [450, ['crab'], ['shrimp']], [550, [500, ['worm'], ['fanworm']], [520, ['snail'], ['bivalve']]]],
    [560, ['urchin'], [550, ['tunicate'], [120, ['prima'], [120, ['fulvus'], ['ferox']]]]]]]];
const _taxPath = new Map();
(function walk(node, path) {
  if (typeof node[0] === 'string') { _taxPath.set(node[0], path); return; }
  for (let i = 1; i < node.length; i++) walk(node[i], [...path, node]);
})(TAXA, []);
/** Divergence time (My) between two founder keys; 0 if the same or unknown. */
// M8 lineage variants hang off their template's tip: a star of congeneric/confamilial lineages, each with its own age (My)
const _varTax = new Map();
export function registerTaxon(key, tpl, ageMy) { _varTax.set(key, { tpl, age: ageMy }); }
export function founderDivergence(a, b) {
  if (a === b) return 0;
  const va = _varTax.get(a), vb = _varTax.get(b);
  if (va || vb) { const ta = va ? va.tpl : a, tb = vb ? vb.tpl : b; if (ta === tb) return Math.max(va ? va.age : 0, vb ? vb.age : 0); return founderDivergence(ta, tb); }
  const pa = _taxPath.get(a), pb = _taxPath.get(b); if (!pa || !pb) return 0;
  let age = 0; for (let i = 0; i < Math.min(pa.length, pb.length) && pa[i] === pb[i]; i++) age = pa[i][0];
  return age;
}
export const FOUNDER_KEY_BY_GENUS = () => Object.fromEntries(FOUNDERS.map(f => [f.genus + ' ' + f.epithet, f.key]));   // keyed by full name (M8: congeners share a genus)
