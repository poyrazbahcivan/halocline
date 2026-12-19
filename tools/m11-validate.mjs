// M11 validation harness: runs the engine headless and compares emergent whole-tank numbers with literature ranges.
// usage: node tools/m11-validate.mjs <root> <days> [snapshot.json | seed]     (default: fresh tank, seed 4127)
//   e.g. nice ~/.local/node22/bin/node tools/m11-validate.mjs $PWD 3 $TMPDIR/tank-copy.json
//   Never point it at data/tank.json of the running engine; copy it first. Nothing here changes model code or saves.
//
// HOW EACH MODEL NUMBER IS DERIVED (all fluxes are cumulative mmol over the measured window, converted at the end)
//   Area. Literature reef fluxes are per m2 of PLANFORM reef (seabed seen from above). The tank planform is
//   LX x LZ = 3.0 x 0.9 = 2.7 m2. The benthic surface (sum of benthos.area over rock faces and sand) is larger (rugosity);
//   it is printed for context but never used as the denominator of a PASS/FAIL number.
//   Time. sim.day is in model days (1 day = 86400 bio-seconds; chrono only sets the wall-clock speed). Rates = mmol / days.
//   Carbon. 1 mmol C = 12.011 mg C. Animal tissue carbon is the model's own energy accounting: tissue energy
//   = M*(1 - mineralFrac)*P.eDens (J), carbon = J / JC with JC = 467 J per mmol C (the constant used by every
//   respiration and Redfield step in biota.js). Reserves (f.E), gut and repro buffers are NOT in biomass.
//   Corals = sessile animals with symbiont capacity cap.symb > 0.5 (f.colony is only set by the renderer).
//   CaCO3. 1 mmol = 100.09 mg. Sources, all measured as mmol CaCO3 (1 CaCO3 = 2 TA + 1 DIC in the model):
//     animals  biota.calcified minus the plant part (animal skeleton growth, mostly corals; biota.js physiology)
//     plants   Halimeda-type thalli (biota.updatePlants; measured as the change in biota.calcified during that call)
//     CCA      benthos.calc (coralline algae, Benthos.step)
//     abiotic  env.calcification (rock-face precipitation, P.calcif*(omega-1)); measured as -dTA/2 summed over water cells,
//              so dissolution would show as negative. It is not biological, so "biogenic" excludes it.
//   Gross primary production (GPP), mmol C:
//     plankton  = env.flux.gpp delta minus the macrophyte share (env.flux.gpp also receives plant gross, biota.js)
//     plants    = biota.pstat.gross delta
//     benthos   = sum of benthos.flux.gpp after each Benthos.step (turf + cyanobacterial mat fixation)
//     symbionts = sum over animals of f.photo (J d-1, EMA of the translocated carbon the host gets) / JC, integrated over time.
//                 NOTE: this is translocated NET photosynthate (the model has no separate symbiont respiration), so it
//                 slightly understates true symbiont gross.
//   Community respiration (R), mmol C:
//     plankton + bacteria = env.flux.resp delta minus plant resp
//     plants    = biota.pstat.resp delta
//     benthos   = gpp - slough - d(standing turf+mat carbon) per Benthos.step (exact identity of its update)
//     animals   = change in the DIC deposit buffer (env.dep.DIC) across Biota.step (the only DIC writer there is
//                 animal respiration). Includes SDA and growth overhead, not symbiont uptake (which writes env.f directly).
//   P/B (production over biomass, per year). Animal production = d(alive tissue C) + tissue C of animals that died
//   (eliminated biomass, Allen-curve view) - tissue C added by the keeper's restocking. Egg stages are not counted; hatchlings
//   enter as biomass of the pool. B is the mean of the start and end values. Over a window of a few days this is noisy and
//   biased by transients (a snapshot may be growing or declining), so treat it as an order-of-magnitude check.
//   Turf/mat P/B = (benthos GPP - benthos R) / mean standing turf+mat carbon, per day.
import { readFileSync } from 'node:fs';
const [root = process.cwd(), DAYS = '3', ARG] = process.argv.slice(2);
const { P } = await import(root + '/js/params.js');
const { Simulation: Sim } = await import(root + '/js/sim.js');
const { keeper } = await import(root + '/js/keeper.js');
const { importSnapshot } = await import(root + '/js/persist.js');
const { N, VC, LX, LZ } = await import(root + '/js/terrain.js');
const { K } = await import(root + '/js/evo/genome.js');
const JC = 467, MG_C = 12.011, MG_CACO3 = 100.09;
const PLAN = LX * LZ;                                         // m2 planform

const sim = ARG && /\.json$/.test(ARG) ? importSnapshot(readFileSync(ARG, 'utf8')).sim : new Sim(+(ARG || 4127));
const env = sim.env, b = sim.biota;
// PSET="name=value,..." overrides parameters after the load (e.g. PSET=prodModel=1), as in tools/m2-mass.mjs
for (const kv of (process.env.PSET || '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); if (!(k in P)) throw new Error('unknown param ' + k); P[k] = +v; }
if (!sim.benthos) sim.advance(64);                            // living surfaces are created on the first chemistry step
const bn = sim.benthos;

// ---- instrumentation
const acc = { abio: 0, plantCalc: 0, animResp: 0, bnGpp: 0, bnResp: 0, symGpp: 0 };
const depSum = () => { let s = 0; const d = env.dep.DIC; for (let c = 0; c <= N; c++) s += d[c]; return s; };
const taSum = () => { let s = 0; const t = env.f.TA; for (const c of env.water) s += t[c]; return s * VC; };
const wrap = (o, name, pre, post) => { const fn = o[name]; o[name] = function (...a) { const s = pre(); const r = fn.apply(this, a); post(s); return r; }; };
wrap(env, 'calcification', taSum, s => { acc.abio += (s - taSum()) / 2; });
wrap(b, 'step', depSum, s => { acc.animResp += depSum() - s; });
wrap(b, 'updatePlants', () => b.calcified || 0, s => { acc.plantCalc += (b.calcified || 0) - s; });
const bnC = () => { let s = 0; for (let k = 0; k < bn.n; k++) s += (bn.turf[k] + bn.mat[k]) * bn.area[k]; return s; };   // mmol C
wrap(bn, 'step', bnC, s => { const g = bn.flux.gpp; acc.bnGpp += g; acc.bnResp += g - bn.flux.slough - (bnC() - s); });

// animal groups and tissue carbon
const grp = f => {
  const bd = f.body; if (!bd) return 'fish';
  const n = k => bd.parts.filter(p => p.k === k).length;
  if (f.sessile) return (f.cap && f.cap.symb > 0.5) ? 'coral' : 'sessile inverts';
  if (bd.radial) return 'mobile inverts';
  return (n(K.FIN) && (f.cap ? f.cap.swimBL > 3 : true) && !(n(K.LIMB) && n(K.ANT))) ? 'fish' : 'mobile inverts';
};
const GROUPS = ['fish', 'mobile inverts', 'sessile inverts', 'coral'];
const mf = f => (f.cap && f.cap.mineralFrac > 0.02) ? f.cap.mineralFrac : 0;
const tissueC = f => f.M * (1 - mf(f)) * P.eDens / JC;       // mmol C
const stand = () => { const o = {}; for (const g of GROUPS) o[g] = 0; for (const f of b.fish) if (!f.dead) o[grp(f)] += tissueC(f); return o; };
const dead = {}, added = {}; for (const g of GROUPS) { dead[g] = 0; added[g] = 0; }
const origKill = b.kill.bind(b);
b.kill = (f, ...r) => { if (!f.dead) dead[grp(f)] += tissueC(f); return origKill(f, ...r); };
const origStock = sim.stock.bind(sim);
sim.stock = (...a) => { const before = new Set(b.fish); const r = origStock(...a); for (const f of b.fish) if (!before.has(f)) added[grp(f)] += tissueC(f); return r; };

// ---- run
const B0 = stand(), day0 = sim.day;
const flux0 = { gpp: env.flux.gpp, resp: env.flux.resp }, ps0 = { ...(b.pstat || { gross: 0, resp: 0 }) };
const cal0 = { all: b.calcified || 0, cca: bn.calc || 0 };
const bn0 = bnC();
let bnMean = 0, bnN = 0, symGpp = 0, lastDay = sim.day, keepDay = sim.day;
const t0 = Date.now();
while (sim.day - day0 < +DAYS) {
  sim.advance(64);
  const dd = sim.day - lastDay; lastDay = sim.day;
  let ph = 0; for (const f of b.fish) if (!f.dead && f.photo > 0) ph += f.photo;
  symGpp += ph / JC * dd;                                       // mmol C
  bnMean += bnC(); bnN++;
  if (sim.day - keepDay > 0.02) { keepDay = sim.day; keeper(sim); }
}
const days = sim.day - day0, yr = 365 / days;
const B1 = stand(), ps = b.pstat || { gross: 0, resp: 0 };
const plantG = ps.gross - ps0.gross, plantR = ps.resp - ps0.resp;
const planktonG = env.flux.gpp - flux0.gpp - plantG, planktonR = env.flux.resp - flux0.resp - plantR;
const gpp = planktonG + plantG + acc.bnGpp + symGpp, resp = planktonR + plantR + acc.bnResp + acc.animResp;

// ---- convert
const gC = mmol => mmol * MG_C / 1000;                         // g C
const kgCa = mmol => mmol * MG_CACO3 / 1e6;                    // kg CaCO3
const perM2 = (v, d = 1) => v / PLAN / days * d;               // per m2 planform per day
const animCal = (b.calcified || 0) - cal0.all - acc.plantCalc, plantCal = acc.plantCalc, ccaCal = (bn.calc || 0) - cal0.cca;
const bioCal = animCal + plantCal + ccaCal, totCal = bioCal + acc.abio;
const pb = g => { const Bm = (B0[g] + B1[g]) / 2; if (Bm < 1e-9) return NaN; const prod = B1[g] - B0[g] + dead[g] - added[g]; return prod / Bm * yr; };
const allB0 = GROUPS.reduce((s, g) => s + B0[g], 0), allB1 = GROUPS.reduce((s, g) => s + B1[g], 0);
const allProd = GROUPS.reduce((s, g) => s + B1[g] - B0[g] + dead[g] - added[g], 0);
const turfPB = bnN ? (acc.bnGpp - acc.bnResp) / (bnMean / bnN) / days : NaN;     // d-1
let coralFoot = 0, nCoral = 0; for (const f of b.fish) if (!f.dead && grp(f) === 'coral') { coralFoot += Math.PI / 4 * f.L * f.L; nCoral++; }   // disc of diameter L
let benArea = 0; for (let k = 0; k < bn.n; k++) benArea += bn.area[k];
const nsp = sim.species.alive().filter(s => s.count > 0).length;

// ---- table. status: PASS/FAIL against the range; INFO = no firm literature range (shown for context)
const rows = [];
const add = (q, v, lo, hi, unit, cite, info) => rows.push({ q, v, lo, hi, unit, cite, st: info ? 'INFO' : (Number.isFinite(v) && v >= lo && v <= hi ? 'PASS' : 'FAIL') });
// Calcification: ROADMAP M11 target 1-3 kg CaCO3 m-2 yr-1, which matches whole-reef means: Kinsey & Hopley 1991 (net ~1 fringing,
// 1.9 planar, 3 ribbon/lagoonal reefs) and Vecsei 2004 (reef-flat-to-fore-reef transects average 0.9-2.7). Zone standards (Kinsey 1985;
// Smith 1983 as summarized in later reviews): continuous coral ~10, reef flat/algal pavement ~4 (3-5), sand/rubble ~0.5.
add('Biogenic calcification (coral+CCA+Halimeda), per planform m2', kgCa(bioCal) * yr / PLAN, 1, 3, 'kg CaCO3 m-2 yr-1', 'ROADMAP M11; Kinsey & Hopley 1991, Significance of coral reefs as global carbon sinks (1-3 by reef type); Vecsei 2004, New estimate of global reefal carbonate production (0.9-2.7)');
add('Total incl. abiotic rock precipitation', kgCa(totCal) * yr / PLAN, 1, 3, 'kg CaCO3 m-2 yr-1', 'as above (abiotic term P.calcif is a model device)', true);
add('  of which animals (corals)', kgCa(animCal) * yr / PLAN, 0, 1e9, 'kg CaCO3 m-2 yr-1', 'Kinsey 1985 / Smith 1983 zone standard: continuous coral ~10; Perry et al. 2008, Carbonate budgets and reef production states (range not verified)', true);
add('  of which CCA', kgCa(ccaCal) * yr / PLAN, 0, 1e9, 'kg CaCO3 m-2 yr-1', 'Chisholm 2000, Calcification by crustose coralline algae on the northern GBR: 4.1-28.1 g m-2 d-1 = ~1.5-10 kg m-2 yr-1 at 100% CCA cover', true);
add('Gross primary production (planform)', gC(gpp) / PLAN / days, 1, 20, 'g C m-2 d-1', 'Kinsey 1985 standard reef flat 6-8; Lewis 1977 / Sournia 1977 reviews 3.4-20; sand/rubble ~1-2.5 (0.1-0.2 mol C); Hatcher 1988, Primary productivity of coral reefs: a beggar\'s banquet');
add('Net community production (GPP - R)', gC(gpp - resp) / PLAN / days, -1, 1, 'g C m-2 d-1', 'Gattuso et al. 1998, Carbon and carbonate metabolism in coastal aquatic ecosystems; Gattuso et al. 1999 PNAS, community metabolism and the reef CO2 debate (reef flats Pn ~ 0)');
add('GPP : R ratio', gpp / resp, 0.7, 1.3, '-', 'Kinsey 1985 (P/R ~ 1); Gattuso et al. 1999 PNAS (reef flats Pg/R ~ 1); Atkinson & Falter 2003, Coral reefs (sand back-reef GPP/R < 1)');
add('Fish P:B (tissue C)', pb('fish'), 0.3, 3, 'yr-1', 'Opitz 1996, Trophic interactions in Caribbean coral reefs (Ecopath; values not verified); Morais et al. 2020, Severe coral loss shifts energetic dynamics on a coral reef (turnover metric)');
add('Mobile invertebrate P:B', pb('mobile inverts'), 0.5, 10, 'yr-1', 'Opitz 1996; Brey 2001, Population dynamics in benthic invertebrates (wide; range not verified)', true);
add('Sessile invertebrate P:B', pb('sessile inverts'), 0.1, 5, 'yr-1', 'Opitz 1996 (low confidence; not verified)', true);
add('Coral tissue P:B', pb('coral'), 0.1, 1, 'yr-1', 'Opitz 1996 (low confidence; not verified)', true);
add('All animals P:B', allProd / ((allB0 + allB1) / 2) * yr, 0.3, 5, 'yr-1', 'Opitz 1996 (consumer groups; not verified)', true);
add('Turf+mat net P:B', turfPB, 0.03, 0.3, 'd-1', 'Klumpp & McKinnon 1992, Community structure, biomass and productivity of epilithic algal communities on the GBR; Tebbett & Bellwood 2021, Algal turf productivity on coral reefs: a meta-analysis (turnover range not verified)', true);
add('Living species (count>0)', nsp, 150, 1e9, 'species', 'ROADMAP M11 target after 2 sim-years (snapshot-dependent)');

const f2 = x => !Number.isFinite(x) ? 'n/a' : Math.abs(x) >= 1000 || (Math.abs(x) < 0.01 && x !== 0) ? x.toExponential(2) : x.toFixed(2);
console.log(`M11 validation: ${days.toFixed(2)} sim-days, ${((Date.now() - t0) / 1000).toFixed(0)} s wall, day ${sim.day.toFixed(1)}, ${b.fish.length} animals, planform ${PLAN} m2, benthic surface ${benArea.toFixed(2)} m2 (rugosity ${(benArea / PLAN).toFixed(2)}), ${nCoral} corals (approx footprint ${coralFoot.toFixed(3)} m2 = ${(coralFoot / PLAN * 100).toFixed(1)} % of planform)`);
console.log('quantity | model | literature range | unit | status | citation');
for (const r of rows) console.log(`${r.q} | ${f2(r.v)} | ${r.hi >= 1e9 ? '>= ' + r.lo : r.lo + ' - ' + r.hi} | ${r.unit} | ${r.st} | ${r.cite}`);
console.log(`components (mmol C over window): GPP plankton ${planktonG.toFixed(0)} plants ${plantG.toFixed(0)} benthos ${acc.bnGpp.toFixed(0)} symbionts ${symGpp.toFixed(0)} | R plankton+bac ${planktonR.toFixed(0)} plants ${plantR.toFixed(0)} benthos ${acc.bnResp.toFixed(0)} animals ${acc.animResp.toFixed(0)}`);
console.log(`calcification mmol: animals ${animCal.toFixed(0)} plants ${plantCal.toFixed(0)} CCA ${ccaCal.toFixed(0)} abiotic ${acc.abio.toFixed(0)}; animal tissue C mmol start->end ${GROUPS.map(g => g + ' ' + B0[g].toFixed(0) + '->' + B1[g].toFixed(0)).join(', ')}`);
console.log('Short windows are noisy (P:B especially). Calcification, CCA, GPP and P/R ranges checked against public sources (2026-12); P:B ranges marked "not verified" still need the primary papers before quoting in Methods.');
process.exit(0);
