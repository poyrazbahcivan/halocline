// Emergence test E1 (master plan K): do NEW, FUNCTIONAL organ types arise under selection?
// Population of migrated founder genomes (organ genes, js/evo/translate.migrateDev), capabilities from biomech2
// (geometry x tissue only). Regimes reward capabilities that no founder organ provides well:
//   drifter      stay up in the light without swimming: needs neutral buoyancy (no founder has a gas cavity) + symbionts
//   pump         filter feed while exposed surface is penalised (grazers, damage): favours an internal ciliated chamber
//   blind-light  an eyeless founder in a world where seeing pays: photoreceptor tissue must be recruited and cupped
// Organ types are discovered by DP-means clustering of organ descriptor vectors (organ.organVector); founder
// clusters are fixed at generation 0. PASS (per seed): a non-founder cluster held by > 20 % of the population,
// persisting >= PERSIST generations, whose ablation from the best individual drops its fitness by >= 15 % AND removes
// a capability held beyond 1.5x the founder maximum (functional novelty, not drift of a founder organ).
// CONTROL=1 disables shape and tissue drift (duplication, loss, rewiring remain): must do worse.
// usage: node tools/organ-sandbox.mjs <root> <regime> <generations> [pop] [seed]
const [root = process.cwd(), regime = 'drifter', G = '600', POP = '200', SEED = '1'] = process.argv.slice(2);
const CONTROL = !!process.env.CONTROL, PERSIST = +(process.env.PERSIST || 300), LAMBDA = +(process.env.LAMBDA || 1.1);
const { RNG } = await import(root + '/js/rng.js');
const { express, meiosis, mutate, Innovation, MUT } = await import(root + '/js/evo/genome.js');
const { develop, describe, portsOf } = await import(root + '/js/evo/develop.js');
const { biomech2, organDescriptors } = await import(root + '/js/evo/biomech2.js');
const { founderDevGenome } = await import(root + '/js/evo/founders.js');
const { migrateDev } = await import(root + '/js/evo/translate.js');
const { organVector, TISSUES } = await import(root + '/js/evo/organ.js');
if (CONTROL) { MUT.geoSigma = 0; MUT.tisSigma = 0; MUT.tisGain = 0; MUT.tisShift = 0; }

const rng = new RNG(+SEED), innov = new Innovation(5e6);

const R = {
  drifter: { founder: 'anemone', fit: (c, org) => 1.2 * c.symb * (1 - Math.min(1, c.negBuoy * 12)) + 1.5 * (1 - Math.min(1, c.negBuoy * 12)) - 2 * c.posBuoy - 0.5 * c.hold - 0.3 * Math.max(0, c.metab - 1) },
  pump: { founder: 'sponge', fit: (c, org) => 1.2 * c.filter + 0.6 * c.sessile - 0.6 * c.filterExt - 0.4 * Math.max(0, c.metab - 0.8) },   // external filter surface is grazed
  'blind-light': { founder: 'crab', strip: 'PHO', fit: (c, org) => 1.5 * c.vision + 0.6 * c.walkBL + 0.3 * c.armour - 0.3 * Math.max(0, c.metab - 1) },
}[regime];
if (!R) { console.error('unknown regime'); process.exit(1); }
const viable = c => (c.pcrit < 90 ? 1 : Math.exp(-(c.pcrit - 90) / 15));
const fitOf = (c, org) => R.fit(c, org) * viable(c) - (1 - viable(c)) - 0.8 * Math.max(0, c.metab - 1.2);
const make = g => { const e = express(g), body = develop(e), org = organDescriptors(body), c = biomech2(body, org); return { g, body, org, c, fit: fitOf(c, org) }; };

// founders: migrated genomes; blind-light strips every photoreceptor (tissue logit to the floor) so eyes are absent
const PHO = TISSUES.indexOf('PHO');
const founder = () => {
  const dev = migrateDev(founderDevGenome(R.founder, rng));
  if (R.strip) for (const h of [dev.a, dev.b]) for (const g of h) if (g.t === 'org') { g.tb[PHO] = -16; g.tt[PHO] = -16; }
  return dev;
};
let pop = Array.from({ length: +POP }, () => make(founder()));

// ---- organ-type observatory (DP-means; founder clusters frozen at generation 0)
const cents = [];                     // {v, founder, n, first, seenGens, label}
const dist2 = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return s; };
const assign = v => { let bi = -1, bd = LAMBDA * LAMBDA; for (let i = 0; i < cents.length; i++) { const d = dist2(v, cents[i].v); if (d < bd) { bd = d; bi = i; } } return bi; };
const label = v => {
  const tis = (o) => TISSUES.map((t, i) => [t, (v[13 + 2 * i] + v[14 + 2 * i]) / 2]).filter(x => x[1] > o).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const shape = [v[2] > 0.6 ? 'flat' : 'round', v[3] > 0.05 ? (v[4] ? `open cavity ${(v[3] * 100).toFixed(0)}%` : `closed cavity ${(v[3] * 100).toFixed(0)}%`) : '', v[5] > 0 ? 'jointed' : '', v[6] > 0 ? 'branched' : ''].filter(Boolean).join(' ');
  return `${shape} ${tis(0.06).join('+') || 'EPI'}`;
};
for (const p of pop) for (const d of p.org) { const v = organVector(d); if (assign(v) < 0) cents.push({ v, founder: true, label: label(v) }); }
const nFounder = cents.length;
// founder capability ceiling: functional novelty = an organ type whose removal takes away a capability the organism
// holds beyond 1.5x the best founder (+ a small absolute margin). Shape drift of a founder organ (legs that became
// thicker) can pass the cluster test but not this one.
const CAPK = Object.keys(pop[0].c).filter(k => typeof pop[0].c[k] === 'number' && !['metab', 'negBuoy', 'pcrit', 'partMass', 'mineralFrac', 'muscleFrac'].includes(k));
const fmax = Object.fromEntries(CAPK.map(k => [k, Math.max(...pop.map(p => p.c[k]))]));
function census(gen) {
  const held = new Map();                                     // cluster -> individuals holding it
  for (const p of pop) {
    p.clusters = new Set();
    for (const d of p.org) {
      const v = organVector(d); let k = assign(v);
      if (k < 0) { cents.push({ v: v.slice(), founder: false, first: gen, seen: [], label: label(v), n: 0 }); k = cents.length - 1; }
      else if (!cents[k].founder) { const c = cents[k]; c.n = (c.n || 0) + 1; for (let i = 0; i < v.length; i++) c.v[i] += (v[i] - c.v[i]) * 0.02; }
      p.clusters.add(k); d.cluster = k;
    }
    for (const k of p.clusters) held.set(k, (held.get(k) || 0) + 1);
  }
  for (const [k, n] of held) if (!cents[k].founder && n > pop.length * 0.2) cents[k].seen.push(gen);
  return held;
}
const ablate = (p, k) => { const org = p.org.filter(d => d.cluster !== k); return fitOf(biomech2(p.body, org), org); };

const gamete = p => { const h = meiosis(p.g, rng); mutate(h, rng, innov, portsOf); return h; };
const tourney = () => { let b = pop[rng.int(pop.length)]; for (let k = 0; k < 2; k++) { const o = pop[rng.int(pop.length)]; if (o.fit > b.fit) b = o; } return b; };
const t0 = Date.now(), every = Math.max(1, Math.floor(+G / 12));
let fit0 = null;
for (let gen = 0; gen <= +G; gen++) {
  const held = census(gen);
  if (gen % every === 0 || gen === +G) {
    pop.sort((a, b) => b.fit - a.fit);
    const best = pop[0], mean = pop.reduce((s, p) => s + p.fit, 0) / pop.length; if (fit0 === null) fit0 = mean;
    const novel = [...held].filter(([k, n]) => !cents[k].founder && n > pop.length * 0.05).sort((a, b) => b[1] - a[1]).slice(0, 4);
    console.log(`gen ${String(gen).padStart(4)}  fit mean ${mean.toFixed(3)} best ${best.fit.toFixed(3)}  clusters ${cents.length} (${nFounder} founder)  | ${describe(best.body)}`);
    console.log(`          best: symb ${best.c.symb.toFixed(2)} negBuoy ${best.c.negBuoy.toFixed(3)} gas ${best.c.gasFrac.toFixed(3)} filter ${best.c.filter.toFixed(2)} pump ${best.c.pump.toFixed(3)} vision ${best.c.vision.toFixed(2)} metab ${best.c.metab.toFixed(2)}`);
    for (const [k, n] of novel) console.log(`          new organ type #${k} "${cents[k].label}" in ${(n / pop.length * 100).toFixed(0)} % (since gen ${cents[k].first})`);
  }
  if (gen === +G) break;
  const next = [];
  while (next.length < pop.length) { const m = tourney(), f = tourney(); next.push(make({ a: gamete(m), b: gamete(f) })); }
  pop = next;
}
// verdict
pop.sort((a, b) => b.fit - a.fit);
const best = pop[0], meanEnd = pop.reduce((s, p) => s + p.fit, 0) / pop.length;
let pass = false;
// group the best individual's novel clusters by single linkage at 2 lambda: repeated copies of one invention that
// drifted apart (four slightly different eyes) are one organ type for the ablation test
const novelK = [...best.clusters].filter(k => !cents[k].founder), grp = new Map(novelK.map(k => [k, k]));
const root_ = k => grp.get(k) === k ? k : root_(grp.get(k));
for (const a of novelK) for (const b of novelK) if (a < b && dist2(cents[a].v, cents[b].v) < 4 * LAMBDA * LAMBDA) grp.set(root_(b), root_(a));
const groups = new Map(); for (const k of novelK) { const r = root_(k); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(k); }
const ablateSet = (p, ks) => { const org = p.org.filter(d => !ks.includes(d.cluster)); return fitOf(biomech2(p.body, org), org); };
const novelCaps = (p, ks) => { const org = p.org.filter(d => !ks.includes(d.cluster)), c2 = biomech2(p.body, org);
  return CAPK.filter(k => p.c[k] > 1.5 * fmax[k] + 0.02 && (p.c[k] - c2[k]) > 0.3 * (p.c[k] - fmax[k])); };
for (const [k, ks] of groups) {
  const c = cents[k];
  const span = Math.max(...ks.map(j => cents[j].seen.length ? cents[j].seen[cents[j].seen.length - 1] - cents[j].seen[0] : 0));
  const drop = (best.fit - ablateSet(best, ks)) / Math.max(1e-6, Math.abs(best.fit));
  const nc = novelCaps(best, ks);
  const ok = span >= Math.min(PERSIST, +G * 0.5) && drop >= 0.15 && nc.length > 0;
  console.log(`organ type #${k}${ks.length > 1 ? ` (+${ks.length - 1} variants)` : ''} "${c.label}": >20 % for ${span} generations, ablation fitness drop ${(drop * 100).toFixed(0)} %, new capability ${nc.map(q => `${q} ${best.c[q].toFixed(3)} (founder max ${fmax[q].toFixed(3)})`).join(', ') || 'none'}${ok ? '  QUALIFIES' : ''}`);
  if (ok) pass = true;
}
for (const d of best.org) if (d.Vc > 0 || d.ft[TISSUES.indexOf('PHO')] > 0.02) console.log(`  best has: ${d.r.open ? 'open' : 'closed'} cavity ${(d.r.hollow * 100).toFixed(0)} %, len ${d.r.len.toFixed(3)} BL, lining LIN ${(d.fm[TISSUES.indexOf('LIN')] * 100).toFixed(0)} %, CIL ${(d.fm[TISSUES.indexOf('CIL')] * 100).toFixed(0)} %, PHO tip ${(d.ft[TISSUES.indexOf('PHO')] * 100).toFixed(0)} %  (type #${d.cluster} "${cents[d.cluster].label}")`);
console.log(`mean fitness ${fit0.toFixed(3)} -> ${meanEnd.toFixed(3)}  ${CONTROL ? '(CONTROL: no shape/tissue drift)' : ''}`);
console.log(`E1 ${regime} seed ${SEED}: ${pass ? 'PASS' : 'no qualifying new organ type'}   time ${((Date.now() - t0) / 1000).toFixed(0)} s`);
