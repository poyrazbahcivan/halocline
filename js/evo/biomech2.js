// biomech2 (master plan A3): capabilities from organ GEOMETRY x TISSUE only. No organ kinds anywhere: an organ
// propels if it is a stiff muscular blade, walks if it is a jointed skeletal strut below the body, bites if it is a
// forward muscular lever with a mineral tip, filters with ciliated surface, sees with photoreceptor tissue in a cup,
// and so on, in any combination evolution finds. Returns the same fields as biomech() so the ecology is unchanged.
// Shadow mode (P2 stage A): nothing in the simulation calls this yet; tools/organ-calib.mjs compares it to biomech.
// The constants in KC are fitted by tools/organ-calib.mjs so the founders keep their capabilities.
import { T, GP, T_DENS, describeOrgan } from './organ.js';
import { organsOf } from './translate.js';
import { P } from '../params.js';

const RHO_W = 1.025, DENS = { soft: 1.04, muscle: 1.06, mineral: 2.6 };
const sat = (x, k, m = k) => m * (1 - Math.exp(-x / k));
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// scale constants fitted by tools/organ-calib.mjs --fit (2026-12-06, 85 founder draws + 80 evolved bodies)
export const KC = {
  finPow: 0.05, finCf: 0.01,   // finPhys: muscle-power thrust scale (organ-fin units), fin skin-friction coefficient
  thrust: 127.6, support: 186.9, anchor: 1156, spineArea: 37.5, pump: 40, shellK: 129,
  venom: 224.7, sting: 93, filter: 74.9, symb: 191, chemo: 420, mechano: 420,
  gill: 0.558, rough: 0.2082, partMass: 0.372, neural: 389.3, muscle: 0.03433,
};

/** Organ descriptors for a body (cached on the body object; non-enumerable so it never serialises). */
export function organDescriptors(body) {
  if (body._org) return body._org;
  // finPhys (notebook 77): an unpaired (midline) organ can only stand on the midline, dorsal or ventral. Its azimuth gene
  // used to place it anywhere around the body, and at az 0.5 the root sat on the body axis: a fin inside the body
  // that still pushed water. Snap it to the nearer midline so the body physics and the drawing agree.
  const mid = o => P.finPhys && !body.radial && o.side === 0 && o.depth === 1 ? Object.assign(Array.from(o.a), { 1: o.a[1] <= 0.5 ? 0 : 1 }) : o.a;
  const list = organsOf(body).map(o => Object.assign(describeOrgan(o.g, mid(o), o.tb, o.tt, o.gp), { x: o.x, depth: o.depth, side: o.side, gene: o.gene }));
  Object.defineProperty(body, '_org', { value: list, enumerable: false, configurable: true });
  return list;
}

/** Unpalatability of a grown body (same formula as biomech2's toxic); for capabilities computed before it existed. */
export function toxicOf(body) {
  if (!body) return 0;
  let t = 0; for (const d of organDescriptors(body)) t += d.Vt[T.GLA] * d.gp[GP.TOX];
  return 1 - Math.exp(-t / 2e-5);
}
export function biomech2(body, org = organDescriptors(body)) {
  const a = body.axis, segs = body.segs;
  const M = Math.pow(10, -2.5 + 6 * a.size), flat = a.flat;
  let w = 0, h = 0, segMuscle = 0, segArmour = 0, gonad = 0;
  for (const s of segs) { w += s.p[0]; h += s.p[1]; segMuscle += s.p[3]; segArmour += s.p[4]; gonad += s.p[7]; }
  const n = Math.max(1, segs.length);
  w /= n; h /= n; segMuscle /= n; segArmour /= n; gonad /= n;
  const elong = 1.5 + a.elong * 14;
  let depthR = (0.35 + 0.65 * h) / elong * (1.4 - 0.8 * flat) * 2.3;
  let widthR = (0.35 + 0.65 * w) / elong * (0.6 + 1.2 * flat) * 1.6;
  if (body.radial) { depthR = Math.max(depthR, 0.5); widthR = Math.max(widthR, 0.8); }
  depthR = Math.min(1.2, Math.max(0.04, depthR)); widthR = Math.min(1.4, Math.max(0.03, widthR));

  // ---- per-organ functional readings (geometry x tissue)
  let finWet = 0, finThrust = 0, caudalish = 0, caudalSz = 0, pectSz = 0, fork = 0;
  let legN = 0, legLenSum = 0, legSupport = 0, anchor = 0, burrow = 0;
  let jawSize = -1, jawBite = 0, clawBite = 0, teeth = 0, beak = 0, venomRaw = 0, stingRaw = 0, toxRaw = 0;
  let filterExt = 0, jawVenom = 0, stingJaw = 0, filterRaw = 0, meshSum = 0, meshW = 0, symbRaw = 0, eyeSz = 0, nEye = 0, chemo = 0, mechano = 0, gill = 0;
  let gasV = 0, pumpRaw = 0, shellRaw = 0, spineRaw = 0, rough = 0, partMass = 0, neural = 0, musV = 0, limbMin = 0;
  for (const d of org) {
    const r = d.r, fb = d.fb, ft = d.ft, fm = d.fm, tox = d.gp[GP.TOX], muc = d.gp[GP.MUC], az = d.a[1], elev = d.a[2], fwd = d.a[3];
    const blade = smooth(0.4, 0.8, r.flat), taper = r.rT / r.r0, pointed = Math.max(0, 1 - taper);
    const isPlate = r.flat > 0.8 && elev < 0.2 && fm[T.MIN] > 0.2;
    // propulsion: stiff muscular area pushing water (Webb 1984); cylinders push far less than blades
    const basal = az > 0.8 && elev < 0.2;            // pressed against the substrate: grips, does not paddle
    if (!isPlate && !basal && fwd < 0.7) {
      const th = d.Ap * Math.sqrt(Math.min(d.AR, 6)) * (0.3 + 4 * fb[T.MIN]) * 4 * fb[T.MUS] * (0.005 + 0.995 * blade);   // no muscle, no thrust
      finThrust += th; finWet += 2 * d.Ap * blade;   // both faces of the membrane are wetted
      if (blade > 0.5) {
        const sz = Math.sqrt(d.Ap / 0.02) - 0.2;
        if (d.x > 0.65) { caudalish += d.Ap / 0.02 * Math.sqrt(Math.min(d.AR, 6)); caudalSz = Math.max(caudalSz, sz); fork = Math.max(fork, (d.AR - 0.3) / 3); }
        if (d.x < 0.45) pectSz = Math.max(pectSz, sz);
      }
    }
    // walking struts: jointed, skeletal, below the body, not pointing forward (Alexander 2003)
    if (d.depth === 1 && r.joints >= 1 && fm[T.MIN] > 0.15 && az >= 0.35 && fwd < 0.7 && r.flat < 0.5) {
      legN++; legLenSum += r.len; legSupport += r.r0 * fb[T.MUS] * KC.support; limbMin += Math.max(0, fb[T.MIN] - 0.2) / 0.3;
    }
    // anchoring: basal contact area x cement (adhesive gland); burrowing: pointed muscular unjointed ventral organ
    if (az > 0.8 && elev < 0.2) {
      anchor += Math.PI * r.r0 * r.r0 * (1 + 2 * r.flat) * fb[T.GLA] * muc * fb[T.MUS] * KC.anchor;   // grip: cement x pulling muscle at the base
      if (r.joints === 0) burrow += pointed / 0.9 * Math.min(1, ft[T.MUS] / 0.02);   // digging muscle at the tip
    }
    // levers: a forward muscular lever with a mineral tip is a jaw; any jointed bulb-tipped lever is a claw
    const leverF = (r.r0 / 0.02) ** 2 * fb[T.MUS] * 2.4;
    const lever = fwd >= 0.65 && ft[T.MIN] > 0.5 && fb[T.MUS] > 0.05;
    if (lever) {
      jawSize = Math.max(jawSize, Math.max(0, (r.len - 0.05) / 0.3) * (0.4 + 0.6 * Math.min(1, Math.max(0, fwd - 0.7) / 0.3)));
      jawBite = Math.max(jawBite, leverF);
      teeth = Math.max(teeth, pointed / 0.9); beak = Math.max(beak, r.flat);
    } else if (r.joints >= 1 && r.swell > 0 && ft[T.MIN] > 0.4) clawBite = Math.max(clawBite, Math.min(1, r.swell) * Math.max(0, r.r0 / 0.03 - 0.4));
    // chemical weapons: gland behind a piercing mineral point is venom; gland on soft surface is a sting
    // (a venomous bite needs no point of its own: the lever drives the gland's product into the wound)
    if (tox > 0 && (lever || (pointed > 0.05 && ft[T.MIN] > 0.3))) {
      const dose = lever ? fm[T.GLA] * tox * 3.33 : fm[T.GLA] * tox * r.r0 * pointed * KC.venom;
      if (lever) { jawVenom = Math.max(jawVenom, dose); stingJaw = Math.max(stingJaw, fm[T.GLA] * tox); } else venomRaw += dose;
    }
    if (fm[T.MIN] < 0.3) stingRaw += d.St[T.GLA] * tox * (1 - fm[T.MIN]) * KC.sting;
    toxRaw += d.Vt[T.GLA] * tox;                      // toxin stored in gland tissue anywhere: harms whoever eats it
    // ciliated surface clears particles; exposure rises with elevation (Riisgard & Larsen 2010)
    if (d.St[T.CIL] > 0) { const c = d.St[T.CIL] * (0.5 + elev) * KC.filter; filterRaw += c; if (!(r.open && r.hollow > 0.3)) filterExt += c; if (r.branch > 0) { meshSum += c * d.r.bAng / (Math.PI / 2); meshW += c; } }
    symbRaw += d.St[T.SYM] * (0.3 + elev) * KC.symb;
    // cavities: a CLOSED cavity with gas-tight lining holds gas (swim bladder, pneumatophore); an OPEN cavity whose
    // lining beats cilia pumps water through itself (sponge, ascidian branchial sac; Riisgard & Larsen 2010)
    if (r.hollow > 0 && d.Vc > 0) {
      if (!r.open) gasV += d.Vc * Math.min(1, fm[T.LIN] / 0.3);
      else pumpRaw += Math.pow(d.Vc, 2 / 3) * Math.min(1, fm[T.CIL] / 0.3) * KC.pump;
    }
    // vision: photoreceptor tip; aperture sets light gathering, cup depth sets acuity, elevation the field (Land & Nilsson 2012)
    // graded: a few photoreceptor cells already sense light (a patch), more receptor tissue in a deeper cup resolves
    // direction and images (Nilsson & Pelger 1994: patch -> cup -> camera is a continuous path)
    const phoW = Math.min(1, ft[T.PHO] / 0.3);
    if (phoW > 0.01) {
      nEye += phoW;
      const acuity = Math.min(1, Math.max(0, (r.hollow - 0.3) / 0.6));
      eyeSz = Math.max(eyeSz, phoW * (r.rT / 0.035) * (0.5 + 0.5 * acuity) * (1 + 0.4 * elev));
    }
    chemo += d.St[T.CHE] * KC.chemo; mechano += d.St[T.MEC] * KC.mechano;
    // gas exchange: thin respiratory surface, ventilated by muscle
    gill += d.St[T.LIN] / Math.max(0.001, d.rbar) * (0.5 + 3.3 * fb[T.MUS]) * KC.gill * (ft[T.PHO] > 0.3 ? 0 : 1);
    // armour plates: flat, low, mineral; spines: pointed mineral struts
    if (isPlate) shellRaw += r.len * r.r0 * fm[T.MIN] * KC.shellK;
    else if (taper < 0.2 && fb[T.MIN] > 0.4) spineRaw += r.len * r.r0 * KC.spineArea;
    // interference drag of protruding appendages grows with their length (Vogel 1994)
    // organs lying flush in the body wall (elevation ~0, thin) do not protrude into the flow: no interference drag
    const flush = elev < 0.05 && r.r0 < 0.005;
    if (!isPlate && !flush && blade < 0.5 && ft[T.PHO] < 0.3) rough += Math.min(0.08, r.len * KC.rough);
    let rho = 0; for (let t = 0; t < 12; t++) rho += d.fm[t] * T_DENS[t];
    partMass += d.Ap * rho * KC.partMass;          // built tissue ∝ projected area x density (thin-walled organs)
    neural += (d.Vt[T.NRV] + 0.02 * (d.St[T.PHO] + d.St[T.CHE] + d.St[T.MEC])) * KC.neural;
    musV += r.len * fb[T.MUS] * KC.muscle;
  }
  const shell = 1.6 * (1 - Math.exp(-shellRaw / 1.2)), spine = spineRaw;
  const mineralFrac = Math.min(0.65, 0.04 * segArmour * n / 4 + 0.12 * shell + 0.03 * spine + 0.01 * limbMin);
  const muscleFrac = Math.min(0.7, 0.15 + 0.35 * segMuscle + musV);
  const overload = Math.exp(-Math.max(0, partMass - 0.4) * 4);
  const rho = DENS.mineral * mineralFrac + DENS.muscle * muscleFrac + DENS.soft * (1 - mineralFrac - muscleFrac);
  const L = Math.cbrt(M / (rho * 0.5236 * depthR * widthR)) / 100;
  // gas in closed cavities (body-length^3 units -> cm^3) lowers bulk density; gas is secreted against hydrostatic
  // pressure and diffuses out, so holding it costs energy (Alexander 1966; Pelster 2001)
  const gasCm3 = gasV * (L * 100) ** 3, gasFrac = Math.min(0.5, gasCm3 / (M / rho + gasCm3));
  const rhoEff = M / (M / rho + gasCm3);
  const negBuoy = Math.max(0, (rhoEff - RHO_W) / rhoEff), posBuoy = Math.max(0, (RHO_W - rhoEff) / RHO_W);
  // ---- swimming
  const undulation = (a.elong > 0.45 ? 1 : 0.4) * segMuscle * 0.6 * (1 - mineralFrac);
  // finPhys (notebook 77): fins are not free. (1) Power: muscle delivers a fixed power, so thrust saturates in fin area
  // (Froude efficiency; more fins share the same muscle): T = Tp (1 - exp(-F / Tp)) with Tp ∝ muscle. (2) Friction:
  // every fin adds skin-friction drag over its wetted area, Cf ~ 0.01 referred to frontal area (Webb 1975; Vogel 1994).
  const Tp = KC.finPow * (0.3 + muscleFrac);
  const finT = P.finPhys ? Tp * (1 - Math.exp(-finThrust / Tp)) : finThrust;
  const thrust = (finT * KC.thrust * 0.35 + undulation) * (0.3 + muscleFrac);
  const roughness = rough + 0.15 * shell + 0.08 * spine;
  const frontal = Math.max(depthR * widthR, 0.002);
  const Cd = 0.05 + 0.3 * Math.abs(depthR - widthR) + roughness + 0.2 * (body.radial ? 1 : 0) + (P.finPhys ? KC.finCf * finWet / frontal : 0);
  const swimBL = overload * Math.min(12, 2.2 * Math.sqrt(thrust / (Cd * frontal * 40)) * (1 - 0.9 * negBuoy));
  // ---- walking
  const legLen = legN ? legLenSum / legN : 0;
  const walkable = legN >= 2 ? Math.min(1, legSupport / (1.2 + 3 * negBuoy)) : 0;
  const legM = legLen * L;
  const legGain = Math.min(1, legN / 6) * (legN > 12 ? 12 / legN : 1);
  const walk = legN ? overload * walkable * Math.min(6, (legM * Math.sqrt(9.81 / Math.max(0.002, legM)) * 0.35) / L * legGain) : 0;
  // ---- attachment
  const hold = 1.5 * (1 - Math.exp(-anchor / 1.5));
  const locomotion = Math.max(swimBL / 4, walk / 2);
  const sessile = Math.max(0, Math.min(1, hold * 1.2 - locomotion));
  // ---- feeding
  const gape = jawSize >= 0 ? Math.min(0.9, 0.08 + 0.75 * jawSize) : 0.03;
  const biteRaw = jawBite + 0.6 * clawBite;
  const bite = 1.5 * (1 - Math.exp(-biteRaw / 1.5)) * overload;
  if (jawSize < 0) { teeth = 0; beak = 0; }
  const graze = Math.min(1, beak * 0.7 + bite * 0.15) * (0.4 + 0.6 * a.gut);
  const sting = (1 - Math.exp(-(stingRaw * 0.5 + stingJaw / 0.3 * 0.2))) * overload;
  if (body.radial) symbRaw += 0.3 * segs.reduce((m, sg) => Math.max(m, sg.p[6]), 0);
  const symb = 3 * (1 - Math.exp(-symbRaw / 3));
  const filterA = 2.5 * (1 - Math.exp(-(filterRaw + pumpRaw) / 2.5)) * overload;
  const mesh = meshW > 0 ? meshSum / meshW : 0.5;
  const venom = 1 - Math.exp(-(venomRaw + 0.5 * jawVenom));
  const carn = Math.min(1, (gape * 0.8 + teeth * 0.4 + Math.min(1, bite) * 0.3 + sting * 0.6) * (1.2 - a.gut));
  const herb = Math.min(1, graze + 0.3 * a.gut);
  const diet = carn / Math.max(1e-3, carn + herb);
  // ---- senses
  const eye = 0.01 + Math.min(1, nEye) * (0.025 + 0.1 * eyeSz);
  // light attenuates in water: bigger eyes see farther with sharply diminishing returns (Aksnes & Utne 1997)
  eyeSz = 1.6 * (1 - Math.exp(-eyeSz / 1.6));
  const vision = 0.04 + Math.min(1, nEye) * (0.11 + 2.5 * eyeSz * (1 + 0.35 * (1 - Math.exp(-Math.max(0, nEye - 1) / 2))));
  mechano += 0.2;
  // ---- gas exchange
  const skin = 0.6 / Math.max(0.2, Math.cbrt(M)) + 0.3 * flat;
  const o2cap = skin + gill;
  const pcrit = Math.min(140, Math.max(15, 120 / (0.6 + o2cap)));
  // ---- defence and costs
  const armour = Math.min(1, shell * 0.6 + segArmour * 0.4 + limbMin * 0.05);
  const deter = Math.min(1, spine * 0.8 + venom * 0.6 + armour * 0.4);
  // unpalatability (P6): toxin-laden gland volume per L^3, saturating; ~1 for anemones and corals, ~0.4 for
  // urchins and soft corals, ~0 for fish and shrimp at the founders (nematocyst and secondary-metabolite loads)
  const toxic = 1 - Math.exp(-toxRaw / 2e-5);
  const metab = Math.min(4, Math.max(0.45, 0.6 + 0.9 * muscleFrac + 3 * neural + 0.8 * partMass + 0.25 * venom + 0.6 * gasFrac - 0.35 * mineralFrac - 0.4 * sessile));
  const buildCost = 1 + 0.8 * mineralFrac + 0.3 * venom;
  const out = {
    M, L, logMmax: Math.log10(M), depthR, widthR, rho, rhoEff, negBuoy, posBuoy, gasFrac, pump: pumpRaw, filterExt,
    swimBL, walkBL: walk, sessile, burrow: Math.min(1, burrow), hold,
    gape, bite, teeth, graze, sting, filter: filterA, mesh, venom, diet, carn, herb,
    eye, vision, chemo, mechano, o2cap, pcrit, armour, deter, toxic, symb, metab, buildCost, gonad,
    mineralFrac, muscleFrac, partMass, overload,
    caudal: 0.1 + 0.3 * Math.min(1, caudalSz), pectS: Math.min(0.32, 0.06 + 0.26 * Math.min(1, pectSz)), fork: Math.min(1, fork),
    _caudalish: caudalish,
  };
  Object.defineProperty(out, '_fin', { value: { finThrust, finT, finWet, frontal, Cd, thrust, swimBL }, enumerable: false });
  return out;
}
