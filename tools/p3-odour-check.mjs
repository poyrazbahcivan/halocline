// P3 stage 2 acceptance: odour fields (js/env-signal.js).
//  1. point release in still water: total = exp(-ln2 t / half-life) (transport conserves mass), spread grows ~ 2 K t
//  2. live tank (copy of a snapshot, 0.3 sim days): bin totals near steady state, odour higher where animals are,
//     and each species' members sit in water whose stable-band odour is centred on their own signature
// usage: node tools/p3-odour-check.mjs <snapshot>
import { readFileSync } from 'node:fs';
const { importSnapshot } = await import('../js/persist.js');
const { odourStep, emitOdour, NOD, OD_HALF, signatureOf } = await import('../js/env-signal.js');
const { N, NX, NY, DX } = await import('../js/terrain.js');
const { P } = await import('../js/params.js');
let ok = true;
const sim = importSnapshot(readFileSync(process.argv[2], 'utf8')).sim, env = sim.env;
// 1. still water
const u0 = env.u.slice(), v0 = env.v.slice(); env.u.fill(0); env.v.fill(0);
const c0 = env.water[env.water.length >> 1];
emitOdour(env, c0, 5 / 7, 1); emitOdour(env, c0, 1 / 7, 1);
const dt = 2; let t = 0;
for (let k = 0; k < 5; k++) { odourStep(env, 0, dt); t += dt; }
for (const b of [5, 1]) {
  const f = env.odour.subarray(b * N, (b + 1) * N); let m = 0, mx = 0, my = 0, vv = 0;
  for (const c of env.water) { m += f[c]; mx += (c % NX) * f[c]; my += ((c / NX) | 0) * f[c]; }
  mx /= m; my /= m; for (const c of env.water) vv += (((c % NX) - mx) ** 2) * f[c]; vv = vv / m * DX * DX;
  const want = Math.exp(-Math.LN2 * t / OD_HALF[b]), K = P.kTurb;
  console.log(`bin ${b}: mass ${m.toFixed(5)} expected ${want.toFixed(5)}  x-variance ${vv.toExponential(2)} m² vs 2Kt ${(2 * K * t).toExponential(2)} m²`);
  if (Math.abs(m / want - 1) > 1e-3) ok = false;
  if (b === 1) { for (let k = 0; k < 900; k++) odourStep(env, 0, 2); let m2 = 0; for (const c of env.water) m2 += f[c]; const w2 = Math.exp(-Math.LN2 * (t + 1800) / OD_HALF[b]); console.log(`bin 1 after 30 min: mass ${m2.toFixed(5)} expected ${w2.toFixed(5)}`); if (Math.abs(m2 / w2 - 1) > 1e-3) ok = false; }
  if (vv < 0.5 * 2 * K * t || vv > 2 * 2 * K * t + DX * DX / 6) ok = false;
}
env.u.set(u0); env.v.set(v0); env.odour.fill(0);
// 2. live tank
const d0 = sim.day; while (sim.day - d0 < 0.3) sim.advance(64);
const tot = []; for (let b = 0; b < NOD; b++) { let s = 0; for (const c of env.water) s += env.odour[b * N + c]; tot.push(s); }
console.log('bin totals (mmol C eq):', tot.map(x => x.toExponential(2)).join(' '));
const live = sim.biota.fish.filter(f => !f.dead), dens = new Float32Array(N);
for (const f of live) dens[env.cellAt(f.x, f.y)] += 1;
// correlation of stable-band odour with animal density smoothed over 3x3 cells
const sm = new Float32Array(N); for (const c of env.water) { const i = c % NX, j = (c / NX) | 0; let s = 0; for (let di = -2; di <= 2; di++) for (let dj = -2; dj <= 2; dj++) { const ii = i + di, jj = j + dj; if (ii >= 0 && ii < NX && jj >= 0 && jj < NY) s += dens[ii + jj * NX]; } sm[c] = s; }
const st = c => { let s = 0; for (let b = 4; b < NOD; b++) s += env.odour[b * N + c]; return s; };
let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, n = 0; for (const c of env.water) { const x = sm[c], y = Math.log(1e-12 + st(c)); sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; n++; }
const r = (sxy - sx * sy / n) / Math.sqrt((sxx - sx * sx / n) * (syy - sy * sy / n));
console.log(`odour vs animal density (log, 5x5 smoothing): r = ${r.toFixed(2)}`);
if (!(r > 0.2)) ok = false;
// lineage cue: stable bins mix tank-wide (diffusion length over 3 h >> tank), so identity is carried by the LOCAL
// EXCESS of a lineage's own signature bins over the tank mean, at its members' cells vs at random water cells
const mean = []; for (let b = 0; b < NOD; b++) { let s = 0; for (const c of env.water) s += env.odour[b * N + c]; mean.push(s / env.water.length); }
const wOf = sg => { const x = sg * (NOD - 1), k = Math.min(NOD - 2, x | 0), t = x - k, w = new Float32Array(NOD); w[k] = 1 - t; w[k + 1] = t; return w; };
const exc = (c, w) => { let s = 0; for (let b = 4; b < NOD; b++) s += w[b] * (env.odour[b * N + c] / mean[b] - 1); return s; };
const bySp = new Map(); for (const f of live) { if (!bySp.has(f.sp)) bySp.set(f.sp, []); bySp.get(f.sp).push(f); }
let hit = 0, tested = 0;
for (const [sp, fs] of bySp) {
  if (fs.length < 8) continue;
  const w = wOf(fs.reduce((s, f) => s + signatureOf(f.ph), 0) / fs.length);
  const at = fs.reduce((s, f) => s + exc(env.cellAt(f.x, f.y), w), 0) / fs.length;
  let rnd = 0; for (const c of env.water) rnd += exc(c, w); rnd /= env.water.length;
  tested++; if (at > rnd) hit++;
  console.log(`  species ${sp} (${fs.length}): own-signature excess at members ${(at * 100).toFixed(2)} %  at random water ${(rnd * 100).toFixed(2)} %`);
}
console.log(`species whose own cue is concentrated around them: ${hit}/${tested}`);
if (hit < tested * 0.66) ok = false;
console.log(ok ? 'P3 ODOUR PASS' : 'P3 ODOUR FAIL');
