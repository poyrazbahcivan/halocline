// M8 check: generate the founder radiation (P.radiation) and test every lineage's body against its template:
// it must grow, keep the template's way of life (sessile vs mobile, filter feeding, symbionts) and get a
// finite set of capabilities; then report the spread of size, swimming and defence within each clade.
// usage: node tools/m8-radiation.mjs <root> [days=0] [seed=4127]   (days > 0 also founds a radiation tank and runs it)
const [root = process.cwd(), DAYS = '0', SEED = '4127'] = process.argv.slice(2);
const { RNG } = await import(root + '/js/rng.js');
const { P } = await import(root + '/js/params.js');
const { express } = await import(root + '/js/evo/genome.js');
const { develop } = await import(root + '/js/evo/develop.js');
const { biomech } = await import(root + '/js/evo/biomech.js');
const { founderDevGenome, templateOf } = await import(root + '/js/evo/founders.js');
const { FOUNDERS, founderDivergence } = await import(root + '/js/genome.js');
const { ensureRadiation } = await import(root + '/js/evo/radiation.js');
P.radiation = 1; ensureRadiation();
const rng = new RNG(7), caps = new Map(), bad = [];
for (const F of FOUNDERS) {
  let c; try { c = biomech(develop(express(founderDevGenome(F.key, rng)))); } catch (e) { bad.push(`${F.key}: ${e.message}`); continue; }
  const fin = Object.entries(c).filter(([, v]) => typeof v === 'number' && !Number.isFinite(v)).map(([k]) => k);
  if (fin.length) bad.push(`${F.key}: non-finite ${fin.join(',')}`);
  caps.set(F.key, c);
}
const tpls = FOUNDERS.slice(0, 17).map(f => f.key);
console.log(`lineages ${FOUNDERS.length} (templates 17), unique names ${new Set(FOUNDERS.map(f => f.genus + ' ' + f.epithet)).size}, genera ${new Set(FOUNDERS.map(f => f.genus)).size}`);
console.log('clade      n  sessile-ok  M range g        swimBL range   filter  symb   armour  maxDiverg');
for (const t of tpls) {
  const L = FOUNDERS.filter(f => templateOf(f.key) === t), c0 = caps.get(t), cs = L.map(f => caps.get(f.key)).filter(Boolean);
  const same = cs.filter(c => (c.sessile > 0.5) === (c0.sessile > 0.5)).length, rg = k => { const v = cs.map(c => c[k] || 0); return `${Math.min(...v).toFixed(2)}-${Math.max(...v).toFixed(2)}`; };
  const flagChange = (k) => cs.filter(c => ((c[k] || 0) > 0.3) !== ((c0[k] || 0) > 0.3)).length;
  console.log(`${t.padEnd(10)} ${String(L.length).padStart(2)}  ${same}/${cs.length}`.padEnd(26) + `${rg('M').padEnd(16)} ${rg('swimBL').padEnd(14)} ${flagChange('filter')}chg   ${flagChange('symb')}chg   ${rg('armour').padEnd(10)} ${Math.max(...L.map(f => founderDivergence(f.key, t))).toFixed(0)} My`);
}
console.log(bad.length ? 'PROBLEMS:\n  ' + bad.join('\n  ') : 'all bodies grew with finite capabilities');
if (+DAYS > 0) {
  const { Simulation } = await import(root + '/js/sim.js');
  const sim = new Simulation(+SEED), b = sim.biota, d0 = sim.day, t0 = Date.now();
  const lin = () => { const s = new Set(); for (const f of b.fish) if (!f.dead) s.add(f.sp); return s.size; };
  console.log(`day 0: animals ${b.fish.length}, species ${lin()}`);
  let next = d0 + 5;
  while (sim.day < d0 + +DAYS) { sim.advance(64); if (sim.day >= next) { next += 5; console.log(`day ${(sim.day - d0).toFixed(0)}: animals ${b.fish.filter(f => !f.dead).length}, species alive ${lin()}, births ${b.births}, ${((sim.day - d0) / ((Date.now() - t0) / 3.6e6)).toFixed(1)} d/h`); } }
}
