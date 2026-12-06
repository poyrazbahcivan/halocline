// P2: migrated genomes (module genes -> organ genes, translate.migrateDev) must develop into bodies whose biomech2
// capabilities equal the shadow translation of the original body, and must mutate/breed/express without errors.
// usage: node tools/organ-migrate-check.mjs <root>
const root = process.argv[2];
const { RNG } = await import(root + '/js/rng.js');
const { BODY_TEMPLATES, founderDevGenome } = await import(root + '/js/evo/founders.js');
const { express, meiosis, mutate, Innovation } = await import(root + '/js/evo/genome.js');
const { develop, portsOf, describe } = await import(root + '/js/evo/develop.js');
const { biomech2 } = await import(root + '/js/evo/biomech2.js');
const { migrateDev } = await import(root + '/js/evo/translate.js');
const { buildBrain } = await import(root + '/js/evo/brain.js');
const CAPS = ['swimBL', 'walkBL', 'hold', 'gape', 'bite', 'sting', 'filter', 'symb', 'vision', 'chemo', 'pcrit', 'armour', 'metab', 'venom', 'burrow'];
const rng = new RNG(5), innov = new Innovation(1e6);
let worst = 0, n = 0, ev = 0, ports = 0;
for (const key of Object.keys(BODY_TEMPLATES)) for (let k = 0; k < 3; k++) {
  // homozygous comparison: heterozygotes legitimately differ (organ alleles average in tissue-logit space, i.e. a
  // geometric mean of tissue fractions, where old module alleles averaged linearly)
  const d0 = founderDevGenome(key, rng), dev = { a: d0.a, b: d0.a }, mig = migrateDev(dev);
  const a = biomech2(develop(express(dev))), b = biomech2(develop(express(mig)));
  for (const c of CAPS) { const e = Math.abs(a[c] - b[c]) / (Math.abs(a[c]) + 0.02); if (e > worst) { worst = e; console.log(`  worst so far: ${key}.${c} shadow ${a[c].toFixed(4)} migrated ${b[c].toFixed(4)}`); } }
  // breed a few generations with mutation pressure x5
  let g = mig;
  for (let t = 0; t < 30; t++) { const h1 = meiosis(g, rng), h2 = meiosis(g, rng); for (const h of [h1, h2]) ev += mutate(h, rng, innov, portsOf, 5).length; g = { a: h1, b: h2 }; }
  const e = express(g), body = develop(e), br = buildBrain(e), cap = biomech2(body);
  for (const c of CAPS) if (!Number.isFinite(cap[c])) throw new Error(`${key}: ${c} not finite after mutation`);
  ports += br.nIn + br.nOut; n++;
  if (k === 0) console.log(`${key.padEnd(10)} ${describe(body)}  | ${br.nIn} in / ${br.nOut} out`);
}
console.log(`${n} founders migrated; worst capability difference shadow vs migrated ${(worst * 100).toFixed(2)} %; ${ev} mutation events; mean ports ${(ports / n).toFixed(1)}`);
console.log(worst < 0.05 ? 'MIGRATION PASS' : 'MIGRATION FAIL');
