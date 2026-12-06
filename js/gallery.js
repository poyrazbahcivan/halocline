// Body-plan gallery (developer view): one adult of every body template, or ?pop=<n> evolved bodies from the sandbox
// regime ?evolve=benthic|filter|hunter&gens=N, posed in a row on the sand. Verifies the appendage renderer.
import { Simulation } from './sim.js';
import { Renderer } from './render.js';
import { LX, LY, LZ } from './terrain.js';
import { BODY_TEMPLATES, founderDevGenome } from './evo/founders.js';
import { express, meiosis, mutate } from './evo/genome.js';
import { migrateDev } from './evo/translate.js';
import { FOUNDERS, founderGenome } from './genome.js';
import { develop, portsOf, describe } from './evo/develop.js';
import { biomech } from './evo/biomech.js';
const q = new URLSearchParams(location.search);
const sim = new Simulation(+(q.get('seed') || 4127));
const b = sim.biota, rng = sim.rng;
if (q.has('days')) { const d = +q.get('days'); while (sim.day < d) sim.advance(64); }
const proto = b.fish.find(f => f.sp === b.fish[0].sp);
const per = +(q.get('n') || 1);
let geno = q.has('live') ? [] : Object.keys(BODY_TEMPLATES).flatMap(k => Array.from({ length: per }, () => ({ key: k, dev: founderDevGenome(k, rng) })));
// ?file=data/gallery/x.json: evolved bodies dumped by tools/evo-sandbox.mjs (DUMP=...), for renderer regression images
if (q.has('file')) {
  const list = JSON.parse(await (await fetch(q.get('file'))).text(), (k, v) => v && v.f32 ? Float32Array.from(v.f32) : v);
  const pick = q.get('pick'); geno = list.filter(e => !pick || e.label.includes(pick)).slice(0, +(q.get('max') || 12)).map(e => ({ key: e.label, dev: e.dev }));
}
if (q.has('organs')) geno = geno.map(g => ({ ...g, dev: migrateDev(g.dev) }));   // P1: draw the same bodies as organ genomes
const only = q.get('only'); if (only) geno = geno.filter(g => only.split(',').includes(g.key));
if (!q.has('live')) b.fish.length = 0; if (!q.has('plants')) b.plants.length = 0;
const n = geno.length;
geno.forEach((g, i) => {
  const k = FOUNDERS.findIndex(d => d.key === g.key);
  const gg = k >= 0 ? founderGenome(FOUNDERS[k], rng, sim.pools[k]) : { a: proto.g.a, b: proto.g.b }; gg.dev = g.dev;
  const x = 0.5 + (LX - 1.0) * (n === 1 ? 0.5 : i / (n - 1)), z = LZ * (0.3 + 0.25 * ((i * 0.618) % 1));
  const f = b.makeFish(gg, proto.sp, x, 0, z, 1, 0, 0, 0, 0);
  f.M = f.Mmax * 0.9; f.L = b.lengthOf(f);
  const scale = +(q.get('scale') || 3); f.L *= scale;           // enlarge for inspection
  f.y = sim.ter.sandAt(f.x, f.z) + (f.body?.radial ? f.L * 0.42 : (f.benthic || f.sessile ? f.L * 0.12 : 0.08));
  f.yaw = q.has('yaw') ? +q.get('yaw') : 0.6; f.pitch = 0; f.mature = true; f.U = 0.01;
  if (f.sessile) b.settle(f);
  b.fish.push(f); f.label = g.key + ': ' + f.bodyPlan;
});
const r = new Renderer(document.querySelector('#gl'), sim);
const fx = q.has('live') ? LX / 2 : b.fish.reduce((s, f) => s + f.x, 0) / b.fish.length, fy = q.has('live') ? LY * 0.45 : b.fish.reduce((s, f) => s + f.y, 0) / b.fish.length;
Object.assign(r.cam, { tx: fx, ty: +(q.get('ty') || fy), tz: LZ * 0.42, yaw: +(q.get('cyaw') || 0), pitch: +(q.get('cp') || 0.12), zoom: +(q.get('zoom') || 1.6) });
sim.env.lightLevel = 1;
document.querySelector('#l').textContent = b.fish.map(f => f.label).join('\n');
let last = performance.now();
const loop = now => { const dt = (now - last) / 1000; last = now; for (const f of b.fish) f.phase += dt * 4; r.render(dt); requestAnimationFrame(loop); };
requestAnimationFrame(loop);
window.gallery = { sim, r };
