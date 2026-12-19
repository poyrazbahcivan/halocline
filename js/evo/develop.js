// Development: grow a body from an expressed developmental genome.
//
// 1. The axis gene sets the number of body segments, elongation, taper, flattening, symmetry and adult size.
// 2. Positional identity: along the anterior-posterior axis (x = 0 head .. 1 tail) every Hox gene contributes
//    activation s·exp(-((x-pos)/w)^2) to its target segment module. Each segment develops as the segment module with
//    the highest activation (the lowest-id segment module is the ground state). Mutating one Hox gene therefore
//    changes whole regions at once (a homeotic transformation), and duplicated segment modules let regions diverge.
// 3. Each segment grows the children listed by its module, recursively (children of children: a limb with a claw,
//    a stalk with an eye), repeated `rep` times, mirrored left/right in bilateral bodies or arranged in rings in radial
//    ones. Depth and part count are capped so development always terminates.
// The result is a plain object (no class) so it serialises with the simulation.
import { AXIS_ID, K, KIND, NP, portRef } from './genome.js';

export const MAX_PARTS = 96, MAX_DEPTH = 4;

export function develop(genes) {
  const axis = genes.find(g => g.id === AXIS_ID);
  const mods = new Map();
  for (const g of genes) if ((g.t === 'mod' || g.t === 'org') && g.on) mods.set(g.id, g);
  const segMods = [...mods.values()].filter(m => m.t === 'mod' && m.k === K.SEG);
  const hox = genes.filter(g => g.t === 'hox' && g.on && mods.has(g.tgt) && mods.get(g.tgt).k === K.SEG);
  const radial = axis.radial > 0.5;
  const nSeg = radial ? 1 + Math.round(axis.nSeg * 3) : 1 + Math.round(axis.nSeg * 23);
  const body = { nSeg, radial, axis: { ...axis }, segs: [], parts: [], modKinds: new Set(), novel: 0 };
  if (!segMods.length) return body;                       // no segment identity at all: an amorphous blob

  // 2. positional identity. Ground state: the first segment module no Hox gene targets (like the trunk identity
  //    that remains where no Hox gene is expressed); if every segment module is targeted, the lowest id.
  const targeted = new Set(hox.map(h => h.tgt));
  const ground = segMods.find(m => !targeted.has(m.id)) || segMods[0];
  for (let i = 0; i < nSeg; i++) {
    const x = (i + 0.5) / nSeg;
    let best = ground, bestA = 0.3;
    const act = new Map();                                  // activation accumulates per target segment module
    for (const h of hox) act.set(h.tgt, (act.get(h.tgt) || 0) + h.s * Math.exp(-(((x - h.pos) / Math.max(0.03, h.w)) ** 2)));
    for (const m of segMods) { const a = act.get(m.id) || 0; if (a > bestA) { bestA = a; best = m; } }
    body.segs.push({ i, x, mod: best.id, p: best.p });
  }

  // 3. appendages
  const grow = (modId, seg, parent, depth, side, ringAngle) => {
    if (depth > MAX_DEPTH || body.parts.length >= MAX_PARTS) return;
    const m = mods.get(modId);
    if (!m || (m.t === 'mod' && m.k === K.SEG)) return;
    const copies = Math.max(1, Math.min(12, m.rep));
    for (let c = 0; c < copies && body.parts.length < MAX_PARTS; c++) {
      const sides = radial ? [0] : (m.sym && side === 0 ? [-1, 1] : [side]);
      for (const sd of sides) {
        if (body.parts.length >= MAX_PARTS) return;
        const idx = body.parts.length;
        body.parts.push({ k: m.t === 'org' ? -1 : m.k, org: m.t === 'org' ? m : undefined, gene: m.id, seg, parent, depth, side: sd, copy: c, ring: radial ? (c / copies) * Math.PI * 2 + ringAngle : 0, x: body.segs[seg].x, p: m.p });
        if (m.t === 'mod') body.modKinds.add(m.k);
        for (const ch of m.ch) if (ch !== modId) grow(ch, seg, idx, depth + 1, sd, radial ? (c / copies) * Math.PI * 2 : 0);
      }
    }
  };
  for (const s of body.segs) {
    const m = mods.get(s.mod);
    for (const ch of m.ch) grow(ch, s.i, -1, 1, 0, 0);
  }
  return body;
}

// ------------------------------------------------------------------ neural endpoints ("ports") of a body
// Inputs and outputs are owned by the core body (owner 0) or by a module gene (owner = its id), so they keep their
// identity across generations and duplicate along with the module (see genome.mutate).
// Core inputs and outputs match the original fish controller (biota.js) one-to-one, so the ecology can drive and
// read any body. Perception range for prey/threat/mate depends on the body's senses (biomech: vision, chemo, mechano).
export const CORE_IN = ['hunger', 'prey', 'threat', 'crowd', 'mate', 'hypoxia', 'thermal', 'light', 'height', 'size', 'health', 'pain', 'clock', 'bias'];
export const CORE_OUT = ['forage', 'flee', 'school', 'mate', 'explore', 'rest', 'vigour'];
// Core motor outputs (master plan C3, P5): body-frame locomotor commands, organ genomes only (slots 32+7..9, appended
// after the drives): thrust (0..1 of the animal's maximum speed), yaw rate and pitch rate (-1..1 of its turning
// capacity). Module genomes keep their port list (and their random stream) unchanged.
export const CORE_MOT = ['thrust', 'yaw', 'pitch'];
export const MOD_IN = {
  [K.EYE]: ['preyAng', 'preyNear', 'threatAng', 'threatNear', 'mateNear'],
  [K.ANT]: ['scentAng', 'scentStr', 'touch'],
  [K.GILL]: ['o2'],
  [K.TENT]: ['catch'],
  [K.FILT]: ['particles'],
  [K.LIMB]: ['ground'],
};
export const MOD_OUT = {
  [K.FIN]: ['thrust'], [K.LIMB]: ['walk'], [K.JAW]: ['bite'], [K.TENT]: ['sting'],
  [K.SPINE]: ['erect'], [K.FILT]: ['pump'], [K.SHELL]: ['close'], [K.HOLD]: ['anchor'],
};

// Organ genes expose ports by TISSUE, not by name (master plan C2-C3): fixed slots per tissue so a synapse keeps its
// meaning while the organ drifts. A port exists while its tissue makes up >= 2 % of the organ (base or tip);
// below that it is absent, and synapses to it are kept in the genome but inactive (brain.js skips them).
// Organ input slots carry PHYSICAL readings only (master plan C2, P5 stage 1, 2026-12-06): no 'prey' or 'threat'
// labels; telling a meal from a predator is the network's job. Slot order is part of the genome (synapse refs are
// owner*64 + slot), so slots are only ever appended. Until P5 they read 0 in the brain (shadow values: f.portIn).
//   PHO lum (log irradiance), loom (closing speed of the largest visible object / its distance), near (1 - d/R),
//       bear (horizontal bearing, -1 left .. +1 right), size (angular size, log)
//   CHE level (tuned receptor saturation), diff (right - left of a mirrored pair)
//   MEC flow (lateral-line dipole SNR, log)          LIN o2 (local O2 / 250 µM)       CIL particles (plankton, log)
//   MEC touch (contact with another body; slot 10)   ELE field (bioelectric field of nearby animals, log; slot 11)
export const ORG_IN = [['PHO', ['lum', 'loom', 'near', 'bear', 'size']], ['CHE', ['level', 'diff']],
  ['MEC', ['flow']], ['LIN', ['o2']], ['CIL', ['particles']], ['MEC', ['touch']], ['ELE', ['field']]];
// P9 electroreception: ELE.field (slot 11) is an ampullary organ, mechanosensory hair cells (MEC) in a jelly-filled
// canal (GLA), so it is live only on an organ carrying both tissues, and only while P.electroOn is set (the engine
// writes SENSE_OPT.electro each step). Off by default: no existing brain gains a port.
export const SENSE_OPT = { electro: false };
const portLive = (g, tis) => tis === 'ELE' ? SENSE_OPT.electro && tissueMax(g, 'MEC') >= 0.02 && tissueMax(g, 'GLA') >= 0.02 : tissueMax(g, tis) >= 0.02;
export const ORG_OUT = [['MUS', ['act']], ['GLA', ['secrete']], ['CHR', ['display']]];
const ORG_TIS = ['MUS', 'MIN', 'EPI', 'CHR', 'PHO', 'CHE', 'MEC', 'CIL', 'GLA', 'SYM', 'LIN', 'NRV'];
function tissueMax(g, name) {
  const k = ORG_TIS.indexOf(name), frac = l => { let m = -Infinity, s = 0; for (const v of l) m = Math.max(m, v); for (const v of l) s += Math.exp(v - m); return Math.exp(l[k] - m) / s; };
  return Math.max(frac(g.tb), frac(g.tt));
}

/** Ports exposed by the modules present in an expressed (or haploid) gene list. */
export function portsOf(genes) {
  const inputs = CORE_IN.map((n, i) => ({ ref: portRef(0, i), name: n, owner: 0 }));
  const outputs = CORE_OUT.map((n, i) => ({ ref: portRef(0, 32 + i), name: n, owner: 0 }));
  if (genes.some(g => g.t === 'org')) CORE_MOT.forEach((n, i) => outputs.push({ ref: portRef(0, 32 + CORE_OUT.length + i), name: n, owner: 0 }));
  for (const g of genes) {
    if (g.t === 'org' && g.on) {
      let i = 0; for (const [tis, names] of ORG_IN) { const live = portLive(g, tis); for (const n of names) { if (live) inputs.push({ ref: portRef(g.id, i), name: `${tis}.${n}`, owner: g.id }); i++; } }
      let o = 32; for (const [tis, names] of ORG_OUT) { const live = tissueMax(g, tis) >= 0.02; for (const n of names) { if (live) outputs.push({ ref: portRef(g.id, o), name: `${tis}.${n}`, owner: g.id }); o++; } }
      continue;
    }
    if (g.t !== 'mod' || !g.on) continue;
    (MOD_IN[g.k] || []).forEach((n, i) => inputs.push({ ref: portRef(g.id, i), name: `${KIND[g.k]}.${n}`, owner: g.id, k: g.k }));
    (MOD_OUT[g.k] || []).forEach((n, i) => outputs.push({ ref: portRef(g.id, 32 + i), name: `${KIND[g.k]}.${n}`, owner: g.id, k: g.k }));
  }
  return { inputs, outputs };
}

/** Short human description of a body: "8 segments · 10 LIMB, 2 EYE, 2 JAW, SHELL" */
export function describe(body) {
  const c = {};
  for (const p of body.parts) { const n = p.org ? 'organ' : KIND[p.k]; c[n] = (c[n] || 0) + 1; }
  const parts = Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`);
  return `${body.radial ? 'radial' : 'bilateral'} · ${body.nSeg} seg · ${parts.join(', ') || 'no appendages'}`;
}

/** Morphology vector used for disparity / novelty: counts and mean parameters per module kind + axis traits. */
export function morphVector(body) {
  const v = new Float32Array(7 + KIND.length * 3);
  const a = body.axis;
  v[0] = a.elong; v[1] = a.taper; v[2] = a.flat; v[3] = a.radial; v[4] = a.size; v[5] = a.gut; v[6] = Math.min(1, body.nSeg / 24);
  const cnt = new Float32Array(KIND.length), m0 = new Float32Array(KIND.length), m1 = new Float32Array(KIND.length);
  for (const p of body.parts) { if (p.k < 0) continue; cnt[p.k]++; m0[p.k] += p.p[0]; m1[p.k] += p.p[1]; }
  for (let k = 0; k < KIND.length; k++) {
    v[7 + k * 3] = Math.log1p(cnt[k]) / Math.log(97);
    v[8 + k * 3] = cnt[k] ? m0[k] / cnt[k] : 0;
    v[9 + k * 3] = cnt[k] ? m1[k] / cnt[k] : 0;
  }
  return v;
}
export { NP };
