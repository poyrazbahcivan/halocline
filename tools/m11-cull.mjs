// M11 stocking test (notebook 68): copy a snapshot with a fraction of the heterotrophic animals removed, evenly within
// every species (every k-th agent), corals (cap.symb > 0.5, the photosynthetic hosts) kept. The copy feeds
// tools/m11-validate.mjs, so GPP:R can be compared with the full tank (notebook 60). Never touches the live tank.
// usage: node tools/m11-cull.mjs <root> <in.json> <out.json> [keep=0.5]
import { readFileSync, writeFileSync } from 'node:fs';
const [root, IN, OUT, KEEP = '0.5'] = process.argv.slice(2);
const { importSnapshot, exportSnapshot } = await import(root + '/js/persist.js');
const sim = importSnapshot(readFileSync(IN, 'utf8')).sim, b = sim.biota, keep = +KEEP;
const bySp = new Map(); let corals = 0;
for (const f of b.fish) { if ((f.cap?.symb ?? 0) > 0.5) { corals++; continue; } const k = f.sp ?? f.species ?? 'x'; (bySp.get(k) || bySp.set(k, []).get(k)).push(f); }
const drop = new Set(); let acc = 0;
for (const list of bySp.values()) { acc = 0; for (const f of list) { acc += 1 - keep; if (acc >= 1) { acc -= 1; drop.add(f); } } }
const before = b.fish.length, repBefore = b.fish.reduce((s, f) => s + (f.nInd || 1), 0);
b.fish = b.fish.filter(f => !drop.has(f));
const repAfter = b.fish.reduce((s, f) => s + (f.nInd || 1), 0);
writeFileSync(OUT, exportSnapshot(sim));
console.log(`agents ${before} -> ${b.fish.length} (represented ${repBefore} -> ${repAfter}); corals kept ${corals}; species groups ${bySp.size}`);
