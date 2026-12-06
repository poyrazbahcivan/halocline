// Evolvability test for the developmental genome (ROADMAP M1): can selection turn one body plan into another?
// A sexual population (meiosis + mutation of the developmental genome, no ecology) is selected on what its
// bodies can do. Fitness comes only from biomechanics; the genome has to invent the structures.
//
// usage: node tools/evo-sandbox.mjs <root> <regime> <generations> [pop] [seed] [founder]
//   regimes: benthic  (walk on the bed, armour; swimming does not help)
//            filter   (sit still and filter feed; moving costs)
//            hunter   (fast swimmer with a big gape and good eyes)
const [root = process.cwd(), regime = 'benthic', G = '400', POP = '300', SEED = '1', FOUNDER = 'prima'] = process.argv.slice(2);
const { RNG } = await import(root + '/js/rng.js');
const { express, meiosis, mutate, Innovation, KIND } = await import(root + '/js/evo/genome.js');
const { develop, describe, portsOf, morphVector } = await import(root + '/js/evo/develop.js');
const { biomech, abilities } = await import(root + '/js/evo/biomech.js');
const { founderDevGenome } = await import(root + '/js/evo/founders.js');

const rng = new RNG(+SEED), innov = new Innovation(1000);
const FIT = {
  benthic: c => c.walkBL * 1.0 + c.armour * 1.2 + 0.3 * c.graze - 0.15 * c.swimBL - 0.3 * Math.max(0, c.metab - 1),
  filter: c => c.filter * 1.2 + c.sessile * 1.0 + 0.4 * c.hold - 0.2 * (c.swimBL + c.walkBL) - 0.4 * Math.max(0, c.metab - 0.8),
  hunter: c => c.swimBL * 0.25 + c.gape * 2 + c.vision * 0.8 + 0.4 * c.carn - 0.5 * c.armour,
}[regime];
if (!FIT) { console.error('unknown regime'); process.exit(1); }

// viability in any regime: it must breathe (P_crit below ambient-ish O2) and be able to find food (some sense)
const viable = c => (c.pcrit < 90 ? 1 : Math.exp(-(c.pcrit - 90) / 15)) * Math.min(1, 0.2 + (c.vision + c.chemo * 2 + c.mechano * 0.3));
const make = g => { const e = express(g), body = develop(e), c = biomech(body); return { g, body, c, fit: FIT(c) * viable(c) - (1 - viable(c)) - 0.8 * Math.max(0, c.metab - 1) }; };   // every regime pays its energy bill
let pop = Array.from({ length: +POP }, () => make(founderDevGenome(FOUNDER, rng)));
const v0 = morphVector(pop[0].body);
const events = new Map();
const gamete = p => { const h = meiosis(p.g, rng); for (const e of mutate(h, rng, innov, portsOf)) events.set(e, (events.get(e) || 0) + 1); return h; };
const tourney = () => { let b = pop[rng.int(pop.length)]; for (let k = 0; k < 2; k++) { const o = pop[rng.int(pop.length)]; if (o.fit > b.fit) b = o; } return b; };
const t0 = Date.now();
const DUMP = process.env.DUMP, dump = [];
const kinds0 = new Set(); for (const p of pop) for (const k of p.body.modKinds) kinds0.add(KIND[k]);
const novel = new Map();                              // part kinds absent from the founders, held by > 5 % of the population
for (let gen = 0; gen <= +G; gen++) {
  if (gen % Math.max(1, Math.floor(+G / 8)) === 0 || gen === +G) {
    pop.sort((a, b) => b.fit - a.fit);
    const best = pop[0], mean = pop.reduce((s, p) => s + p.fit, 0) / pop.length;
    const kinds = new Map(); for (const p of pop) for (const k of p.body.modKinds) kinds.set(KIND[k], (kinds.get(KIND[k]) || 0) + 1);
    const dist = pop.reduce((s, p) => { const v = morphVector(p.body); let d = 0; for (let i = 0; i < v.length; i++) d += (v[i] - v0[i]) ** 2; return s + Math.sqrt(d); }, 0) / pop.length;
    // disparity (Foote 1993): mean distance of individuals from the population's morphospace centroid
    const vs = pop.map(p => morphVector(p.body)), cen = new Array(vs[0].length).fill(0);
    for (const v of vs) for (let i = 0; i < v.length; i++) cen[i] += v[i] / vs.length;
    const disp = vs.reduce((s, v) => { let d = 0; for (let i = 0; i < v.length; i++) d += (v[i] - cen[i]) ** 2; return s + Math.sqrt(d); }, 0) / vs.length;
    for (const [k, n] of kinds) if (!kinds0.has(k) && n > pop.length * 0.05) { const t = novel.get(k) || { first: gen, seen: 0 }; t.seen++; t.last = gen; novel.set(k, t); }
    console.log(`gen ${String(gen).padStart(4)}  fit mean ${mean.toFixed(2)} best ${best.fit.toFixed(2)}  distance from founder ${dist.toFixed(2)}  disparity ${disp.toFixed(3)}  genes ${best.g.a.length}`);
    console.log(`          best: ${describe(best.body)} -> ${abilities(best.c)}`);
    console.log(`          part kinds present (individuals): ${[...kinds].map(([k, n]) => k + ':' + n).join(' ')}`);
    // gallery dump (P0): the best body and 3 random ones at each checkpoint, for renderer regression images
    if (DUMP) { dump.push({ label: `${regime} g${gen} best`, dev: best.g }); for (let k = 0; k < 3; k++) dump.push({ label: `${regime} g${gen} r${k}`, dev: pop[rng.int(pop.length)].g }); }
  }
  const next = [];
  while (next.length < pop.length) { const m = tourney(), f = tourney(); next.push(make({ a: gamete(m), b: gamete(f) })); }
  pop = next;
}
console.log(`\nstructural mutation events (all gametes): ${[...events].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([e, n]) => `${e} ×${n}`).join('; ')}`);
console.log(`new part kinds (> 5 % of population): ${[...novel].map(([k, t]) => `${k} first gen ${t.first}, still present at gen ${t.last} (${t.seen} samples)`).join('; ') || 'none'}`);
console.log(`time ${((Date.now() - t0) / 1000).toFixed(0)} s`);
if (DUMP) {   // typed arrays as {f32: [...]}: js/gallery.js revives them
  const { writeFileSync } = await import('node:fs');
  writeFileSync(DUMP, JSON.stringify(dump, (k, v) => ArrayBuffer.isView(v) ? { f32: Array.from(v) } : v));
  console.log(`gallery dump: ${dump.length} bodies -> ${DUMP}`);
}
