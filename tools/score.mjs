// Offline render of the Halocline ambient score (the same design as site/js/audio.js) to a 48 kHz stereo WAV.
// D dorian pad voicings crossfading every ~13 s, brown-noise sea through a breathing low-pass, rare bubbles, and a
// two-tap feedback reverb. Deterministic (seeded). usage: node tools/score.mjs <seconds> <out.wav> [seed]
import { writeFileSync } from 'node:fs';
const [SEC = '180', OUT = 'score.wav', SEED = '7'] = process.argv.slice(2);
const SR = 48000, N = Math.ceil(+SEC * SR), L = new Float32Array(N), R = new Float32Array(N);
let s = +SEED >>> 0; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
const V = [[73.4, 146.8, 220, 261.6, 329.6], [87.3, 174.6, 220, 261.6, 392], [110, 164.8, 196, 246.9, 293.7], [98, 130.8, 196, 293.7, 329.6]];
const tri = ph => { const x = ph - Math.floor(ph); return 4 * Math.abs(x - 0.5) - 1; };
// pads: per voice two detuned triangles; frequency glides (tau 2.5 s), level glides (tau 3 s) at each chord change
const nv = 5, freq = V[0].slice(), lvl = new Float64Array(nv), tgtF = V[0].slice(), tgtL = new Float64Array(nv), ph = new Float64Array(nv * 2);
let nextChord = 0, k = 0, lp = 0, lpL = 0;
const aF = 1 - Math.exp(-1 / (2.5 * SR)), aL = 1 - Math.exp(-1 / (3 * SR));
let brown = 0, seaLp = 0; const bub = [];
for (let i = 0; i < N; i++) {
  const t = i / SR;
  if (t >= nextChord) { const ch = V[k++ % V.length]; for (let v = 0; v < nv; v++) { tgtF[v] = ch[v]; tgtL[v] = (v === 0 ? 0.5 : 0.28) * (0.75 + 0.5 * rnd()); } nextChord = t + 12 + rnd() * 5; }
  let pad = 0;
  for (let v = 0; v < nv; v++) {
    freq[v] += (tgtF[v] - freq[v]) * aF; lvl[v] += (tgtL[v] - lvl[v]) * aL;
    for (let d = 0; d < 2; d++) { const f = freq[v] * Math.pow(2, (d ? 5 : -6) / 1200); ph[v * 2 + d] += f / SR; pad += tri(ph[v * 2 + d]) * lvl[v] * 0.5; }
  }
  // one-pole low-pass on the pad, cutoff breathing 480..1320 Hz (LFO 0.035 Hz)
  const fc = 900 + 420 * Math.sin(2 * Math.PI * 0.035 * t), a = 1 - Math.exp(-2 * Math.PI * fc / SR);
  lp += (pad - lp) * a; lpL += (lp - lpL) * a;   // two poles
  // sea: brown noise, low-pass 210..550 Hz, swell 0.11 Hz
  brown = (brown + 0.02 * (rnd() * 2 - 1)) / 1.02;
  const fs = 380 + 170 * Math.sin(2 * Math.PI * 0.08 * t), as = 1 - Math.exp(-2 * Math.PI * fs / SR);
  seaLp += (brown * 3.2 - seaLp) * as;
  const sea = seaLp * (0.22 + 0.09 * Math.sin(2 * Math.PI * 0.11 * t));
  // bubbles: rare chirps (rising sine, 120 ms)
  if (rnd() < 1 / (SR * 7)) { const n = 1 + (rnd() * 4 | 0); for (let j = 0; j < n; j++) bub.push({ t0: t + j * (0.05 + rnd() * 0.12), f: 500 + rnd() * 900, ph: 0, pan: rnd() * 2 - 1 }); }
  let bl = 0, br = 0;
  for (let j = bub.length - 1; j >= 0; j--) { const b = bub[j], u = t - b.t0; if (u < 0) continue; if (u > 0.13) { bub.splice(j, 1); continue; }
    const f = b.f * Math.pow(2.4, Math.min(1, u / 0.09)); b.ph += f / SR; const env = u < 0.008 ? u / 0.008 : Math.exp(-(u - 0.008) / 0.025); const x = Math.sin(2 * Math.PI * b.ph) * env * 0.035; bl += x * (1 - b.pan) / 2; br += x * (1 + b.pan) / 2; }
  const dry = lpL * 0.16 + sea;
  L[i] = dry + bl; R[i] = dry + br;
}
// reverb: two feedback delays (0.37 s, 0.53 s) through a 2.4 kHz low-pass, cross-fed for width
const d1 = Math.round(0.37 * SR), d2 = Math.round(0.53 * SR), b1 = new Float32Array(d1), b2 = new Float32Array(d2); let p1 = 0, p2 = 0, f1 = 0, f2 = 0; const ar = 1 - Math.exp(-2 * Math.PI * 2400 / SR);
for (let i = 0; i < N; i++) { const y1 = b1[p1], y2 = b2[p2]; f1 += (y1 - f1) * ar; f2 += (y2 - f2) * ar; b1[p1] = L[i] + f1 * 0.42; b2[p2] = R[i] + f2 * 0.38; p1 = (p1 + 1) % d1; p2 = (p2 + 1) % d2; L[i] += f2 * 0.32; R[i] += f1 * 0.32; }
// fades and normalise to -3 dBFS peak
let pk = 0; for (let i = 0; i < N; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
const g = 0.707 / (pk || 1), fi = 3 * SR, fo = 6 * SR;
const buf = Buffer.alloc(44 + N * 4); buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) { const e = Math.min(1, i / fi, (N - i) / fo) * g; buf.writeInt16LE(Math.max(-32767, Math.min(32767, L[i] * e * 32767 | 0)), 44 + i * 4); buf.writeInt16LE(Math.max(-32767, Math.min(32767, R[i] * e * 32767 | 0)), 46 + i * 4); }
writeFileSync(OUT, buf); console.log(OUT, SEC, 's');
