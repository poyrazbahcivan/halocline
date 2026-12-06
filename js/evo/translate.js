// Founder translation (master plan A4): each current named part, with its 8 kind-specific parameters q, is
// expressed as an organ recipe + tissue composition. This is the ONLY place that knows the old kinds; it exists
// for shadow-mode calibration now and for the one-time genome migration at the P2 switch-over (persist.js).
// Rule (master plan): if a founder's capabilities do not match, change these recipes, never the physics.
import { K } from './genome.js';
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
    if (o) out.push({ gp: gp(0, 0), ...o, x: p.x, depth: p.depth, side: p.side, parent: p.parent });
  }
  return out;
}

// ------------------------------------------------------------------ genome migration (P2 switch-over)
// Old module ports -> tissue port slots (develop.ORG_IN/ORG_OUT): input slots PHO 0-4, CHE 5-6, MEC 7, LIN 8, CIL 9;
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
export const migrateDev = dev => dev && { a: migrateHaplotype(dev.a), b: migrateHaplotype(dev.b) };
