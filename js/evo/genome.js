// Developmental genome: a variable-length, diploid genome in which genes can be gained, duplicated,
// repurposed and lost, so body plans themselves can evolve (ROADMAP: open-ended evolution).
//
// Every gene has a permanent id (an "innovation number", as in NEAT; Stanley & Miikkulainen 2002) so that
// homologous genes line up during meiosis even when two genomes differ in length and order.
//
// Gene types
//   axis  (exactly one id: AXIS_ID) body-axis plan: segment count, elongation, taper, flattening, symmetry, size
//   mod   a module (body part) definition: kind, 8 shape/material parameters, children (ids of other mod genes),
//         repetition and mirroring. Segment-type modules are what Hox genes choose between along the axis.
//   hox   positional regulator: activates a target segment module around axial position pos (Gaussian, width w)
//   node  hidden neuron (bias, activation function)
//   conn  synapse between two neural endpoints (ports or nodes): weight, enabled, Hebbian plasticity rate
//
// Expression of a diploid genome: union of both haplotypes by id. Present on both: numeric fields averaged
// (additive), enabled if either is enabled. Present on one: expressed from that copy (structural presence is
// dominant). This is the usual additive / presence-dominant simplification for quantitative and structural genes.

export const AXIS_ID = 1;

// module kinds. SEG is the only kind that occupies the body axis; all others attach to a parent module.
export const KIND = ['SEG', 'FIN', 'LIMB', 'JAW', 'TENT', 'EYE', 'ANT', 'GILL', 'SHELL', 'SPINE', 'HOLD', 'FILT'];
export const K = Object.fromEntries(KIND.map((k, i) => [k, i]));

// meaning of the 8 module parameters per kind (all stored in [0, 1]; develop/biomech map them to physical ranges)
export const PARAM_NAMES = {
  SEG: ['width', 'height', 'length', 'muscle', 'armour', 'stiffness', 'pigment', 'gonad'],
  FIN: ['area', 'aspect', 'stiffness', 'muscle', 'position', 'angle', 'pigment', 'spines'],
  LIMB: ['length', 'thickness', 'joints', 'muscle', 'position', 'claw', 'pigment', 'armour'],
  JAW: ['size', 'strength', 'protrusion', 'teeth', 'position', 'beak', 'pigment', 'venom'],
  TENT: ['length', 'count', 'sting', 'muscle', 'position', 'sticky', 'pigment', 'symbiont'],
  EYE: ['size', 'acuity', 'colour', 'stalk', 'position', 'motion', 'pigment', 'uv'],
  ANT: ['length', 'chemo', 'mechano', 'count', 'position', 'electro', 'pigment', 'thermo'],
  GILL: ['area', 'efficiency', 'exposed', 'pump', 'position', 'filter', 'pigment', 'cover'],
  SHELL: ['coverage', 'thickness', 'calcite', 'hinge', 'position', 'ornament', 'pigment', 'spines'],
  SPINE: ['length', 'density', 'venom', 'mobility', 'position', 'barb', 'pigment', 'erect'],
  HOLD: ['strength', 'area', 'cement', 'retract', 'position', 'burrow', 'pigment', 'stalk'],
  FILT: ['area', 'mesh', 'pump', 'mucus', 'position', 'retract', 'pigment', 'cilia'],
};
export const NP = 8;

const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;

// ------------------------------------------------------------------ innovation registry (persisted with the sim)
export class Innovation {
  constructor(start = 1000) { this.next = start; }
  id() { return this.next++; }
}

// ------------------------------------------------------------------ gene constructors
export const axisGene = (o = {}) => ({ id: AXIS_ID, t: 'axis', on: true,
  nSeg: o.nSeg ?? 0.35,      // 0..1 -> 1..24 segments
  elong: o.elong ?? 0.5,     // length / depth
  taper: o.taper ?? 0.5,     // anterior-posterior taper
  flat: o.flat ?? 0.3,       // 0 laterally compressed (fish) .. 1 dorsoventrally flattened (ray, crab)
  radial: o.radial ?? 0,     // 0 bilateral .. 1 radial symmetry (urchin, anemone)
  size: o.size ?? 0.5,       // log10 adult mass, mapped -2.5 .. +3.5 g
  grad: o.grad ?? 0.5,       // steepness of the anterior-posterior morphogen gradient
  gut: o.gut ?? 0.4,         // relative gut length: long guts digest plants and detritus, short guts suit meat
});
export const modGene = (id, kind, p = [], o = {}) => ({ id, t: 'mod', on: true, k: K[kind] ?? kind,
  p: Float32Array.from({ length: NP }, (_, i) => clamp01(p[i] ?? 0.5)),
  ch: o.ch ? o.ch.slice() : [], rep: o.rep ?? 1, sym: o.sym ?? true });
// organ gene (master plan A1): growth recipe + tissue logits (base, tip) + gland product; see js/evo/organ.js
export const orgGene = (id, o, x = {}) => ({ id, t: 'org', on: true,
  g: Float32Array.from(o.g), a: Float32Array.from(o.a), tb: Float32Array.from(o.tb), tt: Float32Array.from(o.tt), gp: Float32Array.from(o.gp),
  ch: x.ch ? x.ch.slice() : [], rep: x.rep ?? 1, sym: x.sym ?? true });
export const kindName = g => g.t === 'org' ? 'organ' : KIND[g.k];
export const hoxGene = (id, tgt, pos, w = 0.15, s = 1) => ({ id, t: 'hox', on: true, tgt, pos, w, s });
// CTRNN neuron time constants, seconds: new neurons start at a fast membrane value (Koch 1999: ~10-30 ms); evolution can
// slow them to behavioural integrators (seconds to minutes; e.g. goldfish oculomotor integrator ~20 s, Seung 2000).
export const TAU0 = 0.02, TAU_MIN = 0.005, TAU_MAX = 120;
export const nodeGene = (id, bias = 0, act = 0) => ({ id, t: 'node', on: true, bias, act });
export const connGene = (id, from, to, w, plast = 0) => ({ id, t: 'conn', on: true, from, to, w, plast });

const cloneGene = g => {
  const c = { ...g };
  if (g.p) c.p = g.p.slice();
  if (g.t === 'org') { c.g = g.g.slice(); c.a = g.a.slice(); c.tb = g.tb.slice(); c.tt = g.tt.slice(); c.gp = g.gp.slice(); }
  if (g.ch) c.ch = g.ch.slice();
  return c;
};
const sortById = genes => genes.sort((a, b) => a.id - b.id);

// ------------------------------------------------------------------ expression
const ORG_ARR = ['g', 'a', 'tb', 'tt', 'gp'];
const NUM = { axis: ['nSeg', 'elong', 'taper', 'flat', 'radial', 'size', 'grad', 'gut'], hox: ['pos', 'w', 's'], node: ['bias'], conn: ['w', 'plast'] };

/** Express a diploid genome {a: [genes], b: [genes]} into one effective gene list (sorted by id). */
export function express(g) {
  const out = [];
  const A = g.a, B = g.b;
  let i = 0, j = 0;
  while (i < A.length || j < B.length) {
    const ga = A[i], gb = B[j];
    if (gb === undefined || (ga !== undefined && ga.id < gb.id)) { out.push(ga); i++; continue; }
    if (ga === undefined || gb.id < ga.id) { out.push(gb); j++; continue; }
    // homologous pair
    const e = cloneGene(ga);
    e.on = ga.on || gb.on;
    if (ga.t === 'org') {
      for (const f of ORG_ARR) { const x = e[f], y = gb[f]; for (let k = 0; k < x.length; k++) x[k] = 0.5 * (ga[f][k] + y[k]); }
      e.rep = Math.round(0.5 * (ga.rep + gb.rep)); e.ch = [...new Set([...ga.ch, ...gb.ch])]; e.sym = ga.sym || gb.sym;
    } else if (ga.t === 'mod') {
      for (let k = 0; k < NP; k++) e.p[k] = 0.5 * (ga.p[k] + gb.p[k]);
      if (gb.k !== ga.k) e.k = ga.on ? ga.k : gb.k;                 // kind alleles: first enabled copy wins
      e.rep = Math.round(0.5 * (ga.rep + gb.rep));
      e.ch = [...new Set([...ga.ch, ...gb.ch])];
      e.sym = ga.sym || gb.sym;
    } else if (ga.t === 'conn' || ga.t === 'hox' || ga.t === 'node' || ga.t === 'axis') {
      for (const f of NUM[ga.t]) e[f] = 0.5 * (ga[f] + gb[f]);
      if (ga.t === 'axis' && (ga.gate !== undefined || gb.gate !== undefined)) e.gate = 0.5 * ((ga.gate ?? gb.gate) + (gb.gate ?? ga.gate));
      if (ga.t === 'axis' && (ga.cns !== undefined || gb.cns !== undefined)) e.cns = 0.5 * ((ga.cns ?? gb.cns) + (gb.cns ?? ga.cns));
      if (ga.t === 'axis' && (ga.muc !== undefined || gb.muc !== undefined)) e.muc = 0.5 * ((ga.muc ?? gb.muc) + (gb.muc ?? ga.muc));
      if (ga.t === 'node') { e.act = ga.act; if (ga.tauS !== undefined || gb.tauS !== undefined) e.tauS = Math.sqrt((ga.tauS ?? gb.tauS) * (gb.tauS ?? ga.tauS)); }
      if (ga.t === 'hox') e.tgt = ga.on ? ga.tgt : gb.tgt;
    }
    out.push(e); i++; j++;
  }
  return out;
}

// ------------------------------------------------------------------ meiosis
/**
 * One gamete from a diploid genome. Genes are ordered by id (ids act as map positions: genes that arose
 * together sit together, so co-adapted complexes tend to be inherited together). Crossovers are Poisson
 * along the union of ids; at each id the gamete takes the gene carried on the current strand, or nothing if that
 * strand lacks it (presence/absence polymorphism).
 */
export function meiosis(g, rng, mapLen = 1.5) {
  const A = g.a, B = g.b, out = [];
  let i = 0, j = 0, strand = rng.f() < 0.5 ? 0 : 1, n = 0;
  const total = A.length + B.length || 1;
  const pX = mapLen / total * 2;                                   // per-gene crossover probability
  while (i < A.length || j < B.length) {
    const ga = A[i], gb = B[j];
    let id;
    if (gb === undefined || (ga !== undefined && ga.id < gb.id)) id = ga.id;
    else if (ga === undefined || gb.id < ga.id) id = gb.id;
    else id = ga.id;
    if (n++ > 0 && rng.f() < pX) strand ^= 1;
    const fromA = ga && ga.id === id, fromB = gb && gb.id === id;
    const pick = strand === 0 ? (fromA ? ga : null) : (fromB ? gb : null);
    // genes are shared with the parent (copy-on-write: mutate() copies a gene before changing it), so siblings,
    // eggs and parents hold one object per unchanged allele; RAM and save size scale with new alleles, not with copies
    if (id === AXIS_ID) out.push(pick || ga || gb);                   // the axis gene is never lost
    else if (pick) out.push(pick);
    if (fromA) i++; if (fromB) j++;
  }
  return out;
}

// ------------------------------------------------------------------ mutation
// Rates are per gamete (most operators) or per gene (point mutation). They are exposed in params.js (evoMut*).
export const MUT = {
  point: 0.08,        // per gene: Gaussian nudge of numeric fields
  sigma: 0.06,        // nudge size (parameters live in [0,1])
  bigJump: 0.03,      // fraction of point mutations that are large (heavy tail)
  dupMod: 0.012,      // duplicate a module gene (gene duplication -> new part that can diverge)
  kindSwap: 0.003,    // homeotic re-specification: a module changes kind (fin -> limb, gill -> filter ...)
  addChild: 0.01,     // attach an existing module as an extra child of another
  dropChild: 0.008,   // detach a child
  repChange: 0.02,    // change repetition count of a module
  dupHox: 0.008,      // duplicate a Hox gene (with a shifted position)
  retarget: 0.006,    // Hox gene switches its target segment module
  newSegMod: 0.004,
  // organ genes (master plan A1): co-option is drift on a copy
  geoSigma: 0.04,     // shape and attachment drift (point mutation on an organ gene)
  tisSigma: 0.15,     // tissue logit drift
  tisGain: 0.006,     // per gamete: a tissue absent from an organ appears at ~5 % (new cell type recruited)
  tisShift: 0.004,    // per gamete: base and tip tissue composition move toward or away from each other   // a duplicated segment module that a new Hox gene places somewhere on the axis
  delGene: 0.004,     // delete a random non-axis gene
  toggle: 0.01,       // silence or re-enable a gene
  addConn: 0.05,      // new synapse
  addNode: 0.02,      // split a synapse with a new neuron
};

function nudge(v, rng, mult) {
  const big = rng.f() < MUT.bigJump;
  return v + rng.gauss() * MUT.sigma * mult * (big ? 6 : 1);
}

/**
 * Mutate a haplotype in place. `ports(genes)` must return the neural endpoints the body grown from these genes
 * would expose (so new synapses connect things that exist). Returns a list of structural events (for the log).
 */
export function mutate(h, rng, innov, ports, mult = 1) {
  const ev = [];
  const r = p => rng.f() < p * mult;
  // copy-on-write: genes may be shared with parents and siblings (meiosis does not copy). own(g) swaps a private copy
  // into h and into every view array below, so later operators read exactly what in-place mutation would have left.
  const fresh = new Set(), views = [];
  const own = g => {
    if (fresh.has(g)) return g;
    const c = cloneGene(g); fresh.add(c);
    const i = h.indexOf(g); if (i >= 0) h[i] = c;
    for (const v of views) { const j = v.indexOf(g); if (j >= 0) v[j] = c; }
    return c;
  };
  // point mutations
  for (let gi = 0; gi < h.length; gi++) {
    if (!r(MUT.point)) continue;
    const g = own(h[gi]);
    if (g.t === 'mod') { const k = rng.int(NP); g.p[k] = clamp01(nudge(g.p[k], rng, 1)); }
    else if (g.t === 'org') {
      const u = rng.f(), big = rng.f() < MUT.bigJump ? 6 : 1;
      if (u < 0.45) { const k = rng.int(12); g.g[k] = clamp01(g.g[k] + rng.gauss() * MUT.geoSigma * big); }
      else if (u < 0.6) { const k = rng.int(4); g.a[k] = clamp01(g.a[k] + rng.gauss() * MUT.geoSigma * big); }
      else if (u < 0.95) { const arr = rng.f() < 0.5 ? g.tb : g.tt, k = rng.int(arr.length); arr[k] = Math.max(-16, Math.min(4, arr[k] + rng.gauss() * MUT.tisSigma * big * 3)); }
      else { const k = rng.int(5); g.gp[k] = clamp01(g.gp[k] + rng.gauss() * MUT.geoSigma * big); }
    }
    else if (g.t === 'axis') {
      // the legacy-gate gene (P5, organ genomes only) takes a quarter of the axis point mutations; module genomes have
      // no gate, so their random stream is unchanged
      if (g.gate !== undefined && rng.f() < 0.25) g.gate = clamp01(nudge(g.gate, rng, 1));
      else if (g.muc !== undefined && rng.f() < 0.15) g.muc = clamp01(nudge(g.muc, rng, 1));   // mucus signature (P6 sting tolerance)
      else if (g.cns !== undefined && g.cns >= 0.02 && rng.f() < 0.2) g.cns = Math.max(0.02, clamp01(nudge(g.cns, rng, 1)));   // CNS size (P5); a lost nervous system does not re-evolve by drift
      else { const f = rng.pick(NUM.axis); g[f] = clamp01(nudge(g[f], rng, 1)); }
    }
    else if (g.t === 'hox') { g.pos = clamp01(nudge(g.pos, rng, 1)); g.s = Math.max(0, nudge(g.s, rng, 2)); g.w = Math.min(0.6, Math.max(0.03, nudge(g.w, rng, 0.5))); }
    else if (g.t === 'node') {
      // CTRNN time constant in seconds (P5 C1, organ genomes only): log-normal steps within TAU_MIN..TAU_MAX
      if (g.tauS !== undefined && rng.f() < 0.3) g.tauS = Math.min(TAU_MAX, Math.max(TAU_MIN, g.tauS * Math.exp(rng.gauss() * 0.5)));
      else g.bias = nudge(g.bias, rng, 6);
    }
    else if (g.t === 'conn') { if (rng.f() < 0.1) g.w = rng.gauss(); else g.w = nudge(g.w, rng, 6); if (rng.f() < 0.2) g.plast = Math.max(-0.5, Math.min(0.5, nudge(g.plast, rng, 1))); }
  }
  const mods = h.filter(g => g.t === 'mod' || g.t === 'org');
  const orgs = h.filter(g => g.t === 'org');
  views.push(mods, orgs);
  if (orgs.length && r(MUT.tisGain)) {              // recruit a cell type the organ lacks (logit near the floor -> ~5 %)
    const o0 = rng.pick(orgs), tip = rng.f() >= 0.5, arr0 = tip ? o0.tt : o0.tb, k = rng.int(arr0.length);
    let mx = -Infinity; for (const v of arr0) mx = Math.max(mx, v);
    if (arr0[k] < mx - 4) { const o = own(o0); (tip ? o.tt : o.tb)[k] = mx - 2.5; ev.push('organ gained a tissue'); }
  }
  const segMods = mods.filter(g => g.k === K.SEG);
  const hoxes = h.filter(g => g.t === 'hox');
  views.push(segMods, hoxes);
  if (orgs.length && r(MUT.tisShift)) {             // base and tip tissue converge or diverge
    const o = own(rng.pick(orgs)), s = rng.f() < 0.5 ? 0.3 : -0.3;
    for (let k = 0; k < o.tb.length; k++) { const m = 0.5 * (o.tb[k] + o.tt[k]), d = 0.5 * (o.tt[k] - o.tb[k]) * (1 - s); o.tb[k] = m - d; o.tt[k] = m + d; }
  }
  // gene duplication: a module is copied under a new id; its parent(s) gain the copy as an extra child,
  // and synapses that touched the original's ports are copied to the duplicate's ports.
  if (mods.length && r(MUT.dupMod)) {
    const src = rng.pick(mods.filter(m => m.k !== K.SEG).length ? mods.filter(m => m.k !== K.SEG) : mods);
    const d = cloneGene(src); d.id = innov.id(); h.push(d); fresh.add(d);
    const parents = mods.filter(m => m.ch.includes(src.id));
    if (parents.length) own(rng.pick(parents)).ch.push(d.id);
    else if (segMods.length) own(rng.pick(segMods)).ch.push(d.id);
    for (const c of h.filter(g => g.t === 'conn' && (portOwner(g.from) === src.id || portOwner(g.to) === src.id))) {
      const cc = cloneGene(c); cc.id = innov.id();
      if (portOwner(cc.from) === src.id) cc.from = rehome(cc.from, d.id);
      if (portOwner(cc.to) === src.id) cc.to = rehome(cc.to, d.id);
      h.push(cc);
    }
    ev.push(`duplicated ${kindName(src)} module`);
  }
  // homeotic re-specification
  if (mods.length && r(MUT.kindSwap)) {
    const m = rng.pick(mods.filter(x => x.k !== K.SEG).length ? mods.filter(x => x.k !== K.SEG) : mods);
    if (m.t === 'mod' && m.k !== K.SEG) { const old = m.k, k = 1 + rng.int(KIND.length - 1); if (k !== old) { own(m).k = k; ev.push(`${KIND[old]} became ${KIND[k]}`); } }
  }
  if (mods.length > 1 && r(MUT.addChild)) {
    const p = rng.pick(mods), c = rng.pick(mods.filter(x => x.k !== K.SEG && x.id !== p.id && !x.ch.includes(p.id)));
    if (c && !p.ch.includes(c.id) && p.ch.length < 6) { own(p).ch.push(c.id); ev.push(`new ${kindName(c)} on ${kindName(p)}`); }
  }
  if (r(MUT.dropChild)) { const p = rng.pick(mods.filter(m => m.ch.length)); if (p) { const c = own(p).ch.splice(rng.int(p.ch.length), 1)[0]; const cm = mods.find(m => m.id === c); ev.push(`lost ${cm ? kindName(cm) : 'a part'} from ${kindName(p)}`); } }
  if (mods.length && r(MUT.repChange)) { const m = rng.pick(mods), rep = Math.max(1, Math.min(12, m.rep + (rng.f() < 0.5 ? -1 : 1))); if (rep !== m.rep) own(m).rep = rep; }
  if (hoxes.length && r(MUT.dupHox)) { const s = rng.pick(hoxes), d = cloneGene(s); d.id = innov.id(); d.pos = clamp01(s.pos + rng.gauss() * 0.15); h.push(d); fresh.add(d); }
  if (hoxes.length && segMods.length > 1 && r(MUT.retarget)) { const x = rng.pick(hoxes); own(x).tgt = rng.pick(segMods).id; ev.push('Hox gene retargeted'); }
  if (segMods.length && r(MUT.newSegMod)) {
    const s = rng.pick(segMods), d = cloneGene(s); d.id = innov.id(); h.push(d); fresh.add(d);
    h.push(hoxGene(innov.id(), d.id, rng.f(), 0.08 + rng.f() * 0.15, 0.8 + rng.f()));
    ev.push('new segment identity');
  }
  if (r(MUT.delGene)) {
    const cand = h.filter(g => g.id !== AXIS_ID && !(g.t === 'mod' && g.k === K.SEG && segMods.length < 2));
    if (cand.length) { const g = rng.pick(cand); h.splice(h.indexOf(g), 1); if (g.t === 'mod' || g.t === 'org') ev.push(`lost ${kindName(g)} gene`); }
  }
  if (r(MUT.toggle)) { const cand = h.filter(g => g.id !== AXIS_ID); if (cand.length) { const g = rng.pick(cand); own(g).on = !g.on; } }
  // neural structure
  if (r(MUT.addConn)) {
    const pr = ports(h), nodes = h.filter(g => g.t === 'node' && g.on).map(g => nodeRef(g.id));
    const srcs = [...pr.inputs.map(p => p.ref), ...nodes], dsts = [...pr.outputs.map(p => p.ref), ...nodes];
    if (srcs.length && dsts.length) h.push(connGene(innov.id(), rng.pick(srcs), rng.pick(dsts), rng.gauss() * 0.8, rng.f() < 0.2 ? rng.gauss() * 0.05 : 0));
  }
  if (r(MUT.addNode)) {
    const cs = h.filter(g => g.t === 'conn' && g.on);
    if (cs.length) {
      const c = rng.pick(cs), n = nodeGene(innov.id(), 0, rng.int(3));
      if (h.some(g => g.t === 'axis' && g.gate !== undefined)) n.tauS = TAU0;    // organ genomes: CTRNN neurons
      own(c).on = false;
      h.push(n, connGene(innov.id(), c.from, nodeRef(n.id), 1), connGene(innov.id(), nodeRef(n.id), c.to, c.w));
    }
  }
  sortById(h);
  return ev;
}

// ------------------------------------------------------------------ neural endpoint references
// A port reference encodes (owner module id or 0 for the core body, port index): owner * 64 + index, as a number.
// Hidden nodes are referenced as -id so they never collide with ports.
export const portRef = (owner, idx) => owner * 64 + idx;
export const portOwner = ref => ref >= 0 ? Math.floor(ref / 64) : -1;
const rehome = (ref, owner) => portRef(owner, ref % 64);
export const nodeRef = id => -id;

// ------------------------------------------------------------------ genetic distance (for species clustering)
/** Distance between two expressed genomes: structural (genes present in one only) + parametric differences. */
export function distance(ea, eb) {
  let i = 0, j = 0, dis = 0, n = 0, par = 0, m = 0;
  while (i < ea.length || j < eb.length) {
    const a = ea[i], b = eb[j];
    if (b === undefined || (a !== undefined && a.id < b.id)) { if (a.t !== 'conn' && a.t !== 'node') dis++; else dis += 0.2; i++; n++; continue; }
    if (a === undefined || b.id < a.id) { if (b.t !== 'conn' && b.t !== 'node') dis++; else dis += 0.2; j++; n++; continue; }
    if (a.t === 'org') { for (let k = 0; k < 12; k++) par += Math.abs(a.g[k] - b.g[k]); for (let k = 0; k < 12; k++) par += Math.min(1, Math.abs(a.tb[k] - b.tb[k]) / 4 + Math.abs(a.tt[k] - b.tt[k]) / 4); m += 24; }
    else if (a.t === 'mod') { for (let k = 0; k < NP; k++) par += Math.abs(a.p[k] - b.p[k]); m += NP; if (a.k !== b.k) dis += 1; }
    else if (a.t === 'axis') { for (const f of NUM.axis) par += Math.abs(a[f] - b[f]); m += NUM.axis.length; }
    else if (a.t === 'conn') { par += Math.min(1, Math.abs(a.w - b.w) / 4) * 0.2; m += 0.2; }
    i++; j++; n++;
  }
  return dis / Math.max(1, n) * 3 + (m ? par / m : 0);
}

export const cloneHaplotype = h => h.map(cloneGene);
