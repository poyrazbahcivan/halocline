// M0 sustainability check: population, generations, plankton and causes of death (with age class) every 5 days.
// usage: node tools/m0-check.mjs <root> <days> [seed] [overridesJSON] [noKeeper=1]
const [root = process.cwd(), DAYS = '60', SEED = '4127', OV = '{}', NOKEEP = '1'] = process.argv.slice(2);
const { Simulation } = await import(root + '/js/sim.js');
const { P } = await import(root + '/js/params.js');
const { keeper } = await import(root + '/js/keeper.js');
const { FOUNDERS } = await import(root + '/js/genome.js');
Object.assign(P, JSON.parse(OV));
const sim = new Simulation(+SEED), b = sim.biota, e = sim.env, F = e.f;
const mean = k => { let s = 0; for (const c of e.water) s += F[k][c]; return s / e.water.length; };
const deaths = new Map(); let restocks = 0;
const origKill = b.kill?.bind(b);
if (origKill) b.kill = (f, cause, ...r) => { const k = cause + (f.mature ? '' : '(juv)'); deaths.set(k, (deaths.get(k) || 0) + 1); return origKill(f, cause, ...r); };
const t0 = Date.now(); let next = 0;
while (sim.day < +DAYS) {
  sim.advance(64);
  if (NOKEEP !== '1') { const n = b.fish.length; keeper(sim); if (b.fish.length > n) restocks += b.fish.length - n; }
  if (sim.day >= next) {
    next += 5;
    const sp = {}; for (const f of b.fish) { const k = (FOUNDERS.find(d => d.spId === f.sp) || {}).key || 'sp' + f.sp; sp[k] = (sp[k] || 0) + 1; }
    const gmax = b.fish.reduce((m, f) => Math.max(m, f.gen), 0), juv = b.fish.filter(f => !f.mature).length;
    const grow = b.fish.filter(f => !f.mature && f.age > 5); const gr = grow.length ? grow.reduce((s, f) => s + f.M / f.Mmax, 0) / grow.length : 0;
    console.log(`d${sim.day.toFixed(0).padStart(3)} ${((Date.now() - t0) / 1000).toFixed(0)}s n=${b.fish.length} juv=${juv} eggs=${b.eggs.length} sp=${JSON.stringify(sp)} genmax=${gmax} juvM/Mmax=${gr.toFixed(3)} PHY=${mean('PHY').toFixed(2)} ZOO=${mean('ZOO').toFixed(2)} NO3=${mean('NO3').toFixed(1)} O2=${mean('O2').toFixed(0)} restock=${restocks}`);
    console.log(`      deaths: ${[...deaths].sort((a, b) => b[1] - a[1]).map(([k, n]) => k + ' ' + n).join(', ')}`);
  }
}
