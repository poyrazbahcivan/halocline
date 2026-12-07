// Balance trial on a COPY of a snapshot (never writes it): diversity, dominance, disease, detritus food, plants and
// larvae every EVERY days. usage: node tools/balance-trial.mjs <snap> <days>   overrides: P_<key>=<value>
import { readFileSync } from 'node:fs';
const [snapPath, DAYS = '20'] = process.argv.slice(2);
const { importSnapshot } = await import('../js/persist.js');
const { keeper } = await import('../js/keeper.js');
const { P } = await import('../js/params.js');
const { PLANT_FORMS, plantVarieties } = await import('../js/flora.js');
const sim = importSnapshot(readFileSync(snapPath, 'utf8')).sim, env = sim.env, B = sim.biota;
for (const [k, v] of Object.entries(process.env)) if (k.startsWith('P_') && k.slice(2) in P) { P[k.slice(2)] = +v; console.log('override', k.slice(2), '=', +v); }
const H = counts => { const n = counts.reduce((s, v) => s + v, 0); let h = 0; for (const v of counts) if (v > 0) { const p = v / n; h -= p * Math.log(p); } return h; };
const births0 = B.births, d0 = sim.day, t0 = Date.now(); let keepDay = d0, next = d0;
const D0 = { ...B.deaths }, deaths0 = () => { const c = {}; for (const [k, v] of Object.entries(B.deaths)) if (v - (D0[k] || 0) > 0) c[k] = v - (D0[k] || 0); return c; };
const report = () => {
  const live = B.fish.filter(f => !f.dead), by = new Map();
  for (const f of live) by.set(f.sp, (by.get(f.sp) || 0) + 1);
  const cs = [...by.values()], h = H(cs), top = [...by].sort((a, b) => b[1] - a[1]);
  const nm = id => (sim.species.byId.get(id)?.name || String(id)).split(' ')[0];
  const pf = PLANT_FORMS.map((_, t) => B.plants.filter(p => p.type === t).length), vars = plantVarieties(B.plants);
  const SL = env.labile(); let soc = 0, socl = 0; for (let i = 0; i < SL.length; i++) { soc += env.SOC[i]; socl += SL[i]; }
  const d = env.diag, byH = new Map(); for (const s of (B.strains || [])) { const h = byH.get(s.sp) || [0, 0, new Set()]; h[0] += s.n; h[1]++; h[2].add(s.root); byH.set(s.sp, h); }
  const st = [...byH].sort((a, b) => b[1][0] - a[1][0]).map(([sp, h]) => `${nm(sp)} ${h[0]} inf/${h[1]} strains/${h[2].size} lineages`).join(', ') || '-';
  const hist = B.strainHist || [], killed = hist.reduce((s, x) => s + x.killed, 0) + (B.strains || []).reduce((s, x) => s + x.killed, 0);
  console.log(`day ${(sim.day - d0).toFixed(1)} | animals ${live.length} species ${cs.length} H ${h.toFixed(2)} even ${(h / Math.log(Math.max(2, cs.length))).toFixed(2)} top ${(top[0][1] / live.length * 100).toFixed(0)}% | plants ${B.plants.length} [${pf.join(',')}] H ${H(pf).toFixed(2)} varieties ${vars.length} | SOC ${(soc / SL.length).toFixed(0)} labile ${(socl / SL.length).toFixed(1)} | NO3 ${d.NO3?.toFixed(0)} PO4 ${d.PO4?.toFixed(1)} pH ${d.pH?.toFixed(2)} O2 ${d.O2sat?.toFixed(0)}% | wall ${((Date.now() - t0) / 60000).toFixed(0)} min`);
  console.log(`   ${top.slice(0, 8).map(([k, v]) => `${nm(k)} ${v}`).join(', ')} | strains ${st} (ended ${hist.length}, disease deaths ${killed}) | larvae ${B.eggs.filter(e => e.pel != null).length} spawn ${B.eggs.filter(e => e.larva).length} sessile ${live.filter(f => f.sessile).length} | PLD ${(() => { const a = (B._pldLog || []).slice().sort((x, y) => x - y); return a.length ? `n ${a.length} median ${a[a.length >> 1].toFixed(1)} d [${a[Math.floor(a.length * 0.1)].toFixed(1)}-${a[Math.floor(a.length * 0.9)].toFixed(1)}]` : '-'; })()} | births ${B.births - births0} capLost ${B.capLost || 0} | parasite pool ${Math.round(sim.parasites?.pool || 0)} mean load ${(live.reduce((a, f) => a + (f.par || 0), 0) / live.length).toFixed(1)} | deaths ${JSON.stringify(deaths0())}`);
};
report();
while (sim.day - d0 < +DAYS) {
  sim.advance(64);
  if (sim.day - keepDay > 0.02) { keepDay = sim.day; keeper(sim); }
  if (sim.day >= next) { next += +(process.env.EVERY || 2); report(); }
}
report(); process.exit(0);
