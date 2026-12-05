// Grow every founder body plan and print what its body can do (sanity check for develop + biomech + brain).
const root = process.argv[2] || process.cwd();
const { RNG } = await import(root + '/js/rng.js');
const { express } = await import(root + '/js/evo/genome.js');
const { develop, describe } = await import(root + '/js/evo/develop.js');
const { biomech, abilities } = await import(root + '/js/evo/biomech.js');
const { buildBrain, think, brainSize } = await import(root + '/js/evo/brain.js');
const { BODY_TEMPLATES, founderDevGenome } = await import(root + '/js/evo/founders.js');
const rng = new RNG(7);
for (const key of Object.keys(BODY_TEMPLATES)) {
  const g = founderDevGenome(key, rng), e = express(g), body = develop(e), c = biomech(body), br = buildBrain(e);
  const out = think(br, new Float32Array(br.nIn).fill(0.5), 0);
  console.log(`${key.padEnd(8)} ${describe(body)}`);
  console.log(`         M ${c.M.toFixed(2)} g  L ${(c.L * 1000).toFixed(0)} mm  swim ${c.swimBL.toFixed(2)}  walk ${c.walkBL.toFixed(2)}  sessile ${c.sessile.toFixed(2)}  gape ${c.gape.toFixed(2)}  diet ${c.diet.toFixed(2)}  filter ${c.filter.toFixed(2)}  sting ${c.sting.toFixed(2)}  armour ${c.armour.toFixed(2)}  pcrit ${c.pcrit.toFixed(0)}  metab ${c.metab.toFixed(2)}`);
  console.log(`         -> ${abilities(c)} | brain ${JSON.stringify(brainSize(br))} out[0..6] ${Array.from(out.slice(0, 7)).map(v => v.toFixed(2)).join(' ')}`);
}
