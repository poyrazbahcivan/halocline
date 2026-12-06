// M3 acceptance: herbivore removal -> algal phase shift (turf up, coralline algae down; Hughes 1994, Mumby 2006).
// usage: node tools/m3-herbivore.mjs <root> <snapshot.json> <days> control|removal
import { readFileSync } from 'node:fs';
const [root = process.cwd(), snapPath, DAYS = '30', MODE = 'control'] = process.argv.slice(2);
const { importSnapshot } = await import(root + '/js/persist.js');
const { sim } = importSnapshot(readFileSync(snapPath, 'utf8'));
if (process.env.HALO_P) { const { P } = await import(root + '/js/params.js'); Object.assign(P, JSON.parse(process.env.HALO_P)); }   // parameter overrides for sensitivity runs
const b = sim.biota, bn = sim.benthos;
// grazers = anything that took turf recently (flow 'turf' > 0) or plant-leaning diets on the bed
const grazer = f => f.ph.diet < 0.55 && !f.sessile;
if (MODE === 'removal') { let n = 0; for (const f of b.fish) if (grazer(f)) { f.dead = true; n++; } b.fish = b.fish.filter(f => !f.dead); console.log('removed grazers', n); }
const d0 = sim.day;
const cover = () => { const t = bn.totals(); let tc = 0, a = 0; for (let k = 0; k < bn.n; k++) { tc += Math.min(1, bn.turf[k] / 220) * bn.area[k]; a += bn.area[k]; } return { turf: tc / a, cca: t.ccaCover, def: t.def }; };
for (let k = 0; k <= +DAYS; k += 5) {
  while (sim.day < d0 + k) { sim.advance(64); if (MODE === 'removal') { for (const f of b.fish) if (grazer(f) && !f.dead) f.dead = true; b.fish = b.fish.filter(f => !f.dead); } }
  const c = cover(); console.log(`${MODE} day+${k} turf ${(c.turf * 100).toFixed(1)}% cca ${(c.cca * 100).toFixed(1)}% turfDefence ${c.def.toFixed(3)} grazers ${b.fish.filter(grazer).length}`);
}
