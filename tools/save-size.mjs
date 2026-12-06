// Save-size audit: which parts of the tank account for the snapshot's bytes.
// usage: node tools/save-size.mjs <snapshot>
import { readFileSync } from 'node:fs';
const { importSnapshot, encode } = await import('../js/persist.js');
const sim = importSnapshot(readFileSync(process.argv[2], 'utf8')).sim, B = sim.biota;
const sz = o => JSON.stringify(encode(o)).length / 1e6;
const row = (k, mb) => console.log(k.padEnd(34), mb.toFixed(1).padStart(7), 'MB');
for (const k of Object.keys(sim)) { const v = sim[k]; if (v && typeof v === 'object' && v !== sim.ter) { const s = sz(v); if (s > 1) row('sim.' + k, s); } }
for (const k of Object.keys(B)) { const v = B[k]; if (v && typeof v === 'object') { const s = sz(v); if (s > 1) row('biota.' + k, s); } }
const fish = B.fish.filter(f => !f.dead), keyTot = new Map();
for (const f of fish.slice(0, 60)) for (const k of Object.keys(f)) { const v = f[k]; if (v && typeof v === 'object') keyTot.set(k, (keyTot.get(k) || 0) + sz(v)); }
console.log('per animal (mean of 60), top fields:');
[...keyTot].sort((a, b) => b[1] - a[1]).slice(0, 10).forEach(([k, s]) => row('  fish.' + k, s / 60 * 1000 / 1000 * 1000 / 1000 * 1000)); // KB
if (B.eggs?.length) { const e = B.eggs.slice(0, 60), kt = new Map(); for (const f of e) for (const k of Object.keys(f)) { const v = f[k]; if (v && typeof v === 'object') kt.set(k, (kt.get(k) || 0) + sz(v)); } console.log('eggs', B.eggs.length, 'top fields (KB each):'); [...kt].sort((a, b) => b[1] - a[1]).slice(0, 6).forEach(([k, s]) => row('  egg.' + k, s / e.length * 1000)); }
const g = fish.find(f => f.g?.dev); if (g) { const h = [...g.g.dev.a, ...g.g.dev.b], types = {}; for (const x of h) types[x.t] = (types[x.t] || 0) + 1; console.log('example genome genes', h.length, types); }
