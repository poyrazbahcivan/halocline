// Founder translation (master plan A4): each current named part, with its 8 kind-specific parameters q, is
// expressed as an organ recipe + tissue composition. This is the ONLY place that knows the old kinds; it exists
// for shadow-mode calibration now and for the one-time genome migration at the P2 switch-over (persist.js).
// Rule (master plan): if a founder's capabilities do not match, change these recipes, never the physics.
import { K, TAU0, TAU_MAX } from './genome.js';
import { encode, tissues, softmax, toLogits } from './organ.js';
import { orgGene } from './genome.js';

const att = (pos, az, elev, fwd) => Float32Array.from([pos, az, elev, fwd]);
const gp = (tox, muc) => Float32Array.from([tox, muc, 0, 0, 0]);

/** {g, a, tb, tt} (tissue fractions) for a developed part {k, p}. */
export function partToOrgan(k, q) {
  switch (k) {
    case K.FIN: {        // area, aspect, stiffness, muscle, position, angle, pigment, spines
      const Ap = 0.02 * (0.2 + q[0]) ** 2, AR = 0.3 + 3 * q[1], len = Math.sqrt(AR * Ap), r = Ap / (len * 2 * 2.8);
      return { g: encode({ len, r0: r, rT: r, flat: 0.9 }), a: att(q[4], 0.5, q[5], 0.2),
        tb: tissues({ MUS: 0.05 + 0.25 * q[3], MIN: 0.25 * q[2], CHR: 0.1 * q[6] }), tt: tissues({ MIN: 0.3 * q[2] + 0.3 * q[7], CHR: 0.1 * q[6] }) };
    }
    case K.LIMB: {       // length, thickness, joints, muscle, position, claw, pigment, armour
      const r0 = 0.012 + 0.03 * q[1];
      return { g: encode({ len: 0.1 + q[0], r0, rT: r0 * 0.6, swell: q[5], joints: 1 + Math.round(3 * q[2]) }), a: att(q[4], 0.85, 0.3, 0.5),
        tb: tissues({ MUS: 0.4 * (0.3 + q[3]) / 1.3, MIN: 0.2 + 0.3 * q[7], CHR: 0.05 * q[6] }), tt: tissues({ MUS: 0.1, MIN: 0.2 + 0.3 * q[7] + 0.4 * q[5] }) };
    }
    case K.JAW: {        // size, strength, protrusion, teeth, position, beak, pigment, venom
      const r0 = 0.02 * (0.2 + q[0]);
      return { g: encode({ len: 0.05 + 0.3 * q[0], r0, rT: r0 * (1 - 0.9 * q[3]), flat: q[5], joints: 1 }), a: att(q[4], 0.5, 0.5, 0.7 + 0.3 * q[2]),
        tb: tissues({ MUS: 0.5 * (0.2 + q[1]) / 1.2, MIN: 0.3, GLA: 0.3 * q[7] }), tt: tissues({ MIN: 0.9 }), gp: gp(1, 0) };
    }
    case K.TENT: {       // length, count, sting, muscle, position, sticky, pigment, symbiont
      const r0 = 0.002 + 0.02 * q[1], per = Math.min(2.5, Math.max(0.4, 0.012 / r0));   // per unit surface: cilia and symbionts do not scale with crown thickness
      return { g: encode({ len: 0.05 + 0.5 * q[0], r0, rT: r0 * 0.3 }), a: att(q[4], 0, 0.8, 0.5),
        tb: tissues({ MUS: 0.4 * q[3], SYM: 0.3 * q[7] * per, CHR: 0.05 * q[6] }), tt: tissues({ GLA: 0.4 * q[2], CIL: 0.3 * q[5] * per, SYM: 0.15 * q[7] * per }), gp: gp(1, 0) };
    }
    case K.EYE: {        // size, acuity, colour, stalk, position, motion, pigment, uv
      const rT = 0.001 + 0.035 * q[0];
      return { g: encode({ len: 0.01 + 0.04 * q[0] + 0.15 * q[3], r0: rT, rT, hollow: 0.3 + 0.6 * q[1], open: true }), a: att(q[4], 0.3, q[3], 0.6),
        tb: tissues({ LIN: 0.2, NRV: 0.1 + 0.05 * q[1] }), tt: tissues({ PHO: 0.7, NRV: 0.1 }) };
    }
    case K.ANT: {        // length, chemo, mechano, count, position, electro, pigment, thermo
      return { g: encode({ len: 0.05 + 0.6 * q[0], r0: 0.004, rT: 0.0015, curv: 0.3 }), a: att(q[4], 0.2, 0.6, 0.9),
        tb: tissues({ MUS: 0.1, NRV: 0.05 }), tt: tissues({ CHE: 0.45 * q[1], MEC: 0.45 * q[2], NRV: 0.05 }) };
    }
    case K.GILL: {       // area, efficiency, exposed, pump, position, filter, pigment, cover
      const r0 = 0.006 * (1.4 - q[1]);
      return { g: encode({ len: 0.03 + 0.12 * (0.2 + q[0]), r0, rT: r0 * 0.5, branch: 3, bAng: 0.6 }), a: att(q[4], 0.5, 0.3 + 0.4 * q[2], 0.3),
        tb: tissues({ LIN: 0.5, MUS: 0.3 * q[3] }), tt: tissues({ LIN: 0.6, CIL: 0.375 * q[5] }) };
    }
    case K.SHELL: {      // coverage, thickness, calcite, hinge, position, ornament, pigment, spines
      const r0 = 0.03 * (0.3 + q[1]);
      return { g: encode({ len: 0.01 + 0.6 * q[0], r0, rT: r0, swell: 0.4 * q[5], flat: 1, curv: 0.4 }), a: att(q[4], 0, 0.05, 0.3),
        tb: tissues({ MIN: 0.6 * (0.4 + q[2]) / 1.4, CHR: 0.05 * q[6] }), tt: tissues({ MIN: 0.6 * (0.4 + q[2]) / 1.4 + 0.2 * q[7] }) };
    }
    case K.SPINE: {      // length, density, venom, mobility, position, barb, pigment, erect
      const r0 = 0.002 + 0.015 * q[1];
      return { g: encode({ len: 0.02 + 0.4 * q[0], r0, rT: r0 * 0.05, joints: q[3] > 0.5 ? 1 : 0 }), a: att(q[4], 0.1, 0.4 + 0.5 * q[7], 0.3),
        tb: tissues({ MIN: 0.7, MUS: 0.1 * q[3] }), tt: tissues({ MIN: 0.5, GLA: 0.5 * q[2] }), gp: gp(1, 0) };
    }
    case K.HOLD: {       // strength, area, cement, retract, position, burrow, pigment, stalk
      const r0 = 0.03 * Math.sqrt((0.3 + q[1]) / (1 + 2 * (1 - q[5])) * 2.8);   // contact area ∝ r0²(1+2 flat) ∝ pad area gene
      return { g: encode({ len: 0.03 + 0.3 * q[7], r0, rT: r0 * (1 - 0.9 * q[5]), flat: 1 - q[5] }), a: att(q[4], 1, 0, 0.5),
        tb: tissues({ MUS: 0.4 * q[0], GLA: 0.4 * (0.5 + q[2]) / 1.5 }), tt: tissues({ GLA: 0.3 * (0.5 + q[2]) / 1.5, MUS: 0.05 + 0.55 * q[5] }), gp: gp(0, 1) };
    }
    case K.FILT: {       // area, mesh, pump, mucus, position, retract, pigment, cilia
      const r0 = 0.011;                               // fan width fixed; area grows with length (filter area gene)
      return { g: encode({ len: 0.3 * (0.2 + q[0]), r0, rT: r0 * 0.6, flat: 0.85, branch: 2, bAng: q[1] * Math.PI / 2 }), a: att(q[4], 0.1, 0.7, 0.5),
        tb: tissues({ CIL: 0.115 * (0.3 + q[2]) / 1.3, GLA: 0.2 * q[3], SYM: 0.12 * q[7] }), tt: tissues({ CIL: 0.27 * (0.3 + q[2]) / 1.3, GLA: 0.2 * q[3] }), gp: gp(0, 1) };
    }
    default: return null;
  }
}

/** Organs of a developed body: one per part, keeping the developmental placement (segment x, depth, side). */
export function organsOf(body) {
  const out = [];
  for (const p of body.parts) {
    const o = p.org ? { g: p.org.g, a: p.org.a, tb: softmax(p.org.tb), tt: softmax(p.org.tt), gp: p.org.gp } : partToOrgan(p.k, p.p);
    if (o) out.push({ gp: gp(0, 0), ...o, x: p.x, depth: p.depth, side: p.side, parent: p.parent, gene: p.gene });
  }
  return out;
}

// ------------------------------------------------------------------ genome migration (P2 switch-over)
// Old module ports -> tissue port slots (develop.ORG_IN/ORG_OUT): input slots PHO 0-4, CHE 5-6, MEC 7, LIN 8, CIL 9, MEC 10;
// outputs MUS 32, GLA 33, CHR 34. Only the core ports drive behaviour today, so this mapping only keeps evolved
// wiring meaningful where a sensible equivalent exists.
const IN_MAP = { [K.EYE]: [0, 1, 2, 3, 4], [K.ANT]: [5, 6, 7], [K.GILL]: [8], [K.TENT]: [7], [K.FILT]: [9], [K.LIMB]: [7] };
/** Convert one haplotype: every non-segment module gene becomes an organ gene with the same id (deterministic, no RNG). */
export function migrateHaplotype(h) {
  const kindOf = new Map(h.filter(g => g.t === 'mod').map(g => [g.id, g.k]));
  const remap = ref => {
    if (ref < 0) return ref;
    const own = Math.floor(ref / 64), idx = ref % 64, k = kindOf.get(own);
    if (own === 0 || k === undefined || k === K.SEG) return ref;
    if (idx >= 32) return own * 64 + 32;                     // every effector maps to the organ's muscle output
    const m = IN_MAP[k]; return own * 64 + (m && m[idx] !== undefined ? m[idx] : 7);
  };
  return h.map(g => {
    if (g.t === 'mod' && g.k !== K.SEG) {
      const o = partToOrgan(g.k, g.p);
      if (!o) return g;
      const n = orgGene(g.id, { g: o.g, a: o.a, tb: toLogits(o.tb), tt: toLogits(o.tt), gp: o.gp ?? [0, 0, 0, 0, 0] }, { ch: g.ch, rep: g.rep, sym: g.sym });
      n.on = g.on; return n;
    }
    if (g.t === 'conn') return { ...g, from: remap(g.from), to: remap(g.to) };
    return g;
  });
}
export const migrateDev = dev => { if (!dev) return dev; const m = { a: migrateHaplotype(dev.a), b: migrateHaplotype(dev.b) }; addFishSenses(m.a); addFishSenses(m.b); addGate(m.a); addGate(m.b); placeFins(m.a); placeFins(m.b); return m; };

// ------------------------------------------------------------------ fish sense organs (founder completion, P4)
// The named-part system had no lateral line and no nostrils, so translated fish carried neither, while every real
// teleost has both. Founder fish lineages (haplotypes with the founder HEAD segment and pectoral FIN, ids 10 and 23)
// receive two paired organ genes on the head segment, ids 40 and 41:
//  - lateral-line canal: a long thin canal running back along the flank (len 0.7 BL) in the skin (EPI) with
//    neuromasts (MEC) inside; open through pores (not a gas cavity, not a respiratory lining: real canals are
//    fluid-filled, pored and cost little);
//  - naris: a small flush pit in the snout (elevation 0, no drag), open, lined with chemoreceptor epithelium (olfactory rosette), tuned to the
//    animal-metabolite band (gp[2] 0.8, the stable signature band that lineages leak).
export const LL_ID = 40, NARIS_ID = 41, FISH_HEAD = 10, FISH_PECT = 23;
export function fishSenseGenes() {
  const canal = orgGene(LL_ID, { g: encode({ len: 0.7, r0: 0.003, rT: 0.0025, flat: 0.6, hollow: 0.5, open: true }), a: att(0.5, 0.5, 0.0, 0.0),
    tb: toLogits(tissues({ EPI: 0.9, MEC: 0.05, NRV: 0.01 })), tt: toLogits(tissues({ EPI: 0.9, MEC: 0.05, NRV: 0.01 })), gp: [0, 0, 0, 0, 0] }, { sym: true });
  const naris = orgGene(NARIS_ID, { g: encode({ len: 0.02, r0: 0.004, rT: 0.004, hollow: 0.6, open: true }), a: att(0.6, 0.3, 0.0, 1.0),
    tb: toLogits(tissues({ EPI: 0.9, NRV: 0.03 })), tt: toLogits(tissues({ CHE: 0.5, CIL: 0.05, NRV: 0.03, EPI: 0.42 })), gp: [0, 0, 0.8, 0, 0] }, { sym: true });
  return [canal, naris];
}
/** Add the fish sense organs to one haplotype if it is a founder-fish haplotype without them. Returns the count added. */
export function addFishSenses(h) {
  const head = h.find(g => g.id === FISH_HEAD && g.t === 'mod' && g.k === K.SEG), pect = h.some(g => g.id === FISH_PECT && (g.t === 'org' || g.k === K.FIN));
  if (!head || !pect || h.some(g => g.id === LL_ID || g.id === NARIS_ID)) return 0;
  h[h.indexOf(head)] = { ...head, ch: [...head.ch, LL_ID, NARIS_ID] };   // copy: never mutate a shared gene object
  h.push(...fishSenseGenes()); h.sort((a, b) => a.id - b.id);         // meiosis merges haplotypes in id order
  return 2;
}

// P5 legacy gate (master plan C4): organ genomes carry axis.gate, the heritable share of behaviour driven by the
// physical-input controller; it starts at 0.1. Returns 1 if added. Copies the axis gene (never mutate a shared gene).
export const GATE0 = 0.1;
export function addGate(h) {
  let n = 0;
  for (let k = 0; k < h.length; k++) {                                  // CTRNN field (P5 C1), seconds
    const g = h[k]; if (g.t !== 'node' || g.tauS !== undefined) continue;
    const { tau, ...rest } = g;                                          // old tick-unit field (1 = instant; tick = 1/15 s)
    h[k] = { ...rest, tauS: tau > 1 ? Math.min(TAU_MAX, tau / 15) : TAU0 }; n++;
  }
  const i = h.findIndex(g => g.t === 'axis'); if (i < 0 || h[i].gate !== undefined) return n ? 1 : 0;
  h[i] = { ...h[i], gate: GATE0 }; return 1;
}

// ------------------------------------------------------------------ central nervous system (P5, master plan C)
// Heritable CNS size: axis field `cns` in [0,1], log scale: fraction of body mass = 1e-4 x 10^(3 cns) (0.01 % .. 10 %),
// below 0.02 none (sponges have no neurons). Founder values [A] (brain + cord or ganglia, fraction of wet mass):
// small teleosts ~1 % (brain 0.5-1 %, allometric decline with size; Bauchot 1978, Tsuboi 2018), large predatory
// teleost 0.6 %; decapods ~0.4 % (Sandeman et al. 2014), errant polychaetes and gastropods ~0.3 %, echinoderm nerve
// ring ~0.2 %, sedentary fanworm 0.2 %, bivalves 0.15 %, cnidarian nerve nets ~0.1 %, adult ascidian ganglion 0.05 %.
// Neuron capacity scales sublinearly with nervous-system mass (N ~ M_cns^0.6 across rodents and within other groups;
// Herculano-Houzel 2011; small invertebrates pack neurons densely): hidden neurons beyond
// hiddenCap = round(NEURON_A x (cns fraction x adult mass, mg)^0.6) stay silent. Nerve tissue costs ~10x the body
// average (Mink et al. 1981), charged relative to the lineage's founder through brainMult.
export const CNS_FRAC = { prima: 0.010, fulvus: 0.010, ferox: 0.006, crab: 0.004, shrimp: 0.004, worm: 0.003, snail: 0.003, urchin: 0.002,
  fanworm: 0.002, bivalve: 0.0015, anemone: 0.001, acropora: 0.001, platygyra: 0.001, softcoral: 0.001, zoanthid: 0.001, tunicate: 0.0005, sponge: 0 };
export const NEURON_A = 6.25, NEURON_EXP = 0.6;   // calibrated: 7 g goby founder, 1 % CNS (70 mg) -> ~80 hidden neurons (plan: 60-120)
export const hiddenCap = (cf, Mg) => Math.round(NEURON_A * Math.pow(Math.max(0, cf * Mg * 1000), NEURON_EXP));
export const cnsGene = f => f <= 0 ? 0 : Math.max(0.02, Math.min(1, Math.log10(f / 1e-4) / 3));
export const cnsFrac = c => !(c >= 0.02) ? 0 : 1e-4 * Math.pow(10, 3 * c);
// Mucus signature (P6 sting tolerance): axis field `muc` in [0,1], the chemistry of the animal's surface mucus. A
// stinging host does not fire at a toucher whose signature lies within P.stingTol of its own; anemonefish are protected
// by mucus that mimics or lacks the host's discharge cue (Mebs 2009). Founders start evenly spread, so at the start
// only conspecifics are tolerated; a guest lineage gains shelter only by evolving toward a host's signature.
const MUC_KEYS = Object.keys(CNS_FRAC);
export const mucFounder = key => { const i = MUC_KEYS.indexOf(key); return i < 0 ? null : (i + 0.5) / MUC_KEYS.length; };
export function addMuc(h, key) {
  const i = h.findIndex(g => g.t === 'axis'), v = mucFounder(key);
  if (i < 0 || h[i].muc !== undefined || v === null) return 0;
  h[i] = { ...h[i], muc: v }; return 1;
}
export function addCNS(h, key) {
  const i = h.findIndex(g => g.t === 'axis'), v = CNS_FRAC[key];
  if (i < 0 || h[i].cns !== undefined || v === undefined) return 0;
  h[i] = { ...h[i], cns: cnsGene(v) }; return 1;
}

// ------------------------------------------------------------------ fin placement (founder completion, P1 S2)
// The named FIN kind never encoded where a fin sits: its 'position' parameter was a template index and the fish
// shader drew caudal, dorsal, anal and pectoral fins at fixed places. Translated fin organs therefore all carried
// azimuth 0.5 and orientation 0.2. Now that bodies are drawn from their genes, the attachment genes of the founder
// fin organs (identified by their founder ids) get their anatomical placement: a = [position along the segment
// (0 front .. 1 back), azimuth (0 dorsal .. 0.5 lateral .. 1 ventral), elevation, orientation (0 back .. 1 forward)].
// Capability-neutral: biomech2 reads blade attachment only as 'basal' (azimuth > 0.8 AND elevation < 0.2: none
// here, elevation stays) and 'fwd < 0.7' (all stay below). Copy-on-write; run once per tank (sim.finPlaced).
export const FIN_PLACE = {
  23: [0.3, 0.6, null, 0.25],   // pectoral: just below the lateral midline, behind the head, sweeping back
  24: [0.5, 0.0, null, 0.2],    // dorsal: on the back, raked backward
  25: [1.0, 0.5, null, 0.0],    // caudal: the rear end of the tail segment, pointing straight back
  26: [0.0, 1.0, null, 0.2],    // anal: on the belly at the front of the tail segment, raked backward
  36: [0.5, 0.9, null, 0.3],    // pleopods (swimmerets): under the abdomen
};
export function placeFins(h) {
  let n = 0;
  for (let k = 0; k < h.length; k++) {
    const g = h[k], p = FIN_PLACE[g.id]; if (!p || g.t !== 'org') continue;
    const a = Float32Array.from(g.a); for (let j = 0; j < 4; j++) if (p[j] !== null) a[j] = p[j];
    h[k] = { ...g, a }; n++;
  }
  return n;
}
