// M8 founding-run diagnosis: found the radiation tank (P.radiation) and log, each day, animals, deaths by cause,
// births, O2 / NH3-N / NO2 extremes in the water, food in the water column, and the heaviest-hit clades.
// usage: node tools/m8-diagnose.mjs <root> [days=12] [seed=4127] [maxFish|-] [save.json]
const [root = process.cwd(), DAYS = '12', SEED = '4127', MAXF, SAVE] = process.argv.slice(2);
const { P } = await import(root + '/js/params.js');
const { ensureRadiation } = await import(root + '/js/evo/radiation.js');
// PRE="name=value,..." sets parameters before founding (e.g. PRE=radCount=6)
for (const kv of (process.env.PRE || '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); if (!(k in P)) throw new Error('unknown param ' + k); P[k] = +v; }
P.radiation = 1; ensureRadiation(); if (MAXF && MAXF !== '-') P.maxFish = +MAXF;
const { Simulation } = await import(root + '/js/sim.js');
const { keeper } = await import(root + '/js/keeper.js');
const { FOUNDERS } = await import(root + '/js/genome.js');
const { exportSnapshot } = await import(root + '/js/persist.js');
const { writeFileSync } = await import('node:fs');
const sim = new Simulation(+SEED), b = sim.biota, env = sim.env, F = env.f, d0 = sim.day;
let keepDay = sim.day, last = { ...b.deaths }, lastB = b.births ?? 0;
const ext = k => { let lo = Infinity, hi = -Infinity, s = 0, n = 0; for (let c = 0; c < F[k].length; c++) { if (env.solid?.[c]) continue; const v = F[k][c]; lo = Math.min(lo, v); hi = Math.max(hi, v); s += v; n++; } return [lo, s / n, hi]; };
console.log(`day 0: agents ${b.fish.length}, individuals ${b.fish.reduce((a, f) => a + (f.nInd || 1), 0)}, maxFish ${P.maxFish}`);
for (let day = 1; day <= +DAYS; day++) {
  while (sim.day < d0 + day) { sim.advance(64); if (sim.day - keepDay > 0.02) { keepDay = sim.day; keeper(sim); } }
  const live = b.fish.filter(f => !f.dead), dd = {};
  for (const k in b.deaths) { const v = b.deaths[k] - (last[k] || 0); if (v) dd[k] = v; }
  last = { ...b.deaths };
  const o2 = ext('O2'), nh = ext('NH4'), no2 = ext('NO2'), phy = ext('PHY'), zoo = ext('ZOO'), det = ext('DET');
  const starving = live.filter(f => (f.E ?? 1) <= 0 || f.stress === '').length;
  const lin = new Set(live.map(f => f.sp)), tpl = new Set(live.filter(f => (sim.species.get(f.sp)?.founder) && FOUNDERS.findIndex(x => x.spId === f.sp) < 17).map(f => f.sp));
  console.log(`day ${day}: animals ${live.length} · lineages ${lin.size} (templates ${tpl.size}) · deaths ${JSON.stringify(dd)} · births ${(b.births ?? 0) - lastB} · O2 min/mean ${o2[0].toFixed(0)}/${o2[1].toFixed(0)} µM · NH4 max ${nh[2].toFixed(1)} · NO2 max ${no2[2].toFixed(2)} · PHY ${phy[1].toFixed(2)} ZOO ${zoo[1].toFixed(2)} DET ${det[1].toFixed(1)} · stress ${JSON.stringify(live.reduce((m, f) => (f.stress && (m[f.stress] = (m[f.stress] || 0) + 1), m), {}))}`);
  lastB = b.births ?? 0;
  if (!live.length) break;
}
if (SAVE) { writeFileSync(SAVE, exportSnapshot(sim)); console.log('saved', SAVE); }
