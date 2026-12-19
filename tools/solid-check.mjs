// Notebook 69: how many animals are inside the drawn rock, and how many body pairs overlap, before and after a run
// with solid bodies. usage: node tools/solid-check.mjs <snapshot.json> [steps=600] [solid=1]
import { readFileSync } from 'node:fs';
const { importSnapshot } = await import('../js/persist.js');
const { P } = await import('../js/params.js');
const { rock3d } = await import('../js/rock3d.js');
const [snap, STEPS = '600', SOLID = '1'] = process.argv.slice(2);
const sim = importSnapshot(readFileSync(snap, 'utf8')).sim; P.solidBodies = +SOLID;
const B = sim.biota;
function census(label) {
  const R = rock3d(sim.ter); let inRock = 0, inRockSess = 0, deep = 0, pairs = 0, worst = 0;
  for (const f of B.fish) {
    const r = B.bodyR(f), a = Math.max(0, 0.5 * f.L - r), ax = B.bodyAxis(f); let d = -1;
    for (let s = -1; s <= 1; s++) d = Math.max(d, R.depth(f.x + ax[0] * a * s, f.y + ax[1] * a * s, f.z + ax[2] * a * s, 0));
    if (d > 0.002) { inRock++; if (f.sessile) inRockSess++; if (d > 0.02) deep++; }
  }
  // overlapping pairs: sample-sphere test (3 spheres a body), O(n^2) on a 5 cm grid
  const F = B.fish.filter(f => !f.dead), cell = new Map(), key = (x, y) => Math.floor(x / 0.1) + ',' + Math.floor(y / 0.1);
  for (const f of F) { const k = key(f.x, f.y); (cell.get(k) || cell.set(k, []).get(k)).push(f); }
  for (const f of F) {
    const cx = Math.floor(f.x / 0.1), cy = Math.floor(f.y / 0.1), rf = B.bodyR(f);
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const o of cell.get((cx + i) + ',' + (cy + j)) || []) {
      if (o.id <= f.id || (f.sessile && o.sessile)) continue;
      const d = Math.hypot(o.x - f.x, o.y - f.y, o.z - f.z), ov = rf + B.bodyR(o) - d;
      if (ov > 0.002) { pairs++; worst = Math.max(worst, ov); }
    }
  }
  console.log(`${label}: animals ${F.length} · in rock ${inRock} (settled ${inRockSess}, deeper than 2 cm ${deep}) · overlapping centre pairs ${pairs} (worst ${(worst * 1000).toFixed(0)} mm)`);
}
census('before');
const t0 = Date.now(); sim.advance(+STEPS);
census(`after ${STEPS} steps (solid ${SOLID}, ${((Date.now() - t0) / +STEPS).toFixed(1)} ms/step)`);
if (process.env.LIST) {
  const R = rock3d(sim.ter);
  for (const f of B.fish) {
    const r = B.bodyR(f), a = Math.max(0, 0.5 * f.L - r), ax = B.bodyAxis(f); let d = -1;
    for (let s = -1; s <= 1; s++) d = Math.max(d, R.depth(f.x + ax[0] * a * s, f.y + ax[1] * a * s, f.z + ax[2] * a * s, 0));
    if (d > 0.002) console.log(JSON.stringify({ id: f.id, L: +f.L.toFixed(3), x: +f.x.toFixed(3), y: +f.y.toFixed(3), z: +f.z.toFixed(3), d: +d.toFixed(3), sess: !!f.sessile, ben: !!f.benthic, radial: !!(f.body && f.body.radial), nInd: f.nInd || 1, front: +R.front(f.x, f.y).toFixed(3), back: +R.back(f.x, f.y).toFixed(3), sd: +sim.env.sampleIdx(sim.ter.sdf, f.x / 0.03125 - 0.5, f.y / 0.03125 - 0.5).toFixed(3) }));
  }
}
