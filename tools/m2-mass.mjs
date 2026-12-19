// M2 mass-balance ledger: total N and P in every pool of the tank, with the change caused by each phase of the
// engine accumulated separately. Boundary phases (feeding, water changes, keeper restocking, refugium harvest,
// burial, denitrification, N fixation) may change the totals; every internal phase must not.
// usage: node tools/m2-mass.mjs <root> <days> [seed] [snapshot.json]   (fresh tank unless a snapshot is given)
import { readFileSync } from 'node:fs';
const [root, DAYS = '5', SEED = '4127', SNAP] = process.argv.slice(2);
const { P } = await import(root + '/js/params.js');
const { Simulation: Sim } = await import(root + '/js/sim.js');
const { keeper } = await import(root + '/js/keeper.js');
const { importSnapshot } = await import(root + '/js/persist.js');
const { N, DX, LZ, VC } = await import(root + '/js/terrain.js');
const JC = 467, NC = 16 / 106, PC = 1 / 106;

// PRE="name=value,..." sets parameters before a fresh tank is built (e.g. PRE=sections=3)
for (const kv of (process.env.PRE || '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); if (!(k in P)) throw new Error('unknown param ' + k); P[k] = +v; }
const sim = SNAP ? importSnapshot(readFileSync(SNAP, 'utf8')).sim : new Sim(+SEED);
// PSET="name=value,..." overrides parameters after the load (importSnapshot resets them to defaults)
for (const kv of (process.env.PSET || '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); if (!(k in P)) throw new Error('unknown param ' + k); P[k] = +v; }
const env = sim.env, b = sim.biota, ENVS = sim.envs || [env];   // M9: every water section
const nPerJ = () => P.feedProtein * 0.16 / 14 * 1000 / 18000, pPerJ = () => P.feedP / 31 * 1000 / 18000;

/** Totals in mmol: [N, P], split by pool for the report. */
function stocks(detail) {
  const pools = {};
  const add = (k, n, p) => { const q = pools[k] || (pools[k] = [0, 0]); q[0] += n; q[1] += p; };
  for (const env of ENVS) secStocks(env, add);
  addBiota(add);
  let tn = 0, tp = 0; for (const k in pools) { tn += pools[k][0]; tp += pools[k][1]; }
  return detail ? { tn, tp, pools } : [tn, tp];
}
function secStocks(env, add) {
  const F = env.f, VCs = env.VC ?? VC, LZs = env.LZs ?? LZ, eq = env.equip ?? true;
  let wn = 0, wp = 0, on = 0, op = 0, bn = 0, bp = 0;
  for (let c = 0; c <= N; c++) {
    if (c < N && env.solid[c]) continue;
    if (c === N && !eq) continue;
    const v = c === N ? P.filterVol : VCs;
    wn += (F.NH4[c] + F.NO2[c] + F.NO3[c]) * v; wp += F.PO4[c] * v;
    const org = F.DOC[c] + F.DET[c] + F.PHY[c] + F.ZOO[c];
    on += org * NC * v; op += org * PC * v;
    const bac = F.BAC[c] + F.AOB[c] + F.NOB[c];
    bn += bac / 5 * v; bp += bac / 80 * v;
  }
  add('water inorganic', wn, wp); add('water organic', on, op); add('microbes', bn, bp);
  const D = env.dep; let dn = 0, dp = 0;
  for (let c = 0; c <= N; c++) { if (c === N && !eq) continue; dn += D.NH4[c] + D.NO3[c] + (D.DET[c] + D.DOC[c]) * NC; dp += D.PO4[c] + (D.DET[c] + D.DOC[c]) * PC; }
  add('pending deposits', dn, dp);
  let sc = 0, sp = 0; for (let i = 0; i < env.SOC.length; i++) { sc += env.SOC[i]; sp += env.SEDP[i]; }
  add('sediment', sc * DX * LZs * NC, (sc * PC + sp) * DX * LZs);
  if (eq) add('refugium copepods', (env.refZ || 0) * NC, (env.refZ || 0) * PC);
}
function addBiota(add) {
  const bn2 = sim.benthos; if (bn2) { let s = 0; for (let k = 0; k < bn2.n; k++) s += (bn2.turf[k] + bn2.mat[k]) * bn2.area[k]; add('benthos', s * NC, s * PC); }
  let pc = 0; for (const pl of b.plants) pc += pl.C + (pl.epiC ?? pl.epi * pl.C * 0.15); add('plants', pc * NC, pc * PC);
  let ac = 0; for (const f of b.fish) ac += (f.nInd || 1) * (f.M * P.eDens + f.E + f.repro + f.gut) / JC; add('animals', ac * NC, ac * PC);
  let ec = 0; for (const e of b.eggs) if (!e.dead) ec += e.E / JC; add('eggs', ec * NC, ec * PC);
  let ce = 0; for (const co of b.corpses) ce += co.E / JC; add('corpses', ce * NC, ce * PC);
  let pe = 0; for (const p of b.pellets) pe += p.E; add('pellets', pe * nPerJ(), pe * pPerJ());
}

// accumulate the change in totals caused by each wrapped phase
const led = new Map();
function wrap(obj, name, label) {
  const fn = obj[name];
  obj[name] = function (...a) {
    const s0 = stocks(); const r = fn.apply(this, a); const s1 = stocks();
    const q = led.get(label) || [0, 0]; q[0] += s1[0] - s0[0]; q[1] += s1[1] - s0[1]; led.set(label, q);
    return r;
  };
}
if (!sim.flags.flora2) sim.advance(1);                // the one-time keeper planting
for (const env of ENVS) {
wrap(env, 'refugium', 'BOUNDARY refugium harvest');
for (const m of ['copepods', 'pump', 'applyDeposits', 'advectScalars', 'diffuseScalars', 'vertical', 'surfaceExchange', 'sediment', 'calcification', 'evaporation', 'thermal', 'computeLight']) wrap(env, m, 'env.' + m);
wrap(env, 'stepChem', 'env.stepChem (total)');
wrap(env, 'stepFluid', 'env.stepFluid');
wrap(env, 'waterChange', 'BOUNDARY water change');
}
for (const m of ['step', 'movePellets', 'moveCorpses', 'updateEggs', 'updatePlants', 'updatePellets', 'updateCorpses']) wrap(b, m, 'biota.' + m);
wrap(b, 'dropFood', 'BOUNDARY feeding');
if (process.env.DETAIL) for (const m of ['interact', 'physiology', 'spawn', 'kill', 'settle', 'settleLarva', 'grazePlant']) wrap(b, m, '  biota.step > ' + m);
wrap(sim, 'stock', 'BOUNDARY keeper stock');
if (!sim.benthos) sim.advance(64);                // the living surfaces are created on the first chemistry step
wrap(sim.benthos, 'step', 'benthos.step');
const s0 = stocks(true);
const fluxSum = () => { const o = {}; for (const e of ENVS) for (const k in e.flux) o[k] = (o[k] || 0) + (e.flux[k] || 0); return o; };
const flux0 = fluxSum();
const day0 = sim.day; let keepDay = sim.day;
while (sim.day - day0 < +DAYS) {
  sim.advance(64);
  if (sim.day - keepDay > 0.02) { keepDay = sim.day; const a = stocks(); keeper(sim); const z = stocks(); const q = led.get('BOUNDARY keeper') || [0, 0]; q[0] += z[0] - a[0]; q[1] += z[1] - a[1]; led.set('BOUNDARY keeper', q); }
}
const s1 = stocks(true);
// stepChem's own residual = reactions (react) + anything not separately wrapped inside it
const ch = led.get('env.stepChem (total)') || [0, 0]; const inner = [0, 0];
for (const [k, v] of led) if ((k.startsWith('env.') && k !== 'env.stepChem (total)' && k !== 'env.stepFluid') || k === 'BOUNDARY refugium harvest') { inner[0] += v[0]; inner[1] += v[1]; }
led.set('env.react (+ rest of stepChem)', [ch[0] - inner[0], ch[1] - inner[1]]); led.delete('env.stepChem (total)');
// boundaries inside internal phases, from the engine's own counters: burial (Redfield SOC), denitrification (N2 out),
// mat N2 fixation (N in), skimmer export
const fl = fluxSum(), f0 = flux0;
const bur = (fl.burial - f0.burial), den = fl.denit - f0.denit, nfix = (fl.nfix || 0) - (f0.nfix || 0);
const skN = (fl.skimN || 0) - (f0.skimN || 0), skP = (fl.skimP || 0) - (f0.skimP || 0);
led.set('BOUNDARY burial', [-bur * NC, -bur * PC]); led.set('BOUNDARY denitrification', [-den, 0]);
led.set('BOUNDARY mat N2 fixation', [nfix, 0]); led.set('BOUNDARY skimmer', [-skN, -skP]);
const puN = (fl.pulseN || 0) - (f0.pulseN || 0), puP = (fl.pulseP || 0) - (f0.pulseP || 0); if (puN || puP) led.set('BOUNDARY nutrient pulse', [puN, puP]);
const sub2 = (k, v) => { const q = led.get(k) || [0, 0]; q[0] -= v[0]; q[1] -= v[1]; led.set(k, q); };
sub2('env.sediment', [-bur * NC - den, -bur * PC]); sub2('benthos.step', [nfix, 0]); sub2('env.pump', [-skN, -skP]);

{ let an = 0, ap = 0; for (const [, v] of led) { an += v[0]; ap += v[1]; } led.set('unattributed (section exchange + rest of advance)', [s1.tn - s0.tn - an, s1.tp - s0.tp - ap]); }
const bs = led.get('biota.step') || [0, 0];
console.log(`days ${(sim.day - day0).toFixed(2)}  animals ${b.fish.length}`);
console.log(`total N ${s0.tn.toFixed(1)} -> ${s1.tn.toFixed(1)} mmol   total P ${s0.tp.toFixed(2)} -> ${s1.tp.toFixed(2)} mmol`);
console.log('pools at end (N, P):'); for (const k in s1.pools) console.log(`  ${k.padEnd(20)} ${s1.pools[k][0].toFixed(2).padStart(10)} ${s1.pools[k][1].toFixed(3).padStart(10)}`);
console.log('change in totals by phase (N, P mmol; % of start total):');
let rn = 0, rp = 0;
for (const [k, v] of [...led].sort((a, c) => Math.abs(c[1][1]) - Math.abs(a[1][1]))) {
  if (!k.startsWith('BOUNDARY')) { rn += v[0]; rp += v[1]; }
  console.log(`  ${k.padEnd(32)} ${v[0].toFixed(3).padStart(11)} (${(v[0] / s0.tn * 100).toFixed(3)}%) ${v[1].toFixed(4).padStart(10)} (${(v[1] / s0.tp * 100).toFixed(3)}%)`);
}
console.log(`INTERNAL non-conservation: N ${rn.toFixed(3)} (${(rn / s0.tn * 100).toFixed(3)} %)  P ${rp.toFixed(4)} (${(rp / s0.tp * 100).toFixed(3)} %)`);
process.exit(0);
