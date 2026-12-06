// P3 stage 1 acceptance: spectral light field (js/env-signal.js).
//  1. clear water: Kd per band from Pope & Fry vs Jerlov (1976) oceanic type I Kd (blue lowest, red highest)
//  2. consistency: PAR-band sum vs the scalar env.light in every water cell of the tank (median, p95 |error|)
//  3. ordering in the tank: red attenuates fastest, blue/green dominate at the bottom
// usage: node tools/p3-light-check.mjs <snapshot>
import { readFileSync } from 'node:fs';
const { importSnapshot } = await import('../js/persist.js');
const { KW, BANDS, NB, PARB, spectralLight, lampSpectrum } = await import('../js/env-signal.js');
const { N, NX, NY } = await import('../js/terrain.js');
const { P } = await import('../js/params.js');
let ok = true;
const JERLOV_I = { 380: 0.035, 460: 0.019, 530: 0.050, 610: 0.27 };   // Jerlov 1976 type I, interpolated (m⁻¹)
console.log('clear-water Kd (m⁻¹): band  model  Jerlov-I');
for (let b = 0; b < NB; b++) { const r = KW[b] / JERLOV_I[BANDS[b]]; console.log(`  ${BANDS[b]} nm  ${KW[b].toFixed(4)}  ${JERLOV_I[BANDS[b]]}  ratio ${r.toFixed(2)}`); if (BANDS[b] > 400 && (r < 0.6 || r > 1.4)) ok = false; }
console.log('lamp spectrum at', P.lampCCT, 'K:', lampSpectrum(P.lampCCT).map(x => x.toFixed(3)).join(' '));
const sim = importSnapshot(readFileSync(process.argv[2], 'utf8')).sim;
for (const hour of [6, 13]) {
  sim.env.computeLight(hour); spectralLight(sim.env);
  const env = sim.env, errs = [];
  let bot = new Float64Array(NB), top = new Float64Array(NB);
  for (const c of env.water) {
    let s = 0; for (const b of PARB) s += env.spec[b * N + c];
    if (env.light[c] > 0.5) errs.push(Math.abs(s / env.light[c] - 1));
  }
  for (let i = 0; i < NX; i++) { const cb = env.ter.bedCell[i]; if (cb >= 0) for (let b = 0; b < NB; b++) bot[b] += env.spec[b * N + cb]; const ct = i + (NY - 1) * NX; if (!env.solid[ct]) for (let b = 0; b < NB; b++) top[b] += env.spec[b * N + ct]; }
  errs.sort((a, b) => a - b);
  const med = errs[errs.length >> 1] || 0, p95 = errs[Math.floor(errs.length * 0.95)] || 0;
  console.log(`hour ${hour}: PAR-band sum vs scalar light  median ${(med * 100).toFixed(2)} %  p95 ${(p95 * 100).toFixed(2)} %  (${errs.length} cells)`);
  console.log('   bottom/top transmission per band: ' + BANDS.map((l, b) => `${l} ${(bot[b] / Math.max(1e-9, top[b])).toFixed(3)}`).join('  '));
  if (errs.length && (med > 0.05 || p95 > 0.15)) ok = false;
  const tr = BANDS.map((l, b) => bot[b] / Math.max(1e-9, top[b]));
  if (errs.length && !(tr[3] < tr[2] && tr[3] < tr[1])) ok = false;
}
console.log(ok ? 'P3 LIGHT PASS' : 'P3 LIGHT FAIL');
