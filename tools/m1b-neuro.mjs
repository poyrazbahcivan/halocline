// ROADMAP M1b acceptance: "Behaviour complexity (network size, distinct behavioural modes) increases under
// predation pressure in A/B runs."
//
// Two arms evolve from the SAME founder population in a fast deterministic 2D arena. Each individual's evolving
// brain (js/evo/brain.js, the same network the reef uses) controls a body for short episodes. Inputs and outputs
// carry the same meaning as biota.decide(): hunger, prey (proximity of the nearest food), threat (proximity of
// the predator), pain, bias ... in; drives forage/flee/school/mate/explore/rest/vigour out. As in the reef, the
// brain picks a behavioural mode and the body does the steering (forage -> toward nearest food in sight, flee ->
// away from the threat, explore -> persistent wandering heading, rest -> hold still, vigour -> speed).
//   Arm A (predation): a predator wanders, then chases when it sees the animal; being caught ends the episode.
//   Arm B (control)  : identical arena, no predator.
// Fitness = energy gathered + 0.5 * fraction of the episode survived. Selection is on this only (no cost of brain
// size beyond the movement energy bill), so any growth of the network has to pay for itself through behaviour.
//
// Behavioural modes are measured two ways:
//  * probe repertoire: each brain is run on a fixed battery of input situations (food near/far, threat near/far,
//    hungry/sated, pain ...); we count the distinct dominant drives it produces (1..6), and the number of distinct
//    whole response patterns in the population (patterns held by >= 5 % of individuals).
//  * visited modes: distinct dominant drives actually used during evaluation episodes.
//
// usage: node tools/m1b-neuro.mjs <root> [generations=400] [pop=200] [seed=1] [episodes=3] [nseeds=4] [founder=prima] [catchP=1] [predSpeed=0.8]
//   catchP = probability that contact (within CATCH) captures the animal on a given step; predSpeed = predator speed / VMAX.
//   Used for the survivable-predation variant: calibrated on fitness only (see DEVELOPING/report), never on complexity.
//   seeds seed, seed+1, ... are run one after another (single process). Default run is a few minutes on one core.
const [root = process.cwd(), G_ = '400', POP_ = '200', SEED_ = '1', EPI_ = '3', NSEEDS_ = '4', FOUNDER = 'prima', CATCHP_ = '1', PREDV_ = '0.8'] = process.argv.slice(2);
const CATCHP = +CATCHP_, PREDV = +PREDV_;
const G = +G_, POP = +POP_, SEED0 = +SEED_, EPI = +EPI_, NSEEDS = +NSEEDS_;
const { RNG } = await import(root + '/js/rng.js');
const { express, meiosis, mutate, Innovation } = await import(root + '/js/evo/genome.js');
const { portsOf } = await import(root + '/js/evo/develop.js');
const { buildBrain, think, brainSize } = await import(root + '/js/evo/brain.js');
const { founderDevGenome } = await import(root + '/js/evo/founders.js');

const IN = Object.fromEntries(['hunger', 'prey', 'threat', 'crowd', 'mate', 'hypoxia', 'thermal', 'light', 'height', 'size', 'health', 'pain', 'clock', 'bias'].map((n, i) => [n, i]));
const LABELS = ['forage', 'flee', 'school', 'mate', 'explore', 'rest'];
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

// ---------------------------------------------------------------- arena
const T = 200, VMAX = 0.02, SIGHT = 0.35, PRED_SIGHT = 0.6, PRED_V = PREDV * VMAX, CATCH = 0.03, NFOOD = 8, BITE = 0.12;

function episode(brain, seed, predator, stats) {
  const r = new RNG(seed);                                  // same seed for everyone in a generation (common random numbers)
  let x = r.range(0.2, 0.8), y = r.range(0.2, 0.8), hd = r.range(0, 6.283), E = 0.6, gathered = 0, alive = T;
  const fx = [], fy = [];
  for (let i = 0; i < NFOOD; i++) { fx.push(r.f()); fy.push(r.f()); }
  let px = r.f() < 0.5 ? 0.05 : 0.95, py = r.range(0.1, 0.9), phd = r.range(0, 6.283);
  const inp = new Float32Array(Math.max(256, brain.nIn)), seen = stats ? stats.seen : null;
  let ate = 0, pain = 0;
  for (let t = 0; t < T; t++) {
    // sense
    let bi = -1, bd = 1e9;
    for (let i = 0; i < NFOOD; i++) { const d = Math.hypot(fx[i] - x, fy[i] - y); if (d < bd) { bd = d; bi = i; } }
    const sees = bd < SIGHT;
    let td = 1e9; if (predator) td = Math.hypot(px - x, py - y);
    inp.fill(0, 0, brain.nIn);
    inp[IN.hunger] = clamp(1 - E, 0, 1);
    inp[IN.prey] = sees ? clamp(1 - bd / SIGHT, 0, 1) : 0.15;
    inp[IN.threat] = predator && td < SIGHT ? clamp(1 - td / SIGHT, 0, 1) : 0;
    inp[IN.pain] = predator && td < 0.08 ? 1 : 0;
    inp[IN.health] = 1; inp[IN.clock] = Math.sin(t * 0.05); inp[IN.bias] = 1;
    const out = think(brain, inp, clamp(ate * 50, 0, 1) - inp[IN.pain]);
    const dr = [0, 0, 0, 0, 0, 0, 0];
    for (let o = 0; o < 7; o++) dr[o] = 0.5 * (out[o] + 1);
    if (!(inp[IN.threat] > 0)) dr[1] *= 0.2;                 // same gating as biota.decide
    dr[3] = 0;                                              // no mates in the arena
    let bm = 0; for (let k = 1; k < 6; k++) if (dr[k] > dr[bm]) bm = k;
    if (seen) seen.add(bm);
    // act: blend of mode vectors
    hd += r.gauss() * 0.25;
    let vx = 0, vy = 0;
    if (sees) { const d = bd + 1e-9; vx += dr[0] * (fx[bi] - x) / d; vy += dr[0] * (fy[bi] - y) / d; }
    else { vx += dr[0] * 0.3 * Math.cos(hd); vy += dr[0] * 0.3 * Math.sin(hd); }
    if (predator && td < SIGHT) { const d = td + 1e-9; vx += dr[1] * 1.5 * (x - px) / d; vy += dr[1] * 1.5 * (y - py) / d; }
    vx += dr[4] * Math.cos(hd); vy += dr[4] * Math.sin(hd);
    const vm = Math.hypot(vx, vy);
    const sp = vm > 1e-6 ? VMAX * (0.15 + 0.85 * dr[6]) * (1 - 0.9 * dr[5]) * Math.min(1, vm) : 0;
    if (vm > 1e-6) { x = clamp(x + sp * vx / vm, 0, 1); y = clamp(y + sp * vy / vm, 0, 1); }
    E -= 0.0025 + 0.012 * (sp / VMAX) ** 2;
    // eat
    ate = 0;
    if (sees && bd < 0.03) { ate = BITE; E = Math.min(1, E + BITE); gathered += BITE; fx[bi] = r.f(); fy[bi] = r.f(); }
    if (E <= 0) { alive = t; break; }
    // predator
    if (predator) {
      if (td < PRED_SIGHT) { px += PRED_V * (x - px) / (td + 1e-9); py += PRED_V * (y - py) / (td + 1e-9); }
      else { phd += r.gauss() * 0.3; px = clamp(px + 0.5 * PRED_V * Math.cos(phd), 0, 1); py = clamp(py + 0.5 * PRED_V * Math.sin(phd), 0, 1); }
      if (Math.hypot(px - x, py - y) < CATCH && r.f() < CATCHP) { alive = t; break; }
    }
  }
  return gathered + 0.5 * alive / T;
}

// ---------------------------------------------------------------- probes
const PROBES = [];
for (const hunger of [0.1, 0.9]) for (const prey of [0.15, 0.7, 1]) for (const threat of [0, 0.4, 0.9]) for (const pain of (threat > 0.8 ? [0, 1] : [0]))
  PROBES.push({ hunger, prey, threat, pain });
// mutual information (bits) between situation class (food in sight x threat present x hungry, 8 classes, equal weight)
// and the chosen mode. High = behaviour depends on context; zero = same response everywhere (specialisation).
function situationMI(pattern) {
  const cls = PROBES.map(p => (p.prey > 0.5 ? 4 : 0) + (p.threat > 0 ? 2 : 0) + (p.hunger > 0.5 ? 1 : 0));
  const joint = Array.from({ length: 8 }, () => new Float64Array(6)), cn = new Float64Array(8);
  pattern.forEach((m, i) => { joint[cls[i]][m]++; cn[cls[i]]++; });
  const pm = new Float64Array(6); let mi = 0;
  for (let c = 0; c < 8; c++) for (let m = 0; m < 6; m++) { joint[c][m] = cn[c] ? joint[c][m] / cn[c] / 8 : 0; pm[m] += joint[c][m]; }
  for (let c = 0; c < 8; c++) for (let m = 0; m < 6; m++) { const j = joint[c][m]; if (j > 0) mi += j * Math.log2(j / (pm[m] * 0.125)); }
  return mi;
}
function probe(brain) {
  const inp = new Float32Array(Math.max(256, brain.nIn)), pattern = [];
  for (const p of PROBES) {
    brain.a.fill(0); brain.mavg = 0;
    let out;
    for (let k = 0; k < 4; k++) {                           // let recurrent activity settle
      inp.fill(0, 0, brain.nIn); inp[IN.hunger] = p.hunger; inp[IN.prey] = p.prey; inp[IN.threat] = p.threat; inp[IN.pain] = p.pain; inp[IN.health] = 1; inp[IN.bias] = 1;
      out = think(brain, inp, 0);
    }
    const dr = Array.from(out).slice(0, 6).map(v => 0.5 * (v + 1));
    if (!(p.threat > 0)) dr[1] *= 0.2;
    dr[3] = 0;
    let bm = 0; for (let k = 1; k < 6; k++) if (dr[k] > dr[bm]) bm = k;
    pattern.push(bm);
  }
  pattern.mi = situationMI(pattern);
  return pattern;
}

// ---------------------------------------------------------------- evolution
function makeInd(g) { const genes = express(g); return { g, genes, size: null, fit: 0, visited: 0 }; }
function evaluate(ind, gen, predator, rngSeedBase) {
  const seen = new Set();
  let f = 0;
  for (let e = 0; e < EPI; e++) f += episode(buildBrain(ind.genes), rngSeedBase + gen * 1009 + e * 31 + 7, predator, { seen });
  ind.fit = f / EPI; ind.visited = seen.size;
}
function summarize(pop) {
  let neu = 0, syn = 0, pl = 0, rep = 0, vis = 0, mi = 0; const pats = new Map();
  for (const ind of pop) {
    const b = buildBrain(ind.genes), s = brainSize(b);
    neu += s.neurons; syn += s.synapses; pl += s.plastic; vis += ind.visited;
    const pat = probe(b); rep += new Set(pat).size; mi += pat.mi;
    const key = pat.join(''); pats.set(key, (pats.get(key) || 0) + 1);
  }
  const n = pop.length;
  const common = [...pats.values()].filter(c => c >= 0.05 * n).length;
  return { neurons: neu / n, synapses: syn / n, plastic: pl / n, repertoire: rep / n, patterns: common, mi: mi / n, visited: vis / n, fit: pop.reduce((s, p) => s + p.fit, 0) / n };
}
const fmt = s => `fit ${s.fit.toFixed(2)}  neurons ${s.neurons.toFixed(2)} synapses ${s.synapses.toFixed(1)} plastic ${s.plastic.toFixed(1)}  probe-modes ${s.repertoire.toFixed(2)} patterns(>=5%) ${s.patterns}  MI ${s.mi.toFixed(2)}b  visited ${s.visited.toFixed(2)}`;

function runArm(name, predator, founders, seed) {
  const rng = new RNG(seed * 7919 + (predator ? 1 : 2)), innov = new Innovation(1000);
  let pop = founders.map(g => makeInd(structuredClone(g)));
  const gamete = p => { const h = meiosis(p.g, rng); mutate(h, rng, innov, portsOf); return h; };
  const tourney = () => { let b = pop[rng.int(pop.length)]; for (let k = 0; k < 2; k++) { const o = pop[rng.int(pop.length)]; if (o.fit > b.fit) b = o; } return b; };
  const log = [], every = Math.max(1, Math.floor(G / 8));
  for (let gen = 0; gen <= G; gen++) {
    for (const ind of pop) evaluate(ind, gen, predator, seed * 100003);
    if (gen % every === 0 || gen === G) { const s = summarize(pop); s.gen = gen; log.push(s); console.log(`  [${name}] gen ${String(gen).padStart(4)}  ${fmt(s)}`); }
    if (gen === G) break;
    const next = [];
    while (next.length < pop.length) next.push(makeInd({ a: gamete(tourney()), b: gamete(tourney()) }));
    pop = next;
  }
  return log;
}

const t0 = Date.now(), results = [];
console.log(`M1b neuro acceptance: predator catchP ${CATCHP} speed ${PREDV}, founder ${FOUNDER}, ${G} generations, pop ${POP}, ${EPI} episodes/individual, seeds ${SEED0}..${SEED0 + NSEEDS - 1}`);
for (let s = SEED0; s < SEED0 + NSEEDS; s++) {
  const frng = new RNG(s);
  const founders = Array.from({ length: POP }, () => founderDevGenome(FOUNDER, frng));   // identical start for both arms
  console.log(`seed ${s}`);
  const A = runArm('A predator', true, founders, s), B = runArm('B control ', false, founders, s);
  results.push({ A: A[A.length - 1], B: B[B.length - 1], A0: A[0] });
}

// ---------------------------------------------------------------- verdict
// final-generation comparison per seed; criterion: A exceeds B on network size (neurons + synapses) AND on
// behavioural modes (probe repertoire AND visited modes), with the mean difference > 0 and A ahead in a majority of seeds.
console.log('\n=== final generation, A (predator) vs B (control); founder generation in brackets ===');
const keys = [['neurons', 'neurons'], ['synapses', 'synapses'], ['plastic', 'plastic synapses'], ['repertoire', 'probe modes/indiv'], ['patterns', 'distinct patterns'], ['mi', 'context MI (bits)'], ['visited', 'visited modes'], ['fit', 'fitness']];
// paired statistics across seeds (one-sided, H1: A > B): exact sign test, exact Wilcoxon signed-rank (midranks,
// enumerated over all sign patterns), and a bootstrap 95 % CI (2000 resamples, fixed seed) of the mean difference
function signP(d) { const nz = d.filter(x => x !== 0), n = nz.length, k = nz.filter(x => x > 0).length; let p = 0, c = 1; for (let i = 0; i <= n; i++) { if (i >= k) p += c; c = c * (n - i) / (i + 1); } return n ? p / 2 ** n : 1; }
function wilcoxP(d) {
  const nz = d.filter(x => x !== 0), n = nz.length; if (!n) return 1;
  const idx = nz.map((x, i) => i).sort((a, b) => Math.abs(nz[a]) - Math.abs(nz[b])), rk2 = new Array(n);   // doubled midranks (integers)
  for (let i = 0; i < n;) { let j = i; while (j + 1 < n && Math.abs(nz[idx[j + 1]]) === Math.abs(nz[idx[i]])) j++; for (let q = i; q <= j; q++) rk2[idx[q]] = i + j + 2; i = j + 1; }
  const obs = nz.reduce((s, x, i) => s + (x > 0 ? rk2[i] : 0), 0);
  let ge = 0; for (let m = 0; m < 1 << n; m++) { let w = 0; for (let i = 0; i < n; i++) if (m >> i & 1) w += rk2[i]; if (w >= obs) ge++; }
  return ge / 2 ** n;
}
function bootCI(d) { const br = new RNG(12345), ms = []; for (let b = 0; b < 2000; b++) { let s = 0; for (let i = 0; i < d.length; i++) s += d[br.int(d.length)]; ms.push(s / d.length); } ms.sort((a, b) => a - b); return [ms[50], ms[1949]]; }
const sig = [];
for (const [k, label] of keys) {
  const mA = results.reduce((s, r) => s + r.A[k], 0) / results.length, mB = results.reduce((s, r) => s + r.B[k], 0) / results.length, m0 = results.reduce((s, r) => s + r.A0[k], 0) / results.length;
  const d = results.map(r => r.A[k] - r.B[k]), wins = d.filter(x => x > 0).length, ps = signP(d), pw = wilcoxP(d), [lo, hi] = bootCI(d);
  if (ps < 0.05 || pw < 0.05) sig.push(`${label} (sign ${ps.toFixed(3)}, wilcoxon ${pw.toFixed(3)})`);
  console.log(`${label.padEnd(18)} A ${mA.toFixed(2).padStart(7)} B ${mB.toFixed(2).padStart(7)} (start ${m0.toFixed(2)}) A-B ${(mA - mB >= 0 ? '+' : '') + (mA - mB).toFixed(2)} CI95 [${lo.toFixed(2)}, ${hi.toFixed(2)}]  wins ${wins}/${results.length}  p(sign) ${ps.toFixed(3)}  p(wilcoxon) ${pw.toFixed(3)}`);
}
console.log(`significant at p < 0.05 (A > B, either test): ${sig.join('; ') || 'none'}`);
const passOn = k => { const d = results.reduce((s, r) => s + r.A[k] - r.B[k], 0); return d > 0 && results.filter(r => r.A[k] > r.B[k]).length * 2 > results.length; };
const size = passOn('synapses') && passOn('neurons');
const modes = passOn('repertoire') && passOn('visited');   // both measures must favour A (pattern count is informational)
console.log(`network size increases under predation: ${size}   behavioural modes increase under predation: ${modes}`);
console.log(`M1b ACCEPTANCE: ${size && modes ? 'PASS' : size || modes ? 'PARTIAL' : 'NOT MET'}   (${results.length} seeds, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
