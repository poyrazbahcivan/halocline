// P4 stage 1 (shadow) check: physical vision (js/evo/sense.js) vs the current scripted perception radius.
// Loads a snapshot copy, switches it to organ genomes (organism.migrateTank), runs briefly, then for every animal:
// eyes from its organs, detection range of a reference target (3 cm animal, tank-mean reflectance) in its cell.
// Fits K so the median ratio to the current radius f.visR is 1, then reports agreement and the physical responses
// the scripted radius lacks or fakes: target size (Aksnes & Utne: r ~ sqrt(A) in clear water), light, turbidity.
// usage: node tools/p4-vision-check.mjs <snapshot>
import { readFileSync } from 'node:fs';
const { importSnapshot } = await import('../js/persist.js');
const { migrateTank } = await import('../js/evo/organism.js');
const { express } = await import('../js/evo/genome.js');
const { develop } = await import('../js/evo/develop.js');
const { organDescriptors } = await import('../js/evo/biomech2.js');
const { eyesOf, visualRange, reflectance } = await import('../js/evo/sense.js');
const sim = importSnapshot(readFileSync(process.argv[2], 'utf8')).sim, env = sim.env;
migrateTank(sim);
const h0 = sim.hour; while (Math.abs(((sim.hour - 13) % 24 + 24) % 24) > 0.2) sim.advance(64);   // to early afternoon
const live = sim.biota.fish.filter(f => !f.dead && f.g && f.g.dev && f.visR);
for (const f of live) { const body = develop(express(f.g.dev)); f._eyes = eyesOf(organDescriptors(body), f.L); }
const rhoM = [0, 0, 0, 0]; for (const f of live) reflectance(f.ph).forEach((v, b) => rhoM[b] += v / live.length);
const A = 0.03 * 0.03 * 0.25;
const run = (K, Am = A, f2 = null) => live.map(f => { const c = env.cellAt(f.x, f.y); return visualRange(f._eyes, env, c, Am, rhoM, K); });
const withEyes = live.filter(f => f._eyes.length), blind = live.length - withEyes.length;
let K = 1;
for (let it = 0; it < 30; it++) { const r = run(K), q = live.map((f, i) => r[i] / f.visR).filter((x, i) => live[i]._eyes.length).sort((a, b) => a - b); const m = q[q.length >> 1]; if (Math.abs(m - 1) < 1e-3) break; K /= m * m; }
const r = run(K), q = [], xs = [], ys = [];
live.forEach((f, i) => { if (!f._eyes.length) return; q.push(r[i] / f.visR); xs.push(Math.log(f.visR)); ys.push(Math.log(Math.max(1e-4, r[i]))); });
q.sort((a, b) => a - b);
const corr = (() => { const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n; let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; } return sxy / Math.sqrt(sxx * syy); })();
console.log(`animals ${live.length}, with eyes ${withEyes.length}, eyeless ${blind}; fitted K = ${K.toExponential(3)}`);
console.log(`range / current radius: p10 ${q[Math.floor(q.length * 0.1)].toFixed(2)}  median ${q[q.length >> 1].toFixed(2)}  p90 ${q[Math.floor(q.length * 0.9)].toFixed(2)};  log-correlation ${corr.toFixed(2)}`);
const med = a => { const s = a.filter(x => x > 0).sort((x, y) => x - y); return s[s.length >> 1]; };
const base = med(r), big = med(run(K, A * 4)), small = med(run(K, A / 4));
console.log(`target area x4: range x${(big / base).toFixed(2)}  (clear-water limit x2.00);  area /4: x${(small / base).toFixed(2)}`);
// light: same animals at dusk-level light (scale spectral irradiance)
const sp = env.spec.slice(); for (let i = 0; i < sp.length; i++) env.spec[i] = sp[i] * 0.05; const dim = med(run(K)); env.spec.set(sp);
console.log(`light x0.05: range x${(dim / base).toFixed(2)}  (current radius light factor x${((0.12 + 0.88 * 2 / 27) / (0.12 + 0.88 * 40 / 65)).toFixed(2)} for 40 -> 2 µmol)`);
const kb = env.kdB.slice(); for (let i = 0; i < kb.length; i++) env.kdB[i] = kb[i] + 2; const turb = med(run(K)); env.kdB.set(kb);
console.log(`turbidity Kd +2 m⁻¹: range x${(turb / base).toFixed(2)}`);
// eye anatomy: deep cup vs flat patch of the same aperture
const e0 = withEyes[0]._eyes[0];
const flat = { ...e0, blur: Math.PI }, cup = { ...e0, blur: 0.3 };
const c0 = env.cellAt(withEyes[0].x, withEyes[0].y);
console.log(`same aperture, flat patch: ${visualRange([flat], env, c0, A, rhoM, K).toFixed(3)} m   deep cup: ${visualRange([cup], env, c0, A, rhoM, K).toFixed(3)} m`);
const ok = Math.abs(q[q.length >> 1] - 1) < 0.05 && big / base > 1.4 && big / base <= 2.01 && dim < base && turb < base;
console.log(ok ? 'P4 VISION (shadow) PASS' : 'P4 VISION (shadow) FAIL');
