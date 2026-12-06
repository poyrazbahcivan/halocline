// P4 stage 2 (shadow) check: chemoreception from organs (js/evo/sense.js) against physics and literature.
// Loads a snapshot copy, switches it to organ genomes if needed, runs a few hours so the odour fields fill, then:
//  1. receptor census: animals with CHE organs, receptor size a, tuning centres;
//  2. concentrations the animals actually meet (mol/L) vs K_D and the Berg-Purcell floor;
//  3. Berg-Purcell scaling: relative noise ~ a^-1/2 and c^-1/2 (exact by construction, checked numerically);
//  4. detection: share of nose-bearing animals whose tuned level is above noise (SNR > 1);
//  5. tropotaxis: a synthetic point source in a still tank; paired virtual noses (lateral separation 1 cm) at
//     random positions 3-30 cm away: the sign of the left-right difference points to the source (pass > 0.7, no
//     noise) and the noisy reading still does better than chance (pass > 0.55);
//  6. null control: the same with the source removed: sign agreement ~0.5.
// usage: node tools/p4-chemo-check.mjs <snapshot> [hours=4]
import { readFileSync } from 'node:fs';
const { importSnapshot } = await import('../js/persist.js');
const { migrateTank } = await import('../js/evo/organism.js');
const { express } = await import('../js/evo/genome.js');
const { develop } = await import('../js/evo/develop.js');
const { organDescriptors, biomech2 } = await import('../js/evo/biomech2.js');
const { nosesOf, chemoInputs, tunedConc, bergPurcell, receptor, K_D } = await import('../js/evo/sense.js');
const { emitOdour, odourStep, NOD } = await import('../js/env-signal.js');
const { P } = await import('../js/params.js');
const { RNG } = await import('../js/rng.js');
const { DX, NX, NY, N } = await import('../js/terrain.js');
const sim = importSnapshot(readFileSync(process.argv[2], 'utf8')).sim, env = sim.env;
if (!P.organGenomes) migrateTank(sim);
const d0 = sim.day; while (sim.day - d0 < (+(process.argv[3] || 4)) / 24) sim.advance(64);
const rng = new RNG(7), gauss = () => rng.gauss();
let fails = 0; const check = (ok, s) => { console.log((ok ? 'PASS ' : 'FAIL ') + s); if (!ok) fails++; };
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : NaN; };

// 1. census
const live = sim.biota.fish.filter(f => !f.dead && f.g?.dev);
for (const f of live) { const body = develop(express(f.g.dev)), org = organDescriptors(body); f._n = nosesOf(org, f.L, biomech2(body, org).widthR || 0.2); }
const withN = live.filter(f => f._n.length);
const as = withN.flatMap(f => f._n.map(n => n.a * 1000)), mus = withN.flatMap(f => f._n.map(n => n.mu));
console.log(`animals ${live.length}, with chemoreceptor organs ${withN.length} (${new Set(withN.map(f => f.sp)).size} species); receptor size a (mm) p10 ${q(as, .1).toFixed(2)} median ${q(as, .5).toFixed(2)} p90 ${q(as, .9).toFixed(2)}; tuning centres median ${q(mus, .5).toFixed(2)} range ${q(mus, 0).toFixed(2)}-${q(mus, 1).toFixed(2)}`);
check(withN.length > 0, 'some animals carry chemoreceptor organs');

// 2. concentrations met
const cs = withN.flatMap(f => f._n.map(n => tunedConc(env, f.x, f.y, n.mu))).filter(c => c > 0);
console.log(`tuned concentration at the animals (mol/L): p10 ${q(cs, .1).toExponential(1)} median ${q(cs, .5).toExponential(1)} p90 ${q(cs, .9).toExponential(1)}  (K_D ${K_D.toExponential(0)}; fish amino-acid thresholds 1e-9..1e-7, Hara 1994)`);
check(cs.length > 0 && q(cs, .5) > 1e-14 && q(cs, .5) < 1e-5, 'concentrations lie in a physically plausible window (1e-14..1e-5 M)');

// 3. Berg-Purcell scaling
const r1 = bergPurcell(1e-3, 1e-10), r4 = bergPurcell(4e-3, 1e-10), rc = bergPurcell(1e-3, 4e-10);
console.log(`Berg-Purcell rel. noise a=1 mm c=1e-10 M: ${r1.toFixed(3)}; a x4 -> x${(r4 / r1).toFixed(2)} (theory 0.50); c x4 -> x${(rc / r1).toFixed(2)} (theory 0.50)`);
check(Math.abs(r4 / r1 - 0.5) < 0.01 && Math.abs(rc / r1 - 0.5) < 0.01, 'counting noise falls as 1/sqrt(size) and 1/sqrt(concentration)');

// 4. detection of the odour actually present
let det = 0, tot = 0;
for (const f of withN) for (const e of chemoInputs(f._n, env, f, null)) { tot++; const c = K_D * e.level / Math.max(1e-9, 1 - e.level); if (c > 0 && bergPurcell(f._n[0].a, c) < 1) det++; }
console.log(`receptor genes above the counting-noise floor: ${det}/${tot}`);

// 5-6. tropotaxis around a synthetic source in still water (flow and existing odour removed on a scratch copy)
function tropo(withSource) {
  const O = env.odour.slice(), u = env.u.slice(), v = env.v.slice();
  env.odour.fill(0); env.u.fill(0); env.v.fill(0);
  const sx = 1.5, sy = 0.7, sc = env.cellAt(sx, sy);
  for (let t = 0; t < 60; t++) { if (withSource) emitOdour(env, sc, 0.8, 0.05); odourStep(env, 1, 10); }   // 10 min of release
  let ok = 0, okN = 0, n = 0;
  const nose = [{ S: 3e-6, a: 1e-3, mu: 0.8, x: 0.5, side: -1, fwd: 0, lat: -0.005 }, { S: 3e-6, a: 1e-3, mu: 0.8, x: 0.5, side: 1, fwd: 0, lat: 0.005 }];
  for (let k = 0; k < 400; k++) {
    const d = 0.03 + 0.27 * rng.f(), th = rng.f() * 2 * Math.PI, x = sx + d * Math.cos(th), y = sy + d * Math.sin(th) * 0.5;
    if (x < 0.05 || x > 2.95 || y < 0.05 || y > 1.35 || env.solid[env.cellAt(x, y)]) continue;
    const f = { x, y, yaw: rng.f() < 0.5 ? Math.PI / 2 : -Math.PI / 2 };   // facing +z or -z: lateral axis lies along x
    const want = Math.sign((sx - x) * -Math.sin(f.yaw)); if (!want) continue;
    const e = chemoInputs(nose, env, f, null)[0], eN = chemoInputs(nose, env, f, gauss)[0];
    n++; ok += e.diff ? (Math.sign(e.diff) === want ? 1 : 0) : 0.5; okN += eN.diff ? (Math.sign(eN.diff) === want ? 1 : 0) : 0.5;   // ties count half
  }
  env.odour.set(O); env.u.set(u); env.v.set(v);
  return { det: ok / n, noisy: okN / n, n };
}
const ts = tropo(true), tc = tropo(false);
console.log(`tropotaxis, source: sign correct ${(ts.det * 100).toFixed(0)} % noiseless, ${(ts.noisy * 100).toFixed(0)} % with counting + plume noise (n ${ts.n}); control (no source): ${(tc.noisy * 100).toFixed(0)} %`);
check(ts.det > 0.7, 'left-right difference points up the gradient (noiseless > 70 %)');
check(ts.noisy > 0.55, 'noisy pair still beats chance (> 55 %)');
check(Math.abs(tc.noisy - 0.5) < 0.12 || tc.n === 0, 'null control near chance');
console.log(fails ? `P4 CHEMO CHECK: ${fails} FAIL` : 'P4 CHEMO CHECK PASS');
process.exit(fails ? 1 : 0);
