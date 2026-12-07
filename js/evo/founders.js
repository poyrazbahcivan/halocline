// Founding body plans, written in the developmental gene language. These are starting points only: every one
// of them is a point in one shared genotype space, and lineages can move anywhere in it.
// Template gene ids (< 1000) are shared between founders where the parts are homologous (eyes, jaws, gills ...),
// as if all founders descended from one ancestor; new genes created by mutation get ids from the Innovation registry.
import { axisGene, modGene, hoxGene, connGene, cloneHaplotype, portRef, K } from './genome.js';
import { CORE_IN, CORE_OUT } from './develop.js';

// ids of shared template genes
const ID = {
  HEAD: 10, SHOULDER: 11, TRUNK: 12, TAIL: 13, CARAPACE: 14, ABDOMEN: 15, DISC: 16, FOOTSEG: 17, BODYRING: 18,
  EYE: 20, JAW: 21, GILL: 22, PECT: 23, DORSAL: 24, CAUDAL: 25, ANAL: 26, LEG: 27, CLAW: 28, ANT: 29, SHELL: 30,
  TENT: 31, HOLD: 32, SPINE: 33, TUBEFOOT: 34, PARAPOD: 35, PLEOPOD: 36, FOOT: 37, STALK: 38, FILT: 39,
  HOX: 100,   // 100..119
  CONN: 200,  // 200..299
};
const IN = Object.fromEntries(CORE_IN.map((n, i) => [n, portRef(0, i)]));
const OUT = Object.fromEntries(CORE_OUT.map((n, i) => [n, portRef(0, 32 + i)]));

// a shared starting brain: sensible reflexes that evolution can rewire (hunger -> forage, threat -> flee, ...)
function baseBrain(o = {}) {
  const c = (k, a, b, w, pl = 0) => connGene(ID.CONN + k, IN[a], OUT[b], w, pl);
  return [
    c(0, 'hunger', 'forage', 3.0, 0.02), c(1, 'prey', 'forage', 2.0, 0.02), c(2, 'threat', 'flee', 4.0),
    c(3, 'crowd', 'school', 1.2), c(4, 'mate', 'mate', 4.0), c(5, 'light', 'rest', o.nocturnal ? 3 : -3),
    c(6, 'bias', 'rest', -1.0), c(7, 'bias', 'explore', 0.4), c(8, 'threat', 'vigour', 3.0), c(9, 'hunger', 'vigour', 1.0),
    c(10, 'hypoxia', 'explore', 2.0), c(11, 'pain', 'flee', 2.5), c(12, 'bias', 'forage', -1.0), c(13, 'bias', 'flee', -2.0),
    c(14, 'bias', 'mate', -2.0), c(15, 'bias', 'school', -1.0), c(16, 'bias', 'vigour', -0.5),
  ];
}

// fish: head (eyes, jaw, gills) | shoulder (pectoral + dorsal fins) | trunk | tail (caudal fin)
function fish(o) {
  return [
    axisGene({ nSeg: 0.3, elong: o.elong, taper: 0.55, flat: o.flat ?? 0.15, size: o.size, gut: o.gut }),
    modGene(ID.HEAD, 'SEG', [0.5, o.depth, 0.5, 0.4, 0.1, 0.6, 0.5, 0], { ch: [ID.EYE, ID.JAW, ID.GILL] }),
    modGene(ID.SHOULDER, 'SEG', [0.55, o.depth, 0.5, 0.7, 0.05, 0.5, 0.5, 0.3], { ch: [ID.PECT, ID.DORSAL] }),
    modGene(ID.TRUNK, 'SEG', [0.5, o.depth, 0.5, 0.75, 0.05, 0.5, 0.5, 0.6], { ch: [] }),
    modGene(ID.TAIL, 'SEG', [0.3, o.depth * 0.6, 0.5, 0.8, 0.05, 0.6, 0.5, 0], { ch: [ID.CAUDAL, ID.ANAL] }),
    hoxGene(ID.HOX + 0, ID.HEAD, 0.0, 0.12, 1.2), hoxGene(ID.HOX + 1, ID.SHOULDER, 0.22, 0.06, 1.0), hoxGene(ID.HOX + 2, ID.TAIL, 1.0, 0.14, 1.1),
    modGene(ID.EYE, 'EYE', [o.eye, 0.6, 0.6, 0, 0.1, 0.6, 0.5, 0.2]),
    modGene(ID.JAW, 'JAW', [o.jaw, o.bite, 0.4, o.teeth, 0, o.beak, 0.5, 0], { sym: false }),
    modGene(ID.GILL, 'GILL', [0.6, 0.6, 0, 0.6, 0.1, 0.1, 0.5, 0.8]),
    modGene(ID.PECT, 'FIN', [o.pect, 0.4, 0.4, 0.6, 0.25, 0.5, 0.5, 0]),
    modGene(ID.DORSAL, 'FIN', [0.35, 0.3, 0.4, 0.3, 0.4, 0.5, 0.5, o.spines ?? 0.1], { sym: false }),
    modGene(ID.CAUDAL, 'FIN', [o.caudal, o.aspect, 0.6, 0.9, 1.0, 0.5, 0.5, 0], { sym: false }),
    modGene(ID.ANAL, 'FIN', [0.25, 0.3, 0.3, 0.3, 0.8, 0.5, 0.5, 0], { sym: false }),
    ...baseBrain(o),
  ];
}

// crab: flattened armoured carapace with stalked eyes, antennae and mandibles | legs, first pair clawed | small abdomen
function crab(o) {
  return [
    axisGene({ nSeg: 0.22, elong: 0.12, taper: 0.4, flat: 0.85, size: o.size, gut: 0.55 }),
    modGene(ID.CARAPACE, 'SEG', [0.9, 0.35, 0.5, 0.5, 0.85, 0.8, 0.5, 0.5], { ch: [ID.STALK, ID.ANT, ID.JAW, ID.GILL, ID.SHELL] }),
    modGene(ID.TRUNK, 'SEG', [0.8, 0.35, 0.5, 0.6, 0.8, 0.8, 0.5, 0.4], { ch: [ID.LEG] }),
    modGene(ID.ABDOMEN, 'SEG', [0.4, 0.2, 0.3, 0.3, 0.5, 0.5, 0.5, 0.3], { ch: [] }),
    modGene(ID.SHOULDER, 'SEG', [0.85, 0.35, 0.5, 0.6, 0.8, 0.8, 0.5, 0.3], { ch: [ID.CLAW] }),
    hoxGene(ID.HOX + 0, ID.CARAPACE, 0.0, 0.15, 1.3), hoxGene(ID.HOX + 1, ID.SHOULDER, 0.3, 0.07, 1.2), hoxGene(ID.HOX + 2, ID.ABDOMEN, 1.0, 0.1, 1.2),
    modGene(ID.STALK, 'LIMB', [0.15, 0.1, 0.1, 0.1, 0.1, 0, 0.5, 0.2], { ch: [ID.EYE] }),
    modGene(ID.EYE, 'EYE', [0.35, 0.4, 0.5, 0.8, 0.1, 0.8, 0.5, 0.4]),
    modGene(ID.ANT, 'ANT', [0.4, 0.7, 0.5, 0.5, 0.1, 0, 0.5, 0.3]),
    modGene(ID.JAW, 'JAW', [0.3, 0.6, 0.1, 0.5, 0, 0.4, 0.5, 0], { sym: false }),
    modGene(ID.GILL, 'GILL', [0.6, 0.6, 0, 0.6, 0.3, 0.1, 0.5, 1.0]),
    modGene(ID.SHELL, 'SHELL', [0.9, 0.5, 0.7, 0, 0.5, 0.2, 0.5, 0.1], { sym: false }),
    modGene(ID.LEG, 'LIMB', [0.55, 0.45, 0.6, 0.6, 0.5, 0, 0.5, 0.7]),
    modGene(ID.CLAW, 'LIMB', [0.5, 0.7, 0.5, 0.8, 0.3, o.claw ?? 0.9, 0.5, 0.8]),
    ...baseBrain({ nocturnal: true }),
  ];
}

// shrimp: elongated, stalked eyes, long antennae, many walking legs, swimmerets and a tail fan
function shrimp(o) {
  return [
    axisGene({ nSeg: 0.42, elong: 0.45, taper: 0.6, flat: 0.25, size: o.size, gut: 0.5 }),
    modGene(ID.CARAPACE, 'SEG', [0.45, 0.5, 0.5, 0.4, 0.5, 0.6, 0.5, 0.3], { ch: [ID.STALK, ID.ANT, ID.JAW, ID.GILL] }),
    modGene(ID.TRUNK, 'SEG', [0.45, 0.5, 0.5, 0.5, 0.4, 0.5, 0.5, 0.4], { ch: [ID.LEG] }),
    modGene(ID.ABDOMEN, 'SEG', [0.4, 0.45, 0.5, 0.85, 0.35, 0.5, 0.5, 0.2], { ch: [ID.PLEOPOD] }),
    modGene(ID.TAIL, 'SEG', [0.3, 0.3, 0.5, 0.8, 0.3, 0.5, 0.5, 0], { ch: [ID.CAUDAL] }),
    hoxGene(ID.HOX + 0, ID.CARAPACE, 0.0, 0.1, 1.3), hoxGene(ID.HOX + 1, ID.TRUNK, 0.3, 0.12, 1.0), hoxGene(ID.HOX + 2, ID.ABDOMEN, 0.65, 0.15, 1.1), hoxGene(ID.HOX + 3, ID.TAIL, 1.0, 0.06, 1.3),
    modGene(ID.STALK, 'LIMB', [0.1, 0.1, 0.1, 0.1, 0.1, 0, 0.5, 0.1], { ch: [ID.EYE] }),
    modGene(ID.EYE, 'EYE', [0.4, 0.45, 0.5, 0.6, 0.1, 0.8, 0.5, 0.4]),
    modGene(ID.ANT, 'ANT', [0.9, 0.7, 0.7, 0.5, 0.1, 0, 0.5, 0.3]),
    modGene(ID.JAW, 'JAW', [0.15, 0.3, 0.1, 0.3, 0, 0.3, 0.5, 0], { sym: false }),
    modGene(ID.GILL, 'GILL', [0.5, 0.6, 0, 0.6, 0.3, 0.2, 0.5, 1.0]),
    modGene(ID.LEG, 'LIMB', [0.45, 0.2, 0.5, 0.4, 0.5, 0.2, 0.5, 0.3]),
    modGene(ID.PLEOPOD, 'FIN', [0.2, 0.3, 0.3, 0.6, 0.7, 0.5, 0.5, 0]),
    modGene(ID.CAUDAL, 'FIN', [0.5, 0.2, 0.5, 0.9, 1.0, 0.5, 0.5, 0], { sym: false }),
    ...baseBrain({ nocturnal: true }),
  ];
}

// snail: one body segment, a big coiled shell, a muscular foot, rasping radula, tentacle eyes
function snail(o) {
  return [
    axisGene({ nSeg: 0.0, elong: 0.2, taper: 0.5, flat: 0.5, size: o.size, gut: 0.85 }),
    modGene(ID.FOOTSEG, 'SEG', [0.6, 0.5, 0.5, 0.4, 0.2, 0.2, 0.5, 0.5], { ch: [ID.SHELL, ID.FOOT, ID.JAW, ID.ANT, ID.GILL] }),
    modGene(ID.SHELL, 'SHELL', [1.0, 0.7, 0.9, 0, 0.5, 0.5, 0.5, 0], { sym: false }),
    modGene(ID.FOOT, 'LIMB', [0.1, 0.9, 0.0, 0.7, 0.5, 0, 0.5, 0]),
    modGene(ID.JAW, 'JAW', [0.15, 0.4, 0.2, 0.2, 0, 0.95, 0.5, 0], { sym: false }),
    modGene(ID.ANT, 'ANT', [0.4, 0.8, 0.3, 0.5, 0, 0, 0.5, 0.2], { ch: [ID.EYE] }),
    modGene(ID.EYE, 'EYE', [0.1, 0.2, 0.2, 0, 0, 0.3, 0.5, 0], { sym: false }),
    modGene(ID.GILL, 'GILL', [0.4, 0.5, 0, 0.3, 0.3, 0, 0.5, 1.0], { sym: false }),
    ...baseBrain({ nocturnal: true }),
  ];
}

// polychaete worm: many similar segments, each with paired parapodia; jaws; burrowing anchor at the tail
function worm(o) {
  return [
    axisGene({ nSeg: 0.95, elong: 0.95, taper: 0.4, flat: 0.3, size: o.size, gut: 0.7 }),
    modGene(ID.HEAD, 'SEG', [0.3, 0.3, 0.5, 0.5, 0.0, 0.2, 0.5, 0], { ch: [ID.JAW, ID.ANT, ID.EYE] }),
    modGene(ID.TRUNK, 'SEG', [0.3, 0.3, 0.5, 0.8, 0.0, 0.2, 0.5, 0.4], { ch: [ID.PARAPOD] }),
    modGene(ID.TAIL, 'SEG', [0.2, 0.2, 0.5, 0.6, 0.0, 0.2, 0.5, 0], { ch: [ID.HOLD] }),
    hoxGene(ID.HOX + 0, ID.HEAD, 0.0, 0.03, 1.5), hoxGene(ID.HOX + 2, ID.TAIL, 1.0, 0.02, 1.5),
    modGene(ID.JAW, 'JAW', [0.3, 0.5, 0.7, 0.6, 0, 0.1, 0.5, 0], { sym: false }),
    modGene(ID.ANT, 'ANT', [0.3, 0.7, 0.4, 0.5, 0, 0, 0.5, 0.2]),
    modGene(ID.EYE, 'EYE', [0.08, 0.2, 0.2, 0, 0, 0.4, 0.5, 0]),
    modGene(ID.PARAPOD, 'LIMB', [0.12, 0.3, 0.1, 0.5, 0.5, 0, 0.5, 0]),
    modGene(ID.HOLD, 'HOLD', [0.2, 0.2, 0.0, 0.5, 1.0, 0.9, 0.5, 0], { sym: false }),
    ...baseBrain({ nocturnal: true }),
  ];
}

// anemone: radial, a holdfast disc, a ring of stinging tentacles with photosynthetic symbionts, no eyes
function anemone(o) {
  return [
    axisGene({ nSeg: 0.0, elong: 0.15, taper: 0.5, flat: 0.1, radial: 1, size: o.size, gut: 0.5 }),
    modGene(ID.DISC, 'SEG', [0.6, 0.7, 0.5, 0.3, 0.0, 0.1, 0.5, 0.5], { ch: [ID.HOLD, ID.TENT, ID.JAW] }),
    modGene(ID.HOLD, 'HOLD', [0.9, 0.7, 0.6, 0.6, 0, 0.1, 0.5, 0.2], { sym: false }),
    modGene(ID.TENT, 'TENT', [0.6, 0.8, 0.8, 0.4, 1, 0.5, 0.5, 0.7], { rep: 12 }),
    modGene(ID.JAW, 'JAW', [0.2, 0.1, 0.0, 0.0, 0, 0, 0.5, 0], { sym: false }),
    ...baseBrain({}),
  ];
}

// sea urchin: radial, mineral test covered in long spines, tube feet, a five-toothed grazing jaw
function urchin(o) {
  return [
    axisGene({ nSeg: 0.0, elong: 0.1, taper: 0.5, flat: 0.4, radial: 1, size: o.size, gut: 0.85 }),
    modGene(ID.BODYRING, 'SEG', [0.7, 0.6, 0.5, 0.2, 0.9, 0.9, 0.5, 0.5], { ch: [ID.SHELL, ID.SPINE, ID.TUBEFOOT, ID.JAW] }),
    modGene(ID.SHELL, 'SHELL', [1.0, 0.5, 1.0, 0, 0.5, 0.3, 0.5, 0], { sym: false }),
    modGene(ID.SPINE, 'SPINE', [0.8, 0.9, 0.1, 0.5, 0.5, 0, 0.5, 0.7], { rep: 10 }),
    modGene(ID.TUBEFOOT, 'LIMB', [0.2, 0.4, 0.1, 0.4, 0.5, 0, 0.5, 0], { rep: 10 }),
    modGene(ID.JAW, 'JAW', [0.3, 0.8, 0.2, 0.9, 0, 0.9, 0.5, 0], { sym: false }),
    ...baseBrain({ nocturnal: true }),
  ];
}

// stony coral colony: radial, sessile, a calcified skeleton (SHELL: coverage, thickness, calcite, compactness,
// -, branching), many short polyp tentacles packed with symbionts, a broad holdfast base
function coral(o) {
  return [
    axisGene({ nSeg: 0.0, elong: 0.2, taper: 0.5, flat: 0.2, radial: 1, size: o.size, gut: 0.3 }),
    modGene(ID.DISC, 'SEG', [0.6, 0.4, 0.5, 0.1, 0.3, 0.6, o.pig ?? 0.5, 0.6], { ch: [ID.HOLD, ID.TENT, ID.SHELL, ID.JAW] }),
    modGene(ID.HOLD, 'HOLD', [1.0, 0.8, 1.0, 0.0, 0, 0.0, 0.5, 0.0], { sym: false }),
    modGene(ID.TENT, 'TENT', [0.25, 0.9, 0.5, 0.2, 1, 0.3, 0.5, 0.95], { rep: 12 }),
    modGene(ID.SHELL, 'SHELL', [1.0, o.thick, 1.0, o.compact, 0.5, o.branch, 0.5, 0.0], { sym: false }),
    modGene(ID.JAW, 'JAW', [0.1, 0.1, 0.0, 0.0, 0, 0, 0.5, 0], { sym: false }),
    ...baseBrain({}),
  ];
}
// sponge: radial, sessile, no tentacles, large ciliated filter chambers, a holdfast, mineral spicules
function sponge(o) {
  return [
    axisGene({ nSeg: 0.0, elong: 0.4, taper: 0.4, flat: 0.1, radial: 1, size: o.size, gut: 0.2 }),
    modGene(ID.BODYRING, 'SEG', [0.7, 0.9, 0.5, 0.0, 0.2, 0.3, 0.5, 0.5], { ch: [ID.HOLD, ID.FOOT, ID.SPINE] }),
    modGene(ID.HOLD, 'HOLD', [0.9, 0.7, 0.8, 0.0, 0, 0.0, 0.5, 0.0], { sym: false }),
    modGene(ID.FOOT, 'FILT', [0.9, 0.2, 0.9, 0.6, 0.5, 0.0, 0.5, 0.9], { rep: 4 }),
    modGene(ID.SPINE, 'SPINE', [0.1, 0.9, 0.45, 0.0, 0.5, 0.2, 0.5, 0.0], { rep: 2 }),   // spicules + deterrent secondary metabolites (Pawlik 1995)
    ...baseBrain({}),
  ];
}
// fan worm: a calcareous tube, a crown of feathery filter radioles, a holdfast; retracts when threatened
function fanworm(o) {
  return [
    axisGene({ nSeg: 0.0, elong: 0.6, taper: 0.3, flat: 0.1, radial: 1, size: o.size, gut: 0.3 }),
    modGene(ID.BODYRING, 'SEG', [0.3, 0.3, 0.5, 0.3, 0.1, 0.2, 0.5, 0.5], { ch: [ID.HOLD, ID.FOOT, ID.SHELL, ID.EYE] }),
    modGene(ID.HOLD, 'HOLD', [0.7, 0.4, 0.7, 0.9, 0, 0.0, 0.5, 0.6], { sym: false }),
    modGene(ID.FOOT, 'FILT', [0.6, 0.3, 0.8, 0.7, 0.5, 1.0, 0.5, 0.0], { rep: 8 }),
    modGene(ID.SHELL, 'SHELL', [0.6, 0.6, 0.9, 1.0, 0.5, 0.0, 0.5, 0.0], { sym: false }),
    modGene(ID.EYE, 'EYE', [0.05, 0.1, 0.1, 0, 0, 0.6, 0.5, 0], { sym: false }),
    ...baseBrain({}),
  ];
}

// ---- M5 filter feeders and soft-bodied sessile invertebrates. Same gene language as every other body: what each can do
// (filtering, symbiosis, chemical defence, attachment, armour) is computed from its parts in biomech.js.
// Chemical defence is the SPINE module's "venom" parameter: sclerites and spicules carry terpenoid / alkaloid /
// brominated deterrents (sponges: Pawlik 1995; soft corals: Sammarco & Coll 1992; zoanthids: palytoxin, Moore & Scheuer 1971).
// soft coral (Sarcophyton / Sinularia): octocoral colony, no aragonite skeleton (tissue stiffened by tiny sclerites), eight
// pinnate tentacles per polyp, symbiont-rich, catches plankton, strongly deterrent terpenes
function softcoral(o) {
  return [
    axisGene({ nSeg: 0.0, elong: 0.2, taper: 0.6, flat: 0.15, radial: 1, size: o.size, gut: 0.3 }),
    modGene(ID.DISC, 'SEG', [0.8, 0.5, 0.5, 0.2, 0.0, o.stiff ?? 0.35, o.pig ?? 0.5, 0.6], { ch: [ID.HOLD, ID.TENT, ID.SPINE] }),
    modGene(ID.HOLD, 'HOLD', [0.95, 0.9, 1.0, 0.0, 0, 0.0, 0.5, 0.2], { sym: false }),
    modGene(ID.TENT, 'TENT', [0.3, 0.5, 0.12, 0.2, 1, 0.55, 0.5, 0.8], { rep: 10 }),
    modGene(ID.SPINE, 'SPINE', [0.05, 0.9, o.tox ?? 0.7, 0.0, 0.5, 0.0, 0.5, 0.0], { rep: 2 }),
    ...baseBrain({}),
  ];
}
// zoanthid (Zoanthus / Palythoa): a flat mat of small polyps fused at the base, rock-encrusting, symbiotic, with a
// short ring of weakly stinging tentacles; Palythoa carry palytoxin
function zoanthid(o) {
  return [
    axisGene({ nSeg: 0.0, elong: 0.05, taper: 0.5, flat: 0.9, radial: 1, size: o.size, gut: 0.3 }),
    modGene(ID.DISC, 'SEG', [0.9, 0.2, 0.5, 0.15, 0.1, 0.4, o.pig ?? 0.5, 0.7], { ch: [ID.HOLD, ID.TENT, ID.SPINE] }),
    modGene(ID.HOLD, 'HOLD', [1.0, 1.0, 1.0, 0.0, 0, 0.0, 0.5, 0.0], { sym: false }),
    modGene(ID.TENT, 'TENT', [0.15, 0.9, 0.2, 0.2, 1, 0.5, 0.5, 0.9], { rep: 12 }),
    modGene(ID.SPINE, 'SPINE', [0.05, 0.8, o.tox ?? 0.5, 0.0, 0.5, 0.0, 0.5, 0.0], { rep: 2 }),
    ...baseBrain({}),
  ];
}
// solitary ascidian (Ciona / Phallusia): soft cellulose tunic, a big branchial basket that strains plankton through a
// mucus net (oral siphon in, atrial siphon out), attached by a stalk-like base; vanadium / acidic tunic deters grazers
function tunicate(o) {
  return [
    axisGene({ nSeg: 0.0, elong: 0.55, taper: 0.45, flat: 0.1, radial: 1, size: o.size, gut: 0.3 }),
    modGene(ID.BODYRING, 'SEG', [0.5, 0.8, 0.5, 0.3, 0.0, 0.45, 0.5, 0.5], { ch: [ID.HOLD, ID.FILT, ID.GILL, ID.SPINE] }),
    modGene(ID.HOLD, 'HOLD', [0.9, 0.5, 0.9, 0.0, 0, 0.0, 0.5, 0.3], { sym: false }),
    modGene(ID.FILT, 'FILT', [1.0, 0.25, 1.0, 0.9, 0.5, 0.0, 0.5, 0.0], { rep: 3 }),
    modGene(ID.GILL, 'GILL', [0.9, 0.7, 0.2, 0.9, 0.5, 1.0, 0.5, 0.2], { sym: false }),
    modGene(ID.SPINE, 'SPINE', [0.05, 0.5, o.tox ?? 0.45, 0.0, 0.5, 0.0, 0.5, 0.0], { rep: 2 }),
    ...baseBrain({}),
  ];
}
// bivalve (oyster / pearl-oyster like): two calcified valves (calcite-rich, a hinge), byssal or cemented attachment,
// large ciliated gills (ctenidia) that pump and sieve; no deterrent chemistry, protection is the shell
function bivalve(o) {
  return [
    axisGene({ nSeg: 0.0, elong: 0.15, taper: 0.5, flat: 0.5, radial: 1, size: o.size, gut: 0.4 }),
    modGene(ID.BODYRING, 'SEG', [0.6, 0.4, 0.5, 0.4, 0.5, 0.6, 0.5, 0.6], { ch: [ID.SHELL, ID.HOLD, ID.FILT] }),
    modGene(ID.SHELL, 'SHELL', [1.0, 0.8, o.calcite ?? 0.4, 0.9, 0.5, 0.2, 0.5, 0.0], { sym: false }),
    modGene(ID.HOLD, 'HOLD', [0.9, 0.8, 0.6, 0.1, 0, 0.0, 0.5, 0.0], { sym: false }),
    modGene(ID.FILT, 'FILT', [0.9, 0.4, 0.9, 0.7, 0.5, 0.3, 0.5, 0.0], { rep: 2 }),
    ...baseBrain({}),
  ];
}

const sortH = h => h.sort((a, b) => a.id - b.id);
// Template body parameters (M8: lineage variants perturb these; js/evo/radiation.js)
export const TEMPLATE_PARAMS = {};
const BUILDERS = { fish, crab, shrimp, snail, worm, anemone, urchin, coral, sponge, fanworm, softcoral, zoanthid, tunicate, bivalve };
export const TEMPLATE_BUILDER = {};
TEMPLATE_PARAMS.prima = { elong: 0.42, depth: 0.55, size: (0.42 + 2.5) / 6, gut: 0.3, eye: 0.7, jaw: 0.3, bite: 0.3, teeth: 0.3, beak: 0, pect: 0.3, caudal: 0.55, aspect: 0.8 }; TEMPLATE_BUILDER.prima = 'fish';
TEMPLATE_PARAMS.fulvus = { elong: 0.5, depth: 0.4, size: (0.85 + 2.5) / 6, gut: 0.55, eye: 0.7, jaw: 0.35, bite: 0.5, teeth: 0.2, beak: 0.3, pect: 0.85, caudal: 0.45, aspect: 0.2, flat: 0.45 }; TEMPLATE_BUILDER.fulvus = 'fish';
TEMPLATE_PARAMS.ferox = { elong: 0.48, depth: 0.45, size: (1.55 + 2.5) / 6, gut: 0.15, eye: 0.65, jaw: 0.85, bite: 0.7, teeth: 0.9, beak: 0, pect: 0.3, caudal: 0.65, aspect: 0.55, spines: 0.3 }; TEMPLATE_BUILDER.ferox = 'fish';
TEMPLATE_PARAMS.crab = { size: (1.0 + 2.5) / 6 }; TEMPLATE_BUILDER.crab = 'crab';
TEMPLATE_PARAMS.shrimp = { size: (0.2 + 2.5) / 6 }; TEMPLATE_BUILDER.shrimp = 'shrimp';
TEMPLATE_PARAMS.snail = { size: (0.6 + 2.5) / 6 }; TEMPLATE_BUILDER.snail = 'snail';
TEMPLATE_PARAMS.worm = { size: (-0.3 + 2.5) / 6 }; TEMPLATE_BUILDER.worm = 'worm';
TEMPLATE_PARAMS.anemone = { size: (1.2 + 2.5) / 6 }; TEMPLATE_BUILDER.anemone = 'anemone';
TEMPLATE_PARAMS.urchin = { size: (1.5 + 2.5) / 6 }; TEMPLATE_BUILDER.urchin = 'urchin';
TEMPLATE_PARAMS.acropora = { size: (2.2 + 2.5) / 6, thick: 0.4, compact: 0.2, branch: 0.95, pig: 0.7 }; TEMPLATE_BUILDER.acropora = 'coral';
TEMPLATE_PARAMS.platygyra = { size: (2.6 + 2.5) / 6, thick: 0.9, compact: 0.95, branch: 0.05, pig: 0.4 }; TEMPLATE_BUILDER.platygyra = 'coral';
TEMPLATE_PARAMS.sponge = { size: (1.6 + 2.5) / 6 }; TEMPLATE_BUILDER.sponge = 'sponge';
TEMPLATE_PARAMS.fanworm = { size: (0.3 + 2.5) / 6 }; TEMPLATE_BUILDER.fanworm = 'fanworm';
TEMPLATE_PARAMS.softcoral = { size: (1.9 + 2.5) / 6, tox: 0.7 }; TEMPLATE_BUILDER.softcoral = 'softcoral';
TEMPLATE_PARAMS.zoanthid = { size: (0.9 + 2.5) / 6, tox: 0.5 }; TEMPLATE_BUILDER.zoanthid = 'zoanthid';
TEMPLATE_PARAMS.tunicate = { size: (0.9 + 2.5) / 6, tox: 0.45 }; TEMPLATE_BUILDER.tunicate = 'tunicate';
TEMPLATE_PARAMS.bivalve = { size: (1.3 + 2.5) / 6 }; TEMPLATE_BUILDER.bivalve = 'bivalve';
/** Body of a template, optionally with parameter overrides (M8 variants). */
export const BODY_TEMPLATES = Object.fromEntries(Object.keys(TEMPLATE_PARAMS).map(k => [k, (o = {}) => sortH(BUILDERS[TEMPLATE_BUILDER[k]]({ ...TEMPLATE_PARAMS[k], ...o }))]));

// M8 lineage variants: key -> { tpl, body (parameter overrides), shift (fixed per-lineage offsets of organ-gene parameters) }
export const VARIANT_SPECS = new Map();
export function registerVariant(key, spec) { VARIANT_SPECS.set(key, spec); }
export const templateOf = key => VARIANT_SPECS.get(key)?.tpl ?? key;
export const hasBody = key => !!BODY_TEMPLATES[templateOf(key)];

/** A founder's diploid developmental genome: two copies of its template, lightly varied. */
export function founderDevGenome(key, rng, spread = 0.03) {
  const v = VARIANT_SPECS.get(key), t = BODY_TEMPLATES[templateOf(key)](v?.body);
  if (v?.shift) { let i = 0; for (const g of t) if (g.p) for (let k = 0; k < g.p.length; k++, i++) g.p[k] = Math.min(1, Math.max(0, g.p[k] + v.shift[i % v.shift.length])); }
  const vary = h => { for (const g of h) { if (g.p) for (let k = 0; k < g.p.length; k++) g.p[k] = Math.min(1, Math.max(0, g.p[k] + rng.gauss() * spread)); if (g.t === 'conn') g.w += rng.gauss() * spread * 4; } return h; };
  return { a: vary(cloneHaplotype(t)), b: vary(cloneHaplotype(t)) };
}
export { ID as TEMPLATE_IDS, K };
