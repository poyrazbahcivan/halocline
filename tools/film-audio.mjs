// Halocline film audio: voice lines -> timeline + subtitles -> score -> mix. Re-runnable, no dependencies.
// usage: node tools/film-audio.mjs   (needs ~/kalman/tools tts venv + imageio ffmpeg with soxr)
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CUT = process.argv[2] || 'film';   // film | pitch: docs/film/<script>.json -> data/site-media/<cut>-audio/
const OUT = join(ROOT, `data/site-media/${CUT}-audio`), LINES = join(OUT, 'lines'), WORK = join(OUT, 'work');
const KT = join(homedir(), 'kalman/tools');
const TTS = [join(KT, 'tts-venv/bin/python'), join(KT, 'tts.py')];
const BIN = join(KT, 'catt-venv/lib/python3.12/site-packages/imageio_ffmpeg/binaries');
const FFMPEG = join(BIN, readdirSync(BIN).find(f => f.startsWith('ffmpeg-linux')));
const SR = 48000;
for (const d of [OUT, LINES, WORK, join(ROOT, 'site/media')]) mkdirSync(d, { recursive: true });
const nice = (cmd, args) => ['nice', ['-n', '10', cmd, ...args]];
const run = (cmd, args, opts = {}) => { const [c, a] = nice(cmd, args); return execFileSync(c, a, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28, ...opts }); };
const ff = args => run(FFMPEG, ['-hide_banner', '-nostdin', '-y', ...args]);
const ffText = args => { const [c, a] = nice(FFMPEG, ['-hide_banner', '-nostdin', ...args]); const r = spawnSync(c, a, { encoding: 'utf8', maxBuffer: 1 << 28 }); if (r.status) throw new Error(r.stderr.slice(-800)); return r.stderr; };

// ---- WAV io ----
function readWav(file) {
  const b = readFileSync(file); let p = 12, fmt, data;
  while (p + 8 <= b.length) {
    const id = b.toString('ascii', p, p + 4); let sz = b.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = { tag: b.readUInt16LE(p + 8), ch: b.readUInt16LE(p + 10), sr: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) };
    if (id === 'data') { if (p + 8 + sz > b.length) sz = b.length - p - 8; data = b.subarray(p + 8, p + 8 + sz); break; }
    p += 8 + sz + (sz & 1);
  }
  const by = fmt.bits / 8, n = Math.floor(data.length / (by * fmt.ch)), chans = [];
  for (let c = 0; c < fmt.ch; c++) {
    const a = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const o = (i * fmt.ch + c) * by;
      a[i] = fmt.tag === 3 ? data.readFloatLE(o) : fmt.bits === 16 ? data.readInt16LE(o) / 32768 : fmt.bits === 24 ? data.readIntLE(o, 3) / 8388608 : data.readInt32LE(o) / 2147483648;
    }
    chans.push(a);
  }
  return { sr: fmt.sr, chans, n };
}
function writeWavF32(file, chans, sr) {
  const n = chans[0].length, ch = chans.length, d = Buffer.alloc(n * ch * 4);
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) d.writeFloatLE(chans[c][i], (i * ch + c) * 4);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(ch, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * ch * 4, 28); h.writeUInt16LE(ch * 4, 32); h.writeUInt16LE(32, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40);
  writeFileSync(file, Buffer.concat([h, d]));
}
const peakDb = a => { let m = 0; for (const x of a) { const v = Math.abs(x); if (v > m) m = v; } return 20 * Math.log10(m || 1e-9); };

// ---- 1. voice ----
const script = JSON.parse(readFileSync(join(ROOT, CUT === 'film' ? 'docs/film/script.json' : `docs/film/${CUT}.json`), 'utf8'));
const { voice, speed } = script;
const CHAIN = [
  'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.06:start_duration=0.02',
  'areverse', 'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.06:start_duration=0.02', 'areverse',
  'aresample=resampler=soxr:precision=28:osr=48000',
  'highpass=f=70',
  'equalizer=f=200:width_type=q:w=0.6:g=1.5',
  'equalizer=f=4200:width_type=q:w=0.5:g=-2',
  'equalizer=f=7000:width_type=q:w=2:g=-2',
  'deesser=i=0.2',
  'highshelf=f=10000:g=-5',
  'acompressor=threshold=0.063:ratio=2:attack=15:release=200:makeup=1',
  'afade=t=in:d=0.03', 'areverse', 'afade=t=in:d=0.03', 'areverse',
  'alimiter=limit=0.8:attack=5:release=50:level=disabled',
].join(',');
const lines = [];
script.chapters.forEach(ch => ch.lines.forEach(l => lines.push({ ...l, chapter: ch.id, chapterTitle: ch.title })));
let synth = 0;
for (const l of lines) {
  const wav = join(LINES, l.id + '.wav'), side = join(LINES, l.id + '.txt'), key = JSON.stringify([l.text, voice, speed, CHAIN]);
  if (!(existsSync(wav) && existsSync(side) && readFileSync(side, 'utf8') === key)) {
    const raw = join(WORK, l.id + '.raw.wav');
    run(TTS[0], [TTS[1], voice, String(speed), raw, l.text]);
    ff(['-i', raw, '-af', CHAIN, '-ar', String(SR), '-ac', '1', '-c:a', 'pcm_s24le', wav]);
    writeFileSync(side, key); synth++;
  }
  const w = readWav(wav); l.dur = w.n / w.sr; l.wav = wav;
}
console.log(`voice: ${lines.length} lines (${synth} synthesized, ${lines.length - synth} cached)`);

// ---- 2. timeline ----
let t = script.lead_in, prev = null;
for (const l of lines) {
  if (prev) t = prev.end + (l.chapter !== prev.chapter ? script.chapter_gap : script.line_gap);
  l.start = +t.toFixed(3); l.end = +(l.start + l.dur).toFixed(3); prev = l;
}
const total = +(prev.end + script.tail).toFixed(3);
const chapters = script.chapters.map(c => { const f = lines.find(l => l.chapter === c.id); return { id: c.id, title: c.title, start: +(f.start - 2.5).toFixed(3), end: 0 }; });
chapters.forEach((c, i) => { c.end = i + 1 < chapters.length ? chapters[i + 1].start : total; });

// cues
const ROW = 44, SPLIT_AT = 84;
function balance(s) {
  if (s.length <= ROW) return [s];
  const w = s.split(' '); let best = null;
  for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '); if (a.length <= ROW && b.length <= ROW) { const d = Math.abs(a.length - b.length); if (!best || d < best.d) best = { d, r: [a, b] }; } }
  if (best) return best.r;
  const h = s.lastIndexOf(' ', Math.floor(s.length / 2)); return [s.slice(0, h), s.slice(h + 1)];
}
function splitText(s) {
  if (s.length <= SPLIT_AT && balance(s).every(r => r.length <= ROW) && balance(s).length <= 2 && (s.length <= ROW || s.split(' ').some((_, i, w) => w.slice(0, i).join(' ').length <= ROW && w.slice(i).join(' ').length <= ROW))) return [s];
  const n = s.length > 170 ? 3 : 2, cuts = [];
  for (let k = 1; k < n; k++) {
    const ideal = s.length * k / n; let best = -1, bd = 1e9;
    for (let i = 3; i < s.length - 3; i++) {
      let ok = (s[i] === ' ' && /[,:;.]/.test(s[i - 1])) ? 0 : (s.startsWith(' and ', i) || s.startsWith(' but ', i)) ? 6 : (s[i] === ' ' ? 30 : -1);
      if (ok < 0) continue; const d = Math.abs(i - ideal) + ok; if (d < bd) { bd = d; best = i; }
    }
    cuts.push(best);
  }
  const parts = []; let a = 0; for (const c of cuts) { parts.push(s.slice(a, c).trim()); a = c; } parts.push(s.slice(a).trim());
  return parts;
}
const cues = [];
lines.forEach((l, li) => {
  const parts = splitText(l.text), tot = parts.reduce((a, p) => a + p.length, 0); let a = l.start;
  parts.forEach((p, pi) => {
    const sEnd = pi === parts.length - 1 ? l.end : a + (l.end - l.start) * p.length / tot;
    const nextStart = pi < parts.length - 1 ? sEnd : (lines[li + 1] ? lines[li + 1].start : total);
    cues.push({ start: +a.toFixed(3), end: +Math.min(sEnd + 0.35, nextStart).toFixed(3), text: p, rows: balance(p) });
    a = sEnd;
  });
});
for (const c of cues) if (c.rows.length > 2 || c.rows.some(r => r.length > ROW)) console.warn('cue exceeds rows:', c.text);
const tl = { total, lead_in: script.lead_in, lines: lines.map(({ id, chapter, chapterTitle, text, shot, start, end }) => ({ id, chapter, chapterTitle, text, shot, start, end })), chapters, cues };
writeFileSync(join(OUT, 'timeline.json'), JSON.stringify(tl, null, 2));
const ts = x => { const ms = Math.round(x * 1000); const p = (v, n = 2) => String(v).padStart(n, '0'); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}.${p(ms % 1000, 3)}`; };
writeFileSync(join(ROOT, `site/media/${CUT}.vtt`), 'WEBVTT\n\n' + cues.map((c, i) => `${i + 1}\n${ts(c.start)} --> ${ts(c.end)}\n${c.rows.join('\n')}\n`).join('\n'));

// ---- 3. score ----
const scoreWav = join(WORK, 'score.wav');
run(process.execPath, [join(ROOT, 'tools/score.mjs'), String(total), scoreWav, '7']);
const sc = readWav(scoreWav); if (sc.sr !== SR) throw new Error('score sr ' + sc.sr);

// ---- 4. mix ----
const N = Math.round(total * SR), voiceBuf = new Float32Array(N);
for (const l of lines) { const w = readWav(l.wav).chans[0], o = Math.round(l.start * SR); for (let i = 0; i < w.length && o + i < N; i++) voiceBuf[o + i] += w[i]; }
// score level: RMS of score ~ 15 dB under voice speech RMS, then duck 6 dB under speech
let vs = 0, vn = 0; for (const l of lines) { const o = Math.round(l.start * SR), e = Math.round(l.end * SR); for (let i = o; i < e && i < N; i++) { vs += voiceBuf[i] ** 2; vn++; } }
let ss = 0; const sL = sc.chans[0], sR = sc.chans[1] || sc.chans[0]; for (let i = 0; i < N && i < sc.n; i++) ss += (sL[i] ** 2 + sR[i] ** 2) / 2;
const vRms = Math.sqrt(vs / vn), sRms = Math.sqrt(ss / Math.min(N, sc.n)), BASE = vRms * Math.pow(10, -12.5 / 20) / sRms;
const target = new Float32Array(N).fill(1), DUCK = Math.pow(10, -6 / 20), PRE = 0.5;
for (const l of lines) { const o = Math.max(0, Math.round((l.start - PRE) * SR)), e = Math.min(N, Math.round(l.end * SR)); for (let i = o; i < e; i++) target[i] = DUCK; }
const env = new Float32Array(N), aA = 1 - Math.exp(-1 / (0.6 * SR)), aR = 1 - Math.exp(-1 / (1.5 * SR)); let g = 1;
for (let i = 0; i < N; i++) { g += (target[i] - g) * (target[i] < g ? aA : aR); env[i] = g; }
const mixL = new Float32Array(N), mixR = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const ts_ = i / SR, fade = Math.min(1, ts_ / 4, (total - ts_) / 8), f = Math.max(0, fade) ; const sm = f * f * (3 - 2 * f);
  const k = BASE * env[i] * sm, a = i < sc.n ? sL[i] : 0, b = i < sc.n ? sR[i] : 0;
  mixL[i] = voiceBuf[i] + a * k; mixR[i] = voiceBuf[i] + b * k;
}
writeWavF32(join(WORK, 'mix-pre.wav'), [mixL, mixR], SR);
writeWavF32(join(WORK, 'voice-pre.wav'), [voiceBuf, voiceBuf], SR);

function normalize(src, dst) {
  const base = 'loudnorm=I=-16:TP=-1.5:LRA=11';
  const log = ffText(['-i', src, '-af', base + ':print_format=json', '-f', 'null', '-']);
  const m = JSON.parse(log.slice(log.lastIndexOf('{'), log.lastIndexOf('}') + 1));
  const af = `apad=pad_dur=2,${base}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true:print_format=json,aresample=resampler=soxr:precision=28:osr=${SR},atrim=end_sample=${Math.round(total * SR)}`;
  ff(['-i', src, '-af', af, '-ar', String(SR), '-ac', '2', '-c:a', 'pcm_s24le', '-t', String(total + 1), dst]);
}
const mixOut = join(OUT, 'mix.wav'), voiceOut = join(OUT, 'mix-voice-only.wav');
normalize(join(WORK, 'mix-pre.wav'), mixOut);
normalize(join(WORK, 'voice-pre.wav'), voiceOut);
const measure = f => { const log = ffText(['-i', f, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-']); const m = JSON.parse(log.slice(log.lastIndexOf('{'), log.lastIndexOf('}') + 1)); return `${(+m.input_i).toFixed(1)} LUFS, TP ${(+m.input_tp).toFixed(1)} dBTP, LRA ${(+m.input_lra).toFixed(1)}`; };

// ---- 5. summary ----
console.log(`lines: ${lines.length}  cues: ${cues.length}  total: ${total.toFixed(2)} s`);
console.log(`voice-only: ${measure(voiceOut)}`);
console.log(`mix:        ${measure(mixOut)}`);
console.log('longest lines: ' + [...lines].sort((a, b) => b.dur - a.dur).slice(0, 5).map(l => `${l.id} ${l.dur.toFixed(2)}s`).join(', '));
console.log('wrote', OUT, `and site/media/${CUT}.vtt`);
