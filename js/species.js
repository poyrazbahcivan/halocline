// Species registry, phylogeny and speciation detection.
// A species is split when its members form two genotypic clusters (2-means on
// normalised quantitative genotypes) whose centroids are farther apart than the
// threshold in two consecutive censuses (persistent bimodality, not a blip).
import { P } from './params.js';
import { DIST_LOCI, genoVector, LOCI, L } from './genome.js';

const GENERA = ['Halocora', 'Thalassichthys', 'Pelagonectes', 'Benthochromis', 'Lithogobius', 'Phycophagus', 'Nereolabrus', 'Glaucodraco', 'Argyrosargus', 'Psammogobius', 'Lucidraco', 'Corallonectes', 'Abyssomorpha', 'Xanthichthys', 'Rhodochromis', 'Melanodraco', 'Leucolabrus', 'Aphrocora', 'Cyanonectes', 'Thalassodraco'];
const EPITHETS = {
  big: ['magnus', 'giganteus', 'robustus'], small: ['minimus', 'pusillus', 'nanus'],
  deep: ['latus', 'altus', 'orbicularis'], slender: ['gracilis', 'elongatus', 'tenuis'],
  carn: ['ferox', 'rapax', 'piscivorus'], herb: ['phycophagus', 'herbivorus', 'algivorus'], omni: ['vagus', 'varius', 'opportunus'],
  red: ['rubens', 'erythraeus', 'sanguineus'], orange: ['aurantius', 'flammeus', 'fulvus'], yellow: ['aureus', 'flavus', 'citrinus'], green: ['viridis', 'olivaceus', 'smaragdinus'],
  cyan: ['caeruleus', 'glaucus', 'thalassinus'], blue: ['cyaneus', 'azureus', 'indigo'], violet: ['violaceus', 'purpureus', 'ianthinus'],
  dark: ['niger', 'obscurus', 'fuscus'], pale: ['pallidus', 'argenteus', 'albidus'],
  bars: ['fasciatus', 'zebrinus', 'cinctus'], stripes: ['lineatus', 'vittatus', 'striatus'], spots: ['maculatus', 'punctatus', 'guttatus'],
  fork: ['furcatus', 'forcipatus'], warm: ['thermophilus', 'aestivus'], cold: ['frigidus', 'hiemalis'], hypoxic: ['anoxicus', 'hypoxicus'],
};

export class SpeciesRegistry {
  constructor(rng, log) {
    this.rng = rng; this.log = log;
    this.list = []; this.byId = new Map(); this.nextId = 1;
    this.used = new Set();
  }

  create({ parent = null, day = 0, genus = null, epithet = null, founder = false, centroid = null }) {
    const sp = {
      id: this.nextId++, parent, born: day, extinct: null, founder,
      genus: genus || (parent ? this.byId.get(parent).genus : this.rng.pick(GENERA)),
      epithet: epithet || 'sp.', name: '', count: 0, peak: 0, eggs: 0,
      centroid, genusRoot: null, color: [0.6, 0.7, 0.8], mean: {}, pending: 0, depth: parent ? this.byId.get(parent).depth + 1 : 0,
      lineage: [], biomass: 0, tl: 2,
    };
    sp.genusRoot = parent ? this.byId.get(parent).genusRoot : sp.id;
    sp.name = sp.genus + ' ' + sp.epithet;
    this.used.add(sp.name);
    this.list.push(sp); this.byId.set(sp.id, sp);
    return sp;
  }

  get(id) { return this.byId.get(id); }
  alive() { return this.list.filter(s => s.extinct === null); }

  // Name from the mean phenotype; Latin epithet chosen from the most distinctive trait.
  nameFor(mean, parentSp) {
    const c = [];
    const hueName = h => h < 0.04 ? 'red' : h < 0.1 ? 'orange' : h < 0.17 ? 'yellow' : h < 0.42 ? 'green' : h < 0.55 ? 'cyan' : h < 0.7 ? 'blue' : h < 0.88 ? 'violet' : 'red';
    const pm = parentSp.mean;
    const diff = k => (mean[k] - (pm[k] ?? mean[k]));
    if (Math.abs(diff('logMmax')) > 0.15) c.push([Math.abs(diff('logMmax')), diff('logMmax') > 0 ? 'big' : 'small']);
    if (Math.abs(diff('depthR')) > 0.04) c.push([Math.abs(diff('depthR')) * 3, diff('depthR') > 0 ? 'deep' : 'slender']);
    if (Math.abs(diff('diet')) > 0.1) c.push([Math.abs(diff('diet')) * 2, diff('diet') > 0 ? 'carn' : 'herb']);
    if (Math.abs(diff('hue')) > 0.05) c.push([Math.abs(diff('hue')) * 3, hueName(mean.hue)]);
    if (Math.abs(diff('lum')) > 0.08) c.push([Math.abs(diff('lum')) * 2, diff('lum') > 0 ? 'pale' : 'dark']);
    if (Math.abs(diff('Topt')) > 1) c.push([Math.abs(diff('Topt')) / 4, diff('Topt') > 0 ? 'warm' : 'cold']);
    if (diff('pcrit') < -8) c.push([-diff('pcrit') / 30, 'hypoxic']);
    for (const k of ['bars', 'stripes', 'spots']) if (diff(k) > 0.12) c.push([diff(k) * 2, k]);
    if (diff('fork') > 0.2) c.push([diff('fork'), 'fork']);
    c.sort((a, b) => b[0] - a[0]);
    const pool = c.length ? [c[0][1], ...(c[1] ? [c[1][1]] : [])] : ['omni'];
    for (const key of pool) for (const e of this.rng.f() < 0.5 ? EPITHETS[key] : [...EPITHETS[key]].reverse()) {
      if (!this.used.has(parentSp.genus + ' ' + e)) return e;
    }
    let k = 2; const base = EPITHETS[pool[0]][0];
    while (this.used.has(parentSp.genus + ' ' + base + k)) k++;
    return base + k;
  }

  // Census: abundance, mean phenotype, colour, extinction and speciation.
  census(fish, eggs, day) {
    const groups = new Map();
    for (const s of this.list) { s.count = 0; s.eggs = 0; s.biomass = 0; }
    for (const f of fish) {
      if (!groups.has(f.sp)) groups.set(f.sp, []);
      groups.get(f.sp).push(f);
      const s = this.byId.get(f.sp), k = f.nInd || 1; s.count += k; s.biomass += k * f.M;
    }
    for (const e of eggs) { const s = this.byId.get(e.sp); if (s) s.eggs++; }
    const events = [];
    for (const s of this.list) {
      if (s.extinct !== null) continue;
      s.peak = Math.max(s.peak, s.count);
      if (s.count === 0 && s.eggs === 0) {
        s.extinct = day;
        events.push({ type: 'extinction', sp: s, text: `${s.name} went extinct (peak ${s.peak}).` });
        continue;
      }
      const g = groups.get(s.id);
      if (!g || !g.length) continue;
      // mean phenotype & colour
      const keys = ['logMmax', 'depthR', 'diet', 'hue', 'sat', 'lum', 'Topt', 'pcrit', 'bars', 'stripes', 'spots', 'fork', 'eggE', 'ageMat', 'school', 'gape', 'prefHue', 'ornament', 'kappa', 'metab', 'irid', 'depthPref'];
      const m = {};
      for (const k of keys) { let a = 0; for (const f of g) a += f.ph[k]; m[k] = a / g.length; }
      let L_ = 0; for (const f of g) L_ += f.L; m.L = L_ / g.length;
      s.mean = m;
      s.color = hsl2rgb(hueToAngle(m.hue), 0.25 + 0.6 * m.sat, 0.35 + 0.35 * m.lum);
      // speciation check
      if (g.length >= 14) {
        const res = twoMeans(g);
        if (res && res.dist > P.speciesSplit && Math.min(res.a.length, res.b.length) >= Math.max(5, 0.12 * g.length)) {
          s.pending++;
          if (s.pending >= 2) {
            s.pending = 0;
            const minor = res.a.length < res.b.length ? res.a : res.b;
            const mm = {};
            for (const k of keys) { let a = 0; for (const f of minor) a += f.ph[k]; mm[k] = a / minor.length; }
            const ns = this.create({ parent: s.id, day });
            // genus change after deep divergence from the genus founder
            ns.epithet = this.nameFor(mm, s);
            if (s.depth >= 2 && this.rng.f() < 0.35) { ns.genus = this.freshGenus(); ns.genusRoot = ns.id; }
            ns.name = ns.genus + ' ' + ns.epithet; this.used.add(ns.name);
            ns.mean = mm;
            for (const f of minor) f.sp = ns.id;
            const ids = new Set(minor.map(f => f.id));
            for (const e of eggs) if (ids.has(e.mom)) e.sp = ns.id;
            ns.count = minor.length; s.count -= minor.length;
            events.push({ type: 'speciation', sp: ns, parent: s, text: `Speciation: ${ns.name} diverged from ${s.name} (D = ${res.dist.toFixed(3)}, n = ${minor.length}).` });
          }
        } else s.pending = 0;
      }
    }
    return events;
  }

  freshGenus() {
    const taken = new Set(this.list.map(s => s.genus));
    const free = GENERA.filter(g => !taken.has(g));
    return free.length ? this.rng.pick(free) : this.rng.pick(GENERA) + 'opsis';
  }
}

const vecBuf = new Map();
function twoMeans(group) {
  // genotype vector = quantitative loci + (when grown from a developmental genome) the body-plan vector, so a
  // lineage that splits into two body plans is recognised as two species even if its physiology loci overlap
  const nM = group[0].morph ? group[0].morph.length : 0;
  const n = group.length, D = DIST_LOCI.length + nM;
  const V = group.map(f => {
    let v = vecBuf.get(f.id);
    if (!v || v.length !== D) {
      v = new Float32Array(D); genoVector(f.g, v);
      if (nM) for (let k = 0; k < nM; k++) v[DIST_LOCI.length + k] = (f.morph?.[k] || 0) * 0.5;
      vecBuf.set(f.id, v); if (vecBuf.size > 4000) vecBuf.clear();
    }
    return v;
  });
  const dist2 = (a, b) => { let s = 0; for (let k = 0; k < D; k++) { const d = a[k] - b[k]; s += d * d; } return s; };
  // farthest-point seeding
  let a = 0, best = -1;
  for (let i = 1; i < n; i++) { const d = dist2(V[0], V[i]); if (d > best) { best = d; a = i; } }
  let b = 0; best = -1;
  for (let i = 0; i < n; i++) { const d = dist2(V[a], V[i]); if (d > best) { best = d; b = i; } }
  let ca = Float32Array.from(V[a]), cb = Float32Array.from(V[b]);
  let asg = new Uint8Array(n);
  for (let it = 0; it < 8; it++) {
    for (let i = 0; i < n; i++) asg[i] = dist2(V[i], ca) <= dist2(V[i], cb) ? 0 : 1;
    const na = new Float32Array(D), nb = new Float32Array(D); let ka = 0, kb = 0;
    for (let i = 0; i < n; i++) { const t = asg[i] ? nb : na; for (let k = 0; k < D; k++) t[k] += V[i][k]; if (asg[i]) kb++; else ka++; }
    if (!ka || !kb) return null;
    for (let k = 0; k < D; k++) { na[k] /= ka; nb[k] /= kb; }
    ca = na; cb = nb;
  }
  const A = [], B = [];
  for (let i = 0; i < n; i++) (asg[i] ? B : A).push(group[i]);
  return { a: A, b: B, dist: Math.sqrt(dist2(ca, cb) / D) };
}
export function clearVecCache(id) { vecBuf.delete(id); }

export function hueToAngle(h) { return (h * 0.92) % 1; }   // non-cyclic genetic hue spans red → violet
export function hsl2rgb(h, s, l) {
  const k = n => (n + h * 12) % 12, a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}
export const rgbCss = (c, a = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
