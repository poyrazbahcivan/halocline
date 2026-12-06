// One-off migration (2026-12-05): re-settle living sessile animals so rock dwellers sit on the rock's front face.
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
const root = process.argv[2] || process.cwd(), file = root + '/data/tank.json';
const { importSnapshot, exportSnapshot } = await import(root + '/js/persist.js');
const text = readFileSync(file, 'utf8'); copyFileSync(file, file + '.bak');
const { sim, snap } = importSnapshot(text);
let n = 0; for (const f of sim.biota.fish) if (f.sessile) { const z = f.z; sim.biota.settle(f); if (f.z !== z) n++; }
const { v, savedAt, day, fish, gen, seed, params, pv, founders, graph, ...extra } = snap;
writeFileSync(file, exportSnapshot(sim, extra));
console.log(`moved ${n} rock dwellers to the rock face; day ${sim.day.toFixed(1)}`);
