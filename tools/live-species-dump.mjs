// Dump one living adult's developmental genome per species from a snapshot, in the gallery's file format
// (gallery.html?file=...&scale=..), so the renderer can be checked on real evolved bodies.
// usage: node tools/live-species-dump.mjs <snapshot> <out.json> [perSpecies=1]
import { readFileSync, writeFileSync } from 'node:fs';
const [SNAP, OUT, PER = '1', ONLY = ''] = process.argv.slice(2);   // ONLY=bilateral: skip radial bodies
const { importSnapshot } = await import('../js/persist.js');
const { placeFinsTank } = await import('../js/evo/organism.js');
const sim = importSnapshot(readFileSync(SNAP, 'utf8')).sim;
placeFinsTank(sim);
const by = new Map();
for (const f of sim.biota.fish) { if (f.dead || !f.g?.dev || !f.mature || (ONLY === 'bilateral' && f.body?.radial)) continue; const l = by.get(f.sp) || []; if (l.length < +PER) { l.push(f); by.set(f.sp, l); } }
const out = [...by].flatMap(([sp, l]) => l.map(f => ({ label: `${sim.species.byId.get(sp).name} #${f.id} g${f.gen}`, dev: f.g.dev })));
writeFileSync(OUT, JSON.stringify(out, (k, v) => ArrayBuffer.isView(v) ? { f32: Array.from(v) } : v));
console.log('wrote', out.length, 'genomes');
