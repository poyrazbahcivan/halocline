// M5 check: body capabilities of the filter-feeder / soft-coral founders, then a fresh-tank run with per-species counts
// and the defence each body gets against a typical fish predator.
// usage: node tools/m5-check.mjs <root> [days=0] [seed=4127]
const [root = process.cwd(), DAYS = '0', SEED = '4127'] = process.argv.slice(2);
const { RNG } = await import(root + '/js/rng.js');
const { express } = await import(root + '/js/evo/genome.js');
const { develop } = await import(root + '/js/evo/develop.js');
const { biomech } = await import(root + '/js/evo/biomech.js');
const { founderDevGenome } = await import(root + '/js/evo/founders.js');
const { Simulation } = await import(root + '/js/sim.js');
const { FOUNDERS } = await import(root + '/js/genome.js');
const rng = new RNG(7);
const keys = ['sponge', 'anemone', 'acropora', 'softcoral', 'zoanthid', 'tunicate', 'bivalve'];
const pred = { cap: { bite: 0.8 } };
console.log('key       M(g)  sessile filter symb  sting venom armour deter  defence  metab buildC mineral');
const sim = new Simulation(+SEED), b = sim.biota;
for (const k of keys) {
  const c = biomech(develop(express(founderDevGenome(k, rng))));
  console.log(`${k.padEnd(9)} ${c.M.toFixed(1).padStart(5)} ${c.sessile.toFixed(2).padStart(7)} ${c.filter.toFixed(2).padStart(6)} ${c.symb.toFixed(2).padStart(5)} ${c.sting.toFixed(2).padStart(6)} ${c.venom.toFixed(2).padStart(5)} ${c.armour.toFixed(2).padStart(6)} ${c.deter.toFixed(2).padStart(5)} ${b.defence({ cap: c }, pred).toFixed(2).padStart(8)} ${c.metab.toFixed(2).padStart(6)} ${c.buildCost.toFixed(2).padStart(6)} ${c.mineralFrac.toFixed(2).padStart(6)}`);
}
const count = () => { const o = {}; for (const f of b.fish) { const fd = FOUNDERS.find(d => d.spId === f.sp); const k = fd ? fd.key : 'other'; o[k] = (o[k] || 0) + 1; } return o; };
const onRock = k => { const l = b.fish.filter(f => (FOUNDERS.find(d => d.spId === f.sp) || {}).key === k); return l.length ? (l.filter(f => sim.env.sampleIdx(sim.ter.sdf, f.x / 0.03125 - 0.5, f.y / 0.03125 - 0.5) < 0.05 && f.y > sim.ter.sandAt(f.x, f.z) + 0.02).length + '/' + l.length) : '0'; };
console.log('day 0 counts', JSON.stringify(count()));
console.log('on rock (above sand) at day 0:', ['softcoral', 'zoanthid', 'tunicate', 'bivalve'].map(k => k + ' ' + onRock(k)).join(', '));
let next = 5;
while (sim.day < +DAYS) { sim.advance(64); if (sim.day >= next) { next += 5; const e = sim.env, F = e.f; let nit = 0; for (const c of e.water) nit += F.NO3[c]; console.log(`d${sim.day.toFixed(0)} n=${b.fish.length} ${JSON.stringify(count())} NO3=${(nit / e.water.length).toFixed(1)}`); } }
if (+DAYS > 0) { const fe = {}; for (const f of b.fish) { const k = (FOUNDERS.find(d => d.spId === f.sp) || {}).key; if (['softcoral','zoanthid','tunicate','bivalve','sponge'].includes(k)) { const a = fe[k] || (fe[k] = { n: 0, M: 0, ate: 0, E: 0, ready: 0 }); a.n++; a.M += f.M / f.Mmax; a.E += f.E / b.reserveCap(f); } } console.log('M/Mmax and reserve fill:', JSON.stringify(Object.fromEntries(Object.entries(fe).map(([k, a]) => [k, [(a.M / a.n).toFixed(2), (a.E / a.n).toFixed(2)]])))); }
