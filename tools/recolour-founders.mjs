// One-off migration: give living founder-generation invertebrates and corals in a saved tank their species' colour
// morphs (added 2026-12-05). Edits data/tank.json in place (keeps a .bak). Stop the engine first.
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
const root = process.argv[2] || process.cwd(), file = root + '/data/tank.json';
const { importSnapshot, exportSnapshot } = await import(root + '/js/persist.js');
const { FOUNDERS, L } = await import(root + '/js/genome.js');
const text = readFileSync(file, 'utf8'); copyFileSync(file, file + '.bak');
const { sim, snap } = importSnapshot(text);
const rng = sim.rng; let n = 0;
for (const f of sim.biota.fish) {
  const fd = FOUNDERS.find(d => d.spId === f.sp && d.morphs); if (!fd || f.gen > 0) continue;
  const m = rng.pick(fd.morphs);
  for (const h of [f.g.a, f.g.b]) { h[L.hue] = m[0]; h[L.hue2] = m[1]; h[L.sat] = m[2]; h[L.lum] = m[3]; h[L.finHue] = m[1]; }
  Object.assign(f.ph, { hue: m[0], hue2: m[1], sat: m[2], lum: m[3], finHue: m[1] }); f.colony = undefined; n++;
}
const { v, savedAt, day, fish, gen, seed, params, pv, founders, graph, ...extra } = snap;
writeFileSync(file, exportSnapshot(sim, extra));
console.log(`recoloured ${n} founders; day ${sim.day.toFixed(1)}`);
