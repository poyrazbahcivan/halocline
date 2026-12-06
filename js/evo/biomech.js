// Reduced-order biomechanics: what a grown body can do, computed once at birth from its parts.
// Form decides function: nothing here knows what "a crab" or "a fish" is.
//
// Sources for the scalings (order-of-magnitude, adequate for an eco-evolutionary model):
//   swimming: thrust ∝ propulsor area × aspect ratio^0.5 × muscle; drag = ½ρ C_D A U² (Webb 1984; Vogel 1994 "Life in Moving Fluids")
//   walking: stride length ∝ leg length, stride frequency ∝ (g / leg length)^0.5 (Froude scaling; Alexander 2003)
//   bite force ∝ jaw muscle cross-section ∝ size² (Wainwright & Richard 1995); gape limits prey size (Mihalitsis & Bellwood 2017)
//   filter feeding: clearance ∝ filter area, particle window set by mesh (Riisgård & Larsen 2010)
//   gas exchange: uptake ∝ gill + skin area; small/flat bodies breathe through skin (Pörtner 2010 for O2 limitation)
//   vision range ∝ eye diameter × acuity (Land & Nilsson 2012)
//   maintenance cost: muscle and nervous tissue expensive, mineralised tissue cheap to keep but costly to build
import { K, KIND } from './genome.js';

const RHO_W = 1.025;                       // seawater, g cm⁻³
const DENS = { soft: 1.04, muscle: 1.06, mineral: 2.6 };

export function biomech(body) {
  const a = body.axis, parts = body.parts, segs = body.segs;
  const M = Math.pow(10, -2.5 + 6 * a.size);                       // adult mass, g
  const flat = a.flat;
  // body cross-section from segment widths/heights (relative to length)
  let w = 0, h = 0, segMuscle = 0, segArmour = 0, gonad = 0;
  for (const s of segs) { w += s.p[0]; h += s.p[1]; segMuscle += s.p[3]; segArmour += s.p[4]; gonad += s.p[7]; }
  const n = Math.max(1, segs.length);
  w /= n; h /= n; segMuscle /= n; segArmour /= n; gonad /= n;
  const elong = 1.5 + a.elong * 14;                                    // length / max(depth,width)
  // calibrated so the founder fish match real reef-fish depth ratios (0.17-0.3 L; Froese & Pauly, FishBase morphometrics)
  let depthR = (0.35 + 0.65 * h) / elong * (1.4 - 0.8 * flat) * 2.3;
  let widthR = (0.35 + 0.65 * w) / elong * (0.6 + 1.2 * flat) * 1.6;
  if (body.radial) { depthR = Math.max(depthR, 0.5); widthR = Math.max(widthR, 0.8); }
  depthR = Math.min(1.2, Math.max(0.04, depthR)); widthR = Math.min(1.4, Math.max(0.03, widthR));

  // part inventory
  const by = KIND.map(() => []);
  for (const p of parts) by[p.k].push(p);
  const sum = (k, f) => by[k].reduce((s, p) => s + f(p.p, p), 0);
  const nAt = k => by[k].length;
  // mineral fraction (shell, spines, armoured segments and limbs)
  const shellRaw = sum(K.SHELL, q => q[0] * (0.3 + q[1]) * (0.4 + q[2]));
  const shell = 1.6 * (1 - Math.exp(-shellRaw / 1.2));                 // overlapping plates add less and less
  const spine = sum(K.SPINE, q => q[0] * q[1] * 0.3);
  const mineralFrac = Math.min(0.65, 0.04 * segArmour * n / 4 + 0.12 * shell + 0.03 * spine + 0.01 * sum(K.LIMB, q => q[7]));
  const muscleFrac = Math.min(0.7, 0.15 + 0.35 * segMuscle + 0.02 * sum(K.FIN, q => q[3]) + 0.03 * sum(K.LIMB, q => q[3] * q[0]));
  // appendage tissue budget (fraction of body mass carried as parts). Every part is grown, carried, perfused and
  // innervated; bodies that pile on parts pay in mass, upkeep and drag, and performance collapses past ~60 %.
  const PM = { [K.FIN]: q => 0.006 * (0.2 + q[0]) ** 2, [K.LIMB]: q => 0.012 * (0.2 + q[0]) * (0.3 + q[1]), [K.JAW]: q => 0.02 * (0.2 + q[0]) * (0.3 + q[1]),
    [K.TENT]: q => 0.004 * (0.2 + q[0]), [K.EYE]: q => 0.003 * (0.2 + q[0]), [K.ANT]: q => 0.002 * (0.2 + q[0]), [K.GILL]: q => 0.006 * (0.2 + q[0]),
    [K.SHELL]: q => 0.05 * (0.2 + q[0]) * (0.3 + q[1]), [K.SPINE]: q => 0.003 * (0.2 + q[0]), [K.HOLD]: q => 0.01 * (0.2 + q[1]), [K.FILT]: q => 0.008 * (0.2 + q[0]) };
  const partMass = parts.reduce((s, p) => s + (PM[p.k] ? PM[p.k](p.p) : 0.003), 0);
  const overload = Math.exp(-Math.max(0, partMass - 0.4) * 4);           // 1 when lean, falls steeply when overbuilt
  const rho = DENS.mineral * mineralFrac + DENS.muscle * muscleFrac + DENS.soft * (1 - mineralFrac - muscleFrac);
  // body length from mass and shape: M = ρ · k · L³ · depthR · widthR (ellipsoid k ≈ π/6)
  const L = Math.cbrt(M / (rho * 0.5236 * depthR * widthR)) / 100;   // m
  const negBuoy = Math.max(0, (rho - RHO_W) / rho);                    // fraction of weight not supported by water

  // ---- swimming
  const finThrust = sum(K.FIN, q => (0.2 + q[0]) ** 2 * Math.sqrt(0.3 + q[1] * 3) * (0.3 + q[2]) * (0.2 + q[3]));
  const caudalish = by[K.FIN].filter(p => p.x > 0.65).reduce((s, p) => s + (0.2 + p.p[0]) ** 2 * Math.sqrt(0.3 + p.p[1] * 3), 0);
  const undulation = (a.elong > 0.45 ? 1 : 0.4) * segMuscle * 0.6 * (1 - mineralFrac);
  const thrust = (finThrust * 0.35 + undulation) * (0.3 + muscleFrac);
  const roughness = 0.05 * nAt(K.LIMB) + 0.15 * shell + 0.08 * spine + 0.03 * nAt(K.TENT) + 0.04 * nAt(K.ANT);
  const Cd = 0.05 + 0.3 * Math.abs(depthR - widthR) + roughness + 0.2 * (body.radial ? 1 : 0);
  const frontal = Math.max(depthR * widthR, 0.002);
  const swimBL = overload * Math.min(12, 2.2 * Math.sqrt(thrust / (Cd * frontal * 40)) * (1 - 0.9 * negBuoy));   // body lengths s⁻¹ (burst)
  // ---- walking
  const legs = by[K.LIMB].filter(p => p.depth === 1);
  const legLen = legs.length ? legs.reduce((s, p) => s + p.p[0], 0) / legs.length : 0;
  const legSupport = legs.reduce((s, p) => s + (0.2 + p.p[1]) * (0.3 + p.p[3]), 0);
  const walkable = legs.length >= 2 ? Math.min(1, legSupport / (1.2 + 3 * negBuoy)) : 0;
  const legM = (0.1 + legLen) * L;                                     // leg length, m
  const legGain = Math.min(1, legs.length / 6) * (legs.length > 12 ? 12 / legs.length : 1);   // more than ~12 legs interfere
  const walk = overload * walkable * Math.min(6, (legM * Math.sqrt(9.81 / Math.max(0.002, legM)) * 0.35) / L * legGain);   // BL s⁻¹
  // ---- attachment
  const hold = 1.5 * (1 - Math.exp(-sum(K.HOLD, q => q[0] * (0.3 + q[1]) * (0.5 + q[2])) / 1.5));   // one good holdfast is most of it
  const burrow = sum(K.HOLD, q => q[5]);
  const locomotion = Math.max(swimBL / 4, walk / 2);
  const sessile = Math.max(0, Math.min(1, hold * 1.2 - locomotion));
  // ---- feeding apparatus
  const jaws = by[K.JAW];
  const jawSize = jaws.reduce((m, p) => Math.max(m, p.p[0] * (0.4 + 0.6 * p.p[2])), 0);
  const gape = jaws.length ? Math.min(0.9, 0.08 + 0.75 * jawSize) : 0.03;
  // bite: the strongest jaw plus claws, saturating (extra jaws on one animal compete for the same muscle and food)
  const biteRaw = jaws.reduce((m, p) => Math.max(m, (0.2 + p.p[0]) ** 2 * (0.2 + p.p[1])), 0) + 0.6 * by[K.LIMB].reduce((m, p) => Math.max(m, p.p[5] * p.p[1]), 0);
  const bite = 1.5 * (1 - Math.exp(-biteRaw / 1.5)) * overload;
  const teeth = jaws.reduce((m, p) => Math.max(m, p.p[3]), 0);
  const beak = jaws.reduce((m, p) => Math.max(m, p.p[5]), 0);
  const graze = Math.min(1, beak * 0.7 + bite * 0.15) * (0.4 + 0.6 * a.gut);
  const sting = (1 - Math.exp(-(sum(K.TENT, q => q[1] * q[0] * q[2]) * 0.5 + by[K.JAW].reduce((m, p) => Math.max(m, p.p[7]), 0) * 0.2))) * overload;
  // filter capacity saturates: fans shade each other and draw on the same boundary layer (Riisgård & Larsen 2010)
  // photosymbiosis: tentacles (and exposed body surface pigment) host algal symbionts (Symbiodiniaceae). Capacity =
  // illuminated symbiont-bearing area; saturating with diminishing returns (self-shading of tentacles).
  const symbRaw = sum(K.TENT, q => q[7] * (0.2 + q[0])) + sum(K.FILT, q => q[7] * 0.3 * (0.2 + q[0])) + (body.radial ? 0.3 * segs.reduce((m, sg) => Math.max(m, sg.p[6]), 0) : 0);
  const symb = 3 * (1 - Math.exp(-symbRaw / 3));
  const filterRaw = sum(K.FILT, q => (0.2 + q[0]) * (0.3 + q[2])) + sum(K.TENT, q => q[5] * q[0] * 0.4) + sum(K.GILL, q => q[5] * q[0] * 0.3);
  const filterA = 2.5 * (1 - Math.exp(-filterRaw / 2.5)) * overload;
  const mesh = by[K.FILT].length ? by[K.FILT].reduce((s, p) => s + p.p[1], 0) / by[K.FILT].length : 0.5;
  const venom = 1 - Math.exp(-(sum(K.SPINE, q => q[2] * q[1]) + by[K.JAW].reduce((m, p) => Math.max(m, p.p[7]), 0) * 0.5));
  // diet suitability from apparatus (the realised diet emerges from behaviour and what is around)
  const carn = Math.min(1, (gape * 0.8 + teeth * 0.4 + Math.min(1, bite) * 0.3 + sting * 0.6) * (1.2 - a.gut));
  const herb = Math.min(1, graze + 0.3 * a.gut);
  const diet = carn / Math.max(1e-3, carn + herb);                    // 0 herbivore .. 1 carnivore, as the ecology expects
  // ---- senses
  const eyeSz = by[K.EYE].reduce((m, p) => Math.max(m, p.p[0] * (0.5 + 0.5 * p.p[1]) * (1 + 0.4 * p.p[3])), 0);
  const eye = by[K.EYE].length ? 0.035 + 0.1 * eyeSz : 0.01;
  const nEye = by[K.EYE].length;
  const vision = nEye ? 0.15 + 2.5 * eyeSz * (1 + 0.35 * (1 - Math.exp(-(nEye - 1) / 2))) : 0.04;   // extra eyes widen the field, with fast-saturating gain
  const chemo = sum(K.ANT, q => q[0] * q[1]);
  const mechano = 0.2 + sum(K.ANT, q => q[2] * q[0]);
  // ---- gas exchange: gills plus skin; small or flat bodies manage on skin alone
  const skin = 0.6 / Math.max(0.2, Math.cbrt(M)) + 0.3 * flat;
  const gill = sum(K.GILL, q => (0.2 + q[0]) * (0.4 + q[1]) * (0.5 + q[3]));
  const o2cap = skin + gill;
  const pcrit = Math.min(140, Math.max(15, 120 / (0.6 + o2cap)));      // µM
  // ---- defence
  const armour = Math.min(1, shell * 0.6 + segArmour * 0.4 + sum(K.LIMB, q => q[7]) * 0.05);
  const deter = Math.min(1, spine * 0.8 + venom * 0.6 + armour * 0.4);
  // ---- costs: maintenance multiplier (×) relative to an average fish, and build cost per gram
  const neural = 0.025 * nAt(K.EYE) * (0.5 + eyeSz) + 0.01 * nAt(K.ANT);   // eyes and the brain tissue behind them are expensive (Niven & Laughlin 2008)
  const metab = Math.min(4, Math.max(0.45, 0.6 + 0.9 * muscleFrac + 3 * neural + 0.8 * partMass + 0.25 * venom - 0.35 * mineralFrac - 0.4 * sessile));   // making and carrying defensive metabolites is costly
  const buildCost = 1 + 0.8 * mineralFrac + 0.3 * venom;                            // mineral needs alkalinity and energy (calcification)
  // ---- old morphology fields consumed by the current ecology and renderer
  const fins = by[K.FIN];
  const pect = fins.filter(p => p.x < 0.45).reduce((m, p) => Math.max(m, p.p[0]), 0);
  return {
    M, L, logMmax: Math.log10(M), depthR, widthR, rho, negBuoy,
    swimBL, walkBL: walk, sessile, burrow: Math.min(1, burrow), hold,
    gape, bite, teeth, graze, sting, filter: filterA, mesh, venom, diet, carn, herb,
    eye, vision, chemo, mechano, o2cap, pcrit, armour, deter, symb, metab, buildCost, gonad,
    mineralFrac, muscleFrac, partMass, overload,
    // drawn tail-fin length (fraction of body length) from the largest posterior fin's area gene: 0.1-0.4 L, the
    // range of real reef fishes; thrust from all posterior fins is computed separately above (caudalish)
    caudal: 0.1 + 0.3 * by[K.FIN].filter(p => p.x > 0.65).reduce((m, p) => Math.max(m, p.p[0]), 0), pectS: Math.min(0.32, 0.06 + 0.26 * pect),
    fork: fins.filter(p => p.x > 0.65).reduce((m, p) => Math.max(m, p.p[1]), 0),
  };
}

/** One-line summary of what a body can do, for captions and logs. */
export function abilities(c) {
  const out = [];
  if (c.sessile > 0.5) out.push('sessile');
  else { if (c.swimBL > 1.5) out.push(`swims ${c.swimBL.toFixed(1)} BL/s`); if (c.walkBL > 0.3) out.push(`walks ${c.walkBL.toFixed(1)} BL/s`); }
  if (c.filter > 0.4) out.push('filter-feeds');
  if (c.sting > 0.3) out.push('stings');
  if (c.graze > 0.4) out.push('grazes');
  if (c.carn > 0.5) out.push('predatory');
  if (c.armour > 0.4) out.push('armoured');
  if (c.venom > 0.3) out.push('venomous');
  if (c.burrow > 0.4) out.push('burrows');
  return out.join(', ') || 'drifts';
}
