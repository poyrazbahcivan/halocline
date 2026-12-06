// One-off migration (2026-12-05): drawn tail-fin size of living grown bodies from their caudal fin gene (see biomech).
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
const root = process.argv[2] || process.cwd(), file = root + '/data/tank.json';
const { importSnapshot, exportSnapshot } = await import(root + '/js/persist.js');
const text = readFileSync(file, 'utf8'); copyFileSync(file, file + '.bak');
const { sim, snap } = importSnapshot(text);
let n = 0;
for (const f of sim.biota.fish) {
  if (!f.body) continue;
  const c = 0.1 + 0.3 * f.body.parts.filter(p => p.k === 1 && p.x > 0.65).reduce((m, p) => Math.max(m, p.p[0]), 0);
  f.ph.caudal = c; if (f.cap) f.cap.caudal = c; n++;
}
const { v, savedAt, day, fish, gen, seed, params, pv, founders, graph, ...extra } = snap;
writeFileSync(file, exportSnapshot(sim, extra));
console.log(`fixed ${n} tails; day ${sim.day.toFixed(1)}`);
