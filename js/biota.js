// Organisms: fish (individual-based, diploid), eggs, macrophyte shoots, pellets, carcasses.
// Fitness is never computed: survival and reproduction emerge from energetics, physiology,
// predation, disease and mate choice in the shared environment.
import { emitOdour, signatureOf, OD_LEAK, S_DECAY } from './env-signal.js';
import { P } from './params.js';
import { NX, NY, N, LX, LY, LZ, DX, VC, ROCK_Z, ROCK_RIM, rockFront } from './terrain.js';
import { rock3d } from './rock3d.js';
import { PLANT_FORMS, founderPlantG, clonePlantG, crossPlantG, plantPhen, plantDist, plantVarieties, updatePlantSpecies } from './flora.js';
import { meiosis, mutate, express, extendGenome, geneticDistance, founderDivergence, FOUNDER_KEY_BY_GENUS, NI, NH, NO, newGenome, founderGenome, FOUNDERS, L as LI, NL } from './genome.js';
import { nh3Fraction } from './chem.js';
import { clearVecCache } from './species.js';
import { grow, childDev, attachFounderDev, devDistance, speedShapeOf, Innovation } from './evo/organism.js';
import { templateOf } from './evo/founders.js';
import { think } from './evo/brain.js';
import { fillPorts, bioField } from './evo/sense.js';
import { SENSE_OPT } from './evo/develop.js';
import { radStocked, radFounding } from './evo/radiation.js';
import { develop as devDevelop } from './evo/develop.js';
import { express as devExpress } from './evo/genome.js';
import { organDescriptors } from './evo/biomech2.js';
import { T as TIS_IDX, GP as GP_IDX } from './evo/organ.js';
const T_GLA = TIS_IDX.GLA, GP_ODO = GP_IDX.ODO;
const DEV = { develop: devDevelop, express: devExpress, organDescriptors };
/** Expressed legacy-gate gene of an organ-genome animal (P5), cached on the animal; null if its genome has none. */
// P5 C3 motor model: commanded rates act over a reaction horizon (s); pitch capacity (rad/s) at full command
export const MOTOR_H = 0.25, PITCH_RATE = 2;
/** True if the brain's motor outputs receive synapses (an output neuron with no inputs is not a controller). Cached. */
/** Output indices (into the brain's outputs) of CHR.display effectors that receive at least one synapse (P7). */
function wiredOuts(b, name, key) {
  if (b[key] === undefined) {
    const o0 = b.N - b.nOut, d = [];
    if (b.outNames) b.outNames.forEach((n, j) => { if (n === name) { for (let k = 0; k < b.dst.length; k++) if (b.dst[k] === o0 + j) { d.push(j); break; } } });
    Object.defineProperty(b, key, { value: d, writable: true, enumerable: false, configurable: true });
  }
  return b[key];
}
const dispIdx = b => wiredOuts(b, 'CHR.display', '_di'), secIdx = b => wiredOuts(b, 'GLA.secrete', '_si');
/** Odour signature (0..1) of the animal's most glandular organ (gene gp[ODO]); null without gland tissue. */
function glandSig(f) {
  if (f._gs !== undefined) return f._gs;
  let s = null;
  if (f.g?.dev) { let best = 0; for (const d of organDescriptors(devDevelop(devExpress(f.g.dev)))) if (d.Vt[T_GLA] > best) { best = d.Vt[T_GLA]; s = d.gp[GP_ODO]; } }
  Object.defineProperty(f, '_gs', { value: s, writable: true, enumerable: false, configurable: true });
  return s;
}
function motorWired(b) {
  if (b._mw === undefined) { const o = b.N - b.nOut + NO; let w = false; for (let k = 0; k < b.dst.length; k++) if (b.dst[k] >= o && b.dst[k] < o + 3) { w = true; break; } Object.defineProperty(b, '_mw', { value: w, enumerable: false }); }
  return b._mw;
}
function gateOf(f) {
  if (f.gateG === undefined) { const ax = devExpress(f.g.dev).find(q => q.t === 'axis'); Object.defineProperty(f, 'gateG', { value: ax && ax.gate !== undefined ? ax.gate : null, writable: true, enumerable: false, configurable: true }); }
  return P.gateForce >= 0 && f.gateG !== null ? P.gateForce : f.gateG;
}
import { hypot2, hypot3 } from './fmath.js';
import { observe, features } from './behaviour.js';
import { cnsFrac, hiddenCap } from './evo/translate.js';
import { strike, aversion, learnAversion } from './evo/interact.js';
import { toxicOf } from './evo/biomech2.js';
import { observeSignal } from './observe/info.js';
const DRY75 = Math.pow(0.1, 0.75);   // (dry/wet mass)^¾ of soft suspension feeders, for dry-mass clearance laws

const KB = 8.617e-5;
const JC = 467;                 // J per mmol organic C
const NCR = 16 / 106, PCR = 1 / 106;   // Redfield N:C and P:C of tissue and detritus
// pellet N and P per joule (18 kJ per g dry feed): protein is 16 % N
export const pelletN = () => P.feedProtein * 0.16 / 14 * 1000 / 18000, pelletP = () => P.feedP / 31 * 1000 / 18000;
const RHO_FISH = 1.05e6;        // g m⁻³
const GIVE_UP_S = 20, IGNORE_S = 120, PAR_E = 3;   // PAR_E: J per engorged gnathiid-like ectoparasite (~1 mg wet)
const ATTN = 48, HC = 0.2, HX = Math.ceil(LX / HC) + 1, HY = Math.ceil(LY / HC) + 1;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sig = x => 1 / (1 + Math.exp(-x));

// Every animal object has the same keys in the same (sorted) order, so V8 gives all of them ONE hidden class and the
// hot loops stay monomorphic. Fields some animals only acquire later (symbiont state, anchoring, death day) are
// declared up front with values that behave exactly like "absent" at every use (?? / || / boolean tests).
// loci appended after the original genome (old saves get them filled in at load)
const APPENDED = ['focus', 'care', 'batch', 'pld', 'settle', 'clonal'];
// body plans that reproduce clonally in nature: anemone fission, coral and soft-coral fragmentation, zoanthid and
// sponge budding/fragmentation (Highsmith 1982; Sebens 1979). Solitary ascidians, bivalves and urchins do not.
const CLONAL_KEYS = new Set(['anemone', 'acropora', 'platygyra', 'sponge', 'softcoral', 'zoanthid']);
export const ANIMAL_EXTRA = { genet: null, nInd: 1, fightD: null, homeX: null, homeY: null, homeZ: null, homeD: null, chaseId: null, chaseUntil: 0, par: 0, anchored: false, symTol: null, dhd: 0, bleach: 0, photo: 0, deathDay: null, g03: null, mot: null, poisonDay: null, stungDay: null, shelterDay: null, shade: 0, cleaned: 0, disp: 0, sec: 0, ageD: null, strain: 0, immKey: null, srchSp: -1, srchW: 0 };
const FLOWKEY = new Map();
export const isAnimalKeys = ks => ks.includes('hid') && ks.includes('dr') && ks.includes('sch') && ks.includes('ph');
export function canonAnimal(f) {
  const ks = [...new Set([...Object.keys(f), ...Object.keys(ANIMAL_EXTRA)])].sort();
  return Object.fromEntries(ks.map(k => [k, k in f ? f[k] : ANIMAL_EXTRA[k]]));
}

export const CAUSES = ['predation', 'starvation', 'senescence', 'hypoxia', 'ammonia', 'thermal', 'disease', 'sulfide', 'background', 'nitrite'];

export class Biota {
  constructor(sim) {
    this.sim = sim; this.env = sim.env; this.ter = sim.ter; this.rng = sim.rng;
    this.fish = []; this.eggs = []; this.plants = []; this.pellets = []; this.corpses = [];
    this.nextId = 1; this.nextPlant = 1;
    this.eggHash = Array.from({ length: HX * HY }, () => []);
    this.flows = new Map();          // "src>sp" -> J d⁻¹ (exponential moving average)
    this.flowAcc = new Map();
    this.deaths = Object.fromEntries(CAUSES.map(c => [c, 0]));
    this.deathsRecent = Object.fromEntries(CAUSES.map(c => [c, 0]));
    this.births = 0; this.eggsLaid = 0; this.eggsDead = 0;
    this.mhcFreq = new Map();        // sp -> Map(allele -> freq)
    this.inbuf = new Float32Array(NI);
    this.devEvents = [];             // structural mutations in recent gametes (drained by analytics)
    this.time = 0;
  }

  /** How well prey's body resists this predator (0..0.95): armour (unless the predator can crush it), stinging
   *  tentacles, venomous spines. Bodies grown from the developmental genome only; old-model fish have none. */
  defence(prey, pred) {
    const c = prey.cap; if (!c) return 0;
    const crush = pred.cap ? clamp(pred.cap.bite / 1.2, 0, 1) : 0.3;
    return clamp(0.8 * c.armour * (1 - 0.7 * crush) + 0.92 * c.sting + 0.7 * c.venom + 0.3 * c.deter, 0, 0.97);   // nematocysts deter nearly all fish (Mebs 2009)
  }

  /** A sessile recruit: the planula/larva drifts, samples a few spots and settles where crustose coralline algae
   *  are densest (CCA chemically induce coral settlement; Morse et al. 1988, Heyward & Negri 1999). */
  settleLarva(f, e) {
    const bn = this.sim.benthos, r = this.rng;
    let bx = f.x, by = f.y, bs = -1;
    const tries = e.larva ? Math.round(2 + 10 * (e.midP?.settle ?? 0.4)) : 2;
    for (let t = 0; t < tries; t++) {
      const x = e.pel != null ? clamp(e.x + (r.f() - 0.5) * 0.4, 0.05, LX - 0.05) : e.larva ? 0.1 + r.f() * (LX - 0.2) : clamp(f.x + (r.f() - 0.5) * 0.2, 0.05, LX - 0.05);   // a pelagic larva settles near where it drifted
      const y = 0.1 + r.f() * (LY * 0.7);
      const k = bn ? bn.near(x, y, 0.15, f.z) : -1;
      const sc = (k >= 0 ? bn.cca[k] + 0.2 * (1 - bn.turf[k] / P.turfMax) + 0.05 * r.f() : r.f() * 0.05) - (P.spaceOn ? 0.5 * this.occupied(x, y) : 0);
      if (sc > bs) { bs = sc; if (k >= 0) { const c = bn.cell[k]; bx = (c % NX + 0.5) * DX; by = (Math.floor(c / NX) + 0.9) * DX; } else { bx = x; by = y; } }
    }
    f.x = bx; f.y = by; f.z = 0.1 + r.f() * (LZ - 0.2); f.anchored = false;
    this.settle(f);
  }

  /** Fraction of a settling spot already covered by a sessile animal (0..1), from the last spatial hash (P6 space). */
  occupied(x, y) {
    const g = this._g; if (!g) return 0;
    let o = 0; const cx = clamp(Math.floor(x / HC), 0, HX - 1), cy = clamp(Math.floor(y / HC), 0, HY - 1);
    for (let yy = Math.max(0, cy - 1); yy <= Math.min(HY - 1, cy + 1); yy++) for (let xx = Math.max(0, cx - 1); xx <= Math.min(HX - 1, cx + 1); xx++) {
      const c = xx + yy * HX;
      for (let k = g.start[c]; k < g.start[c + 1]; k++) { const a = g.ord[k]; if (!a || a.dead || !a.sessile) continue; const d = Math.hypot(a.x - x, a.y - y), R = 0.5 * a.L + 0.01; if (d < R) o = Math.max(o, 1 - d / R); }
    }
    return o;
  }
  /** M9: the water section an entity at depth z lives in (the one Environment of a single-section tank). */
  envOf(o) { const es = this.sim.envs; return es ? es[Math.min(es.length - 1, Math.max(0, Math.floor(o.z / LZ * es.length)))] : this.env; }

  /** Sessile bodies attach to the first hard or sandy surface below them (larval settlement). */
  settle(f) {
    const env = this.envOf(f), ter = env.ter;
    for (let k = 0; k < 400; k++) {
      const sand = ter.sandAt(f.x, f.z);
      if (f.y <= sand + 0.006) { f.y = sand + 0.006; break; }
      const sd = env.sampleIdx(ter.sdf, f.x / DX - 0.5, (f.y - 0.006) / DX - 0.5);
      if (sd < 0.012) {                                                          // resting on rock:
        // the section rock is a slab around ROCK_Z; settlers sit on its front face (same bulge as the render mesh)
        const h = ter.rockAt(f.x, f.y - 0.012);
        if (h > 0) f.z = ROCK_Z - rockFront(h) - 0.008;
        if (P.solidBodies) this.seatOnRock(f, env.ter);                          // notebook 69: on the drawn stone, not in it
        if (env.S > 1) f.z = clamp(f.z, env.ter.z0 + 0.01, env.ter.z1 - 0.01);   // M9: stays on the rock of its own section
        break;
      }
      f.y -= 0.004;
    }
    f.vx = f.vy = f.vz = 0; f.anchored = true;
  }

  /** Water cells of the 3×3 neighbourhood of cell c (cached). */
  catchment(c, env = this.env) {
    const cache = this._catch || (this._catch = new Map()), key = c + (env.sec || 0) * (N + 1);
    let r = cache.get(key); if (r) return r;
    r = [];
    const i = c % NX, j = (c - i) / NX, sol = env.solid;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= NX || jj >= NY) continue;
      const q = ii + jj * NX; if (!sol[q]) r.push(q);
    }
    if (!r.length) r.push(c);
    cache.set(key, r); return r;
  }

  innov() { return this.sim.innov || (this.sim.innov = new Innovation(100000)); }

  // ------------------------------------------------------------------ creation
  derive(f) {
    const ph = f.ph;
    f.Mmax = Math.pow(10, ph.logMmax);
    f.kShape = Math.PI / 6 * ph.depthR * ph.widthR * 0.66;
    f.conspic = clamp(0.45 * ph.sat * (1 - 0.4 * ph.counter) + 0.22 * ph.contrast * (ph.bars + ph.stripes + ph.spots) / 1.5
      + (f.male ? 0.35 : 0.06) * ph.ornament * ph.sat + 0.08 * ph.irid, 0, 1);
    f.costMult = ph.metab
      * (1 + 0.3 * (1 - (ph.pcrit - 25) / 85))
      * (1 + 0.08 * (ph.nh3Tol - 1))
      * (1 + 2.5 * (ph.eye - 0.07))
      * (f.male ? 1 + 0.15 * ph.ornament : 1)
      * clamp(1 + 0.18 * (1 / ph.senesc - 1), 0.85, 1.4)
      * (1 + 0.12 * (ph.growth - 1));
    f.peakPerf = Math.pow(5 / ph.Tbreadth, 0.22);
    f.visMult = ph.vision * Math.sqrt(ph.eye / 0.08);
    f.speedShape = clamp(1.15 - 0.9 * (ph.depthR - 0.22), 0.6, 1.3) * (0.85 + 0.3 * ph.fork) * (0.8 + 0.8 * (ph.caudal - 0.12));
    f.agility = clamp(2.5 + 6 * ph.depthR + 4 * ph.pectS - 1.5 * ph.fork, 1.5, 8);
    if (f.cap) f.speedShape = speedShapeOf(f);   // speed from biomechanics when the body was grown
    f.aePlant = P.aePlant * (1 - 0.7 * ph.diet);
    f.aeAnimal = P.aeAnimal * (0.55 + 0.45 * ph.diet);
    f.aeDet = P.aeDet * (1.2 - 0.8 * ph.diet);
  }

  lengthOf(f) { return Math.cbrt(f.M / (RHO_FISH * f.kShape)); }

  makeFish(g, sp, x, y, z, M, gen, mom, dad, day) {
    const r = this.rng;
    const ph = express(g, r);
    const f = {
      id: this.nextId++, sp, g, ph, male: ph.male, gen, mom, dad, born: day,
      x, y, z, vx: 0, vy: 0, vz: 0, yaw: r.f() < 0.5 ? 0 : Math.PI, pitch: 0, roll: 0, phase: r.f() * 6.28, beat: 2, turn: 0,
      M, Mpeak: M, L: 0, E: 0, gut: 0, repro: 0, age: 0, mature: false, lastSpawn: -99,
      health: 1, pain: 0, infected: 0, immune: 0, dmg: 0,
      hid: new Float32Array(NH), dr: new Float32Array(NO), tgt: null, mode: 'explore',
      offspring: 0, eggsLaid: 0, kills: 0, sense: r.int(4), wseed: r.f() * 100, cool: 0,
      threat: null, mate: null, sch: [0, 0, 0, 0, 0, 0, 0], habx: 0, haby: 0, sepx: 0, sepy: 0, sepz: 0, prey: null, visR: 0.3, food: 0, foodDir: [0, 0, 0],
      dead: false, cause: null, nest: null, U: 0, Urel: 0, o2f: 1, perf: 1, ate: 0, met: 0, lastIn: new Float32Array(NI), stress: '',
    };
    grow(f);                                   // developmental genome -> body, abilities, brain (js/evo)
    this.derive(f);
    f.L = this.lengthOf(f);
    f.E = this.reserveCap(f) * 0.6;
    return canonAnimal(f);
  }

  reserveCap(f) { return P.reserveMax * f.M * P.eDens; }

  seedFounders(day, pools) {
    const r = this.rng, sim = this.sim;
    for (let k = 0; k < FOUNDERS.length; k++) {
      const fd = FOUNDERS[k];
      if (P.radiation && !radStocked(k)) continue;                       // M8 founding subset (P.radLineages, notebook 65)
      // M8 waves (P.radWaves days, notebook 64): predator relatives settle in a second wave, as aquarists stock a new tank
      if (k >= 17 && P.radiation && P.radWaves > 0 && fd.t.diet >= 0.6) { (sim.flags ??= {}).radWave = day + P.radWaves; continue; }
      const sp = sim.species.create({ genus: fd.genus, epithet: fd.epithet, founder: true, day });
      fd.spId = sp.id;
      const rf = k >= 17 && P.radiation ? radFounding(fd) : null;        // M8 equal-biomass founding (P.radBudget, notebook 66)
      const adult = rf ? rf.adult : !(k >= 17 && P.radiation && P.radJuv);   // M8 relatives settle as juveniles (5 % of adult mass; notebook 63)
      for (let n = 0, nn = rf ? rf.n : fd.count; n < nn; n++) this.spawnFounder(fd, sp.id, pools[k], day, adult);
    }
  }

  spawnFounder(fd, spId, pool, day, adult) {
    const r = this.rng;
    const g = attachFounderDev(founderGenome(fd, r, pool), fd.key, r);
    const mmax = Math.pow(10, fd.t.logMmax);
    const M = adult ? mmax * (0.25 + 0.6 * r.f()) : mmax * 0.05;
    let x = 0.3 + r.f() * (LX - 0.6), z = 0.1 + r.f() * (LZ - 0.2);
    // M8 settling refuge (P.radRefuge, notebook 65): founding juveniles avoid settling within reach of a stinging host,
    // as larvae read host cues (up to 8 redraws; off by default, so nothing changes for other tanks)
    if (!adult && P.radiation && P.radRefuge) for (let t = 0; t < 8; t++) {
      if (!this.fish.some(h => !h.dead && h.sessile && h.cap && h.cap.sting > 0.15 && Math.hypot(h.x - x, h.z - z) < h.L + 0.08)) break;
      x = 0.3 + r.f() * (LX - 0.6); z = 0.1 + r.f() * (LZ - 0.2);
    }
    const ymin = this.ter.sandAt(x, z) + 0.06;
    let y = ymin + r.f() * (LY - 0.15 - ymin);
    if (fd.t.depthPref < 0.2) y = ymin + r.f() * 0.15;
    const f = this.makeFish(g, spId, x, y, z, M, 0, 0, 0, day);
    if (f.sessile || f.benthic) f.y = ymin - 0.05 + 0.004;                    // bottom-bound bodies start on the bed
    const onRock = f.sessile && fd.hard && this.seedOnRock(f);                  // rock-encrusting forms start on hard substrate
    if (adult) { f.age = fd.t.ageMat * (0.8 + 0.8 * r.f()); f.mature = f.age > f.ph.ageMat && f.M > 0.2 * f.Mmax; f.repro = f.mature && !f.male ? f.ph.eggE * 10 * r.f() : 0; }
    if (!onRock) this.placeFree(f);
    if (f.sessile) this.settle(f);
    this.fish.push(f);
    return f;
  }

  /** Put a sessile animal on the rockwork (not the sand): sample the rock silhouette for an exposed point, then lie on its
   *  front face. Falls back to wherever it already is if the rock has no free surface in 60 tries. */
  seedOnRock(f) {
    const r = this.rng, ter = this.ter;
    for (let k = 0; k < 60; k++) {
      const x = 0.15 + r.f() * (LX - 0.3);
      let y = ter.sandAt(x, ROCK_Z) + 0.03 + r.f() * 0.6 * LY;
      if (ter.rockAt(x, y) <= 0.02) continue;
      while (y < LY - 0.1 && ter.rockAt(x, y) > 0.005) y += 0.004;               // climb to the top of this rock column
      if (y >= LY - 0.1) continue;
      const h = ter.rockAt(x, y - 0.012);
      f.x = x; f.y = y + 0.004; f.z = ROCK_Z - (h > 0 ? rockFront(h) : 0) - 0.008;
      if (P.solidBodies) this.seatOnRock(f, ter);
      return true;
    }
    return false;
  }

  placeFree(f) {
    for (let k = 0; k < 30; k++) {
      const e = this.envOf(f), s = e.sampleIdx(e.ter.sdf, f.x / DX - 0.5, f.y / DX - 0.5);
      if (s > 0.06) return;
      f.x = 0.2 + this.rng.f() * (LX - 0.4);
      f.y = this.ter.sandAt(f.x, f.z) + 0.1 + this.rng.f() * 0.8;
    }
  }

  seedPlants() {
    const r = this.rng, ter = this.ter;
    const meadows = [[1.42, 0.3, 14, 0], [1.72, 0.5, 12, 0], [1.3, 0.12, 8, 0], [0.3, 0.35, 10, 0], [2.7, 0.4, 9, 0], [1.6, 0.18, 6, 0], [1.15, 0.45, 5, 1], [1.95, 0.4, 5, 1], [0.5, 0.2, 4, 1], [2.55, 0.15, 4, 1], [0.8, 0.3, 6, 2], [2.25, 0.25, 5, 2], [1.0, 0.2, 5, 3], [2.05, 0.15, 5, 3], [0.6, 0.45, 5, 4], [2.4, 0.42, 5, 4]];
    for (const [mx, mz, n, type] of meadows) {
      for (let k = 0; k < n; k++) {
        const x = clamp(mx + (r.f() - 0.5) * 0.3, 0.08, LX - 0.08), z = clamp(mz + (r.f() - 0.5) * 0.22, 0.06, LZ - 0.06);
        this.addPlant(type, x, z, 0.5 + 0.5 * r.f());
      }
    }
  }

  addPlant(type, x, z, fill, g) {
    const ter = this.ter;
    const yb = ter.sandAt(x, z);
    if (z > ROCK_Z - 0.12 && ter.rockAt(x, yb + 0.03) > 0) return null;
    for (const p of this.plants) if (hypot2(p.x - x, p.z - z) < 0.035) return null;
    const r = this.rng;
    const pl = { id: this.nextPlant++, type, x, z, yb, blades: [], C: 0, health: 1, epi: 0, grazed: 0, g: g || founderPlantG(type, r) };
    this.plantForm(pl);
    const nb = Math.max(1, Math.round(pl.maxBlades * fill));
    for (let k = 0; k < nb; k++) pl.blades.push(this.newBlade(pl, pl.maxLen * (0.3 + 0.7 * r.f()) * fill));
    pl.C = pl.blades.reduce((s, b) => s + b.len, 0) * pl.dens;
    this.plants.push(pl);
    return pl;
  }
  /** Apply a shoot's genome to its form (new blades follow it; existing blades keep their size). */
  /** Shorten a plant's blades by C mmol of tissue in total (a recruit its parent could not fully supply). */
  shrinkPlant(pl, C) {
    let need = C / pl.dens;
    for (const b of pl.blades) { const dl = Math.min(b.len, need); b.len -= dl; need -= dl; if (need <= 0) break; }
    pl.blades = pl.blades.filter(b => b.len > 0);
    pl.C = pl.blades.reduce((s, b) => s + b.len, 0) * pl.dens;
  }
  plantForm(pl) {
    if (!pl.g) pl.g = founderPlantG(pl.type, this.rng);
    const ph = plantPhen(pl.type, pl.g);
    pl.ph = ph; pl.maxLen = ph.maxLen; pl.width = ph.width; pl.maxBlades = ph.maxBlades; pl.dens = ph.dens;
    return ph;
  }
  newBlade(pl, len) {
    const r = this.rng;
    return { len, max: pl.maxLen * (0.7 + 0.3 * r.f()), ang: (r.f() - 0.5) * 0.7, twist: r.f() * 6.28, phase: r.f() * 6.28, age: 0, tip: 0, w: pl.width * (0.8 + 0.4 * r.f()) };
  }

  // ------------------------------------------------------------------ spatial hashing
  // Animals sorted by grid cell (counting sort, stable: array order kept inside a cell) with their positions in
  // contiguous typed arrays, so range checks during perception never touch the animal objects. Positions are the
  // start-of-step snapshot; perception culls with a margin and then measures exact distances on the live object,
  // so results are identical to scanning the objects directly. Non-enumerable: never saved.
  // Neighbour grid for perception, rebuilt each step: animals sorted by HC cell (counting sort), with the fields
  // perception reads about OTHER animals copied into flat arrays (struct of arrays). Nothing an animal perceives
  // changes during the perception phase, so the copies equal the live values; reading them instead of chasing
  // each neighbour's object and phenotype keeps the hot loop in a few contiguous cache lines (M1c stage 2).
  rebuildHash(day) {
    const fish = this.fish, N = fish.length, NC = HX * HY;
    let g = this._g;
    if (!g || g.cap < N) {
      const cap = Math.max(1024, N * 2), F64 = () => new Float64Array(cap);
      g = { cap, start: new Int32Array(NC + 1), cellOf: new Int32Array(cap), slotOf: new Int32Array(cap), ord: new Array(cap),
        x: F64(), y: F64(), z: F64(), vx: F64(), vy: F64(), vz: F64(), sp: F64(), L: F64(), M: F64(), con: F64(), hue: F64(), par: F64(), U: F64(), disp: F64(),
        gape: F64(), depth: F64(), pred: new Uint8Array(cap), male: new Uint8Array(cap), dead: new Uint8Array(cap), ready: new Uint8Array(cap) };
      Object.defineProperty(this, '_g', { value: g, writable: true, enumerable: false, configurable: true });
    }
    const st = g.start; st.fill(0);
    for (let n = 0; n < N; n++) {
      const f = fish[n];
      const c = clamp(Math.floor(f.x / HC), 0, HX - 1) + clamp(Math.floor(f.y / HC), 0, HY - 1) * HX;
      g.cellOf[n] = c; st[c + 1]++;
    }
    for (let c = 0; c < NC; c++) st[c + 1] += st[c];
    const fill = this._fill || (this._fill = new Int32Array(NC));
    fill.set(st.subarray(0, NC));
    Object.defineProperty(this, '_fill', { value: fill, writable: true, enumerable: false, configurable: true });
    for (let n = 0; n < N; n++) {
      const f = fish[n], k = fill[g.cellOf[n]]++, ph = f.ph;
      g.slotOf[n] = k; g.ord[k] = f; g.x[k] = f.x; g.y[k] = f.y; g.z[k] = f.z; g.vx[k] = f.vx; g.vy[k] = f.vy; g.vz[k] = f.vz;
      g.sp[k] = f.sp; g.L[k] = f.L; g.M[k] = f.M; g.con[k] = f.conspic + 0.5 * (f.disp || 0); g.disp[k] = f.disp || 0; g.hue[k] = f.ph.hue; g.par[k] = f.par || 0; g.U[k] = f.U || 0;
      // canEat(pred, prey) terms: pred.ph.diet >= P.predMin, pred.L vs 1.35 prey.L, prey depth vs pred gape
      g.pred[k] = ph.diet < P.predMin ? 0 : 1; g.gape[k] = ph.gape * f.L * 0.5; g.depth[k] = f.L * ph.depthR;
      g.male[k] = f.male ? 1 : 0; g.dead[k] = f.dead ? 1 : 0; g.ready[k] = 2;   // 2 = not yet evaluated (readyAt)
    }
    // E2 control (P.dispShuffle): receivers see the display levels of the population in a fixed scrambled pairing, so
    // the signal keeps its distribution and its cost to the sender (conspicuousness above stays real) but carries no
    // information about who shows it. Deterministic per step and draws nothing from the sim rng.
    if (P.dispShuffle && N > 1) {
      if (!this._dsh || this._dsh.buf.length < N) Object.defineProperty(this, '_dsh', { value: { buf: new Float64Array(N * 2), n: 0 }, writable: true, enumerable: false, configurable: true });
      const buf = this._dsh.buf;
      for (let k = 0; k < N; k++) buf[k] = g.disp[k];
      const off = 1 + ((this._dsh.n++ * 7919) % (N - 1));
      for (let k = 0; k < N; k++) g.disp[k] = buf[(k + off) % N];
    }
  }
  /** ready(o, day) for grid slot k, evaluated on first use in this step (nothing it reads changes in perception). */
  readyAt(g, k, day) {
    let r = g.ready[k];
    if (r === 2) r = g.ready[k] = !g.dead[k] && this.ready(g.ord[k], day) ? 1 : 0;
    return r;
  }
  // plants indexed by x column (HC wide): perception only scans columns within sight
  rebuildPlantCols() {
    const pc = this.plantCols || (this.plantCols = Array.from({ length: HX }, () => []));
    for (let i = 0; i < HX; i++) pc[i].length = 0;
    for (const pl of this.plants) pc[clamp(Math.floor(pl.x / HC), 0, HX - 1)].push(pl);
  }
  // Per-step flat copy of the egg hash (first 40 entries per cell, as perception scans): position and death flag
  // (eggs do not move; deaths happen outside the perception phase), so the scan touches few egg objects.
  flatEggs() {
    const h = this.eggHash, NC = HX * HY;
    let n = 0; for (let c = 0; c < NC; c++) n += Math.min(40, h[c].length);
    let q = this._eg;
    if (!q || q.cap < n) {
      const cap = Math.max(512, n * 2);
      q = { cap, start: new Int32Array(NC + 1), x: new Float64Array(cap), y: new Float64Array(cap), z: new Float64Array(cap), dead: new Uint8Array(cap), ref: new Array(cap) };
      Object.defineProperty(this, '_eg', { value: q, writable: true, enumerable: false, configurable: true });
    }
    let k = 0;
    for (let c = 0; c < NC; c++) {
      q.start[c] = k; const cell = h[c], m = Math.min(40, cell.length);
      for (let i = 0; i < m; i++, k++) { const e = cell[i]; q.ref[k] = e; q.x[k] = e.x; q.y[k] = e.y; q.z[k] = e.z; q.dead[k] = e.dead ? 1 : 0; }
    }
    q.start[NC] = k;
  }
  rebuildEggHash() {
    const h = this.eggHash;
    for (let i = 0; i < h.length; i++) h[i].length = 0;
    for (const e of this.eggs) {
      const i = clamp(Math.floor(e.x / HC), 0, HX - 1), j = clamp(Math.floor(e.y / HC), 0, HY - 1);
      h[i + j * HX].push(e);
    }
  }

  // ------------------------------------------------------------------ helpers
  perf(f, T) {
    const d = T - f.ph.Topt, w = f.ph.Tbreadth;
    const x = d < 0 ? d / w : d / (w * 0.45);       // TPCs fall faster above the optimum
    return f.peakPerf * Math.exp(-x * x);
  }
  canEat(pred, prey) {
    if (pred === prey || pred.ph.diet < P.predMin) return false;
    if (pred.L < prey.L * 1.35) return false;
    const preyDepth = prey.L * prey.ph.depthR;
    return preyDepth < pred.ph.gape * pred.L * 0.5;
  }
  attractiveness(fem, m) {
    const sigma = 0.05 + 0.4 * (1 - fem.ph.choosy);
    const d = m.ph.hue - fem.ph.prefHue;
    const pref = Math.exp(-d * d / (2 * sigma * sigma));
    const orn = 0.4 + m.ph.ornament * (0.4 + 0.6 * m.ph.sat);
    // phenotype matching (species recognition): colour, pattern and body size
    const p = m.ph, q = fem.ph;
    const dv = (p.hue - q.hue) ** 2 + 0.5 * ((p.bars - q.bars) ** 2 + (p.spots - q.spots) ** 2 + (p.stripes - q.stripes) ** 2) + ((p.logMmax - q.logMmax) / 2.5) ** 2;
    const recog = Math.exp(-dv / (2 * 0.12 * 0.12));
    return Math.pow(pref, P.assort) * recog * orn * Math.sqrt(m.L / fem.L) * m.health;
  }
  ready(f, day) {
    if (!f.mature || f.health < 0.5) return false;
    if (f.male) return f.E > 0.2 * this.reserveCap(f);
    return f.repro >= f.ph.eggE * 5 && day - f.lastSpawn >= (f.ph.batch ?? P.spawnInterval);   // heritable batch interval (P8 lh)
  }
  addFlow(src, sp, J) {
    let m = FLOWKEY.get(src); if (!m) FLOWKEY.set(src, m = new Map());
    let k = m.get(sp); if (k === undefined) m.set(sp, k = src + '>' + sp);   // interned key, no string building per bite
    this.flowAcc.set(k, (this.flowAcc.get(k) || 0) + J);
  }

  // ------------------------------------------------------------------ sensing + neural control
  // Perception is PURE with respect to shared state: it reads the world and writes only f's own perception fields
  // (threat, mate, prey, schooling sums, separation, target, gradients) and this animal's slot in the scratch store.
  // Random numbers come in pre-drawn (u1, u2), so perception can run in any order or on any thread (M1c).
  perceive(f, day, hour, u1, u2, slot) {
    const env = this.envOf(f), ter = env.ter, F = env.f;
    const c = env.cellAt(f.x, f.y);
    const I = env.light[c];
    const lightF = 0.12 + 0.88 * I / (I + 25);
    const turb = 1 / (1 + 3 * Math.max(0, env.kd[c] - 0.05));
    const R = Math.max(0.07, Math.min(0.9, P.visionBase * f.visMult * lightF * turb));
    f.visR = R;
    const sand = ter.sandAt(f.x, f.z);
    const myReady = this.ready(f, day);
    // neighbours
    let thr = null, thrD = 1e9, nCon = 0, cx = 0, cy = 0, cz = 0, ax = 0, ay = 0, az = 0, sx = 0, sy = 0, sz = 0;
    let mate = null, mateS = 0, prey = null, preyV = 0, host = null, hostV = 0;
    const r2 = R * R;
    const fx = f.x, fy = f.y, fz = f.z, fsp = f.sp, fL = f.L, fMale = f.male ? 1 : 0;
    const fDepth = f.L * f.ph.depthR, fGape = f.ph.gape * f.L * 0.5, fPred = f.ph.diet > P.predMin;
    const i0 = clamp(Math.floor((f.x - R) / HC), 0, HX - 1), i1 = clamp(Math.floor((f.x + R) / HC), 0, HX - 1);
    const j0 = clamp(Math.floor((f.y - R) / HC), 0, HY - 1), j1 = clamp(Math.floor((f.y + R) / HC), 0, HY - 1);
    // limited attention: nearest cells first (own cell and its ring, then the rest), at most ATTN neighbours tracked
    // (fish attend to a handful of neighbours: Ballerini et al. 2008); keeps sensing O(N) in crowded tanks
    const ci = clamp(Math.floor(f.x / HC), 0, HX - 1), cj = clamp(Math.floor(f.y / HC), 0, HY - 1);
    let seen = 0;
    // P5 stage 1 (shadow): physical sensing summaries from the same neighbour scan. Vision: the object with the
    // largest angular size (L/d) in range, its distance, bearing (-1 left .. +1 right of the heading in the x-z
    // plane) and looming rate (closing speed / distance, 1/s). Near-field flow: dipole velocity U a³/d³ summed over
    // neighbours (a = 0.1 L), split left/right. Touch: any body within contact distance.
    const cyw = Math.cos(f.yaw || 0), syw = Math.sin(f.yaw || 0), fvx = f.vx || 0, fvy = f.vy || 0, fvz = f.vz || 0;
    const eleOn = SENSE_OPT.electro = !!P.electroOn;
    let vS = 0, vD = -1, vBear = 0, vLoom = 0, mecL = 0, mecR = 0, touch = 0, vC = 0, ele = 0;
    for (let pass = 0; pass < 2 && seen < ATTN; pass++) for (let j = j0; j <= j1 && seen < ATTN; j++) for (let i = i0; i <= i1; i++) {
      const inner = Math.abs(i - ci) <= 1 && Math.abs(j - cj) <= 1;
      if (inner !== (pass === 0)) continue;
      const g = this._g, gx = g.x, gy = g.y, gz = g.z, k1 = g.start[i + j * HX + 1];
      for (let k = g.start[i + j * HX]; k < k1; k++) {
        const dx = gx[k] - fx, dy = gy[k] - fy, dz = gz[k] - fz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > r2 || g.dead[k] || g.ord[k] === f) continue;
        if (++seen > ATTN) break;
        const d = Math.sqrt(d2) + 1e-6;
        {
          const Lk = g.L[k], ang = Lk / d;
          const sideR = (-dx * syw + dz * cyw), dh = Math.sqrt(dx * dx + dz * dz) + 1e-9;
          if (ang > vS) { vS = ang; vD = d; vC = g.disp[k]; vBear = sideR / dh; vLoom = -(dx * (g.vx[k] - fvx) + dy * (g.vy[k] - fvy) + dz * (g.vz[k] - fvz)) / (d * d); }
          const Uk = Math.sqrt(g.vx[k] * g.vx[k] + g.vy[k] * g.vy[k] + g.vz[k] * g.vz[k]), ak = 0.1 * Lk, dd = Math.max(d, ak);
          const u = Uk * ak * ak * ak / (dd * dd * dd);
          if (sideR >= 0) mecR += u; else mecL += u;
          if (eleOn) ele += bioField(ak, d);                // P9: DC bioelectric dipole of every neighbour
          if (d < 0.3 * (fL + Lk)) touch = 1;
        }
        // separation: pairwise, half the summed body lengths (nearest-neighbour spacing ~1 BL in fish groups; Partridge
        // 1980); a predator does not keep its distance from prey it can swallow (until 2026-12-06: 1.6 x own L from all)
        const sepK = Math.max(0.025, 0.5 * (fL + g.L[k]));
        if (d < sepK && !(f.tgt && f.tgt.ref === g.ord[k]) && !(fPred && !(fL < g.L[k] * 1.35) && g.depth[k] < fGape)) { sx -= dx / d * (sepK - d); sy -= dy / d * (sepK - d); sz -= dz / d * (sepK - d); }
        const same = g.sp[k] === fsp;
        if (same) {
          nCon++; cx += dx; cy += dy; cz += dz; ax += g.vx[k]; ay += g.vy[k]; az += g.vz[k];
        }
        // canEat(o, f) and canEat(f, o) on the flat copies
        if (g.pred[k] && !(g.L[k] < fL * 1.35) && fDepth < g.gape[k]) {
          if (d < thrD) { thrD = d; thr = g.ord[k]; }
        }
        // cleaning (P6): a small-mouthed animal can pick ectoparasites off a larger, slow host (Grutter 1999)
        if (g.par[k] >= 1 && fL < 0.6 * g.L[k] && f.ph.diet > 0.3) {
          const v = g.par[k] / (d + 0.05) / (1 + g.U[k] / (0.3 * g.L[k] + 1e-3));
          if (v > hostV) { hostV = v; host = g.ord[k]; }
        }
        if (fPred && !(fL < g.L[k] * 1.35) && g.depth[k] < fGape) {
          const seeR = R * (0.5 + 0.75 * g.con[k]);
          if (d < seeR) {
            const v = (g.M[k] * P.eDens * f.aeAnimal) / (d + 0.05) * (f.ph.diet - 0.3) * (same ? 0.35 : 1) * (f.avers ? 1 - aversion(f, g.hue[k], day) : 1)
              * (f.srchW ? (g.sp[k] === f.srchSp ? 1 + P.searchImg * (f.ph.focus ?? 1.2) / 1.2 * f.srchW : Math.max(0.1, 1 - 0.3 * (f.ph.focus ?? 1.2) / 1.2 * f.srchW)) : 1);   // search image (heritable focus)
            if (v > preyV) { preyV = v; prey = g.ord[k]; }
          }
        }
        if (myReady && g.male[k] !== fMale && this.readyAt(g, k, day)) {
          let s;
          if (!f.male) s = this.attractiveness(f, g.ord[k]) / (1 + d * 3);
          else s = (same ? 1 : 0.35) / (d + 0.05);
          if (s > mateS) { mateS = s; mate = g.ord[k]; }
        }
      }
    }
    // food candidates
    let best = null, bestV = 0, bT = null, bR = null, bX = 0, bY = 0, bZ = 0;
    const gutSpace = this.gutCap(f) - f.gut, R12 = R * 1.2, R12s = R12 * R12 * (1 + 1e-9);
    const crawl = f.benthic ? 0.012 + f.L * 0.55 + f.L * f.ph.depthR * 0.5 + 0.02 : 0;   // reach + body + clinging gap
    const ign = f.ignT > day ? f.ign : null;
    const consider = (type, ref, x, y, z, energy, ae, suit) => {
      if (suit <= 0 || energy <= 0 || (ref !== null && ref === ign)) return;
      const ex = x - fx, ey = y - fy, ez = z - fz;
      if (ex > R12 || -ex > R12 || ey > R12 || -ey > R12 || ez > R12 || -ez > R12) return;   // hypot >= each component
      if (ex * ex + ey * ey + ez * ez > R12s) return;                // clearly out of reach (margin over rounding)
      const d = hypot3(ex, ey, ez);
      if (d > R12) return;
      let v = Math.min(energy, gutSpace + 1) * ae * suit / (d + 0.04);
      if (!(v > bestV)) return;
      // food in hypoxic water is discounted by the forager's own oxygen tolerance (heritable pcrit): demersal animals
      // leave hypoxic patches even when prey is rich there (Pihl et al. 1992; Wannamaker & Rice 2000). Full value at
      // o2 suitability >= 0.9, none at <= 0.55 (where hypoxic damage is severe). Off: P.o2Forage = 0.
      if (P.o2Forage) {
        const o2s = (env.sample(F.O2, x, y) - P.o2Lethal) / (f.ph.pcrit - P.o2Lethal);
        if (o2s < 0.9) { v *= clamp((o2s - 0.55) / 0.35, 0, 1); if (!(v > bestV)) return; }
      }
      // crawlers only go for food lying on a surface they can walk to (sand, rock or a plant they can climb),
      // not items in mid-water or on ledges out of reach (tested only for a candidate that would lead)
      if (crawl && type !== 'plant' && type !== 'turf') {
        const up = Math.min(y - ter.sandAt(x, z), env.sampleIdx(ter.sdf, x / DX - 0.5, y / DX - 0.5));
        if (up > crawl) return;
      }
      { bestV = v; bT = type; bR = ref; bX = x; bY = y; bZ = z; }
    };
    if (gutSpace > 1) {
      const pel = this._pel, pls = this.pellets;
      const pSuit = 0.9 + 0.2 * f.ph.bold;
      for (let i = 0; i < pel.n; i++) {                 // flat copies (pellets do not move during perception)
        if (pel.E[i] <= 0 || Math.abs(pel.x[i] - fx) > R || Math.abs(pel.y[i] - fy) > R) continue;
        consider('pellet', pls[i], pel.x[i], pel.y[i], pel.z[i], pel.E[i], 0.78, pSuit);
      }
      // eggs
      const ei0 = clamp(Math.floor((f.x - R) / HC), 0, HX - 1), ei1 = clamp(Math.floor((f.x + R) / HC), 0, HX - 1);
      const ej0 = clamp(Math.floor((f.y - R) / HC), 0, HY - 1), ej1 = clamp(Math.floor((f.y + R) / HC), 0, HY - 1);
      const eg = this._eg, eSuit0 = 0.25 + 0.75 * f.ph.diet;
      if (P.eggPredOn !== 0) for (let j = ej0; j <= ej1; j++) for (let i = ei0; i <= ei1; i++) {
        const c0 = i + j * HX;
        for (let k = eg.start[c0], k1 = eg.start[c0 + 1]; k < k1; k++) {   // flat copies of the first 40 per cell
          if (eg.dead[k]) continue;
          const ex = eg.x[k], ey = eg.y[k], ez = eg.z[k];             // outside the box consider() rejects anyway
          if (Math.abs(ex - fx) > R12 || Math.abs(ey - fy) > R12 || Math.abs(ez - fz) > R12) continue;
          const e = eg.ref[k];
          const hidden = e.onPlant ? 0.5 : 1;
          if (e.mom === f.id || e.guard === f.id) continue;            // no filial egg cannibalism
          let guarded = 1;
          if (e.guard) {
            // a guard can only lower the value: look it up only if the egg could lead even unguarded
            const dU = hypot3(ex - fx, ey - fy, ez - fz);
            if (dU > R12 || !(Math.min(e.E, gutSpace + 1) * f.aeAnimal * (eSuit0 * hidden * (e.sp === f.sp ? 0.6 : 1)) / (dU + 0.04) > bestV)) continue;
            const gd = this.sim.byId.get(e.guard); if (gd && gd.nest && Math.abs(gd.x - e.x) + Math.abs(gd.y - e.y) + Math.abs(gd.z - e.z) < 0.25) guarded = 0.1;
          }
          consider('egg', e, ex, ey, ez, e.E, f.aeAnimal, eSuit0 * hidden * guarded * (e.sp === f.sp ? 0.6 : 1));
        }
      }
      if (host) consider('par', host, host.x, host.y, host.z, host.par * PAR_E, f.aeAnimal, 0.8 * (f.ph.diet - 0.3));
      if (prey) consider('fish', prey, prey.x, prey.y, prey.z, prey.M * P.eDens, f.aeAnimal, 0.9 * (f.ph.diet - 0.3) * (1 - 0.7 * this.defence(prey, f)));
      if (f.ph.diet < 0.65) {
        const pc = this.plantCols, pi0 = clamp(Math.floor((f.x - R) / HC), 0, HX - 1), pi1 = clamp(Math.floor((f.x + R) / HC), 0, HX - 1);
        for (let pi = pi0; pi <= pi1; pi++) for (const pl of pc[pi]) {
          if (Math.abs(pl.x - f.x) > R || (pl.top || 0) < 0.06) continue;   // nothing above the 4 cm stub
          const top = pl.yb + (pl.top || 0.1) * 0.7;
          consider('plant', pl, pl.x, Math.max(pl.yb + 0.05, Math.min(top, f.y + 0.1)), pl.z, (pl.epi * 0.15 + 0.05) * pl.C * JC, f.aePlant, (0.65 - f.ph.diet) * (pl.ph ? 0.2 + 0.8 * pl.ph.palat : 1));
        }
      }
      // algal turf and mats on nearby rock and sand (js/benthos.js): grazers with a scraping jaw do best
      const bn = this.sim.benthos;
      // cropping turf needs a scraping or biting apparatus (radula, Aristotle's lantern, beak, teeth) and a mobile
      // body: sessile suspension feeders and polyps cannot graze (Steneck 1988 grazer functional groups)
      const gz0 = f.cap ? f.cap.graze : 0.25;
      if (bn && f.ph.diet < 0.8 && !f.sessile && gz0 > 0.1) {
        const k = bn.near(f.x, f.y, Math.max(R * 0.8, 0.06), f.z);
        if (k >= 0) {
          const gz = gz0;
          const c2 = bn.cell[k];
          consider('turf', k, (c2 % NX + 0.5) * DX, (Math.floor(c2 / NX) + 0.5) * DX, f.z, bn.food(k) * 0.3, f.aePlant, (0.1 + 1.6 * gz) * (0.8 - f.ph.diet) * 1.4);
        }
      }
      // deposit feeding on the bed
      if (f.ph.diet < 0.7 && f.ph.depthPref < 0.6 && f.y - sand < 0.35) {
        const col = clamp(Math.floor(f.x / DX), 0, NX - 1);
        consider('det', null, f.x + (u1 - 0.5) * 0.05, sand + 0.012 + f.L * f.ph.depthR * 0.4, f.z, (P.detLabile ? env.labile()[col] * (1 - P.detRefr) + env.SOC[col] * P.detRefr : env.SOC[col]) * 0.02 * JC, f.aeDet, (0.75 - f.ph.diet) * (1 - f.ph.depthPref) ** 2 * 1.3);
      }
      for (const co of this.corpses) consider('corpse', co, co.x, co.y, co.z, co.E, f.aeAnimal * 0.8, 0.3 + 0.6 * f.ph.diet);
    }
    if (bT !== null) best = { type: bT, ref: bR, x: bX, y: bY, z: bZ };
    // giving up (Charnov 1976): a forager that has not closed on its item for GIVE_UP_S abandons it and ignores it for
    // IGNORE_S (an item it cannot reach, e.g. wedged in rock, no longer holds it forever). Own fields, not saved.
    if (best && best.ref) {
      const d = hypot3(bX - fx, bY - fy, bZ - fz), pr = f.tgt;
      if (!(pr && pr.ref === best.ref) || f.tgD === undefined) { if (f.tgD === undefined) for (const k of ['tgD', 'tgT', 'ign', 'ignT']) Object.defineProperty(f, k, { value: k === 'ign' ? null : 0, writable: true, enumerable: false, configurable: true }); f.tgD = d; f.tgT = day; }
      else if (d < 0.9 * f.tgD) { f.tgD = d; f.tgT = day; }
      else if (day - f.tgT > GIVE_UP_S / 86400) { f.ign = best.ref; f.ignT = day + IGNORE_S / 86400; best = null; }
    }
    f.tgt = best;
    // zooplankton gradient (planktivory)
    const zx = env.sample(F.ZOO, f.x + 0.06, f.y) - env.sample(F.ZOO, f.x - 0.06, f.y);
    const zy = env.sample(F.ZOO, f.x, f.y + 0.06) - env.sample(F.ZOO, f.x, f.y - 0.06);
    const zm = hypot2(zx, zy) + 1e-9;
    f.foodDir[0] = zx / zm; f.foodDir[1] = zy / zm;
    // habitat suitability gradient (O2, temperature)
    const suit = (x, y) => {
      // a sample point inside sand or rock offers no water to breathe (it read the pore water or a clamped cell, and
      // could point trapped animals into the bed)
      if (P.o2Escape && Math.min(y - ter.sandAt(x, f.z), env.sampleIdx(ter.sdf, x / DX - 0.5, y / DX - 0.5)) < 0) return 0;
      const o = env.sample(F.O2, x, y), t = env.sample(F.T, x, y);
      return clamp((o - P.o2Lethal) / (f.ph.pcrit - P.o2Lethal), 0, 1.3) + this.perf(f, t) * 0.8;
    };
    // sampled at body scale (animals sense O2 at their gills and skin): a 10 cm baseline read clean water on both sides
    // of the 3-6 cm anoxic pockets at the rock foot, so the gradient was zero and trapped animals never found the way out
    const hs = P.o2Escape ? clamp(0.6 * f.L + DX, DX, 0.1) : 0.1;
    f.habx = suit(f.x + hs, f.y) - suit(f.x - hs, f.y);
    f.haby = suit(f.x, f.y + hs) - suit(f.x, f.y - hs);
    // beyond sight, ready fish keep their last partner and follow chemical courtship cues from
    // ready conspecifics of the opposite sex (rare species would otherwise never meet in 3 m of water)
    if (myReady && !mate) {
      const mem = f.mate;
      if (mem && !mem.dead && mem.sp === f.sp && this.ready(mem, day)) { mate = mem; mateS = 0.15; }
      else if (u2 < 0.25) {
        let bd = P.mateCueR * P.mateCueR;
        const g = this._g, so = g.slotOf, fs = this.fish, nf = fs.length;
        for (let n = 0; n < nf; n++) {                 // fish order, read from the flat per-step copies
          const k = so[n];
          if (g.dead[k] || g.sp[k] !== fsp || g.male[k] === fMale || !this.readyAt(g, k, day)) continue;
          const d2 = (g.x[k] - fx) ** 2 + (g.y[k] - fy) ** 2 + (g.z[k] - fz) ** 2;
          if (d2 < bd) { bd = d2; mate = fs[n]; }
        }
        if (mate) mateS = 0.15;
      }
    }
    f.threat = thr; f.mate = mate; f.prey = prey;
    f.sch[0] = nCon; f.sch[1] = cx; f.sch[2] = cy; f.sch[3] = cz;
    f.sch[4] = ax; f.sch[5] = ay; f.sch[6] = az;
    f.sepx = sx; f.sepy = sy; f.sepz = sz;
    slot.best = best; slot.thrD = thrD; slot.mateS = mateS; slot.myReady = myReady; slot.R = R; slot.thr = thr; slot.mate = mate;
    slot.vS = vS; slot.vD = vD; slot.vBear = vBear; slot.vLoom = vLoom; slot.mecL = mecL; slot.mecR = mecR; slot.touch = touch; slot.vC = vC; slot.ele = ele;
  }

  /** Decision from perception: build the 14 sensory channels and run the nervous system. */
  decide(f, day, hour, slot) {
    const env = this.envOf(f), F = env.f;
    const c = env.cellAt(f.x, f.y), I = env.light[c];
    const sand = this.ter.sandAt(f.x, f.z);
    const { best, thrD, mateS, myReady, R, thr, mate } = slot;
    const nCon = f.sch[0];
    // neural network inputs
    const inp = this.inbuf;
    const T = F.T[c], O2 = F.O2[c];
    // appetite: energy-reserve deficit, or an empty stomach in an animal with growth still ahead (gastric emptying
    // drives meal timing; juveniles feed almost continuously; Fänge & Grove 1979, Jobling 1981)
    const growPot = Math.max(0, 1 - Math.cbrt(f.M / f.Mmax));
    inp[0] = clamp(Math.max(1 - f.E / this.reserveCap(f), (1 - f.gut / this.gutCap(f)) * (0.35 + 0.65 * growPot)), 0, 1);
    inp[1] = best ? clamp(1 - hypot2(best.x - f.x, best.y - f.y) / R, 0, 1) : clamp(F.ZOO[c] / 15, 0, 0.6);
    inp[2] = thr ? clamp(1 - thrD / R, 0, 1) : 0;
    inp[3] = clamp(nCon / 8, 0, 1);
    inp[4] = mate ? clamp(0.4 + mateS, 0, 1) : 0;
    inp[5] = 1 - clamp((O2 - P.o2Lethal) / (f.ph.pcrit - P.o2Lethal), 0, 1);
    inp[6] = clamp((T - f.ph.Topt) / f.ph.Tbreadth, -2, 2) * 0.5;
    inp[7] = clamp(I / 200, 0, 1);
    inp[8] = clamp((f.y - sand) / LY, 0, 1);
    inp[9] = clamp(Math.log10(f.M) / 2, -1, 1);
    inp[10] = f.health;
    inp[11] = clamp(f.pain, 0, 1);
    inp[12] = Math.sin(2 * Math.PI * hour / 24);
    inp[13] = 1;
    f.lastIn.set(inp);
    if (P.organGenomes && f.brain && f.brain.inOwner) fillPorts(f, slot, env, inp, DEV);   // P5 stage 1: shadow, not fed
    if (f.brain) {
      // evolving network (js/evo/brain.js): core inputs = the 14 classic channels; reward = recent food, punishment = pain
      const bin = this.brainIn || (this.brainIn = new Float32Array(256));
      bin.fill(0, 0, f.brain.nIn); bin.set(inp);
      const mod = clamp(f.ate * 50, 0, 1) - f.pain;
      if (P.organGenomes && f.g?.dev && f.cnsF === undefined) this.cnsInit(f);
      const g = P.organGenomes && f.brain.inOwner && f.portIn ? gateOf(f) : null;
      if (g === null) {
        const out = think(f.brain, bin, mod, false, true, f.sessile ? 16 / 60 : 4 / 60);
        for (let o = 0; o < NO; o++) f.dr[o] = 0.5 * (out[o] + 1);
      } else {
        // P5 stage 2 hybrid gate (master plan C4): the same network runs twice. Legacy pass: the scripted semantic
        // inputs, organ ports silent. Physical pass: organ ports live, the four scripted inputs (prey, threat, crowd,
        // mate) silent. Executed drives = g x physical + (1 - g) x legacy; g is a heritable gene (axis.gate). Learning
        // follows the controller that carries most of the behaviour. Steering targets are still chosen by the legacy
        // perception until the motor rebuild (C3).
        const nIn = f.brain.nIn, pin = this.physIn || (this.physIn = new Float32Array(256));
        pin.fill(0, 0, nIn); pin.set(f.portIn.subarray(0, Math.min(nIn, 256))); pin[1] = pin[2] = pin[3] = pin[4] = 0;
        const tickS = f.sessile ? 16 / 60 : 4 / 60;          // behaviour seconds between this animal's decisions
        const outL = think(f.brain, bin, mod, false, g < 0.5, tickS);
        for (let o = 0; o < NO; o++) f.dr[o] = (1 - g) * outL[o];
        const outP = think(f.brain, pin, mod, true, g >= 0.5, tickS);
        for (let o = 0; o < NO; o++) f.dr[o] = 0.5 * (f.dr[o] + g * outP[o] + 1);
        // P5 C3: the physical pass's motor commands (thrust, yaw rate, pitch rate), held until the next decision
        // P7 dynamic colour: wired CHR.display outputs drive chromatophore expansion (neural, ~1 s); a brighter display is
        // seen from farther by every eye, the predator's included (Zuk & Kolluru 1998), and costs muscle work (physiology)
        const di = dispIdx(f.brain);
        if (di.length) { let t = 0; for (const j of di) t += outP[j]; t = clamp(t / di.length, 0, 1); f.disp += (t - f.disp) * Math.min(1, tickS); observeSignal(this.sim, f, this, day, slot); }
        else if (f.disp) f.disp = 0;
        // P7 chemical signal: wired GLA.secrete outputs release odour at the gland's own signature (gp[ODO])
        const si = secIdx(f.brain);
        if (si.length) { let t = 0; for (const j of si) t += outP[j]; t = clamp(t / si.length, 0, 1); f.sec += (t - f.sec) * Math.min(1, tickS); }
        else if (f.sec) f.sec = 0;
        if (f.brain.outNames && f.brain.outNames[NO] === 'thrust' && motorWired(f.brain)) { const m = f.mot || (f.mot = new Float32Array(3)); m[0] = outP[NO]; m[1] = outP[NO + 1]; m[2] = outP[NO + 2]; }
      }
    } else {
      const w = f.ph.nn, hid = f.hid;
      const nRec = NI * NH, nHo = nRec + NH, nBo = nHo + NH * NO;
      for (let h = 0; h < NH; h++) {
        let s = w[nRec + h] * hid[h];
        const o = h * NI;
        for (let i = 0; i < NI; i++) s += w[o + i] * inp[i];
        hid[h] = Math.tanh(s);
      }
      for (let o = 0; o < NO; o++) {
        let s = w[nBo + o];
        const b = nHo + o * NH;
        for (let h = 0; h < NH; h++) s += w[b + h] * hid[h];
        f.dr[o] = sig(s);
      }
    }
    if (!thr) f.dr[1] *= 0.2;
    if (!myReady || !mate) f.dr[3] = 0;
    f.dr[2] *= f.ph.school;
    f.dr[1] *= 1.2 - 0.6 * f.ph.bold;
    if (P.organGenomes && f.brain && f.g?.dev) this.brainCost(f);
    // P5 C6 behaviour observer (display only): clusters of what organ-genome animals do and sense
    if (P.organGenomes && f.g?.dev && !f.sessile) {
      const k = observe(this.sim, features(f, slot, I, clamp((f.y - sand) / Math.max(0.05, LY - sand), 0, 1)));
      if (f.beh === undefined) Object.defineProperty(f, 'beh', { value: k, writable: true, enumerable: false, configurable: true }); else f.beh = k;
    }
    // dominant behaviour label
    const labels = ['foraging', 'fleeing', 'schooling', 'courting', 'exploring', 'resting'];
    let bi = 0; for (let k = 1; k < 6; k++) if (f.dr[k] > f.dr[bi]) bi = k;
    f.mode = labels[bi];
  }

  /**
   * Brain energy cost (master plan C1, P5): per decision E = sum over hidden and output neurons of (0.5 + |a|)
   * (maintenance + signalling, about half each; Attwell & Laughlin 2001) + 0.05 per synapse, smoothed. A lineage's
   * reference E_ref is the mean of its first 2000 decisions after this model went live (then frozen), so the founding
   * brains cost what metabolism already includes (teleost brains ~2.5 % of standard metabolic rate; Nilsson 1996) and
   * only larger or more active brains cost more: SMR x (1 + P.brainFrac x (E / E_ref - 1)), clamped 0.9-2.
   */
  brainCost(f) {
    const b = f.brain, o = b.nIn; let E = 0.05 * b.src.length;
    for (let j = o; j < b.N; j++) { const a = b.a[j]; E += 0.5 + (a < 0 ? -a : a); }
    const e = f.brainE === undefined ? E : 0.9 * f.brainE + 0.1 * E;
    const refs = this.sim.brainRef || (this.sim.brainRef = {}), root = this.rootOf(f.sp);
    const r = refs[root] || (refs[root] = { n: 0, sum: 0, ref: 0 });
    if (f.brainE === undefined) {
      const def = v => ({ value: v, writable: true, enumerable: false, configurable: true });
      Object.defineProperty(f, 'brainE', def(e)); Object.defineProperty(f, 'brainMult', def(1));
      if (f.cnsF === undefined) this.cnsInit(f);
      if (f.cnsF !== null && r.cns === undefined) r.cns = f.cnsF;
    } else f.brainE = e;
    if (r.n < 2000) { r.n++; r.sum += E; if (r.n === 2000) r.ref = r.sum / r.n; }
    const ref = r.ref || r.sum / r.n;
    // nerve tissue runs ~10x the body-average metabolic rate (Mink et al. 1981): upkeep x (1 + 9 cns) / (1 + 9 cns_founder)
    const cnsM = f.cnsF !== null && r.cns !== undefined ? (1 + 9 * f.cnsF) / (1 + 9 * r.cns) : 1;
    f.brainMult = clamp((1 + P.brainFrac * (e / ref - 1)) * cnsM, 0.5, 2);
  }
  /** Mucus signature (P6), expressed from the axis gene; null for animals without one (never tolerated by other species). */
  mucOf(f) {
    if (f._muc !== undefined) return f._muc;
    const ax = f.g?.dev ? devExpress(f.g.dev).find(q => q.t === 'axis') : null, v = ax && ax.muc !== undefined ? ax.muc : null;
    Object.defineProperty(f, '_muc', { value: v, writable: true, enumerable: false, configurable: true });
    return v;
  }
  /** Stinging hosts (P6, master plan F): a sessile animal with stinging organs fires at every mobile animal of another
   *  species inside its tentacle reach, unless the toucher's mucus signature lies within P.stingTol of its own
   *  (Mebs 2009). One discharge per contact bout (P.stingRefr); dose ∝ sting², falls with body size and armour; it is pain, so brains can learn to keep out. Predators that
   *  chase prey into the zone are stung too, which is all the shelter value there is: nothing else is coded. */
  stingPass(dts, day) {
    const g = this._g; if (!g) return;
    const fish = this.fish;
    // overgrowth by shading (P6 space): a sessile animal whose crown stands above a touching neighbour's takes its light
    if (P.spaceOn) for (let n = 0; n < fish.length; n++) {
      const b = fish[n]; if (!b.sessile || b.dead) continue;
      let sh = 0; const cx = clamp(Math.floor(b.x / HC), 0, HX - 1), cy = clamp(Math.floor(b.y / HC), 0, HY - 1), top = b.y + 0.5 * b.L;
      for (let yy = Math.max(0, cy - 1); yy <= Math.min(HY - 1, cy + 1); yy++) for (let xx = Math.max(0, cx - 1); xx <= Math.min(HX - 1, cx + 1); xx++) {
        const c = xx + yy * HX;
        for (let k = g.start[c]; k < g.start[c + 1]; k++) {
          const a = g.ord[k]; if (!a || a === b || a.dead || !a.sessile || a.y + 0.5 * a.L <= top) continue;
          const reach = 0.5 * (a.L + b.L), dxz = Math.hypot(a.x - b.x, a.z - b.z);
          if (dxz < reach) sh = Math.max(sh, 0.7 * (1 - dxz / reach) * Math.min(1, (a.y + 0.5 * a.L - top) / (0.5 * b.L)));
        }
      }
      b.shade = sh;
    }
    if (!P.stingOn) return;
    for (let n = 0; n < fish.length; n++) {
      const h = fish[n];
      if (h.dead || !h.sessile || !h.cap || !(h.cap.sting > 0.15)) continue;
      const R = 0.5 * h.L + 0.01, mh = this.mucOf(h), s2 = h.cap.sting * h.cap.sting;
      const cx = clamp(Math.floor(h.x / HC), 0, HX - 1), cy = clamp(Math.floor(h.y / HC), 0, HY - 1);
      for (let yy = Math.max(0, cy - 1); yy <= Math.min(HY - 1, cy + 1); yy++) for (let xx = Math.max(0, cx - 1); xx <= Math.min(HX - 1, cx + 1); xx++) {
        const c = xx + yy * HX;
        for (let k = g.start[c]; k < g.start[c + 1]; k++) {
          const o = g.ord[k];
          if (!o || o === h || o.dead || o.sp === h.sp || (o.sessile && !P.spaceOn)) continue;   // sessile neighbours: sweeper aggression (Lang & Chornesky 1990)
          const dx = o.x - h.x, dy = o.y - h.y, dz = o.z - h.z, r = R + 0.5 * o.L;
          if (dx * dx + dy * dy + dz * dz > r * r) continue;
          const mo = this.mucOf(o);
          if (mh !== null && mo !== null && Math.abs(mo - mh) < P.stingTol) { o.shelterDay = day; continue; }
          if (o.stungDay != null && day - o.stungDay < P.stingRefr) continue;   // spent nematocysts: one discharge per contact bout
          const arm = o.cap ? o.cap.armour || 0 : 0;
          const dmg = P.stingDmg * s2 * (1 - 0.8 * Math.min(1, arm)) * Math.min(3, 0.03 / Math.max(0.003, o.L));
          o.health -= dmg; o.pain = Math.min(1, o.pain + 4 * dmg + 0.2 * h.cap.sting); o.stungDay = day;
        }
      }
    }
  }
  /** Territoriality (P7/E8; Brown 1964, Parker 1974). A resident (guarding a nest, or grazed its home patch within the
   *  last day, and within 0.2 m of it) with heritable aggression chases resource competitors (diet within 0.35) that come within its
   *  defence radius (L (1 + 4 aggr) + 3 cm). At contact the contest is settled by size with a residency advantage:
   *  P(owner wins) = sigmoid(4 ln(L_owner / L_intruder) + 0.5). The loser is displaced (the winner becomes its threat,
   *  pain raises its flight drive); evenly matched fights cost both health. Chasing costs through swimming speed. Pays
   *  only where food is patchy and contested, which is the E8 test. Off (P.terrOn = 0): nothing here runs. */
  territoryPass(day) {
    const g = this._g; if (!g) return;
    const fish = this.fish, r = this.rng;
    for (let n = 0; n < fish.length; n++) {
      const f = fish[n];
      if (f.dead || f.sessile) continue;
      // home: a guarded nest (any egg predator is a rival; Manica 2002) or a grazed patch (diet competitors are rivals)
      const nest = f.nest && day <= f.nest.until ? f.nest : null;
      if (!nest && (f.homeD == null || day - f.homeD > 1)) continue;
      const ag = f.ph.aggr ?? 0; if (ag < 0.05) continue;
      const hx = nest ? nest.x : f.homeX, hy = nest ? nest.y : f.homeY, hz = nest ? nest.z : f.homeZ;
      if (hypot3(f.x - hx, f.y - hy, f.z - hz) > 0.2) continue;
      const rd = f.L * (1 + 4 * ag) + 0.03, reach = Math.ceil(rd / HC);
      const cx = clamp(Math.floor(f.x / HC), 0, HX - 1), cy = clamp(Math.floor(f.y / HC), 0, HY - 1);
      let best = null, bd = rd;
      for (let yy = Math.max(0, cy - reach); yy <= Math.min(HY - 1, cy + reach); yy++) for (let xx = Math.max(0, cx - reach); xx <= Math.min(HX - 1, cx + reach); xx++) {
        const c = xx + yy * HX;
        for (let k = g.start[c]; k < g.start[c + 1]; k++) {
          const o = g.ord[k];
          if (!o || o === f || o.dead || o.sessile || (!nest && Math.abs(o.ph.diet - f.ph.diet) > 0.35)) continue;
          if (this.canEat(o, f) || this.canEat(f, o)) continue;              // a predator or prey is not a rival
          const d = hypot3(o.x - f.x, o.y - f.y, o.z - f.z);
          if (d < bd) { bd = d; best = o; }
        }
      }
      if (!best) { if (f.chaseId != null && day >= f.chaseUntil) f.chaseId = null; continue; }
      if (f.chaseId !== best.id) { f.chaseId = best.id; f.chaseUntil = day + 0.002; }   // ~3 min pursuit
      if (bd > 0.5 * (f.L + best.L) + 0.01) continue;                        // not in contact yet
      if ((f.fightD != null && day - f.fightD < 0.001) || (best.fightD != null && day - best.fightD < 0.001)) continue;   // one contest per bout (~1.5 min)
      f.fightD = day; best.fightD = day;
      const lr = Math.log(f.L / Math.max(1e-4, best.L)), pWin = 1 / (1 + Math.exp(-(4 * lr + 0.5)));
      if (Math.abs(lr) < 0.2) { f.health -= P.terrDmg; best.health -= P.terrDmg; }   // escalated fight between equals
      const [win, lose] = r.f() < pWin ? [f, best] : [best, f];
      lose.threat = win; lose.pain = Math.min(1, lose.pain + 0.4); win.chaseId = null;
      if (lose === f && !nest) f.homeD = null;                               // an evicted resident gives up the patch (a father keeps his clutch)
      this.terrN = (this.terrN || 0) + 1;
    }
  }
  /** CNS size gene (P5): neuron capacity from the adult nerve mass (b.hCap), set before the brain's first decision. */
  cnsInit(f) {
    const def = v => ({ value: v, writable: true, enumerable: false, configurable: true });
    const ax = devExpress(f.g.dev).find(q => q.t === 'axis'), cf = ax && ax.cns !== undefined ? cnsFrac(ax.cns) : null;
    Object.defineProperty(f, 'cnsF', def(cf));
    if (cf !== null && f.brain) Object.defineProperty(f.brain, 'hCap', def(hiddenCap(cf, f.Mmax)));
  }
  rootOf(sp) {
    const m = this._roots || Object.defineProperty(this, '_roots', { value: new Map(), enumerable: false }) && this._roots;
    let r = m.get(sp); if (r !== undefined) return r;
    let s = this.sim.species.byId.get(sp); while (s && s.parent != null && this.sim.species.byId.get(s.parent)) s = this.sim.species.byId.get(s.parent);
    r = s ? s.id : sp; m.set(sp, r); return r;
  }

  /** Run perception for the due animals (serial here; js/perceive-pool.mjs swaps in a parallel version). */
  perceiveAll(slots, nd, day, hour) {
    for (let k = 0; k < nd; k++) { const sl = slots[k]; this.perceive(sl.f, day, hour, sl.u1, sl.u2, sl); }
  }

  gutCap(f) { return this.rmax(f) * 0.3; }
  rmax(f) { return this.rmaxOf(f, Math.pow(f.M, 0.75)); }
  rmaxOf(f, m75) {                                   // m75 = f.M ** 0.75 (same value as Math.pow(f.M, 0.75))
    const juv = Math.max(0, 1 - f.M / (0.25 * f.Mmax));
    const g03 = f.g03 ?? (f.g03 = Math.pow(f.ph.growth, 0.3));     // phenotype constant, cached on the animal
    return P.cmax * m75 * P.eDens * g03 * 0.7 * (1 + (P.juvIntake - 1) * juv);
  }

  // ------------------------------------------------------------------ behaviour step (real time)
  step(dt, day, hour, stepIndex) {
    this.time += dt;
    const fish = this.fish;
    this.rebuildHash(day);
    {
      const pl = this.pellets, n = pl.length;
      let q = this._pel;
      if (!q || q.cap < n) { const cap = Math.max(256, n * 2); q = { cap, n: 0, x: new Float64Array(cap), y: new Float64Array(cap), z: new Float64Array(cap), E: new Float64Array(cap) }; Object.defineProperty(this, '_pel', { value: q, writable: true, enumerable: false, configurable: true }); }
      q.n = n; for (let i = 0; i < n; i++) { const p = pl[i]; q.x[i] = p.x; q.y[i] = p.y; q.z[i] = p.z; q.E[i] = p.E; }
    }
    if ((stepIndex & 3) === 0) this.rebuildEggHash();
    this.flatEggs();
    if ((stepIndex & 15) === 0 || !this.plantCols) this.rebuildPlantCols();
    const env = this.env, ter = this.ter, F = env.f;
    const dts = dt * P.chrono, dtd = dts / 86400;
    const t = this.time;
    // perception phase: every animal due to look around sees the same start-of-step world (synchronous update),
    // with its random draws made here in a fixed order; this phase is order-free and can run in parallel (M1c)
    if (!this._due || this._due.length < fish.length) {
      Object.defineProperty(this, '_due', { value: new Int32Array(fish.length * 2 + 64), writable: true, enumerable: false, configurable: true });
      if (!this._slots) Object.defineProperty(this, '_slots', { value: [], writable: true, enumerable: false, configurable: true });
    }
    const due = this._due, slots = this._slots;
    let nd = 0;
    // display copy only (the monitor sets viewLOD; the engine never does): animals off screen look around and decide
    // at a quarter of the rate (master plan J: lower perception rate away from the camera). The engine keeps full rate.
    const vis = this.viewLOD || null;
    for (let n = 0; n < fish.length; n++) {
      const f = fish[n];
      if (f.dead || ((stepIndex + f.sense) & (f.sessile || (vis && !vis(f)) ? 15 : 3)) !== 0) continue;   // sessile bodies rescan less often
      due[nd] = n;
      const sl = slots[nd] || (slots[nd] = {});
      sl.f = f; sl.u1 = this.rng.f(); sl.u2 = this.rng.f();
      nd++;
    }
    this.perceiveAll(slots, nd, day, hour);
    // E11 control (P.eleShuffle): each decider gets another decider's electric reading this step, in a rotating pairing,
    // so the sense keeps its cost and its distribution of readings but tells nothing about the animal's own neighbours.
    if (P.eleShuffle && P.electroOn && nd > 1) {
      const off = 1 + ((this._esh = (this._esh || 0) + 1) * 7919) % (nd - 1), first = new Float64Array(nd);
      for (let k = 0; k < nd; k++) first[k] = slots[k].ele || 0;
      for (let k = 0; k < nd; k++) slots[k].ele = first[(k + off) % nd];
    }
    let di = 0;
    const dt0 = dt, dts0 = dts, dtd0 = dtd;   // (dts0 also drives the parasite pool after the loop)
    for (let n = 0; n < fish.length; n++) {
      const f = fish[n];
      if (f.dead) continue;
      // display copy: off-screen animals integrate every 8th step with an 8x step (7.5 Hz; their decisions, every 16th
      // step, fall on those steps). At 0.1 m/s that is 1.3 cm per step, well inside collision margins.
      const off = vis !== null && !vis(f);
      if (off && ((stepIndex + f.sense) & 7) !== 0) continue;
      const kq = off ? 8 : 1, dt = dt0 * kq, dts = dts0 * kq, dtd = dtd0 * kq;
      if (di < nd && due[di] === n) { if (slots[di].f === f) this.decide(f, day, hour, slots[di]); di++; }
      const env = this.envOf(f), F = env.f, ter = env.ter;     // M9: this animal's water section
      const dr = f.dr, ph = f.ph;
      const c = env.cellAt(f.x, f.y);
      const T = F.T[c];
      f.perf = this.perf(f, T);
      f.o2f = clamp((F.O2[c] - P.o2Lethal) / (ph.pcrit - P.o2Lethal), 0, 1);
      const Umax = f.sessile ? 0 : P.swimMax * f.L * clamp(f.perf, 0.15, 1.3) * f.speedShape * (0.7 + 0.3 * ph.metab) * (0.3 + 0.7 * f.o2f) * (0.4 + 0.6 * f.health);
      // ---- steering
      let dx = 0, dy = 0, dz = 0;
      const sand = ter.sandAt(f.x, f.z);
      const tg = f.tgt;
      if (tg) {
        if (tg.type === 'fish' || tg.type === 'egg' || tg.type === 'pellet' || tg.type === 'corpse' || tg.type === 'par') { if (tg.ref.dead || (tg.ref.E !== undefined && tg.ref.E <= 0)) f.tgt = null; else { tg.x = tg.ref.x; tg.y = tg.ref.y; tg.z = tg.ref.z; } }
      }
      const halfD = f.L * ph.depthR * 0.5;
      // sessile bodies do not steer (their velocity is zeroed below): skip the pure steering arithmetic but keep
      // its one side effect, the nest bookkeeping
      if (f.sessile) {
        if (f.nest) { if (day > f.nest.until || f.E < 0.25 * this.reserveCap(f)) f.nest = null; else f.mode = 'guarding'; }
      } else {
      if (f.tgt) {
        const ex = f.tgt.x - f.x, ey = f.tgt.y - f.y, ez = f.tgt.z - f.z, d = hypot3(ex, ey, ez) + 1e-6;
        const w = dr[0] * 1.6;
        dx += ex / d * w; dy += ey / d * w; dz += ez / d * w;
      } else {
        dx += f.foodDir[0] * dr[0] * 0.5; dy += f.foodDir[1] * dr[0] * 0.5;
      }
      if (P.terrOn && f.chaseId != null) {
        const o = day < f.chaseUntil ? this.sim.byId.get(f.chaseId) : null;
        if (!o || o.dead) f.chaseId = null;
        else { const ex = o.x - f.x, ey = o.y - f.y, ez = o.z - f.z, d = hypot3(ex, ey, ez) + 1e-6, w = 1.5 + 2 * (ph.aggr ?? 0); dx += ex / d * w; dy += ey / d * w; dz += ez / d * w; }
      } else if (P.terrOn && f.homeD != null && day - f.homeD < 1 && !(f.tgt && f.tgt.type === 'fish')) {
        // a resident drifts back toward its patch in proportion to its aggression (site fidelity)
        const ex = f.homeX - f.x, ey = f.homeY - f.y, ez = f.homeZ - f.z, d = hypot3(ex, ey, ez);
        if (d > 0.05 && d < 0.6) { const w = 0.8 * (ph.aggr ?? 0); dx += ex / d * w; dy += ey / d * w; dz += ez / d * w; }
      }
      if (f.threat && !f.threat.dead) {
        const ex = f.x - f.threat.x, ey = f.y - f.threat.y, ez = f.z - f.threat.z, d = hypot3(ex, ey, ez) + 1e-6;
        const w = dr[1] * 3;
        dx += ex / d * w; dy += ey / d * w; dz += ez / d * w;
      }
      const nc = f.sch[0];
      if (nc > 0) {
        const w = dr[2] * 1.4;
        const cl = hypot3(f.sch[1], f.sch[2], f.sch[3]) + 1e-6;
        const al = hypot3(f.sch[4], f.sch[5], f.sch[6]) + 1e-6;
        dx += w * (0.6 * f.sch[1] / cl + 0.8 * f.sch[4] / al);
        dy += w * (0.6 * f.sch[2] / cl + 0.8 * f.sch[5] / al);
        dz += w * (0.6 * f.sch[3] / cl + 0.8 * f.sch[6] / al);
      }
      if (f.mate && !f.mate.dead && dr[3] > 0) {
        const ex = f.mate.x - f.x, ey = f.mate.y - f.y, ez = f.mate.z - f.z, d = hypot3(ex, ey, ez) + 1e-6;
        const w = dr[3] * 2;
        dx += ex / d * w; dy += ey / d * w; dz += ez / d * w;
      }
      // exploration: smooth wander + habitat gradient + preferred height
      const ws = f.wseed;
      const wx = Math.sin(t * 0.31 + ws) + 0.6 * Math.sin(t * 0.83 + ws * 1.7);
      const wy = 0.35 * Math.sin(t * 0.47 + ws * 2.3);
      const wz = Math.sin(t * 0.29 + ws * 3.1) + 0.5 * Math.sin(t * 0.71 + ws * 0.7);
      const prefH = sand + 0.03 + ph.depthPref * (LY - sand - 0.12);
      const hy = clamp((prefH - f.y) * 4, -1, 1);
      const hm = hypot2(f.habx, f.haby) + 1e-6;
      // hypoxia escape is a reflex, not a choice: an animal short of oxygen climbs the O2 gradient whatever its drive
      // (Wannamaker & Rice 2000; until 2026-12-07 it was gated by the explore drive, so resting animals suffocated in
      // sheltered pockets). Strength grows with the oxygen deficit; P.o2Escape = 0 restores the old gating.
      const esc = (P.o2Escape ? Math.max(dr[4], 1 - f.o2f) : dr[4] * f.dr[4]) * (1 - f.o2f) * 2;
      dx += dr[4] * wx * 0.8 + f.habx / hm * esc;
      dy += dr[4] * (wy * 0.5 + hy * 0.8) + f.haby / hm * (P.o2Escape ? esc : dr[4] * (1 - f.o2f) * 2);
      dz += dr[4] * wz * 0.8;
      // benthic fishes (gobies lack a swim bladder) are negatively buoyant and settle on the bed
      if (ph.depthPref < 0.3 && !(f.tgt && f.tgt.y > f.y + 0.05)) dy -= (0.3 - ph.depthPref) * 4 * (1 - dr[1]);
      // rest: shelter near the bed / rock
      if (dr[5] > 0.35) {
        const ry = clamp((sand + 0.04 + ph.depthPref * 0.25 - f.y) * 3, -1, 1);
        dy += dr[5] * ry; dx += dr[5] * wx * 0.1; dz += dr[5] * (ROCK_Z - 0.1 - f.z) * 0.5;
      }
      // paternal care: stay over the nest until the clutch hatches
      if (f.nest) {
        // filial abandonment: a male in poor condition deserts the clutch to feed (Manica 2002)
        // how strongly he stays is the heritable locus care (P7/E9, 2026-12-07; was fixed at 1): guarding costs feeding
        // time and pays only when eggs face predators or a hypoxic boundary layer, so selection sets it
        const care = ph.care ?? 1;
        if (day > f.nest.until || f.E < 0.25 * this.reserveCap(f) || care < 0.15) f.nest = null;
        else {
          const ex = f.nest.x - f.x, ey = f.nest.y + 0.03 - f.y, ez = f.nest.z - f.z, d = hypot3(ex, ey, ez) + 1e-6;
          if (d > 0.05) { const w = 2.4 * care * (1 - 0.7 * dr[1]), k = Math.max(0, 1 - 0.6 * care); dx = dx * k + ex / d * w; dy = dy * k + ey / d * w; dz = dz * k + ez / d * w; }
          f.mode = 'guarding';
        }
      }
      // separation from everyone
      dx += f.sepx * 18; dy += f.sepy * 18; dz += f.sepz * 18;
      // obstacles
      const fi = f.x / DX - 0.5, fj = f.y / DX - 0.5;
      const sd = env.sampleIdx(ter.sdf, fi, fj);
      // swimmers keep clear of rock; crawlers walk right up to it (they climb it, below)
      // swimmers: clearance from body geometry (half body depth + 1.2 cm + 0.15 L; reef fish forage and strike along the
      // substrate). Until 2026-12-06 it was 3.5 cm + L/2 with repulsion from twice that, which made every rock a perfect
      // refuge (a 11 cm predator never came within 17 cm of prey or carrion on rock).
      const margin = f.benthic ? 0.006 + halfD * 0.5 : 0.012 + halfD + 0.15 * f.L;
      if (sd < margin * 2) {
        const gx = env.sampleIdx(ter.sdf, fi + 0.5, fj) - env.sampleIdx(ter.sdf, fi - 0.5, fj);
        const gy = env.sampleIdx(ter.sdf, fi, fj + 0.5) - env.sampleIdx(ter.sdf, fi, fj - 0.5);
        const gm = hypot2(gx, gy) + 1e-9;
        // final approach to a food item: animals close in on the surface to pick or strike (hard collision still holds)
        const near = f.tgt && hypot3(f.tgt.x - f.x, f.tgt.y - f.y, f.tgt.z - f.z) < 0.25 ? 0.3 : 1;
        const push = (margin * 2 - sd) / margin * 3 * near;
        dx += gx / gm * push; dy += gy / gm * push;
      }
      if (!f.benthic && f.y - sand < halfD + 0.02) dy += 2;
      if (f.y > LY - 0.05) dy -= 2;
      if (f.z < 0.07) dz += 2; if (f.z > LZ - 0.07) dz -= 2;
      // desired velocity
      const dm = hypot3(dx, dy, dz) + 1e-6;
      // cruising at ≈0.5–2.5 BL s⁻¹; burst speed only to strike or to escape a close threat
      let spd = Umax * (0.06 + 0.4 * dr[6]);
      if (f.threat && dr[1] > 0.4 && hypot3(f.threat.x - f.x, f.threat.y - f.y, f.threat.z - f.z) < 4 * f.threat.L) spd = Umax;
      if (f.tgt && f.tgt.type === 'fish' && hypot3(f.tgt.x - f.x, f.tgt.y - f.y, f.tgt.z - f.z) < 4 * f.L) spd = Umax;
      if (dr[5] > 0.6) spd *= 0.35;
      if (f.tgt && f.tgt.type !== 'fish') {
        const d = hypot3(f.tgt.x - f.x, f.tgt.y - f.y, f.tgt.z - f.z);
        spd = Math.min(spd, Math.max(0.02, d * 2.5));
      }
      let vx = dx / dm * spd, vy = dy / dm * spd * 0.7, vz = dz / dm * spd;
      if (this.recVL) this.recVL(f, vx, vy, vz, Umax);     // P5 C3 distillation hook (tools only)
      // P5 C3 motor gate (master plan C3-C4): the physical controller commands thrust and body-frame turning rates;
      // its velocity command is the current heading turned by the commanded rates over a reaction horizon, at the
      // commanded fraction of maximum speed. Executed = g x physical + (1 - g) x legacy steering.
      const mot = f.mot, gG = mot ? f.gateG : null;
      if (gG) {
        const T = clamp(0.5 * (mot[0] + 1), 0, 1), sp = Umax * T;
        const yw = f.yaw + clamp(mot[1], -1, 1) * f.agility * 1.2 * MOTOR_H, pt = clamp(f.pitch + clamp(mot[2], -1, 1) * PITCH_RATE * MOTOR_H, -0.7, 0.7);
        const cp = Math.cos(pt);
        vx = gG * sp * cp * Math.cos(yw) + (1 - gG) * vx; vy = gG * sp * Math.sin(pt) + (1 - gG) * vy; vz = gG * sp * cp * Math.sin(yw) + (1 - gG) * vz;
      }
      const ax = vx - f.vx, ay = vy - f.vy, az = vz - f.vz;
      const k = Math.min(1, f.agility * dt);
      f.vx += ax * k; f.vy += ay * k; f.vz += az * k;
      }
      // water current drags the fish (partially compensated)
      const uw = env.sample(env.u, f.x, f.y), vw = env.sample(env.v, f.x, f.y);
      if (f.sessile) { if (!f.anchored) this.settle(f); f.vx = f.vy = f.vz = 0; f.U = 0; }
      else { f.x += (f.vx + 0.45 * uw) * dt; f.y += (f.vy + 0.45 * vw) * dt; f.z += f.vz * dt; }
      // hard constraints
      f.x = clamp(f.x, 0.03, LX - 0.03); f.z = clamp(f.z, 0.04, LZ - 0.04);
      if (env.S > 1) {                                       // M9: crossing into the next section only through open water
        const e2 = this.envOf(f);
        if (e2 !== env && e2.solid[e2.cellAt(f.x, f.y)]) { f.z = clamp(f.z, env.ter.z0 + 0.005, env.ter.z1 - 0.005); f.vz = 0; }
      }
      const s2 = ter.sandAt(f.x, f.z);
      if (f.y < s2 + halfD + 0.004) { f.y = s2 + halfD + 0.004; if (f.vy < 0) f.vy = 0; }
      if (f.y > LY - 0.015) { f.y = LY - 0.015; if (f.vy > 0) f.vy = 0; }
      if (f.benthic && f.y > s2 + halfD + 0.012) {
        // crawlers (urchins, crabs, snails, worms, gobies) cling to any hard surface: on rock they climb; with no
        // surface within reach of their feet they sink back to the bed (negatively buoyant walkers)
        const sdc = env.sampleIdx(ter.sdf, f.x / DX - 0.5, f.y / DX - 0.5);
        if (sdc > halfD + 0.02) { f.y = Math.max(s2 + halfD + 0.012, f.y - 0.12 * dt); if (f.vy > 0) f.vy = 0; }
        else {
          // on the rock: in the section model rock spans x-y, so the body sits on its front face at this height
          // (as settled larvae do), not floating at an arbitrary depth
          const h = Math.max(ter.rockAt(f.x, f.y - 0.02), ter.rockAt(f.x - 0.02, f.y), ter.rockAt(f.x + 0.02, f.y));
          if (h > 0) { let zt = P.solidBodies ? rock3d(ter).front(f.x, f.y) - halfD - 0.002 : ROCK_Z - rockFront(h) - halfD; if (env.S > 1 && P.solidBodies && zt < env.ter.z0 + 0.005) zt = rock3d(ter).back(f.x, f.y) + halfD + 0.002; if (env.S > 1) zt = clamp(zt, env.ter.z0 + 0.005, env.ter.z1 - 0.005); f.z += (zt - f.z) * Math.min(1, 3 * dt); }
        }
      }
      const sd2 = env.sampleIdx(ter.sdf, f.x / DX - 0.5, f.y / DX - 0.5);
      if (sd2 < 0.01) {
        const gx = env.sampleIdx(ter.sdf, f.x / DX, f.y / DX - 0.5) - env.sampleIdx(ter.sdf, f.x / DX - 1, f.y / DX - 0.5);
        const gy = env.sampleIdx(ter.sdf, f.x / DX - 0.5, f.y / DX) - env.sampleIdx(ter.sdf, f.x / DX - 0.5, f.y / DX - 1);
        const gm = hypot2(gx, gy) + 1e-9;
        f.x += gx / gm * (0.01 - sd2); f.y += gy / gm * (0.01 - sd2);
      }
      if (P.solidBodies) this.solidRock(f, env);
      // kinematics for rendering: heading, pitch, tail-beat (Bainbridge 1958: f = (4U/L + 1)/0.75)
      const hs = hypot2(f.vx, f.vz);
      f.U = hypot3(f.vx, f.vy, f.vz);
      f.Urel = hypot3(f.vx - 0.45 * uw, f.vy - 0.45 * vw, f.vz);
      if (hs > 0.004) {
        const ty = Math.atan2(f.vz, f.vx);
        let dyaw = ty - f.yaw;
        while (dyaw > Math.PI) dyaw -= 2 * Math.PI;
        while (dyaw < -Math.PI) dyaw += 2 * Math.PI;
        const turn = clamp(dyaw, -f.agility * 1.2 * dt, f.agility * 1.2 * dt);
        f.yaw += turn; f.turn = f.turn * 0.9 + turn / dt * 0.1;
      }
      const tp = Math.atan2(f.vy, hs + 1e-4);
      f.pitch += (clamp(tp, -0.7, 0.7) - f.pitch) * Math.min(1, 5 * dt);
      f.beat = Math.min(18, (4 * f.U / Math.max(0.005, f.L) + 1) / 0.75);
      f.phase += f.beat * 2 * Math.PI * dt;
      if (f.cool > 0) f.cool -= dt;
      // ---- interactions
      // M^0.75 and the ration are shared by interact and physiology: body mass does not change between them
      const m75 = Math.pow(f.M, 0.75), rm = this.rmaxOf(f, m75);
      if ((f.nInd || 1) > 1) this.interactN(f, dt, dts, dtd, day, c, m75, rm); else this.interact(f, dt, dts, dtd, day, c, m75, rm);
      // ---- physiology on the biological clock
      this.physiology(f, dts, dtd, day, c, T, m75, rm);
    }
    // ectoparasite larval pool (P6): benthic between meals; dies at parMort d^-1, gains immigrants (live rock, water
    // changes) at parImm d^-1; offspring of fed parasites were added when they dropped off their hosts (physiology)
    if (P.parOn) { const ps = this.sim.parasites || (this.sim.parasites = { pool: P.parImm }); const dd = dts0 / 86400; ps.pool += (P.parImm - P.parMort * ps.pool) * dd; }
    if (P.stingOn || P.spaceOn) this.stingPass(dts0, day);
    if (P.terrOn) this.territoryPass(day);
    if (P.solidBodies) this.contacts(stepIndex);
    // remove the dead
    let w = 0;
    for (let n = 0; n < fish.length; n++) { const f = fish[n]; if (!f.dead) fish[w++] = f; }
    fish.length = w;
  }

  // ------------------------------------------------------------------ solid bodies (P.solidBodies, notebook 69)
  /** Body as drawn: a capsule along the body axis, radius half the larger cross-section (render.js fishInstances). */
  bodyR(f) { const p = f.ph; return Math.min(0.5 * f.L, Math.max(0.003, 0.5 * f.L * Math.max(p ? p.depthR : 0.25, p ? p.widthR : 0.15))); }
  bodyAxis(f) {
    if (f.body && f.body.radial) return [0, 1, 0];                         // radial and sessile bodies stand upright
    const pitch = f.body && f.benthic ? 0 : (f.pitch || 0), cp = Math.cos(pitch);
    return [Math.cos(f.yaw) * cp, Math.sin(pitch), Math.sin(f.yaw) * cp];
  }
  /** bodyAxis into a caller's array (no allocation; same values) */
  axisInto(f, o, k) {
    if (f.body && f.body.radial) { o[k] = 0; o[k + 1] = 1; o[k + 2] = 0; return; }
    const pitch = f.body && f.benthic ? 0 : (f.pitch || 0), cp = Math.cos(pitch);
    o[k] = Math.cos(f.yaw) * cp; o[k + 1] = Math.sin(pitch); o[k + 2] = Math.sin(f.yaw) * cp;
  }
  /** No part of the body inside the rock as drawn: the axis is sampled at both ends and the middle; a sample inside
   *  the rock (inflated by the body radius) moves the animal out along z to the nearer face (settled animals: the
   *  front face they settled on). The rock outline in x-y stays the fluid grid's (the sdf push above). */
  solidRock(f, env) {
    const R = rock3d(env.ter), r = this.bodyR(f), a = Math.max(0, 0.5 * f.L - r), ax = this._ax3 || (Object.defineProperty(this, '_ax3', { value: new Float64Array(3), enumerable: false }), this._ax3);
    this.axisInto(f, ax, 0);
    let pushF = 0, pushB = 0, hit = false;
    for (let s = -1; s <= 1; s++) {
      const x = f.x + ax[0] * a * s, y = f.y + ax[1] * a * s, z = f.z + ax[2] * a * s;
      const d = R.probe(x, y, z, r);
      if (d < 0) continue;
      hit = true; pushF = Math.max(pushF, z - R.f); pushB = Math.max(pushB, R.b - z);
    }
    if (!hit) return false;
    let front = f.sessile || f.z < ROCK_Z;
    if (env.S > 1) {   // a section tank: take the face that lands inside this section (the other one may be beyond its wall)
      const lo = env.ter.z0 + 0.005, hi = env.ter.z1 - 0.005, zf = f.z - pushF - 0.0005, zb = f.z + pushB + 0.0005;
      if (front && zf < lo && zb <= hi) front = false; else if (!front && zb > hi && zf >= lo) front = true;
    }
    if (front) { f.z -= pushF + 0.0005; if (f.vz > 0) f.vz = 0; } else { f.z += pushB + 0.0005; if (f.vz < 0) f.vz = 0; }
    f.z = clamp(f.z, 0.04, LZ - 0.04);
    if (env.S > 1) f.z = clamp(f.z, env.ter.z0 + 0.005, env.ter.z1 - 0.005);
    return true;
  }
  /** A settled animal on the rock: a flat (non-radial) body lies along the face, then the whole body is lifted out
   *  of the stone onto its surface. */
  seatOnRock(f, ter) {
    if (!(f.body && f.body.radial)) { f.yaw = Math.cos(f.yaw || 0) >= 0 ? 0 : Math.PI; f.pitch = 0; }
    const R = rock3d(ter), r = this.bodyR(f), a = Math.max(0, 0.5 * f.L - r), ax = this.bodyAxis(f);
    let z = Infinity;
    for (let s = -1; s <= 1; s++) { const x = f.x + ax[0] * a * s, y = f.y + ax[1] * a * s; if (R.h(x, y) >= ROCK_RIM) z = Math.min(z, R.front(x, y) - r - 0.002 - ax[2] * a * s); }
    if (z < Infinity) f.z = Math.min(f.z, clamp(z, 0.04, LZ - 0.04));
  }
  /** Bodies do not pass through each other: every overlapping pair is pushed apart along the line between the
   *  closest points of their axes, in inverse proportion to mass (settled animals do not move). A predator and the
   *  prey it is striking are exempt (the strike is the contact). One Gauss-Seidel pass per step in array order on
   *  a 5 cm grid; each pair is resolved once, by the larger body. Deterministic. */
  contacts(stepIndex) {
    const fish = this.fish, N = fish.length, CS = 0.05, GX = Math.ceil(LX / CS) + 1, GY = Math.ceil(LY / CS) + 1;
    let g = this._cg;
    if (!g || g.cap < N) {
      const cap = Math.max(1024, N * 2);
      g = { cap, start: new Int32Array(GX * GY + 1), cell: new Int32Array(cap), ord: new Int32Array(cap), r: new Float64Array(cap), e: new Float64Array(cap), a: new Float64Array(cap), ax: new Float64Array(cap * 3) };
      Object.defineProperty(this, '_cg', { value: g, writable: true, enumerable: false, configurable: true });
    }
    const st = g.start; st.fill(0);
    if (!this._sessFix || (stepIndex & 63) === 0) {                          // settled bodies keep out of the stone (cheap, periodic)
      Object.defineProperty(this, '_sessFix', { value: true, writable: true, enumerable: false, configurable: true });   // never saved
      for (let n = 0; n < N; n++) { const f = fish[n]; if (f.sessile && !f.dead) this.solidRock(f, this.envOf(f)); }
    }
    for (let n = 0; n < N; n++) {
      const f = fish[n], c = (clamp(Math.floor(f.x / CS), 0, GX - 1) | 0) + (clamp(Math.floor(f.y / CS), 0, GY - 1) | 0) * GX;   // |0: a NaN position cannot corrupt the sort
      g.cell[n] = c; st[c + 1]++;
      const r = this.bodyR(f); this.axisInto(f, g.ax, n * 3);
      g.r[n] = r; const an = Math.max(0, 0.5 * f.L - r); g.a[n] = an; g.e[n] = r + an;
    }
    for (let c = 0; c < GX * GY; c++) st[c + 1] += st[c];
    const fill = st.slice(0, GX * GY);
    for (let n = 0; n < N; n++) g.ord[fill[g.cell[n]]++] = n;
    if (!this._cgMoved) Object.defineProperty(this, '_cgMoved', { value: new Set(), writable: true, enumerable: false, configurable: true });
    const moved = this._cgMoved; moved.clear();
    for (let i = 0; i < N; i++) {
      const f = fish[i]; if (f.dead) continue;
      const ri = g.r[i], ai = g.a[i], ei = g.e[i], Rc = Math.ceil(2 * ei / CS), fsess = f.sessile;
      const cx = g.cell[i] % GX, cy = (g.cell[i] / GX) | 0, y1 = Math.min(GY - 1, cy + Rc), x0 = Math.max(0, cx - Rc), x1 = Math.min(GX - 1, cx + Rc);
      for (let yy = Math.max(0, cy - Rc); yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
        const cc = xx + yy * GX;
        for (let k = st[cc]; k < st[cc + 1]; k++) {
          const j = g.ord[k]; if (j === i) continue;
          const ej = g.e[j]; if (ej > ei || (ej === ei && j < i)) continue;   // the larger body resolves the pair
          const o = fish[j]; if (o.dead || (fsess && o.sessile)) continue;
          const lim = ei + ej;
          const ddx = o.x - f.x, ddy = o.y - f.y, ddz = o.z - f.z;
          if (ddx > lim || ddx < -lim || ddy > lim || ddy < -lim || ddz > lim || ddz < -lim) continue;
          if ((f.tgt && f.tgt.ref === o) || (o.tgt && o.tgt.ref === f)) continue;
          // closest points of the two axis segments (Ericson 2005, 5.1.9)
          const aj = g.a[j], u0 = g.ax[i * 3], u1 = g.ax[i * 3 + 1], u2 = g.ax[i * 3 + 2], v0 = g.ax[j * 3], v1 = g.ax[j * 3 + 1], v2 = g.ax[j * 3 + 2];
          const p0 = f.x - u0 * ai, p1 = f.y - u1 * ai, p2 = f.z - u2 * ai, q0 = o.x - v0 * aj, q1 = o.y - v1 * aj, q2 = o.z - v2 * aj;
          const d10 = 2 * ai * u0, d11 = 2 * ai * u1, d12 = 2 * ai * u2, d20 = 2 * aj * v0, d21 = 2 * aj * v1, d22 = 2 * aj * v2;
          const r0 = p0 - q0, r1 = p1 - q1, r2 = p2 - q2;
          const A = d10 * d10 + d11 * d11 + d12 * d12, E = d20 * d20 + d21 * d21 + d22 * d22, F = d20 * r0 + d21 * r1 + d22 * r2;
          let s = 0, t = 0;
          if (A <= 1e-12 && E <= 1e-12) { s = 0; t = 0; }
          else if (A <= 1e-12) { s = 0; t = clamp(F / E, 0, 1); }
          else {
            const C = d10 * r0 + d11 * r1 + d12 * r2;
            if (E <= 1e-12) { t = 0; s = clamp(-C / A, 0, 1); }
            else {
              const B = d10 * d20 + d11 * d21 + d12 * d22, den = A * E - B * B;
              s = den > 1e-12 ? clamp((B * F - C * E) / den, 0, 1) : 0;
              t = (B * s + F) / E;
              if (t < 0) { t = 0; s = clamp(-C / A, 0, 1); } else if (t > 1) { t = 1; s = clamp((B - C) / A, 0, 1); }
            }
          }
          let nx = p0 + d10 * s - (q0 + d20 * t), ny = p1 + d11 * s - (q1 + d21 * t), nz = p2 + d12 * s - (q2 + d22 * t);
          let d = Math.sqrt(nx * nx + ny * ny + nz * nz);
          const ov = ri + g.r[j] - d; if (ov <= 0) continue;
          if (d < 1e-7) { nx = 0; ny = 0; nz = i < j ? -1 : 1; d = 1; }          // coincident: separate in depth
          nx /= d; ny /= d; nz /= d;
          const wi = f.sessile ? 0 : 1 / Math.max(1e-6, f.M), wj = o.sessile ? 0 : 1 / Math.max(1e-6, o.M), ws = wi + wj;
          if (ws <= 0) continue;
          const mi = ov * wi / ws, mj = ov * wj / ws;
          if (mi > 0) { f.x += nx * mi; f.y += ny * mi; f.z += nz * mi; moved.add(f); }
          if (mj > 0) { o.x -= nx * mj; o.y -= ny * mj; o.z -= nz * mj; moved.add(o); }
        }
      }
    }
    // a push never leaves a body in glass, sand or stone
    for (const f of moved) {
      const env = this.envOf(f), ter = env.ter;
      f.x = clamp(f.x, 0.03, LX - 0.03); f.z = clamp(f.z, 0.04, LZ - 0.04); f.y = Math.min(f.y, LY - 0.015);
      const halfD = f.L * (f.ph ? f.ph.depthR : 0.25) * 0.5, s2 = ter.sandAt(f.x, f.z);
      if (f.y < s2 + halfD + 0.004) f.y = s2 + halfD + 0.004;
      const sd2 = env.sampleIdx(ter.sdf, f.x / DX - 0.5, f.y / DX - 0.5);
      if (sd2 < 0.01) {
        const gx = env.sampleIdx(ter.sdf, f.x / DX, f.y / DX - 0.5) - env.sampleIdx(ter.sdf, f.x / DX - 1, f.y / DX - 0.5);
        const gy = env.sampleIdx(ter.sdf, f.x / DX - 0.5, f.y / DX) - env.sampleIdx(ter.sdf, f.x / DX - 0.5, f.y / DX - 1);
        const gm = hypot2(gx, gy) + 1e-9;
        f.x += gx / gm * (0.01 - sd2); f.y += gy / gm * (0.01 - sd2);
      }
      this.solidRock(f, env);
    }
  }

  interact(f, dt, dts, dtd, day, c, m75, rm) {
    const env = this.envOf(f), F = env.f, ph = f.ph, tg = f.tgt, VC = env.VC;
    const gutCap = rm * 0.3;
    const reach = 0.012 + f.L * 0.55;
    // planktivory (continuous, clearance-rate formulation)
    if ((f.dr[0] > 0.25 || (f.cap && f.cap.filter > 0.3)) && f.gut < gutCap) {
      const eff = clamp(1 - Math.abs(ph.diet - 0.62) * 1.5, 0.08, 1) * (f.L < 0.12 ? 1 : 0.4);
      const Rr = 0.012 + 0.22 * f.L;
      let CR = Math.PI * Rr * Rr * Math.max(0.02, f.U) * eff;     // m³ s⁻¹ (raptorial/particulate feeding while swimming)
      // suspension feeders (filter fans, ciliated gills, tentacle crowns) pump or intercept water: ~3.6 L h⁻¹ per
      // g^¾ of DRY mass at full capacity (bivalves and ascidians 1-5 L h⁻¹ g⁻¹ dry; Riisgård 2001, Petersen &
      // Riisgård 1992). f.M is wet mass; soft suspension feeders are ~10 % dry matter [A] (ascidians ~5 %, bivalve
      // tissue 15-20 %), so W_dw^¾ = 0.1^¾ m75. (Before 2026-12-06 wet grams were used: ~5.6x too much clearance,
      // which held phytoplankton at its floor for hundreds of days while nitrate accumulated.)
      if (f.cap && f.cap.filter > 0.05) CR += f.cap.filter * 1e-6 * m75 * DRY75 * (1 + 2 * f.cap.sting);
      // the feeding current draws from the surrounding 3×3 water cells (the catchment), not only the home cell
      const nb = this.catchment(c, env);
      let zSum = 0; for (const q of nb) zSum += F.ZOO[q];
      const zMean = zSum / nb.length, avail = zSum * VC * 0.5;          // mmol C
      const take = Math.min(avail, CR * dts * zMean * (f.cap && f.cap.filter > 0.3 ? 1 : Math.min(1, f.dr[0] * 1.5)), (gutCap - f.gut) / (JC * f.aeAnimal));
      if (take > 0) {
        const fr = take / (zSum * VC); for (const q of nb) F.ZOO[q] -= F.ZOO[q] * fr;
        const J = take * JC;
        f.gut += J * f.aeAnimal; f.ate += J;
        env.dep.DET[c] += take * (1 - f.aeAnimal);
        this.addFlow('zoo', f.sp, J);
      }
      // suspension feeders with filtering organs (sponge choanocyte chambers, fan-worm radioles, ascidian baskets)
      // strain particles from the water they pump. Retention by particle class (Riisgård & Larsen 2010; Pile et al.
      // 1996; Ribes et al. 1999): phytoplankton 2-10 µm 75-95 % (0.85); bacterioplankton 0.2-1 µm needs a fine filter:
      // sponges and ascidian mucus nets retain 70-99 %, bivalve gills 20-40 % -> 0.9 x (1 - mesh) bounded 0.1-0.9
      // (mesh: 0 fine .. 1 coarse filter spacing, from the organs); detritus 0.6 [A]. Assimilation: phytoplankton
      // 0.8 x AE, bacteria 0.8 x AE, detritus 0.35 x AE (low-quality food; Lopez & Levinton 1987) [A].
      // Stinging tentacles (corals, anemones) capture zooplankton but barely retain small particles.
      if (f.cap && f.cap.filter > 0.3 && f.gut < gutCap) {
        const CRf = f.cap.filter * 1e-6 * m75 * DRY75 * (1 - Math.min(0.9, f.cap.sting));
        const retB = Math.min(0.9, Math.max(0.1, 0.9 * (1 - (f.cap.mesh ?? 0.5))));
        // bacteria + detritus straining need the recalibrated microbial loop (bacKs 10, bacMu 4.5; 2026-12-06), without it
        // bacterioplankton collapses under suspension feeding
        const CLASSES = [['PHY', 0.85, 0.8, 'phyto'], ['BAC', retB, 0.8, 'bact'], ['DET', 0.6, 0.35, 'detr']];
        for (const [key, ret, ae, flowKey] of CLASSES) {
          if (!(f.gut < gutCap)) break;
          const A = F[key]; let pSum = 0; for (const q of nb) pSum += A[q];
          const takeP = Math.min(pSum * VC * 0.5, CRf * ret * dts * pSum / nb.length, (gutCap - f.gut) / (JC * f.aeAnimal * ae));
          if (!(takeP > 0)) continue;
          const fr = takeP / (pSum * VC);
          if (key === 'PHY' && F.PHX) {
            // size-selective straining: retention rises with cell size around the filter's 50 % cut-off, so removal
            // shifts the surviving community's mean size by -V·fr·∂ln(ret)/∂x (moment closure). The cut-off follows the
            // same mesh that sets bacterial retention: 0.3 µm (sponge choanocytes, ascidian mucus nets) to 4.3 µm (coarse
            // gills) (Riisgård & Larsen 2010; Pile et al. 1996). Until 2026-12-07 it was 1.6-33 µm, which let every
            // cell under ~7 µm escape and drove the community to the size floor.
            const xm = Math.log(0.3 + 4 * (f.cap.mesh ?? 0.5));
            for (const q of nb) {
              const x = A[q] > 1e-9 ? F.PHX[q] / A[q] : 0, rt = 1 / (1 + Math.exp(-3 * (x - xm)));
              A[q] -= A[q] * fr; F.PHX[q] = A[q] * Math.min(4.6, Math.max(0, x - P.phyTraitV * fr * 3 * (1 - rt)));
            }
          } else for (const q of nb) A[q] -= A[q] * fr;
          const J = takeP * JC;
          f.gut += J * f.aeAnimal * ae; f.ate += J;
          env.dep.DET[c] += takeP * (1 - f.aeAnimal * ae);
          if (key === 'BAC') { env.dep.NH4[c] += takeP * (1 / 5 - 16 / 106); env.dep.PO4[c] += takeP * (1 / 80 - 1 / 106); }   // C:N 5, C:P 80 -> Redfield
          this.addFlow(flowKey, f.sp, J);
        }
      }
    }
    if (!tg) return;
    let d;
    if (tg.type === 'turf') {
      // turf coats the substrate bounding its patch (the water cell against rock or sand): an animal grazes when its
      // mouth reaches that cell, not its centre, which floats 1.5 cm above the surface a crawling juvenile sits on
      const ox = Math.max(0, Math.abs(tg.x - f.x) - DX / 2), oy = Math.max(0, Math.abs(tg.y - f.y) - DX / 2);
      d = hypot2(ox, oy);
    } else d = hypot3(tg.x - f.x, tg.y - f.y, tg.z - f.z);
    if (d > reach + (tg.type === 'plant' ? 0.04 : 0)) return;    // blades spread ~4 cm around the shoot axis
    const space = Math.max(0, gutCap - f.gut);
    switch (tg.type) {
      case 'pellet': {
        const p = tg.ref; const bite = Math.min(p.E, space / 0.78 + 1);
        if (bite <= 0) break;
        p.E -= bite; f.gut += bite * 0.78; f.ate += bite;
        env.dep.DET[c] += bite * 0.22 / JC;
        this.pelletExcess(c, bite, env);
        this.addFlow('pellet', f.sp, bite);
        if (p.E <= 0.5) f.tgt = null;
        break;
      }
      case 'par': {        // cleaning: success falls with the host's speed (a client that holds still is cleaned)
        const h = tg.ref; if (h.dead || h.par < 0.5 || f.cool > 0) { f.tgt = null; break; }
        f.cool = 0.5;
        if (this.rng.f() < Math.exp(-(h.U || 0) / (0.3 * h.L + 1e-3))) {
          const k = Math.min(h.par, 5, Math.max(1, space / (PAR_E * f.aeAnimal)));
          h.par -= k / (h.nInd || 1); f.gut += k * PAR_E * f.aeAnimal; f.ate += k * PAR_E; f.cleaned = (f.cleaned || 0) + k;
          env.dep.DET[c] += k * PAR_E * (1 - f.aeAnimal) / JC;
          this.addFlow('parasite', f.sp, k * PAR_E);
        }
        if (h.par < 1) f.tgt = null;
        break;
      }
      case 'egg': {
        const e = tg.ref; if (e.dead) break;
        e.dead = true; e.cause = 'predation';
        f.gut += e.E * f.aeAnimal; f.ate += e.E;
        env.dep.DET[c] += e.E * (1 - f.aeAnimal) / JC;
        this.addFlow('egg:' + e.sp, f.sp, e.E);
        f.tgt = null;
        break;
      }
      case 'plant': {
        const pl = tg.ref;
        const avail = pl.blades.reduce((s, bl) => s + Math.max(0, bl.len - 0.04), 0) * pl.dens;
        const palat = pl.ph ? pl.ph.palat : 1;
        let biteC = Math.min(0.12 * (f.L / 0.05) ** 2 * dts / 30 * (0.3 + 0.7 * palat), avail * 0.05 + pl.epi * pl.C * 0.075, space / (JC * Math.max(0.05, f.aePlant)));
        if (biteC <= 0) break;
        biteC = this.grazePlant(pl, biteC);
        const J = biteC * JC;
        f.gut += J * f.aePlant; f.ate += J;
        env.dep.DET[c] += biteC * (1 - f.aePlant);
        this.addFlow('plant', f.sp, J);
        break;
      }
      case 'turf': {
        const bn = this.sim.benthos; if (!bn || f.cool > 0) break;
        f.cool = 0.4;
        const gz = f.cap ? f.cap.graze : 0.25;
        // bite: scales with mouth size and scraping apparatus (radula, Aristotle's lantern, parrotfish beak)
        const want = Math.min(space / Math.max(0.05, f.aePlant), rm * 0.01 * 1.4 * gz);   // bite scales with the scraping apparatus
        const J = bn.graze(tg.ref, want, gz > 0.6 ? 0.5 : 0.1);
        if (J > 0) {
          f.gut += J * f.aePlant; f.ate += J; env.dep.DET[c] += J * (1 - f.aePlant) / JC; this.addFlow('turf', f.sp, J);
          // site fidelity (P7/E8): the patch an animal grazes becomes its home; a far patch replaces a lapsed home
          if (P.terrOn) {
            const fresh = f.homeD != null && day - f.homeD < 1, dH = fresh ? hypot3(f.x - f.homeX, f.y - f.homeY, f.z - f.homeZ) : 1e9;
            if (dH < 0.3) { f.homeX += 0.05 * (f.x - f.homeX); f.homeY += 0.05 * (f.y - f.homeY); f.homeZ += 0.05 * (f.z - f.homeZ); }
            else if (!fresh) { f.homeX = f.x; f.homeY = f.y; f.homeZ = f.z; }
            if (dH < 0.3 || !fresh) f.homeD = day;
          }
        }
        if (bn.food(tg.ref) < 5) f.tgt = null;
        break;
      }
      case 'det': {
        const col = clamp(Math.floor(f.x / DX), 0, NX - 1);
        const area = 0.25 * (f.L / 0.05) ** 2 * dts / 86400;     // m² of bed processed
        // deposit feeders swallow bulk sediment: fresh (labile) organic matter is assimilated at aeDet, aged refractory
        // matter at a small fraction of it (Lopez & Levinton 1987: 5-20 %); the rest passes through as faeces
        const SL = env.labile(), soc = env.SOC[col], fl = soc > 0 ? clamp(SL[col] / soc, 0, 1) : 0;
        const ae = f.aeDet * (P.detLabile ? fl + (1 - fl) * P.detRefr : 1);
        const takeC = Math.min(soc * area, soc * DX * LZ * 0.02, space / (JC * Math.max(0.02, ae)));
        if (takeC <= 0) break;
        env.SOC[col] -= takeC / (DX * env.LZs); SL[col] = Math.max(0, SL[col] - takeC * fl / (DX * env.LZs));
        const J = takeC * JC;
        f.gut += J * ae; f.ate += J;
        env.dep.DET[c] += takeC * (1 - ae) * 0.3;          // resuspended faeces
        env.SOC[col] += takeC * (1 - ae) * 0.7 / (DX * env.LZs);
        this.addFlow('det', f.sp, J);
        if (this.rng.f() < 0.02) f.tgt = null;
        break;
      }
      case 'corpse': {
        const co = tg.ref; const bite = Math.min(co.E, space / (f.aeAnimal * 0.8) + 1);
        co.E -= bite; f.gut += bite * f.aeAnimal * 0.8; f.ate += bite;
        env.dep.DET[c] += bite * (1 - f.aeAnimal * 0.8) / JC;
        this.addFlow('corpse', f.sp, bite);
        if (co.E <= 0) f.tgt = null;
        break;
      }
      case 'fish': {
        const prey = tg.ref;
        if (prey.dead || f.cool > 0) break;
        f.cool = 0.9;
        const lightC = env.light[c];
        const lightAdv = 0.35 + 0.65 * lightC / (lightC + 30);
        const speedR = Math.sqrt((f.U + 0.02) / (prey.U + 0.02 + 0.5 * (prey.dr[1] || 0) * prey.L));
        const nearRock = env.sampleIdx(env.ter.sdf, prey.x / DX - 0.5, prey.y / DX - 0.5) < 0.06;
        const refuge = nearRock ? (prey.mode === 'resting' ? 0.3 : 0.6) : 1;
        // predator interference (Beddington–DeAngelis): conspecific hunters in view spoil each other's strikes
        // only conspecifics near enough to contest the same prey interfere: the count in view scaled to a strike
        // range of 3 body lengths + 3 cm, (r / R)^3 under uniform density (until 2026-12-07: every conspecific in view,
        // which cut a nereid's success in its own bed to ~3 %). P.predInterfR = 0 restores the old count.
        const nI = P.predInterfR > 0 ? f.sch[0] * Math.min(1, (P.predInterfR * f.L + 0.03) / Math.max(0.05, f.visR || 0.3)) ** 3 : f.sch[0];
        const interf = 1 / (1 + P.predInterf * nI);
        const def = this.defence(prey, f);
        // P6 interaction kernel (js/evo/interact.js): escape physics, gape fit, confusion, armour vs crushing, chemical
        // defence, x the shared context (light, refuge, interference); legacy lumped formula kept for P.strikeKernel = 0
        const p = P.strikeKernel ? clamp(P.strikeK * strike(f, prey).p * lightAdv * refuge * interf, 0, 0.9)
          : clamp(P.strikeP * speedR * lightAdv * refuge * interf * (1 - def), 0, 0.9);
        if (this.interShadow) this.interShadow(f, prey, p, lightAdv * refuge * interf);    // P6 shadow (tools only)
        // stinging tentacles and venomous spines hurt the attacker whether or not the strike succeeds
        if (prey.cap && (prey.cap.sting > 0.2 || prey.cap.venom > 0.2)) { f.pain = Math.min(1, f.pain + 0.5 * Math.max(prey.cap.sting, prey.cap.venom)); f.health -= 0.02 * Math.max(prey.cap.sting, prey.cap.venom); }
        if (this.rng.f() < p) {
          const J = prey.M * P.eDens + prey.E + prey.repro + prey.gut;
          const eaten = Math.min(J, 2.5 * gutCap - f.gut + 1);
          f.gut += eaten * f.aeAnimal; f.ate += eaten; f.kills++;
          if (P.searchImg > 0) { f.srchW = Math.min(1, (f.srchSp === prey.sp ? f.srchW : 0) + 0.35); f.srchSp = prey.sp; }
          env.dep.DET[c] += (J - eaten * f.aeAnimal) / JC;
          this.addFlow('fish:' + prey.sp, f.sp, eaten);
          // post-ingestion toxicity: harm scales with the toxic dose relative to the predator's size; the predator
          // learns to avoid this colour (P6, aposematism possible)
          const tox = !prey.cap ? 0 : prey.cap.toxic ?? (prey.cap.toxic = prey.body && prey.g?.dev ? toxicOf(prey.body) : 0);
          if (tox > 0.02) {
            const dose = tox * Math.min(1, prey.M / Math.max(1e-4, f.M));
            f.health -= 0.4 * dose; f.pain = Math.min(1, f.pain + tox);
            if (P.aversionOn) learnAversion(f, prey.ph.hue, tox, prey.conspic, day);
            f.poisonDay = day;                                     // a death from this health loss is logged as poisoning
          }
          if ((prey.nInd || 1) > 1) this.shed(prey, 1, 'predation', day, false); else this.kill(prey, 'predation', day, false);
          f.tgt = null;
        } else {
          prey.pain = Math.min(1, prey.pain + 0.35); prey.health -= 0.03;
        }
        break;
      }
    }
  }

  // Grazers crop the epiphytic film first (a mesograzer–epiphyte–seagrass mutualism: cleaning
  // removes shading) and bite into leaf tissue only for the remainder, tallest blades first.
  /** Remove C mmol of tissue (epiphytes first unless tissueOnly) from a plant; returns what was removed. */
  grazePlant(pl, C, tissueOnly = false) {
    const epiC = pl.epiC ?? pl.epi * pl.C * 0.15;
    const fromEpi = tissueOnly ? 0 : Math.min(C, epiC * 0.5);
    if (epiC > 0) { pl.epi *= 1 - fromEpi / epiC; pl.epiC = epiC - fromEpi; }
    let need = (C - fromEpi);
    const bl = pl.blades.slice().sort((a, b) => b.len - a.len);
    for (const b of bl) {
      const dl = Math.min(b.len - 0.04, need / pl.dens);
      if (dl <= 0) continue;
      b.len -= dl; need -= dl * pl.dens; b.tip = 0;
      if (need <= 1e-9) break;
    }
    const tissue = C - fromEpi - need;
    pl.C = Math.max(0, pl.C - tissue); if (!tissueOnly) pl.grazed += C;
    if (this.pstat && !tissueOnly) this.pstat.graze += tissue;
    return fromEpi + tissue;
  }

  physiology(f, dts, dtd, day, c, T, m75, rm) {
    const env = this.envOf(f), F = env.f, ph = f.ph, k = f.nInd || 1, VC = env.VC;   // k: members of a super-individual (every exchange with the water x k)
    // metabolic theory of ecology: B = b₀ M^¾ e^{−E/kT}
    const Tk = T + 273.15;
    const arr = Math.exp(P.Ea / KB * (1 / 293.15 - 1 / Tk));
    const smr = P.b0 * m75 * arr * f.costMult * (f.brainMult ?? 1) * (1 + P.dispCost * (f.disp || 0) + P.secK * (f.sec || 0)) * P.oxyCal / 3600;   // W (brainMult: P5 brain cost)
    // hydromechanical swimming power (×4 for undulatory drag augmentation)
    const S = 1.1 * f.L * f.L * (ph.depthR + ph.widthR);
    const Cd = P.dragCd * (1 + 3 * (ph.depthR - 0.22) ** 2);
    // ×2.5 undulatory drag augmentation (Lighthill); sustained cost capped at the aerobic scope (MMR ≈ 4·SMR)
    const swim = Math.min(3 * smr, 2.5 * 0.5 * 1025 * Cd * S * f.Urel * f.Urel * f.Urel / P.swimEff);
    // digestion
    const dig = Math.min(f.gut, rm * clamp(f.perf, 0.1, 1.2) * dtd * 1.4);
    f.gut -= dig;
    const sda = P.sda * dig;
    // ectoparasites (P6, gnathiid-like): attach from the larval pool in proportion to body surface, mostly at night
    // (Grutter 1999); feed ~1 d then drop off and breed (parFec larvae each); each attached parasite drains blood
    // energy (parDrain J d^-1) and damages tissue; crowding on a host raises the drop-off rate (host response)
    let parJ = 0;
    if (P.parOn && !f.sessile) {
      const ps = this.sim.parasites || (this.sim.parasites = { pool: P.parImm });
      const S = (f.L / 0.05) ** 2, night = env.light[c] < 5 ? 2 : 0.5;
      // a host has a finite number of attachment sites (soft gill and fin membranes, joints) in proportion to its
      // surface; a calcified or chitinous integument leaves few soft spots (gnathiids feed on fish skin and gills,
      // not on crabs or urchins; Smit & Davies 2004). Heterozygous MHC speeds the host's immune rejection.
      const arm = f.cap ? f.cap.armour || 0 : 0, cap = P.parSites * S * (1 - 0.9 * Math.min(1, arm));
      const att = cap > f.par ? Math.min(ps.pool * 0.5 / k, cap - f.par, P.parAttack * ps.pool * S * night * dtd * (1 - f.par / cap)) : 0;
      const drop = f.par * dtd / P.parFeedDays * (1 + f.par / (10 * S)) * (1 + 0.5 * (ph.mhcHet || 0));
      f.par = Math.max(0, f.par + att - drop); ps.pool += k * (P.parFec * drop - att);
      parJ = f.par * P.parDrain * dtd;
      if (f.par > 0) f.health -= 0.004 * f.par / S * dtd;
    }
    const cost = (smr + swim) * dts + sda + parJ;
    let net = dig - cost;
    // photosymbiont translocation: symbionts fix carbon in the light and pass most of it to the host (Muscatine 1990).
    // Gross fixation draws DIC and NH4 from the water and releases O2, so the budget stays closed.
    if (f.cap && f.cap.symb > 0.3) {                 // a real symbiont-bearing tissue, not trace pigment
      // bleaching: degree-heating days above the host's tolerance (T_opt + 1 °C, raised by a heat-tolerant symbiont
      // community) expel symbionts; tolerant symbionts (Durusdinium-like) share less carbon (Berkelmans & van Oppen 2006)
      const tol = f.symTol ?? 0.2;
      const thr = ph.Topt + 1 + 1.5 * tol;
      f.dhd = (f.dhd || 0) * Math.exp(-dtd / 12) + Math.max(0, T - thr) * dtd;
      const target = clamp((f.dhd - 1.5) / 4, 0, 1);
      f.bleach = (f.bleach || 0) + (target - (f.bleach || 0)) * Math.min(1, dtd * (target > (f.bleach || 0) ? 1.5 : 0.08));
      // symbiont shuffling under stress: the community shifts toward tolerant types
      if (f.bleach > 0.3) f.symTol = Math.min(1, tol + (1 - tol) * 0.05 * f.bleach * dtd);
      else f.symTol = Math.max(0, tol - 0.002 * dtd);                       // slowly back toward productive types
      const I = (env.light[c] || 0) * (1 - (f.shade || 0));   // overtopped by a taller sessile neighbour (P6 space)
      const J = P.symbRate * f.cap.symb * m75 * I / (I + P.symbIk) * (1 - (f.bleach || 0)) * (1 - 0.35 * (f.symTol ?? 0.2)) * dtd;   // J
      if (J > 0) {
        const mol = J / JC, Ff = env.f;                                  // mmol C fixed
        const dn = mol * 16 / 106, dp = mol / 106, have = Ff.NH4[c] * VC + Ff.NO3[c] * VC, haveP = Ff.PO4[c] * VC;
        // nutrient-limited symbionts: fixed carbon carries Redfield N and P taken from the water (released again
        // when the host respires it, so the budget closes)
        const fix = Math.min(1, have / (k * dn * 2 + 1e-12), haveP / (k * dp * 2 + 1e-12));
        Ff.PO4[c] -= k * dp * fix / VC;
        Ff.DIC[c] -= k * mol * fix / VC; Ff.O2[c] += k * mol * fix / VC;
        const nh = Math.min(Ff.NH4[c] * VC, k * dn * fix); Ff.NH4[c] -= nh / VC; Ff.NO3[c] -= Math.max(0, k * dn * fix - nh) / VC;
        net += J * fix; f.photo = (f.photo || 0) * 0.99 + J * fix / dtd * 0.01;
      }
    }
    f.met = (smr + swim) * 86400;
    const cap = this.reserveCap(f);
    let burn = 0;                                      // assimilate respired beyond maintenance (growth overhead, surplus)
    if (net > 0) {
      let toRepro = 0;
      if (f.mature) toRepro = net * (1 - ph.kappa) * (f.male ? 0.25 : 1);
      net -= toRepro;
      if (!f.male) f.repro += toRepro;
      else env.dep.DOC[c] += k * toRepro / JC;      // milt and seminal products leave the body as dissolved organics
      // reserve first, growth second (growth costs 30 % overhead)
      const fill = Math.min(net, Math.max(0, cap - f.E));
      f.E += fill; net -= fill;
      if (net > 0 && f.M < f.Mmax) {
        const gmax = ph.growth * 0.28 * m75 * Math.max(0, 1 - Math.cbrt(f.M / f.Mmax)) * dtd;
        // calcifiers: skeleton growth slows as aragonite saturation falls (Langdon & Atkinson 2005) and draws down
        // alkalinity and DIC (CaCO3: 2 TA + 1 DIC per mol)
        const mf = f.cap ? f.cap.mineralFrac : 0;
        const om = (env.secDiag || env.diag).omega || 3;
        const calcF = mf > 0.02 ? clamp((om - 1) / 2.5, 0.05, 1.2) : 1;
        let dM = Math.min(gmax * (mf > 0.02 ? Math.min(1, 1 - mf + mf * calcF) : 1), net / (P.eDens * 1.3));
        if (mf > 0.02 && dM > 0) {
          const Ff = env.f, caco3 = dM * mf / 100 * 1000;               // mmol
          const room = Math.max(0, Ff.TA[c] * VC - 1500 * VC) / 2 / k;      // never strip the cell below 1500 µM TA
          if (caco3 > room) dM *= room / caco3;
          const used = Math.min(caco3, room);
          Ff.TA[c] -= 2 * k * used / VC; Ff.DIC[c] -= k * used / VC;
          this.calcified = (this.calcified || 0) + k * used;
        }
        f.M += dM; net -= dM * P.eDens * 1.3; burn += dM * P.eDens * 0.3;
        if (f.M > f.Mpeak) f.Mpeak = f.M;
      }
      if (net > 0) { const keep = Math.min(net, Math.max(0, cap * 1.15 - f.E)); f.E += keep; burn += net - keep; }
    } else {
      f.E += net;
      if (f.E < 0) {
        f.M += f.E / P.eDens; f.E = 0;
        f.health -= 0.4 * dtd;
        if (f.M < 0.55 * f.Mpeak || f.M <= 1e-4) { this.respire(c, k * (smr * dts + swim * dts + sda + burn), env); this.kill(f, 'starvation', day, true); return; }
      }
    }
    f.L = this.lengthOf(f);
    // respiration products to the grid
    // (+ growth overhead and surplus assimilate burned off this step; products in proportion to the carbon burned,
    // since tissue is Redfield organic matter: effective RQ 0.93 and ammonia quotient 0.14, both in the measured range)
    const J = k * (smr * dts + swim * dts + sda + burn);
    const mmolO2 = J / P.oxyCal / 32, Cb = J / JC;
    const dep = env.dep;
    dep.O2[c] -= mmolO2; dep.DIC[c] += Cb;
    dep.NH4[c] += Cb * NCR; dep.TA[c] += Cb * NCR; dep.PO4[c] += Cb * PCR;
    emitOdour(env, c, f.sig ?? (f.sig = signatureOf(ph)), Cb * OD_LEAK);   // P3 shadow: metabolite odour at the lineage signature
    if (f.sec > 0.01) { const s = glandSig(f); if (s !== null) emitOdour(env, c, s, k * P.secK * f.sec * smr * dts / JC); }   // P7 secretion: its carbon is the extra metabolic cost above
    // ---- toxicology and environmental stress
    let dmg = 0, cause = null, big = 0;
    const pH = env.pH[c];
    const nh3 = F.NH4[c] * nh3Fraction(T, pH);
    const thr = P.nh3Tox * ph.nh3Tol;
    if (nh3 > thr) { const r = 0.05 + 1.5 * clamp((nh3 - thr) / (P.nh3Lethal * ph.nh3Tol - thr), 0, 1); dmg += r; if (r > big) { big = r; cause = 'ammonia'; } }
    if (f.o2f < 0.7) { const r = 2.2 * (1 - f.o2f / 0.7) ** 2; dmg += r; if (r > big) { big = r; cause = 'hypoxia'; } }
    if (f.perf < 0.2) { const r = 1.0 * (0.2 - f.perf) / 0.2; dmg += r; if (r > big) { big = r; cause = 'thermal'; } }
    if (F.NO2[c] > P.no2Tox) { const r = 0.3 * (F.NO2[c] / P.no2Tox - 1); dmg += r; if (r > big) { big = r; cause = 'nitrite'; } }
    const col = clamp(Math.floor(f.x / DX), 0, NX - 1);
    if (env.H2S[col] > 40 && F.O2[c] < 25 && f.y - this.ter.sandAt(f.x, f.z) < 0.08) { const r = P.h2sTox * 0.6; dmg += r; if (r > big) { big = r; cause = 'sulfide'; } }
    // disease (SIR with MHC heterozygote and rare-allele advantage)
    if (f.infected) {
      const st = f.strain ? this.strainOf(f.strain) : null;    // evolving contact strain, or the generic waterborne pathogen
      const rc = st ? this.recog(ph, st.key) : 0;              // a host that recognises the strain fights it off sooner
      const r = st ? st.vir * (1 - 0.6 * rc) : P.pathVir * (1 - 0.5 * P.mhcAdv * ph.mhcHet);
      dmg += r; if (r > big) { big = r; cause = 'disease'; }
      if (!st) dep.PATH[c] += k * P.pathShed * f.M * dtd;
      if (this.rng.f() < 1 - Math.exp(-P.pathRecover * (st ? 1 + 3 * rc : 1 + ph.mhcHet) * dtd)) {
        if (st) { f.immKey = st.key; f.immune = day + P.pathImm; st.rec++; } else f.immune = day + 12;
        f.infected = 0; f.strain = 0;
      }
    } else if (day > f.immune && F.PATH[c] > 0.001) {
      const fm = this.mhcFreq.get(f.sp);
      const common = fm ? ((fm.get(ph.mhcA) || 0) + (fm.get(ph.mhcB) || 0) + (fm.get(ph.mhcC) || 0) + (fm.get(ph.mhcD) || 0)) / 4 : 0.5;
      const susc = (1 - P.mhcAdv * ph.mhcHet * 0.8) * (0.4 + 1.2 * common);
      if (this.rng.f() < 1 - Math.exp(-P.pathBeta * F.PATH[c] * susc * dtd)) f.infected = 1;
    }
    f.dmg = dmg; f.stress = cause || '';
    if (dmg > 0) { f.health -= dmg * dtd; f.pain = Math.min(1, f.pain + dmg * dtd * 4); }
    else f.health = Math.min(1, f.health + 0.25 * dtd * clamp(f.E / (cap + 1e-9) * 3, 0, 1));
    f.pain *= Math.exp(-3 * dtd);
    if (f.health <= 0) { this.kill(f, cause || (f.stungDay != null && day - f.stungDay < 0.1 ? 'stung' : f.poisonDay != null && day - f.poisonDay < 0.5 ? 'poisoned' : 'starvation'), day, true); return; }
    if (f.srchW) { f.srchW *= Math.exp(-dtd / 3); if (f.srchW < 0.02) { f.srchW = 0; f.srchSp = -1; } }
    // ---- ageing and maturation
    f.age += dtd;
    // maturation reaction norm: the size threshold relaxes with age past the genetic age at maturity
    if (!f.mature && f.age >= ph.ageMat && f.M >= f.Mmax * Math.max(P.matMinFrac, 0.18 * Math.exp(-(f.age - ph.ageMat) / ph.ageMat))) f.mature = true;
    // P8 ageing as accumulated damage (disposable soma; Kirkwood 1977): damage builds at the metabolic rate, i.e. faster
    // in warm water (Arrhenius, normalised to 25 °C so tank lifespans are unchanged there) and for a fast metabolic
    // pace, and is slowed by heritable repair investment (low ph.senesc), which costs maintenance energy (costMult).
    if (f.ageD == null) f.ageD = ph.senesc * f.age;
    f.ageD += ph.senesc * (ph.metab || 1) * arr / Math.exp(P.Ea / KB * (1 / 293.15 - 1 / 298.15)) * dtd;
    const hz = P.gompA * Math.exp(P.gompB * f.ageD);
    const hs = P.sizeMort * Math.pow(f.M, -0.25);
    if (k > 1) {                       // members die independently: one draw each
      let ds = 0, db = 0;
      for (let i = 0; i < k; i++) { const u = this.rng.f(); if (u < hz * dtd) ds++; else if (u < (hz + hs) * dtd) db++; }
      if (ds && this.shed(f, ds, 'senescence', day, true)) return;
      if (db && this.shed(f, db, 'background', day, true)) return;
    } else {
      const u = this.rng.f();
      if (u < hz * dtd) { this.kill(f, 'senescence', day, true); return; }
      if (u < (hz + hs) * dtd) { this.kill(f, 'background', day, true); return; }
    }
    // clonal fragmentation: budding by a well-fed colony, and breakage in storms (M9 forcing), both scaled by the clonal gene
    const storm = this.sim.storm ? P.stormBreak : 0, fed = f.E > 0.5 * this.reserveCap(f);
    if (P.clonalOn && f.sessile && f.M > P.fragMin && (fed || storm > 0) && (f.nInd || 1) === 1 && CLONAL_KEYS.has(templateOf(this.founderKey(f.sp)))
      && this.rng.f() < 1 - Math.exp(-((fed ? P.fragRate : 0) + storm) * (ph.clonal ?? 0.3) * dtd)) { if (!fed) this.stormFrags = (this.stormFrags || 0) + 1; this.fragment(f, day); }
    // ---- broadcast spawning (sessile animals): synchronised a few nights after full moon (Harrison et al. 1984);
    //      sperm from any ready conspecific in the tank, weighted by proximity
    if (f.sessile && !f.male && this.ready(f, day)) {
      const moon = ((day % 29.53) + 29.53) % 29.53, night = this.sim.hour > 19 || this.sim.hour < 2;
      if (moon > 16 && moon < 19 && night) {
        let best = null, bw = 0;
        const sires = P.spermLim ? [] : null; let S = 0;
        for (const o of this.fish) {
          if (o.sp !== f.sp || !o.male || !o.sessile || o.dead || !this.ready(o, day)) continue;
          if (sires) {
            // P8 sperm limitation (Levitan 1995; Vogel et al. 1982): sperm released ∝ the male's mass, diluting with
            // distance over ~P.spermL m; the share of eggs fertilised is 1 - e^(-S / spermK); each egg's father is
            // drawn in proportion to his sperm at the female, so clutches have several sires
            const w = o.M * Math.exp(-hypot3(o.x - f.x, o.y - f.y, o.z - f.z) / P.spermL);
            if (w > 1e-6) { sires.push([o, w]); S += w; }
          }
          const w = this.rng.f() / (0.3 + hypot2(o.x - f.x, o.y - f.y));
          if (w > bw) { bw = w; best = o; }
        }
        if (best) { this.spawn(f, best, day, true, sires && S > 0 ? { sires, S, F: 1 - Math.exp(-S / P.spermK) } : null); return; }
      }
    }
    // ---- spawning (female-initiated, male fertilises the clutch)
    const m = f.mate;
    if (!f.male && m && !m.dead && f.dr[3] > 0.3 && this.ready(f, day) && this.ready(m, day)) {
      const dd = hypot3(m.x - f.x, m.y - f.y, m.z - f.z);
      if (dd < 0.03 + 0.5 * (f.L + m.L)) {
        const s = this.attractiveness(f, m);
        const threshold = 0.15 + 0.55 * f.ph.choosy;
        if (s * (0.6 + 0.8 * this.rng.f()) > threshold) this.spawn(f, m, day);
        else f.lastSpawn = day - (f.ph.batch ?? P.spawnInterval) + 0.15;   // rejected: brief refractory
      }
    }
  }

  spawn(fem, male, day, broadcast = false, fert = null) {
    const r = this.rng;
    const n1 = Math.min(P.maxClutch, Math.floor(fem.repro / fem.ph.eggE));
    if (n1 < 1) return;
    fem.repro -= n1 * fem.ph.eggE;
    const n = n1 * (fem.nInd || 1);                     // every member of a super-individual lays its clutch
    fem.lastSpawn = day; fem.eggsLaid += n; if (!fert) male.eggsLaid += n; else male.eggsLaid++;
    { const milt = Math.min(male.E, male.M * P.eDens * 0.01); male.E -= milt; const em = this.envOf(male); em.dep.DOC[em.cellAt(male.x, male.y)] += (male.nInd || 1) * milt / JC; }
    const dist = geneticDistance(fem.g, male.g) + P.devDistW * devDistance(fem.g, male.g);
    const viab = 1 / (1 + Math.pow(dist / P.hybridD50, 4));
    // spawning site: bed or vegetation
    let site = null;
    if (fem.ph.spawnSite > 0.5) {
      let bd = 0.5;
      for (const pl of this.plants) { const d = hypot2(pl.x - fem.x, pl.z - fem.z); if (d < bd && pl.blades.length) { bd = d; site = pl; } }
    }
    if (!site && !broadcast) {
      const ef = this.envOf(fem), T = ef.f.T[ef.cellAt(fem.x, fem.y)];
      male.nest = { x: fem.x, y: this.ter.sandAt(fem.x, fem.z) + 0.02, z: fem.z, until: day + P.eggDD / Math.max(1, T - P.eggT0) * 1.1 };
    }
    const viabOf = new Map([[male, viab]]);
    for (let k = 0; k < n; k++) {
      let sire = male, vb = viab;
      if (fert) {
        if (r.f() >= fert.F) { const ef = this.envOf(fem); ef.dep.DET[ef.cellAt(fem.x, fem.y)] += fem.ph.eggE / JC; this.eggsDead++; continue; }   // never fertilised
        let u = r.f() * fert.S; for (const [o, w] of fert.sires) { u -= w; if (u <= 0) { sire = o; break; } }
        if (!viabOf.has(sire)) { const d2 = geneticDistance(fem.g, sire.g) + P.devDistW * devDistance(fem.g, sire.g); viabOf.set(sire, 1 / (1 + Math.pow(d2 / P.hybridD50, 4))); }
        vb = viabOf.get(sire); if (sire !== male) sire.eggsLaid++;
      }
      const ha = meiosis(fem.g, r), hb = meiosis(sire.g, r);
      mutate(ha, r); mutate(hb, r);
      const g = { a: ha, b: hb };
      if (fem.g.dev || sire.g.dev) g.dev = childDev(fem.g, sire.g, r, this.innov(), P.devMut, this.devEvents);
      let x, y, z, onPlant = false;
      if (site) {
        const b = site.blades[r.int(site.blades.length)];
        x = site.x + (r.f() - 0.5) * 0.04; z = site.z + (r.f() - 0.5) * 0.04; y = site.yb + b.len * (0.2 + 0.6 * r.f()); onPlant = true;
      } else {
        x = clamp(fem.x + (r.f() - 0.5) * 0.06, 0.03, LX - 0.03); z = clamp(fem.z + (r.f() - 0.5) * 0.06, 0.04, LZ - 0.04);
        y = broadcast && P.pldOn ? Math.min(LY * 0.9, fem.y + 0.15 + 0.5 * r.f()) : this.ter.sandAt(x, z) + 0.003;
      }
      this.eggs.push({
        id: this.nextId++, g, mom: fem.id, dad: sire.id, sp: fem.sp, gen: Math.max(fem.gen, sire.gen) + 1,
        x, y, z, E: fem.ph.eggE, dd: 0, viable: r.f() < vb, laid: day, dead: false, onPlant,
        midP: this.midParent(fem, sire), guard: broadcast ? 0 : site ? 0 : male.id, larva: broadcast || undefined, pel: broadcast && P.pldOn ? day : undefined, E0: broadcast ? fem.ph.eggE : undefined,
        symTol: fem.cap && fem.cap.symb > 0.02 ? clamp((fem.symTol ?? 0.2) + this.rng.gauss() * 0.04, 0, 1) : undefined,
      });
    }
    this.eggsLaid += n;
    this.sim.onSpawn(fem, male, n, dist);
  }

  midParent(a, b) {
    return {
      logMmax: (a.ph.logMmax + b.ph.logMmax) / 2, Topt: (a.ph.Topt + b.ph.Topt) / 2,
      diet: (a.ph.diet + b.ph.diet) / 2, depthR: (a.ph.depthR + b.ph.depthR) / 2, hue: (a.ph.hue + b.ph.hue) / 2,
      eggE: (a.ph.eggE + b.ph.eggE) / 2, pcrit: (a.ph.pcrit + b.ph.pcrit) / 2,
      pld: ((a.ph.pld ?? P.pldMin) + (b.ph.pld ?? P.pldMin)) / 2, settle: ((a.ph.settle ?? 0.4) + (b.ph.settle ?? 0.4)) / 2,
    };
  }

  /** Super-individuals (P8; Scheffer et al. 1995): one agent stands for nInd identical members once the tank nears
   *  its computational ceiling. shed removes d members (predation takes one, independent deaths take a binomial
   *  draw); returns true when none are left. */
  shed(f, d, cause, day, corpse) {
    const k = f.nInd || 1;
    if (d >= k) { this.kill(f, cause, day, corpse); return true; }
    f.nInd = k - d;
    this.deaths[cause] = (this.deaths[cause] || 0) + d;
    this.deathsRecent[cause] = (this.deathsRecent[cause] || 0) + d;
    if (corpse) this.corpses.push({ x: f.x, y: f.y, z: f.z, E: d * (f.M * P.eDens + f.E + f.repro + f.gut), M: f.M, ph: f.ph, L: f.L, yaw: f.yaw, sp: f.sp, age: 0, infected: f.infected && !f.strain ? 1 : 0, id: this.nextId++, male: f.male });   // only the generic waterborne pathogen leaks from a carcass; contact strains die with it (bug fix: they seeded the generic field, notebook 54)
    return false;
  }
  /** Feeding for a super-individual: every member feeds in turn from the same per-capita state (each against its own
   *  gut room and strike cooldown, each removing food from the world), and the per-capita state takes the mean gain. */
  interactN(f, dt, dts, dtd, day, c, m75, rm) {
    const k = f.nInd, K = ['gut', 'ate', 'health', 'pain', 'kills', 'cleaned', 'cool'], s0 = K.map(q => f[q] || 0), acc = K.map(() => 0);
    for (let i = 0; i < k; i++) {
      for (let q = 0; q < K.length; q++) f[K[q]] = s0[q];
      this.interact(f, dt, dts, dtd, day, c, m75, rm);
      for (let q = 0; q < K.length; q++) acc[q] += (f[K[q]] || 0) - s0[q];
      if (f.dead) return;
    }
    for (let q = 0; q < K.length; q++) f[K[q]] = s0[q] + acc[q] / k;
  }
  /** A hatchling joins its clutch-mate's super-individual instead of becoming a new agent (crowded tank only).
   *  Mass, reserve and gut are averaged by member count, so nothing is created or lost. */
  siJoin(e, day, c) {
    const ok = t => t && !t.dead && t.sp === e.sp && !t.sessile && (t.nInd || 1) < P.siMax && day - t.born <= 2 && hypot3(t.x - e.x, t.y - e.y, t.z - e.z) <= 0.4;
    let t = this._siForm?.get(e.mom);
    if (!ok(t)) {
      // the tank is full and no clutch-mate can take it: a same-species juvenile nearby stands in, else the hatchling
      // is lost to the ceiling (its genome is not kept: members share the representative's)
      t = null;
      if (this.fish.length >= P.maxFish) { let bd = 0.4; for (const o of this.fish) if (ok(o)) { const d = hypot3(o.x - e.x, o.y - e.y, o.z - e.z); if (d < bd) { bd = d; t = o; } } }
      if (!t) return false;
    }
    const n = t.nInd || 1, M0 = e.E * 0.72 / P.eDens, E0 = Math.min(this.reserveCap(t) * 0.9, e.E * 0.28);
    this.respire(c, e.E * 0.28 - E0, this.envOf(e));                    // the rest of the yolk burned in development
    t.M = (n * t.M + M0) / (n + 1); t.E = (n * t.E + E0) / (n + 1);
    t.gut = n * t.gut / (n + 1); t.repro = n * t.repro / (n + 1); t.Mpeak = Math.max(t.M, (n * t.Mpeak + M0) / (n + 1));
    t.nInd = n + 1; t.L = this.lengthOf(t);
    this.births++; this.siMerged = (this.siMerged || 0) + 1;
    return true;
  }
  kill(f, cause, day, corpse) {
    if (f.strain && cause === 'disease') { const st = this.strainOf(f.strain); if (st) st.killed++; }
    if (f.dead) return;
    f.dead = true; f.cause = cause; f.deathDay = day;
    const k = f.nInd || 1;
    this.deaths[cause] = (this.deaths[cause] || 0) + k;
    this.deathsRecent[cause] = (this.deathsRecent[cause] || 0) + k;
    clearVecCache(f.id);
    if (corpse) {
      this.corpses.push({ x: f.x, y: f.y, z: f.z, E: k * (f.M * P.eDens + f.E + f.repro + f.gut), M: f.M, ph: f.ph, L: f.L, yaw: f.yaw, sp: f.sp, age: 0, infected: f.infected && !f.strain ? 1 : 0, id: f.id, male: f.male });
    }
    this.sim.onDeath(f);
  }

  /** Aerobic respiration of J joules of Redfield organic matter in cell c (deposited with the next chemistry step). */
  respire(c, J, env = this.env) {
    if (!(J > 0)) return;
    const dep = env.dep, Cb = J / JC;
    dep.O2[c] -= J / P.oxyCal / 32; dep.DIC[c] += Cb; dep.NH4[c] += Cb * NCR; dep.TA[c] += Cb * NCR; dep.PO4[c] += Cb * PCR;
  }
  /** Pellet matter of energy dE turned into Redfield organic matter: its N and P above Redfield leave as NH4 and PO4. */
  pelletExcess(c, dE, env = this.env) {
    const C = dE / JC, dep = env.dep;
    dep.NH4[c] += dE * pelletN() - C * NCR; dep.PO4[c] += dE * pelletP() - C * PCR;
  }

  // ------------------------------------------------------------------ biological-clock updates
  bioStep(dtBio, day) {
    const dtd = dtBio / 86400;
    if (this._genomesExt !== NL) {      // genomes saved before loci were appended (2026-12-07: focus, care, batch, pld, settle)
      Object.defineProperty(this, '_genomesExt', { value: NL, writable: true, enumerable: false, configurable: true }); let n = 0;
      for (const f of this.fish) if (extendGenome(f.g, this.rng)) { n++; if (f.ph) for (const k of APPENDED) f.ph[k] = 0.5 * (f.g.a[LI[k]] + f.g.b[LI[k]]); }
      for (const e of this.eggs) if (extendGenome(e.g, this.rng)) n++;
      if (n) this.sim.log?.('info', `Genomes extended with new loci for ${n} animals and eggs.`);
    }
    this.updateEggs(dtd, day);
    this.transmit(dtd, day);
    this.updateSoilPath(dtd);
    this.updatePlants(dtd, day);
    this.updatePellets(dtd);
    this.updateCorpses(dtd);
  }

  /** Water speed (m/s) a nearby animal's fin beat drives over a point (dipole decay beyond half a body length). */
  fanAt(x, y, z) {
    const g = this._g; if (!g) return 0;
    let u = 0; const cx = clamp(Math.floor(x / HC), 0, HX - 1), cy = clamp(Math.floor(y / HC), 0, HY - 1);
    for (let yy = Math.max(0, cy - 1); yy <= Math.min(HY - 1, cy + 1); yy++) for (let xx = Math.max(0, cx - 1); xx <= Math.min(HX - 1, cx + 1); xx++) {
      const c = xx + yy * HX;
      for (let k = g.start[c]; k < g.start[c + 1]; k++) {
        const f = g.ord[k]; if (!f || f.dead || f.sessile) continue;
        const d = Math.hypot(f.x - x, f.y - y, f.z - z), a = 0.5 * f.L; if (d > 0.1) continue;
        u += 0.2 * f.L * (f.beat || 0) * Math.pow(a / Math.max(d, a), 3);
      }
    }
    return u;
  }
  updateEggs(dtd, day) {
    const r = this.rng;
    let w = 0;
    // P7 egg boundary layer: a dense clutch in still water draws down O2 around itself; current or a fanning parent's
    // fin beat renews it (Jones & Reynolds 1999). Deficit = 0.7 (1 - e^(-n/30)) U50 / (U50 + u), n = eggs in the cell.
    let nc = null;
    if (P.eggBL) { const L = (N + 1) * (this.sim.envs ? this.sim.envs.length : 1); nc = this._eggN && this._eggN.length === L ? this._eggN : (this._eggN = new Int32Array(L)); nc.fill(0); for (const e of this.eggs) if (!e.dead && e.pel == null) { const ee = this.envOf(e); nc[ee.cellAt(e.x, e.y) + (ee.sec || 0) * (N + 1)]++; } }
    for (const e of this.eggs) {
      if (e.dead) { this.eggsDead++; continue; }
      const env = this.envOf(e), F = env.f, nco = (env.sec || 0) * (N + 1);   // M9: the egg's water section
      const c = env.cellAt(e.x, e.y);
      const T = F.T[c];
      let O2 = F.O2[c];
      if (nc && e.pel == null && nc[c + nco] > 1) {
        const k = 0.7 * (1 - Math.exp(-nc[c + nco] / 30)), u0 = Math.hypot(env.u[c], env.v[c]);
        if (O2 * (1 - k * P.eggU50 / (P.eggU50 + u0)) < 90) { const u = u0 + this.fanAt(e.x, e.y, e.z); O2 *= 1 - k * P.eggU50 / (P.eggU50 + u); }
      }
      e.dd += Math.max(0, T - P.eggT0) * dtd;
      let haz = 0.04 + (O2 < 70 ? 0.8 * (1 - O2 / 70) : 0) + (T > 31 ? (T - 31) * 0.4 : 0) + F.PATH[c] * 0.02;
      if (!e.viable && e.dd > P.eggDD * 0.3) haz = 50;
      if (r.f() < 1 - Math.exp(-haz * dtd)) {
        env.dep.DET[c] += e.E / JC; this.eggsDead++; continue;
      }
      // P8 pelagic larval phase of broadcast spawners: the larva rises into the water, drifts with the current and eddy
      // diffusion, burns yolk and dies at P.larvaMort; it is competent to settle after P.pldMin days (coral planulae
      // ~4-5 d; Connolly & Baird 2010) and then settles at P.settleRate d^-1 near where it drifted
      // Broadcast eggs are buoyant (coral egg-sperm bundles rise to the surface; Harrison et al. 1984): they develop
      // adrift from fertilisation, and the hatched larva keeps drifting until it is competent and finds a spot.
      if (e.larva && P.pldOn && (e.pel != null || e.dd >= P.eggDD)) {
        if (e.pel == null) { e.pel = day; e.E0 = e.E; e.y = Math.min(LY * 0.9, e.y + 0.2 + 0.4 * r.f()); }
        const dts = dtd * 86400, kh = Math.sqrt(2 * 1e-4 * dts);
        const nx = clamp(e.x + env.u[c] * dts + r.gauss() * kh, 0.03, LX - 0.03), ny = clamp(e.y + env.v[c] * dts + r.gauss() * kh, 0.02, LY * 0.95);
        if (!env.solid[env.cellAt(nx, ny)]) { e.x = nx; e.y = ny; }
        if (e.dd < P.eggDD) { this.eggs[w++] = e; continue; }          // still an embryo: drifts, hazard as above
        if (e.hatch == null) e.hatch = day;
        const burn = Math.min(e.E, e.E0 * P.larvaBurn * dtd); e.E -= burn; this.respire(c, burn, env);
        if (e.E < 0.5 * e.E0 || r.f() < 1 - Math.exp(-P.larvaMort * dtd)) { env.dep.DET[c] += e.E / JC; this.eggsDead++; continue; }
        // heritable competence age (pld) and settlement selectivity (settle): a choosy larva samples more spots but
        // accepts one more slowly, so it spends longer at risk in the plankton (P8 lh)
        const pld = e.midP?.pld ?? P.pldMin, sel = e.midP?.settle ?? 0.4;
        if (day - e.hatch < pld || r.f() >= 1 - Math.exp(-P.settleRate * (1 - 0.7 * sel) / 0.72 * dtd)) { this.eggs[w++] = e; continue; }
      }
      if (e.dd >= P.eggDD) {
        const crowd = P.superOn && this.fish.length >= P.siStart * P.maxFish;
        if (crowd && this.siJoin(e, day, c)) continue;
        if (this.fish.length < P.maxFish) {
          const M0 = e.E * 0.72 / P.eDens;
          const f = this.makeFish(e.g, e.sp, e.x, e.y + 0.01, e.z, M0, e.gen, e.mom, e.dad, day);
          f.E = Math.min(this.reserveCap(f) * 0.9, e.E * 0.28);                 // yolk left as the larva's reserve
          this.respire(c, e.E * 0.28 - f.E, env);                                     // the rest burned in development
          if (e.symTol !== undefined) f.symTol = e.symTol;
          if (e.hatch != null) {           // realised pelagic larval duration, for the P8 PLD check (display only)
            if (!this._pldLog) Object.defineProperty(this, '_pldLog', { value: [], writable: true, enumerable: false, configurable: true });
            this._pldLog.push(day - e.hatch); if (this._pldLog.length > 2000) this._pldLog.splice(0, 1000);
          }
          if (f.sessile) this.settleLarva(f, e);
          else if (P.birthScatter) {         // control of emergence test E7: hatchlings scattered, no kin neighbourhoods
            for (let t = 0; t < 8; t++) {
              const x = 0.1 + r.f() * (LX - 0.2), z = 0.1 + r.f() * (LZ - 0.2), y = this.ter.sandAt(x, z) + 0.04 + r.f() * 0.5;
              const ez = this.envOf({ z }); if (y < LY * 0.95 && !ez.solid[ez.cellAt(x, y)]) { f.x = x; f.y = y; f.z = z; break; }
            }
          }
          this.fish.push(f);
          if (crowd && !f.sessile) {
            if (!this._siForm || this._siForm.size > 4000) Object.defineProperty(this, '_siForm', { value: new Map(), writable: true, enumerable: false, configurable: true });
            this._siForm.set(e.mom, f);
          }
          this.births++;
          this.sim.onBirth(f, e);
        } else { env.dep.DET[c] += e.E / JC; this.eggsDead++; this.capLost = (this.capLost || 0) + 1; }   // computational ceiling hit
        continue;
      }
      this.eggs[w++] = e;
    }
    this.eggs.length = w;
  }

  /** Specialist soil pathogens of each plant form on a 48 x 15 grid of the sand (6 cm cells). Every shoot feeds the
   *  load of its own form under it; the load spreads through the sediment (D ~ 0.3 cells^2 d^-1) and dies back with
   *  time constant P.soilPathTau. Seagrass wasting disease (Labyrinthula) and root pathogens of land plants work this
   *  way: they build up where their host is dense (Short et al. 1987; Mangan et al. 2010). */
  soilField() { const n = PLANT_FORMS.length * 48 * 15; if (!this.soilP || this.soilP.length !== n) this.soilP = new Float32Array(n); return this.soilP; }
  soilLoad(type, x, z) { const F = this.soilField(), i = clamp(Math.floor(x / LX * 48), 0, 47), k = clamp(Math.floor(z / LZ * 15), 0, 14); return F[type * 720 + k * 48 + i]; }
  updateSoilPath(dtd) {
    if (!(P.soilPath > 0)) return;
    const F = this.soilField(), T = this._soilT || (this._soilT = new Float32Array(720)), D = Math.min(0.24, 0.3 * dtd), dec = Math.exp(-dtd / P.soilPathTau);
    for (const pl of this.plants) { const i = clamp(Math.floor(pl.x / LX * 48), 0, 47), k = clamp(Math.floor(pl.z / LZ * 15), 0, 14); F[pl.type * 720 + k * 48 + i] += P.soilPath * dtd; }
    for (let t = 0; t < PLANT_FORMS.length; t++) {
      const o = t * 720;
      for (let k = 0; k < 15; k++) for (let i = 0; i < 48; i++) {
        const c = o + k * 48 + i, v = F[c];
        const l = i > 0 ? F[c - 1] : v, rr = i < 47 ? F[c + 1] : v, u = k > 0 ? F[c - 48] : v, d = k < 14 ? F[c + 48] : v;
        T[k * 48 + i] = (v + D * (l + rr + u + d - 4 * v)) * dec;
      }
      F.set(T, o);
    }
  }

  updatePlants(dtd, day) {
    const r = this.rng;
    for (const e of this.sim.envs || [this.env]) e.canopy.fill(0);
    const NC = 16 / 106;
    const born = [];
    let w = 0;
    for (const pl of this.plants) {
      const env = this.envOf(pl), F = env.f, VC = env.VC;    // M9: the plant's water section
      const gp = pl.ph && pl.g ? pl.ph : this.plantForm(pl);
      // rockSupport (notebook 77): a blade cannot grow through stone. The clearance above the root (to the first rock,
      // 2 cm short) caps every blade; computed once per plant (the rock never moves), not saved
      if (P.rockSupport && P.solidBodies) {
        if (pl._clr === undefined) {
          const R = rock3d(this.ter); let c = 0.02;
          while (c < 0.8 && R.depth(pl.x, pl.yb + c, pl.z, 0.01) < 0) c += 0.01;
          Object.defineProperty(pl, '_clr', { value: Math.max(0, c - 0.02), enumerable: false, writable: true });
        }
        // a root now inside stone (the rock grew a pedestal over it) is buried; trimmed or buried tissue becomes detritus
        const buried = pl._clr < 0.01 || rock3d(this.ter).depth(pl.x, pl.yb + 0.01, pl.z, 0) >= 0;   // no room to grow
        let cut = 0; for (const b of pl.blades) { if (b.max > pl._clr) b.max = pl._clr; const nl = buried ? 0 : Math.min(b.len, pl._clr); cut += b.len - nl; b.len = nl; }
        if (buried) pl.blades.length = 0;
        if (cut > 0) { env.dep.DET[env.cellAt(pl.x, pl.yb + 0.02)] += cut * pl.dens; (this.pstat || (this.pstat = { gross: 0, resp: 0, loss: 0, shed: 0, graze: 0, wasted: 0, died: 0 })).died += cut * pl.dens; }
      }
      // average light along the canopy, sampled at mid-height of each blade
      let I = 0, nb = 0, maxLen = 0;
      for (const b of pl.blades) { I += env.light[env.cellAt(pl.x, pl.yb + b.len * 0.5)]; nb++; if (b.len > maxLen) maxLen = b.len; }
      I = nb ? I / nb : 0;
      const cm = env.cellAt(pl.x, pl.yb + maxLen * 0.5);
      const T = F.T[cm], DIN = F.NH4[cm] + F.NO3[cm], PO4 = F.PO4[cm];
      // seagrasses take most of their N and P from sediment porewater through the roots
      const col = clamp(Math.floor(pl.x / DX), 0, NX - 1), sg = gp.rooted;   // rooted forms reach porewater
      const pwN = sg ? env.SOC[col] * 0.12 : 0, pwP = sg ? env.SEDP[col] * 0.05 : 0;   // porewater DIN, SRP (µM)
      const ksN = P.macKsN * gp.ksMult, ksP = P.macKsP * gp.ksMult;
      const fN = Math.max(DIN / (ksN + DIN), pwN / (ksN * 3 + pwN));
      const fP = Math.max(PO4 / (ksP + PO4), pwP / (ksP * 3 + pwP));
      {
        // epiphyte carbon (mmol C) is the cover times the host's surface (0.15 C per unit host C); the change since
        // the last update (cover and host growth both count) is drawn from or sloughed into the water
        const e0C = pl.epiC ?? pl.epi * pl.C * 0.15;
        pl.epi += ((clamp((DIN / 12 + PO4 / 0.6) * 0.35 * P.macEpi, 0, 1) * (I > 30 ? 1 : 0.3)) - pl.epi) * Math.min(1, 0.25 * dtd);
        pl.epiC = pl.epi * pl.C * 0.15;
        const dE = pl.epiC - e0C;
        if (dE > 0) { env.dep.DIC[cm] -= dE; env.dep.O2[cm] += dE; env.dep.NO3[cm] -= dE * NC; env.dep.PO4[cm] -= dE / 106; }
        else env.dep.DET[cm] -= dE;
      }
      const shade = 1 - 0.55 * pl.epi;
      const mu = P.macMu * gp.muMult * Math.pow(1.06, T - 20) * Math.tanh(I * shade / (P.macIk * gp.ikMult)) * Math.min(fN, fP);
      // self-shading / space limitation: theta-logistic (θ = 2) against the shoot's potential biomass
      const capC = (pl.blades.reduce((s, bl) => s + bl.max, 0) + (pl.maxBlades - pl.blades.length) * pl.maxLen * 0.7) * pl.dens;
      let gross = mu * pl.C * dtd * Math.max(0, 1 - (pl.C / (capC * 1.05)) ** 2);
      // leaf uptake from the water around the canopy (≈3 cells), remainder from roots
      const wN = DIN * VC * 1.5, wP = PO4 * VC * 1.5;
      const rN = sg ? env.SOC[col] * DX * env.LZs * 0.05 * 16 / 106 : 0, rP = sg ? env.SEDP[col] * DX * env.LZs * 0.05 : 0;
      gross = Math.max(0, Math.min(gross, (wN + rN) / NC, (wP + rP) * 106, F.DIC[cm] * VC * 0.6));
      let rootN = 0, rootP = 0;
      if (gross > 0) {
        rootN = Math.max(0, gross * NC - wN); rootP = Math.max(0, gross / 106 - wP);
        env.SOC[col] = Math.max(0, env.SOC[col] - rootN * 106 / 16 / (DX * env.LZs));   // mineralised organic N
        { const SL = env.labile(); if (SL[col] > env.SOC[col]) SL[col] = env.SOC[col]; }
        env.dep.DIC[cm] += rootN * 106 / 16;
        env.SEDP[col] = Math.max(0, env.SEDP[col] - rootP / (DX * env.LZs));
      }
      const resp = P.macResp * Math.pow(1.07, T - 20) * pl.C * dtd * (F.O2[cm] / (F.O2[cm] + 10));
      const loss = P.macLoss * gp.lossMult * pl.C * dtd * (P.soilPath > 0 ? 1 + 0.5 * this.soilLoad(pl.type, pl.x, pl.z) / P.soilPathK : 1);   // dieback in a diseased patch
      const dep = env.dep;
      if (gross > 0) {
        const fNH = F.NH4[cm] * 3 / (F.NH4[cm] * 3 + F.NO3[cm] + 1e-9);
        dep.DIC[cm] -= gross; dep.O2[cm] += gross * (1 + 2 * NC * (1 - fNH));
        const wn = gross * NC - rootN, wp = gross / 106 - rootP;
        dep.NH4[cm] -= wn * fNH; dep.NO3[cm] -= wn * (1 - fNH); dep.PO4[cm] -= wp;
        dep.TA[cm] += wn * (1 - 2 * fNH);
        env.flux.gpp += gross;
        // calcifying thallus (Halimeda: CaCO3 deposition roughly matches organic production; Borowitzka & Larkum 1976)
        if (pl.g.calc > 0.05) {
          const room = Math.max(0, F.TA[cm] - 1500) * VC / 2;
          const caco3 = Math.min(gross * 0.9 * pl.g.calc, room * 0.5);
          if (caco3 > 0) { dep.TA[cm] -= 2 * caco3; dep.DIC[cm] -= caco3; this.calcified = (this.calcified || 0) + caco3; }
        }
      }
      dep.DIC[cm] += resp; dep.O2[cm] -= resp; dep.NH4[cm] += resp * NC; dep.PO4[cm] += resp / 106;
      env.flux.resp += resp;
      let netC = gross - resp - loss;
      const ps = this.pstat || (this.pstat = { gross: 0, resp: 0, loss: 0, shed: 0, graze: 0, wasted: 0, died: 0 });
      ps.gross += gross; ps.resp += resp; ps.loss += loss;
      // allocate net production to blades
      if (netC > 0) {
        const grow = pl.blades.filter(b => b.len < b.max);
        if (grow.length) {
          const per = netC / grow.length / pl.dens;
          let over = 0;
          for (const b of grow) { const nl = Math.min(b.max, b.len + per); over += b.len + per - nl; b.len = nl; }
          if (over > 0) dep.DOC[cm] += over * pl.dens;   // production a full-length blade cannot hold is exuded
        } else if (pl.blades.length < pl.maxBlades && netC > 0) { const nb = this.newBlade(pl, 0.02); pl.blades.push(nb); ps.wasted += netC - nb.len * pl.dens; dep.DOC[cm] += netC - nb.len * pl.dens; }
        else { ps.wasted += netC; dep.DOC[cm] += netC; }   // a full-grown shoot exudes the surplus (dissolved organics)
      } else {
        let need = -netC / pl.dens;
        for (const b of pl.blades) { const dl = Math.min(b.len * 0.5, need); b.len -= dl; need -= dl; if (need <= 0) break; }
        // a deficit larger than half of every blade comes out of the remaining tissue (the shoot dies back)
        if (need > 0) for (const b of pl.blades) { const dl = Math.min(b.len, need); b.len -= dl; need -= dl; if (need <= 0) break; }
        if (need > 0) dep.DOC[cm] -= need * pl.dens;   // nothing left to burn: the respiration did not happen
      }
      // leaf turnover: oldest blades senesce and are shed as detritus
      for (const b of pl.blades) { b.age += dtd; b.tip = Math.min(1, b.tip + dtd * 0.05); }
      if (loss > 0) env.dep.DET[env.cellAt(pl.x, pl.yb + maxLen * 0.8)] += loss;
      if (pl.blades.length > 2 && r.f() < dtd * 0.05) {
        let oi = 0; for (let k = 1; k < pl.blades.length; k++) if (pl.blades[k].age > pl.blades[oi].age) oi = k;
        const ob = pl.blades[oi];
        env.dep.DET[env.cellAt(pl.x, pl.yb + ob.len * 0.5)] += ob.len * pl.dens;
        ps.shed += ob.len * pl.dens;
        pl.blades.splice(oi, 1);
      }
      pl.C = pl.blades.reduce((s, b) => s + b.len, 0) * pl.dens;
      pl.top = pl.blades.reduce((m, b) => Math.max(m, b.len), 0);
      pl.health = clamp(mu / (P.macMu + 1e-9) * 2 + 0.2, 0, 1) * 0.3 + pl.health * 0.7;
      // canopy leaf-area index contribution
      for (const b of pl.blades) {
        const area = b.len * b.w / (DX * LZ);
        const n = Math.max(1, Math.ceil(b.len / DX));
        for (let k = 0; k < n; k++) {
          const cc = env.cellAt(pl.x + Math.sin(b.ang) * b.len * (k + 0.5) / n, pl.yb + b.len * (k + 0.5) / n);
          env.canopy[cc] += area / n;
        }
      }
      if (pl.C < 0.25 || !pl.blades.length) { env.dep.DET[cm] += pl.C + (pl.epiC || 0); ps.died += pl.C; continue; }
      // clonal recruitment
      if (this.plants.length + born.length < P.plantMax && r.f() < P.macSpread * pl.health * dtd * (pl.C / (pl.maxBlades * pl.maxLen * pl.dens))) {
        let g;
        if (r.f() < P.plantSex) {                    // seed / spore: outcross with a nearby shoot of the same form
          const mates = this.plants.filter(o => o !== pl && o.type === pl.type && o.g && hypot2(o.x - pl.x, o.z - pl.z) < 0.6 && plantDist(o.g, pl.g) < P.plantIso);   // gametes fuse only between compatible genomes
          g = mates.length ? crossPlantG(pl.g, mates[r.int(mates.length)].g, r) : clonePlantG(pl.g, r);
        } else g = clonePlantG(pl.g, r);               // rhizome / runner / fragment
        const disp = r.f() < P.plantSex ? 0.8 : 0.3;
        born.push([pl.type, pl.x + (r.f() - 0.5) * disp, pl.z + (r.f() - 0.5) * disp * 0.8, g, pl]);
      }
      this.plants[w++] = pl;
    }
    this.plants.length = w;
    for (const [type, x, z, g, par] of born) {
      if (x < 0.05 || x > LX - 0.05 || z < 0.05 || z > LZ - 0.05) continue;
      // Janzen-Connell by mechanism: a recruit dies with the load of its own form's specialist soil pathogen where it
      // lands (Petermann et al. 2008; Mangan et al. 2010). Rare forms and forms that move away escape their enemies.
      if (P.soilPath > 0 && r.f() > Math.exp(-this.soilLoad(type, x, z) / P.soilPathK)) continue;
      const np = this.addPlant(type, x, z, 0.15, g);
      if (!np) continue;
      // rockSupport: a propagule that lands where stone stands cannot root (no carbon has moved yet)
      if (P.rockSupport && P.solidBodies && rock3d(this.ter).depth(np.x, np.yb + 0.01, np.z, 0) >= 0) { const k = this.plants.lastIndexOf(np); if (k >= 0) this.plants.splice(k, 1); continue; }
      // the recruit is built from the parent's tissue (runner, fragment or seed reserves)
      const got = this.grazePlant(par, np.C, true);
      if (got < np.C) this.shrinkPlant(np, np.C - got);
    }
  }

  dropFood(grams) {
    const r = this.rng, env = this.env;
    const n = Math.max(1, Math.min(260, Math.round(grams / 0.012)));
    const per = grams / n;
    const x0 = 0.7 + r.f() * 1.4;
    for (let k = 0; k < n; k++) {
      this.pellets.push({ x: clamp(x0 + r.gauss() * 0.18, 0.05, LX - 0.05), y: LY - 0.01 - r.f() * 0.01, z: clamp(0.2 + r.f() * 0.5, 0.05, LZ - 0.05), vy: -0.002 - r.f() * 0.01, E: per * 18000, g0: per, landed: false, age: 0, wob: r.f() * 6 });
    }
    env.flux.feed += grams * 18000 / JC;
  }

  movePellets(dt) {
    for (const p of this.pellets) {
      if (p.landed) continue;
      const env = this.envOf(p), ter = env.ter;
      const uw = env.sample(env.u, p.x, p.y), vw = env.sample(env.v, p.x, p.y);
      p.vy += (-0.016 - p.vy) * Math.min(1, dt * 3);
      p.x = clamp(p.x + uw * dt * 0.9, 0.02, LX - 0.02);
      p.y += (p.vy + vw * 0.9) * dt;
      p.wob += dt * 3;
      const s = ter.sandAt(p.x, p.z);
      if (p.y <= s + 0.003) { p.y = s + 0.003; p.landed = true; }
      if (env.sampleIdx(ter.sdf, p.x / DX - 0.5, p.y / DX - 0.5) < 0) { p.landed = true; }
      if (p.y > LY - 0.005) p.y = LY - 0.005;
    }
  }

  updatePellets(dtd) {
    let w = 0;
    for (const p of this.pellets) {
      const env = this.envOf(p);
      p.age += dtd;
      const c = env.cellAt(p.x, p.y);
      // leaching and microbial decay (faster once on the bed)
      const fr = 1 - Math.exp(-(p.landed ? 1.6 : 0.6) * dtd);
      const dE = p.E * fr;
      if (dE > 0) {
        const C = dE / JC;
        env.dep.DOC[c] += 0.4 * C; env.dep.DET[c] += 0.6 * C;
        this.pelletExcess(c, dE, env);                     // protein N and P above Redfield leach as NH4 and PO4
        p.E -= dE;
      }
      if (p.E > 0.5) this.pellets[w++] = p;
      else if (p.E > 0) { env.dep.DET[c] += p.E / JC; this.pelletExcess(c, p.E, env); }
    }
    this.pellets.length = w;
  }

  updateCorpses(dtd) {
    let w = 0;
    for (const co of this.corpses) {
      const env = this.envOf(co), ter = env.ter;
      co.age += dtd;
      const s = ter.sandAt(co.x, co.z);
      const c = env.cellAt(co.x, co.y);
      const fr = 1 - Math.exp(-0.7 * dtd);
      const dE = co.E * fr;
      env.dep.DET[c] += dE / JC * 0.7; env.dep.DOC[c] += dE / JC * 0.3;
      emitOdour(env, c, S_DECAY, dE / JC * 0.3 * OD_LEAK * 10);                // decay amines (P3 shadow)
      if (co.infected) env.dep.PATH[c] += P.pathShed * co.M * 3 * dtd;
      co.E -= dE;
      if (co.E > co.M * P.eDens * 0.08 && co.age < 4) this.corpses[w++] = co;
      else env.dep.DET[c] += Math.max(0, co.E) / JC;
    }
    this.corpses.length = w;
  }

  moveCorpses(dt) {
    for (const co of this.corpses) {
      const env = this.envOf(co), ter = env.ter;
      const s = ter.sandAt(co.x, co.z) + co.L * 0.1;
      if (co.y > s) { co.y = Math.max(s, co.y - 0.012 * dt); co.x = clamp(co.x + env.sample(env.u, co.x, co.y) * dt * 0.5, 0.03, LX - 0.03); }
      if (env.sampleIdx(ter.sdf, co.x / DX - 0.5, co.y / DX - 0.5) < 0.005) co.y += 0.01 * dt * 4;
    }
  }

  /** Evolving contact pathogens. Nothing here picks a target: each strain is a lineage with a small genome (a surface
   *  key 0-63, a virulence and the host species it is adapted to) and everything else follows from contact and
   *  selection.
   *  - Origin: spillover from the environmental reservoir (live rock, water changes) at P.pathEmerge per animal per
   *    day, into a random animal, with a random key and virulence. Most die out; a strain spreads only where its
   *    reproduction number exceeds one, which needs crowded hosts that do not recognise it (Anderson & May 1979).
   *  - Recognition: an MHC allele recognises keys near it (within ~P.pathKeyW). A host that recognises a strain
   *    resists infection, suffers less and clears it sooner, so heterozygotes (more alleles) and rare alleles are
   *    favoured without a bonus (Doherty & Zinkernagel 1975; Hamilton 1980), and the pathogen evolves away from the
   *    commonest alleles: a Red Queen arms race.
   *  - Trade-off: a faster-replicating strain is shed more (transmission ~ v/(v + v50)) but harms the host more,
   *    shortening the infection; intermediate virulence evolves (Anderson & May 1982; Alizon et al. 2009).
   *  - Mutation: each transmission may change the key by one step or the virulence by ~15 % (P.pathMut).
   *  - Host jumps: contact with another species transmits at P.pathJump x e^(-genetic distance / hybridD50), so
   *    strains shift mostly to close relatives (Longdon et al. 2014). A jump founds a new lineage on the new host.
   *  - Immunity: a recovered host resists keys within P.pathCross of the one it survived for P.pathImm days. */
  /** Divergence time (My) between the founder lineages of two species (0 within one founder's in-tank lineage). */
  /** Founder body-plan key (e.g. 'anemone') of a species, through its parent chain (cached). */
  founderKey(id) {
    const S = this.sim.species, kb = this._fkByGenus || (this._fkByGenus = FOUNDER_KEY_BY_GENUS());
    const C = this._fkCache || (this._fkCache = new Map());
    if (C.has(id)) return C.get(id);
    let sp = S.byId.get(id), n = 0; while (sp && !sp.founder && sp.parent != null && n++ < 500) sp = S.byId.get(sp.parent);
    const k = sp && sp.founder ? kb[sp.genus + ' ' + String(sp.epithet).replace(/ \(restocked\)$/, '')] : undefined; C.set(id, k); return k;
  }
  divergeMy(a, b) {
    if (!(P.pathPhyloT > 0)) return 0;
    return founderDivergence(this.founderKey(a), this.founderKey(b));
  }
  /** Clonal reproduction (P8 colonies): a well-fed sessile colony of a clonal body plan sheds a fragment (or an
   *  anemone divides) at P.fragRate x clonal d^-1 once above P.fragMin g. The fragment takes fragFrac of the mass and
   *  reserve, carries the parent's genome (a ramet of the same genet) and lands within 5-15 cm; it survives with
   *  probability m / (m + fragM50) (size-dependent fragment survival; Highsmith 1982, Lirman 2000) and only on free
   *  space. Mass is conserved: a dead fragment goes to detritus. */
  fragment(f, day) {
    const r = this.rng, env = this.envOf(f), fr = P.fragFrac, mF = f.M * fr, eF = f.E * fr;
    f.M -= mF; f.E -= eF; f.Mpeak = Math.max(f.M, f.Mpeak * (1 - fr)); f.L = this.lengthOf(f);
    const a = r.f() * 2 * Math.PI, d = 0.05 + 0.1 * r.f();
    const x = clamp(f.x + Math.cos(a) * d, 0.05, LX - 0.05), y = clamp(f.y + Math.sin(a) * d * 0.5, 0.02, LY * 0.9);
    const c = env.cellAt(x, y);
    const lost = () => { env.dep.DET[env.cellAt(f.x, f.y)] += (mF * P.eDens + eF) / JC; this.fragLost = (this.fragLost || 0) + 1; };
    if (env.solid[c] || this.fish.length >= P.maxFish || r.f() >= mF / (mF + P.fragM50) || (P.spaceOn && this.occupied(x, y) > 0.5)) { lost(); return; }
    const g = { a: f.g.a.slice(), b: f.g.b.slice() }; if (f.g.dev) g.dev = structuredClone(f.g.dev);
    const k = this.makeFish(g, f.sp, x, y, f.z, mF, f.gen, f.id, f.id, day);
    k.E = eF; k.Mpeak = mF; k.genet = f.genet ?? f.id; if (f.symTol != null) k.symTol = f.symTol;
    this.settle(k);
    this.fish.push(k); this.clones = (this.clones || 0) + 1;
    this.sim.onBirth(k, { mom: f.id, dad: -1, midP: this.midParent(f, f) });
  }
  strainOf(id) { const M = this._stMap; if (M && M.size === (this.strains || []).length) { const s = M.get(id); if (s) return s; } const S = this.strains; if (!S) return null; for (let i = 0; i < S.length; i++) if (S[i].id === id) return S[i]; return null; }
  recog(ph, key) {           // 0..1: how well this host's MHC recognises a pathogen key
    let best = 0; const w = P.pathKeyW;
    for (const a of [ph.mhcA, ph.mhcB, ph.mhcC, ph.mhcD]) { let d = Math.abs(a - key); d = Math.min(d, 64 - d); const v = Math.exp(-d / w); if (v > best) best = v; }
    return best;
  }
  newStrain(par, sp, key, vir, day, how) {
    const st = { id: (this.nextStrain = (this.nextStrain || 0) + 1), parent: par ? par.id : 0, root: par ? par.root : 0, sp, key: ((Math.round(key) % 64) + 64) % 64, vir: clamp(vir, 0.01, 2), born: day, how, n: 0, peak: 0, inf: 0, rec: 0, killed: 0, logged: false };
    if (!st.root) st.root = st.id;
    this.strains.push(st); return st;
  }
  infect(o, st) { o.infected = 1; o.strain = st.id; st.inf++; st.n++; }
  transmit(dtd, day) {
    // daily plant-diversity log for the observatory: shoots per form and number of varieties
    if (!(day < this.nextPlantLog)) {
      this.nextPlantLog = Math.floor(day) + 1;
      const pl = this.plantLog || (this.plantLog = []);
      const vars = plantVarieties(this.plants);
      const R = updatePlantSpecies(this.plantSp || (this.plantSp = { list: [], next: 1 }), this.plants, vars, day, t => this.sim.log('speciation', t));
      pl.push([Math.floor(day), ...PLANT_FORMS.map((_, t) => this.plants.filter(p => p.type === t).length), vars.length, R.list.filter(s => s.extinct == null).length]);
      if (pl.length > 1500) pl.shift();
    }
    if (!P.hostPath) return;
    const S = this.strains || (this.strains = []), r = this.rng, fish = this.fish;
    if (!this.strainHist) this.strainHist = [];
    for (const st of S) if (st.key == null) { st.key = st.mhc >= 0 ? st.mhc : r.int(64); st.root = st.root || st.id; st.how = st.how || 'reservoir'; }   // strains from the earlier model
    this._stMap = new Map(S.map(s => [s.id, s]));
    // spillover from the reservoir into a random animal
    const live = []; for (const f of fish) if (!f.dead && !f.infected) live.push(f);
    const nEm = r.poisson ? r.poisson(P.pathEmerge * live.length * dtd) : (r.f() < P.pathEmerge * live.length * dtd ? 1 : 0);
    for (let k = 0; k < nEm && live.length; k++) {
      const h = live[r.int(live.length)]; if (h.infected) continue;
      const st = this.newStrain(null, h.sp, r.int(64), P.pathVir * (0.2 + 1.2 * r.f()), day, 'reservoir');
      this._stMap.set(st.id, st); this.infect(h, st);
    }
    if (!S.length) return;
    // contact transmission on the neighbour hash of this step
    const g = this._g;
    if (g) {
      const newly = [];
      for (const f of fish) {
        if (!f.infected || !f.strain || f.dead) continue;
        const st = this._stMap.get(f.strain); if (!st) { f.strain = 0; continue; }
        const beta = P.pathContact * 2 * st.vir / (st.vir + P.pathVir);
        const ci = clamp(Math.floor(f.x / HC), 0, HX - 1), cj = clamp(Math.floor(f.y / HC), 0, HY - 1);
        for (let j = Math.max(0, cj - 1); j <= Math.min(HY - 1, cj + 1); j++) for (let i = Math.max(0, ci - 1); i <= Math.min(HX - 1, ci + 1); i++) {
          const c0 = i + j * HX;
          for (let k = g.start[c0], k1 = g.start[c0 + 1]; k < k1; k++) {
            const o = g.ord[k];
            if (o === f || !o || o.dead || o.infected) continue;
            const dx = o.x - f.x, dy = o.y - f.y, dz = o.z - f.z, rc = 0.5 * (f.L + o.L) + 0.03;
            if (dx * dx + dy * dy + dz * dz > rc * rc) continue;
            if (day < (o.immune || 0) && o.immKey != null) { let d = Math.abs(o.immKey - st.key); d = Math.min(d, 64 - d); if (d <= P.pathCross) continue; }
            let host = 1;
            if (g.sp[k] !== st.sp) host = P.pathJump * Math.exp(-geneticDistance(f.g, o.g) / P.hybridD50 - this.divergeMy(st.sp, g.sp[k]) / P.pathPhyloT);
            if (host < 1e-6) continue;
            const p = beta * host * (1 - 0.9 * this.recog(o.ph, st.key));
            if (r.f() < 1 - Math.exp(-p * dtd)) newly.push([o, st]);
          }
        }
      }
      for (const [o, st] of newly) {
        if (o.infected) continue;
        let s2 = st;
        if (o.sp !== st.sp) { s2 = this.newStrain(st, o.sp, st.key, st.vir, day, 'jump'); this._stMap.set(s2.id, s2); }
        else if (S.length < 400 && r.f() < P.pathMut) {
          const kStep = r.f() < 0.6 ? (r.f() < 0.5 ? -1 : 1) : 0;
          s2 = this.newStrain(st, st.sp, st.key + kStep, st.vir * Math.exp(0.15 * r.gauss()), day, 'mutation'); this._stMap.set(s2.id, s2);
        }
        this.infect(o, s2);
      }
    }
    // census; retire strains without hosts (only lineages that took off are kept in the history)
    for (const st of S) st.n = 0;
    for (const f of fish) if (f.infected && f.strain && !f.dead) { const st = this._stMap.get(f.strain); if (st) st.n++; }
    let w = 0;
    for (const st of S) {
      if (st.n > st.peak) st.peak = st.n;
      if (!st.logged && st.peak >= 12) {
        st.logged = true; const nm = this.sim.species.get?.(st.sp)?.name || ('species ' + st.sp);
        this.sim.log('disease', st.how === 'jump' ? `Host jump: a pathogen lineage has crossed into ${nm} and is spreading (${st.peak} infected).` : `Epidemic in ${nm}: pathogen strain ${st.id} is spreading (${st.peak} infected).`);
      }
      if (st.n > 0) S[w++] = st;
      else if (st.peak >= 3) { this.strainHist.push({ id: st.id, parent: st.parent, root: st.root, how: st.how, sp: st.sp, key: st.key, vir: st.vir, born: st.born, end: day, peak: st.peak, inf: st.inf, killed: st.killed }); if (this.strainHist.length > 300) this.strainHist.shift(); }
    }
    S.length = w;
    this._stMap = new Map(S.map(s => [s.id, s]));
  }

  // MHC allele frequencies per species (for negative frequency-dependent selection)
  updateMHC() {
    const m = new Map();
    const cnt = new Map();
    for (const f of this.fish) {
      if (!m.has(f.sp)) { m.set(f.sp, new Map()); cnt.set(f.sp, 0); }
      const t = m.get(f.sp);
      for (const a of [f.ph.mhcA, f.ph.mhcB, f.ph.mhcC, f.ph.mhcD]) t.set(a, (t.get(a) || 0) + 1);
      cnt.set(f.sp, cnt.get(f.sp) + 4);
    }
    for (const [sp, t] of m) { const n = cnt.get(sp); for (const [a, v] of t) t.set(a, v / n); }
    this.mhcFreq = m;
  }

  // roll flow accumulators into a daily-rate EMA (J d⁻¹)
  rollFlows(dtd) {
    const a = 1 - Math.exp(-dtd / 1.0);
    for (const [k, v] of this.flows) this.flows.set(k, v * (1 - a));
    for (const [k, v] of this.flowAcc) this.flows.set(k, (this.flows.get(k) || 0) + v / Math.max(1e-6, dtd) * a);
    this.flowAcc.clear();
    for (const [k, v] of this.flows) if (v < 0.5) this.flows.delete(k);
  }

  outbreak(n = 4) {
    const r = this.rng;
    for (let k = 0; k < n && this.fish.length; k++) { const f = this.fish[r.int(this.fish.length)]; f.infected = 1; }
    for (const e of this.sim.envs || [this.env]) for (const c of e.water) e.f.PATH[c] += 0.4;
  }
}
