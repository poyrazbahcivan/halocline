// One-off migration (2026-12-05): re-derive body proportions (depth, width, tail) of living grown animals from their
// developmental genome with the current biomechanics, then re-derive dependent traits. Edits data/tank.json (keeps .bak).
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
const root = process.argv[2] || process.cwd(), file = root + '/data/tank.json';
const { importSnapshot, exportSnapshot } = await import(root + '/js/persist.js');
const { express } = await import(root + '/js/evo/genome.js');
const { develop } = await import(root + '/js/evo/develop.js');
const { biomech } = await import(root + '/js/evo/biomech.js');
const text = readFileSync(file, 'utf8'); copyFileSync(file, file + '.bak');
const { sim, snap } = importSnapshot(text);
let n = 0;
for (const f of sim.biota.fish) {
  if (!f.g.dev) continue;
  const c = biomech(develop(express(f.g.dev)));
  f.ph.depthR = c.depthR; f.ph.widthR = c.widthR; f.ph.caudal = c.caudal; f.cap = c;
  sim.biota.derive(f); n++;
}
const { v, savedAt, day, fish, gen, seed, params, pv, founders, graph, ...extra } = snap;
writeFileSync(file, exportSnapshot(sim, extra));
console.log(`re-derived ${n} bodies; day ${sim.day.toFixed(1)}`);
