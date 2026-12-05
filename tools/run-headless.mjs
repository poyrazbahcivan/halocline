const [root, days, ov, seed] = [process.argv[2], +process.argv[3], JSON.parse(process.argv[4]||'{}'), +(process.argv[5]||4127)];
const { P } = await import(root+'/js/params.js');
Object.assign(P, ov);
const { Simulation } = await import(root+'/js/sim.js');
const sim = new Simulation(seed, 0); Object.assign(P, ov); if (process.argv[6]) sim.applyPreset(process.argv[6]);
let next=0; const t0=Date.now();
while (sim.day < days) { sim.advance(64); if (sim.day>=next){ next+=10; const d=sim.env.diag, F=sim.biota.fish;
  const gens={}; for(const f of F) gens[f.gen]=(gens[f.gen]||0)+1;
  const sp=sim.species.list.filter(s=>s.extinct===null).map(s=>s.name.split(' ')[0].slice(0,4)+'='+s.count).join(' ');
  console.log(`d${sim.day.toFixed(0)} ${((Date.now()-t0)/1000)|0}s n=${F.length} [${sp}] gens=${JSON.stringify(gens)} O2=${d.minO2.toFixed(0)} pH=${d.pH.toFixed(2)} NH3=${d.NH3.toFixed(2)} NO3=${(d.NO3||0).toFixed(1)} chl=${d.chl.toFixed(2)} spp=${sim.species.list.length}`); } }
for (const e of sim.events.filter(e=>!['keeper'].includes(e.type)).slice(-15)) console.log(e.day.toFixed(1), e.type, e.text.slice(0,140));
