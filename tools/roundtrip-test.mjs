const root=process.argv[2];
const { Simulation } = await import(root+'/js/sim.js');
const { exportSnapshot, importSnapshot } = await import(root+'/js/persist.js');
const sim = new Simulation(4127, 0); while (sim.day < 3) sim.advance(64);
let t=Date.now(); const txt = exportSnapshot(sim); const te=Date.now()-t; t=Date.now(); const { sim: copy } = importSnapshot(txt); const ti=Date.now()-t;
console.log('MB', (txt.length/1e6).toFixed(1), 'export ms', te, 'import ms', ti);
for (let i=0;i<200;i++){ sim.advance(64); copy.advance(64); }
const sig = s => [s.day.toFixed(6), s.biota.fish.length, s.biota.eggs.length, s.env.diag.T.toFixed(6), s.biota.fish.slice(0,5).map(f=>f.x.toFixed(6)).join(',')].join('|');
console.log(sig(sim)===sig(copy) ? 'IDENTICAL' : 'DIVERGED\n'+sig(sim)+'\n'+sig(copy));
