// M9 acceptance: found an S-section tank and report, every few days, per-section chemistry, flow, animals, sessile
// cover, plants, benthos and species composition (Bray-Curtis dissimilarity between sections).
// usage: node tools/m9-sections.mjs <root> [days=60] [S=3] [seed=4127] [every=10] [save.json]
import { writeFileSync } from 'node:fs';
const [root, DAYS = '60', SS = '3', SEED = '4127', EVERY = '10', SAVE] = process.argv.slice(2);
const { P } = await import(root + '/js/params.js');
P.sections = +SS;
const { Simulation } = await import(root + '/js/sim.js');
const { keeper } = await import(root + '/js/keeper.js');
const { exportSnapshot } = await import(root + '/js/persist.js');
const sim = new Simulation(+SEED), b = sim.biota, S = sim.allEnvs.length;
const NAME = ['lagoon', 'crest', 'back reef', 'sec3'].slice(0, S);
const bc = (a, c) => { let mn = 0, sm = 0; for (const k of new Set([...a.keys(), ...c.keys()])) { const x = a.get(k) || 0, y = c.get(k) || 0; mn += Math.min(x, y); sm += x + y; } return sm ? 1 - 2 * mn / sm : 0; };
function report() {
  const comp = NAME.map(() => new Map()), n = NAME.map(() => 0), ses = NAME.map(() => 0), sesM = NAME.map(() => 0);
  for (const f of b.fish) {
    const s = b.envOf(f).sec || 0, k = f.nInd || 1, sp = sim.species.byId?.get?.(f.sp)?.name || f.sp;
    n[s] += k; comp[s].set(sp, (comp[s].get(sp) || 0) + k);
    if (f.sessile) { ses[s] += k; sesM[s] += k * f.M; }
  }
  const pl = NAME.map(() => 0); for (const p of b.plants) pl[b.envOf(p).sec || 0] += p.C;
  const bn = sim.benthos, turf = NAME.map(() => 0), cca = NAME.map(() => 0), ar = NAME.map(() => 0);
  if (bn) for (let k = 0; k < bn.n; k++) { const s = bn.psec ? bn.psec[k] : 0; turf[s] += bn.turf[k] * bn.area[k]; cca[s] += bn.cca[k] * bn.area[k]; ar[s] += bn.area[k]; }
  console.log(`day ${sim.day.toFixed(1)}  animals ${b.fish.reduce((a, f) => a + (f.nInd || 1), 0)}  species ${new Set(b.fish.map(f => f.sp)).size}`);
  sim.allEnvs.forEach((e, s) => {
    const d = e.secDiag || e.diag;
    console.log(`  ${NAME[s].padEnd(9)} T ${d.T.toFixed(2)} O2 ${d.O2.toFixed(0)} bedO2 ${d.bedO2.toFixed(0)} NO3 ${d.NO3.toFixed(1)} PO4 ${d.PO4.toFixed(2)} PHY ${d.PHY.toFixed(2)} bedPAR ${d.bedPAR.toFixed(0)} flow ${(d.meanSpeed * 100).toFixed(2)} cm/s | animals ${n[s]} sessile ${ses[s]} (${sesM[s].toFixed(0)} g) spp ${comp[s].size} plants ${pl[s].toFixed(0)} mmolC turf ${(turf[s] / Math.max(1e-9, ar[s])).toFixed(0)} CCA ${(cca[s] / Math.max(1e-9, ar[s]) * 100).toFixed(0)}%`);
  });
  if (S > 1) console.log('  Bray-Curtis ' + NAME.map((a, i) => NAME.slice(i + 1).map((c, j) => `${a}/${c} ${bc(comp[i], comp[i + 1 + j]).toFixed(2)}`).join(' ')).filter(Boolean).join(' '));
}
report();
let next = sim.day + +EVERY, keepDay = sim.day;
const t0 = performance.now();
while (sim.day < +DAYS) {
  sim.advance(64);
  if (sim.day - keepDay > 0.02) { keepDay = sim.day; keeper(sim); }
  if (sim.day >= next) { next += +EVERY; report(); console.log(`  (${((sim.day) / ((performance.now() - t0) / 3.6e6)).toFixed(0)} d/h)`); }
}
report();
if (SAVE) writeFileSync(SAVE, exportSnapshot(sim));
process.exit(0);
