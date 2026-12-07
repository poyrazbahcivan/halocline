// Glue between the developmental genome (js/evo) and the ecology (biota.js).
// A fish's genome object g = { a, b } (fixed quantitative loci: physiology, life history, pigment, MHC, neutral)
// gains g.dev = { a: [genes], b: [genes] }: the developmental genome that grows its body and brain.
import { express as devExpress, meiosis as devMeiosis, mutate as devMutate, distance as devDist, Innovation, TAU0, TAU_MAX } from './genome.js';
import { develop, portsOf, describe, morphVector } from './develop.js';
import { biomech, abilities } from './biomech.js';
import { biomech2, organDescriptors } from './biomech2.js';
import { organVector } from './organ.js';
import { compileOrgan, ROLE, O, morphVectorOrgans } from './morph.js';
import { migrateDev, addFishSenses, addGate, placeFins, addCNS, addMuc } from './translate.js';
import { P } from '../params.js';
import { seedOrganTypes } from '../organ-types.js';
import { buildBrain } from './brain.js';
import { founderDevGenome, BODY_TEMPLATES, hasBody } from './founders.js';

export { Innovation };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

/** Founder: give genome g the developmental genome of body template `key` (if one exists). */
export function attachFounderDev(g, key, rng) { if (hasBody(key)) { g.dev = P.organGenomes ? migrateDev(founderDevGenome(key, rng)) : founderDevGenome(key, rng); if (P.organGenomes) { addCNS(g.dev.a, key); addCNS(g.dev.b, key); addMuc(g.dev.a, key); addMuc(g.dev.b, key); } } return g; }
const hasModules = dev => dev.a.some(g => g.t === 'mod' && g.k !== 0) || dev.b.some(g => g.t === 'mod' && g.k !== 0);

/** Offspring developmental genome from two parent genomes (either may lack g.dev: older saved fish). */
export function childDev(gm, gd, rng, innov, mult = 1, events) {
  let pm = gm.dev || gd.dev, pd = gd.dev || gm.dev;
  if (!pm) return undefined;
  // never pair module and organ genes (homologous genes must share a type): a stray module genome is migrated
  if (P.organGenomes) { if (hasModules(pm)) pm = migrateDev(pm); if (hasModules(pd)) pd = migrateDev(pd); }
  const ha = devMeiosis(pm, rng), hb = devMeiosis(pd, rng);
  for (const h of [ha, hb]) { const ev = devMutate(h, rng, innov, portsOf, mult); if (events) for (const e of ev) events.push(e); }
  return { a: ha, b: hb };
}

/** Grow body + brain and fold the body's abilities into the fish's phenotype. Fish without g.dev are left as they were. */
export function grow(f) {
  const dev = f.g.dev;
  if (!dev) return;
  // organ genomes (master plan P2) develop organs from tissues and are read by biomech2; module genomes as before
  const e = devExpress(dev), body = develop(e), organMode = body.parts.some(q => q.org);
  const org = organMode ? organDescriptors(body) : null, c = organMode ? biomech2(body, org) : biomech(body), ph = f.ph;
  // anatomy now decides these; physiology loci (Topt, P_crit, metabolism ...) remain quantitative genes and are
  // modulated by anatomy (gills set the ceiling of O2 uptake, tissue mix sets maintenance cost)
  ph.logMmax = c.logMmax; ph.depthR = c.depthR; ph.widthR = c.widthR;
  ph.eye = clamp(c.eye, 0.01, 0.14); ph.gape = clamp(c.gape, 0.03, 0.9);
  ph.pectS = c.pectS; ph.caudal = c.caudal; ph.fork = clamp(c.fork, 0, 1);
  ph.diet = clamp(c.diet, 0, 1);
  ph.pcrit = clamp(ph.pcrit * c.pcrit / 42, 20, c.sessile > 0.5 ? 85 : 140);   // sessile, low-demand bodies breathe across tentacles and skin
  ph.metab = clamp(ph.metab * c.metab / 1.15, 0.4, 3);
  f.cap = c;
  f.brain = buildBrain(e);
  f.bodyPlan = describe(body);
  f.abil = abilities(c);
  f.morph = organMode ? morphVectorOrgans(body, org) : morphVector(body);
  if (organMode) { const vs = org.map(organVector), nv = vs[0] ? vs[0].length : 0; f.orgV = new Float32Array(vs.length * nv); vs.forEach((v, i) => f.orgV.set(v, i * nv)); } else f.orgV = undefined;
  f.nParts = body.parts.length;
  f.body = renderBody(body, org, ph);
  f.finN = organMode ? f.body.parts.filter(q => q.o[O.ROLES] & ROLE.BLADE).length : body.parts.filter(q => q.k === 1).length;    // fins drawn by the trunk shader (caudal, dorsal, anal) only if fin genes exist
  // bottom-bound bodies: heavy and poor swimmers walk on the bed; strongly anchored bodies stay put
  f.benthic = !(c.sessile > 0.5) && (c.swimBL < 1.2 || c.walkBL > 0.4 * c.swimBL || c.burrow > 0.3);
  f.sessile = c.sessile > 0.5;
}

/**
 * Render body (P1): parts compiled once from their genes, plus for organ-bodied bilateral animals the trunk profile
 * (P1 S2): half-depth and half-width (body lengths) at PROF_N stations over the shader's body coordinate u = 0..0.84
 * (snout .. tail end). Two heritable sources multiply: the fusiform outline loci (head bluntness, position of greatest
 * depth, caudal peduncle; the same envelope the shader used) and the segment genes (segment p[1] depth, p[0] width,
 * linear between segment centres), so homeotic and segment-level changes show along the body. Scaled so the deepest
 * and widest stations equal biomech2's depthR and widthR: what is drawn is what the physics uses. Radial and module
 * bodies keep the shader's parametric outline.
 */
export const PROF_N = 16;
export function trunkProfile(body, ph) {
  const segs = body.segs, n = segs.length; if (!n || body.radial) return null;
  const at = (q, k) => { const x = Math.min(n - 1, Math.max(0, q * n - 0.5)), i = Math.floor(x), t = x - i, j = Math.min(n - 1, i + 1); return segs[i].p[k] * (1 - t) + segs[j].p[k] * t; };
  const dp = ph.depthPos ?? 0.3, head = ph.head ?? 0.5, ped = ph.peduncle ?? 0.3;
  const env = u => { if (u < dp) return Math.pow(Math.sin(1.5708 * Math.min(1, Math.max(0, u / dp))), 0.45 + 1.1 * head); const t = Math.min(1, Math.max(0, (u - dp) / (0.8 - dp))); return 1 + (ped - 1) * t * t * (3 - 2 * t); };
  const d = new Float64Array(PROF_N), w = new Float64Array(PROF_N); let dm = 0, wm = 0;
  for (let k = 0; k < PROF_N; k++) {
    const q = k / (PROF_N - 1), u = 0.84 * q, e = env(u);
    d[k] = e * (0.35 + 0.65 * at(q, 1)); w[k] = (0.55 * e + 0.45 * e * e) * (0.35 + 0.65 * at(q, 0));
    dm = Math.max(dm, d[k]); wm = Math.max(wm, w[k]);
  }
  const prof = new Float32Array(2 * PROF_N);
  for (let k = 0; k < PROF_N; k++) { prof[k] = 0.5 * ph.depthR * d[k] / dm; prof[PROF_N + k] = 0.5 * ph.widthR * w[k] / wm; }
  return prof;
}
export function renderBody(body, org, ph) {
  const rb = { radial: body.radial, nSeg: body.nSeg, parts: body.parts.map((q, i) => q.org
    ? { k: -1, parent: q.parent, side: q.side, copy: q.copy, ring: q.ring, x: q.x, o: compileOrgan(org[i], ph) }
    : { k: q.k, parent: q.parent, side: q.side, copy: q.copy, ring: q.ring, x: q.x, p: Array.from(q.p) }) };
  if (org) { const prof = trunkProfile(body, ph); if (prof) rb.prof = prof; }
  return rb;
}

/** One-time pass (P1 S2): founder fin organs get their anatomical attachment (translate.placeFins) and every living
 *  organ-bodied animal recompiles its render body (parts + trunk profile). Phenotype, capabilities, brain and learning
 *  are untouched. Returns { genomes, bodies } (0 when already done). */
export function placeFinsTank(sim) {
  if (sim.finPlaced) return { genomes: 0, bodies: 0 };
  let genomes = 0, bodies = 0;
  for (const f of [...sim.biota.fish, ...sim.biota.eggs]) if (f.g?.dev && f.g.dev.a.some(g => g.t === 'org') && placeFins(f.g.dev.a) + placeFins(f.g.dev.b)) genomes++;
  for (const f of sim.biota.fish) {
    if (f.dead || !f.g?.dev || !f.body) continue;
    const body = develop(devExpress(f.g.dev)); if (!body.parts.some(q => q.org)) continue;
    f.body = renderBody(body, organDescriptors(body), f.ph); bodies++;
  }
  sim.finPlaced = true;
  return { genomes, bodies };
}

/** Speed factor relative to the original fish model (~6 body lengths per second burst). */
export const speedShapeOf = f => f.cap ? clamp(Math.max(f.cap.swimBL, f.benthic ? f.cap.walkBL * 0.9 : 0) / 6, 0.03, 2) : null;

/** Developmental (body-plan + brain) distance between two genomes; 0 if either lacks one. */
export function devDistance(g1, g2) {
  if (!g1.dev || !g2.dev) return 0;
  return devDist(devExpress(g1.dev), devExpress(g2.dev));
}

/**
 * Founder-ID repair (bug found 2026-12-06): founders.js had no ID.FILT, so tunicate and bivalve founders carried a
 * filter gene with no id and a null child reference. In memory undefined matched undefined, so the fans grew until
 * the first save; after any reload the reference was null and every newly developed tunicate/bivalve had no filter.
 * The gene gets the id founders now use (39) and the reference is restored, deterministically (no RNG).
 * Animals whose saved body lacks the filter their genome codes for are regrown (phenotype kept). Returns counts.
 */
const FILT_ID = 39;
function repairHaplotype(h) {
  let n = 0;
  for (const g of h) {
    if (g.id == null && (g.t === 'mod' || g.t === 'org')) { g.id = FILT_ID; n++; }
    if (g.ch && g.ch.some(c => c == null)) { g.ch = g.ch.map(c => c == null ? FILT_ID : c); n++; }
  }
  for (let i = 1; i < h.length; i++) if (!(h[i - 1].id < h[i].id)) { h.sort((a, b) => a.id - b.id); n++; break; }   // meiosis needs id order
  return n;
}
export function repairFounderIds(sim) {
  const b = sim.biota; let genomes = 0, regrown = 0;
  for (const f of b.fish) {
    if (!f.g?.dev || !(repairHaplotype(f.g.dev.a) + repairHaplotype(f.g.dev.b))) continue;
    genomes++;
    const had = f.body?.parts?.length ?? 0, keep = { ...f.ph };
    if (!f.dead && develop(devExpress(f.g.dev)).parts.length > had) { grow(f); Object.assign(f.ph, keep); regrown++; }
  }
  for (const e of b.eggs) if (e.g?.dev && repairHaplotype(e.g.dev.a) + repairHaplotype(e.g.dev.b)) genomes++;
  return { genomes, regrown };
}

/**
 * Founder completion (P4, 2026-12-06): organ-genome fish lineages get the lateral-line canal and nares the named-part
 * system never had (translate.addFishSenses; idempotent). Only genomes change: living fish keep their developed body
 * and their learned brain (grow() would rebuild the brain and erase learning); every body developed from now on
 * carries the organs. The senses are read by the brain only from P5, so nothing behavioural is lost. Returns counts.
 */
export function completeFishSenses(sim) {
  const b = sim.biota; let genomes = 0;
  for (const f of [...b.fish, ...b.eggs]) if (f.g?.dev && addFishSenses(f.g.dev.a) + addFishSenses(f.g.dev.b)) genomes++;
  return { genomes };
}
/** P5: give every organ genome of the tank its lineage's founder CNS size (root species -> founder key). Idempotent. */
export function addCNSTank(sim, FOUNDERS) {
  const sp = sim.species, keyOf = new Map(); let n = 0;
  const key = id => { if (keyOf.has(id)) return keyOf.get(id); let s = sp.byId.get(id); while (s && s.parent != null && sp.byId.get(s.parent)) s = sp.byId.get(s.parent);
    const F = s && FOUNDERS.find(F => F.genus === s.genus && F.epithet === s.epithet); const k = F ? F.key : null; keyOf.set(id, k); return k; };
  for (const f of [...sim.biota.fish, ...sim.biota.eggs]) {
    if (!f.g?.dev || !f.g.dev.a.some(g => g.t === 'org')) continue;
    const k = key(f.sp); if (k && addCNS(f.g.dev.a, k) + addCNS(f.g.dev.b, k) + addMuc(f.g.dev.a, k) + addMuc(f.g.dev.b, k)) n++;
  }
  return n;
}
/** P5: give every organ genome the legacy-gate gene (start 0.1). Idempotent; returns the count. */
export function addGates(sim) {
  let n = 0;
  for (const f of [...sim.biota.fish, ...sim.biota.eggs]) {
    const organ = f.g?.dev && f.g.dev.a.some(g => g.t === 'org');
    if (organ && addGate(f.g.dev.a) + addGate(f.g.dev.b)) { n++; if (Object.hasOwn(f, 'gateG')) delete f.gateG; }
    // living brains built with the old tick-unit CTRNN array (`tau`, 1 = instant, tick 1/15 s) -> seconds (`tauS`)
    const b = f.brain;
    if (b && b.tau && !b.tauS) {
      b.tauS = new Float32Array(b.N); b.slow = 0;
      if (organ) for (let j = b.nIn; j < b.nIn + b.nHid; j++) { b.tauS[j] = b.tau[j] > 1 ? Math.min(TAU_MAX, b.tau[j] / 15) : TAU0; b.slow = 1; }
      delete b.tau;
    }
  }
  return n;
}

/**
 * P2 switch-over (master plan A, stage C): convert every genome in the tank to organ genes, once and
 * deterministically (no RNG). Living animals keep their phenotype (ph: size, colour, physiology already set at birth)
 * and get their organ body, capabilities, brain and render data re-derived; eggs carry the converted genome.
 * Returns counts. Sets P.organGenomes so founders and offspring are organ genomes from now on.
 */
export function migrateTank(sim) {
  repairFounderIds(sim);
  const b = sim.biota; let fish = 0, eggs = 0;
  for (const f of b.fish) {
    if (!f.g || !f.g.dev || !hasModules(f.g.dev)) continue;
    f.g.dev = migrateDev(f.g.dev); fish++;
    const keep = { ...f.ph };
    grow(f);
    Object.assign(f.ph, keep);                      // phenotype stays as developed; anatomy-derived data is refreshed
  }
  for (const e of b.eggs) if (e.g && e.g.dev && hasModules(e.g.dev)) { e.g.dev = migrateDev(e.g.dev); eggs++; }
  P.organGenomes = 1;
  seedOrganTypes(sim);                              // organ types present at switch-over are the founder types
  return { fish, eggs };
}

// Genes are copy-on-write (meiosis shares parent gene objects; mutate and the migrations copy before changing), so
// content-identical genes can be one object. Older saves and pre-COW offspring hold private copies; this pass interns
// them (one object per distinct allele across fish, eggs and haplotypes). Returns { genes, distinct }.
export function internGenes(sim) {
  const pool = new Map(); let genes = 0;
  const key = g => JSON.stringify(g, (k, v) => ArrayBuffer.isView(v) ? [v.constructor.name, ...v] : v);
  for (const f of [...sim.biota.fish, ...sim.biota.eggs]) {
    const d = f.g?.dev; if (!d) continue;
    for (const h of [d.a, d.b]) for (let i = 0; i < h.length; i++) {
      const k = key(h[i]), o = pool.get(k); genes++;
      if (o) h[i] = o; else pool.set(k, h[i]);
    }
  }
  return { genes, distinct: pool.size };
}
