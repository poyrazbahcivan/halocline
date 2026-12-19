// Population audit of a saved tank: agents vs represented individuals (super-individuals), biomass and sessile share
// per species, and per water section when the tank has several. usage: node tools/snap-pop.mjs <snapshot.json>
import { readFileSync } from 'node:fs';
const R = new URL('..', import.meta.url).pathname;
const { importSnapshot } = await import(R + 'js/persist.js');
const sim = importSnapshot(readFileSync(process.argv[2], 'utf8')).sim, F = sim.biota.fish.filter(f => !f.dead);
const nm = id => sim.species.get(id)?.name?.split(' (')[0] || id;
const by = new Map();
for (const f of F) { const r = by.get(f.sp) || { agents: 0, ind: 0, mass: 0, sessile: 0 }; r.agents++; r.ind += f.nInd || 1; r.mass += (f.nInd || 1) * f.M; if (f.sessile) r.sessile++; by.set(f.sp, r); }
const tot = [...by.values()].reduce((t, r) => ({ agents: t.agents + r.agents, ind: t.ind + r.ind, mass: t.mass + r.mass }), { agents: 0, ind: 0, mass: 0 });
console.log(`day ${sim.day.toFixed(1)} · sections ${sim.envs ? sim.envs.length : 1} · agents ${tot.agents} · individuals ${tot.ind} · biomass ${tot.mass.toFixed(0)} g`);
for (const [id, r] of [...by].sort((a, b) => b[1].ind - a[1].ind)) console.log(`  ${nm(id).padEnd(26)} ind ${String(r.ind).padStart(5)}  agents ${String(r.agents).padStart(4)}  ${(r.mass).toFixed(0).padStart(6)} g  mean ${(r.mass / r.ind).toFixed(2)} g${r.sessile ? `  sessile ${r.sessile}` : ''}`);
