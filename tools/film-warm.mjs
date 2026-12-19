// Warm a film tank to a clock hour once (solid bodies on), so every render pass starts in the right light at once.
// usage: node tools/film-warm.mjs <in.json> <out.json> <hour>
import { readFileSync, writeFileSync } from 'node:fs';
const { importSnapshot, exportSnapshot } = await import('../js/persist.js');
const { P } = await import('../js/params.js');
const [inp, out, H] = process.argv.slice(2);
const got = importSnapshot(readFileSync(inp, 'utf8')), sim = got.sim;
P.solidBodies = 1;
const hour = () => ((sim.day % 1) + 1) % 1 * 24, t0 = Date.now();
let n = 0;
while (Math.abs(((hour() - +H) + 36) % 24 - 12) > 0.08 && n < 9000) { sim.advance(16); n += 16; if (n % 640 === 0) console.log(`step ${n} hour ${hour().toFixed(2)} ${((Date.now() - t0) / n).toFixed(0)} ms/step`); }
sim.advance(120);
writeFileSync(out, exportSnapshot(sim, got.snap && got.snap.gen != null ? { gen: got.snap.gen } : {}));
console.log(`warm: ${n + 120} steps, day ${sim.day.toFixed(3)}, hour ${hour().toFixed(2)}, animals ${sim.biota.fish.length}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
