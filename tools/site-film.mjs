// "Halocline: a short film". Assembles tank footage (data/site-media/reel-a.mp4, reel-b.mp4), B-roll of the site's data
// chapters (tools/site-broll.mjs), title/chapter cards (tools/film-cards.mjs), the narration (site/media/narration) and the
// score (tools/score.mjs) into site/media/film-720.mp4 (+ film-poster.jpg). Needs headless Chromium (no sandbox).
// usage: node tools/site-film.mjs [--reuse-broll]
import { spawnSync, spawn } from 'node:child_process';
import { readdirSync, mkdirSync, writeFileSync, existsSync, statSync , renameSync} from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';
const ROOT = new URL('..', import.meta.url).pathname, M = join(ROOT, 'data/site-media'), W = join(M, 'film-work');
const FFDIR = join(os.homedir(), 'kalman/tools/catt-venv/lib/python3.12/site-packages/imageio_ffmpeg/binaries');
const FF = join(FFDIR, readdirSync(FFDIR).find(f => f.startsWith('ffmpeg-linux')));
const NODE = process.execPath, REUSE = process.argv.includes('--reuse-broll'), XF = 0.8, PORT = 8767;
mkdirSync(W, { recursive: true });
const ff = (args, label) => { const r = spawnSync('nice', ['-n', '10', FF, '-nostdin', '-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] }); if (r.status) throw new Error('ffmpeg failed: ' + label); };
const dur = f => { const r = spawnSync(FF, ['-nostdin', '-i', f], { encoding: 'utf8' }); const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(r.stderr); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0; };
const nar = id => join(ROOT, 'site/media/narration', id + '.m4a');
const ND = Object.fromEntries(['intro', 'box', 'bodies', 'minds', 'chemistry', 'history', 'lab', 'habitats', 'machine', 'yours'].map(id => [id, dur(nar(id))]));
const GAP = 1.7;   // breath after each chapter's narration

// 1. B-roll of the data chapters, recorded from the site itself
const BR = ['bodies', 'minds', 'chemistry', 'history', 'lab'];
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: join(ROOT, 'site'), stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
try {
  for (const id of BR) {
    const out = join(W, `br-${id}.mp4`); if (REUSE && existsSync(out) && statSync(out).size > 1e5) continue;
    const sec = Math.ceil(ND[id] + GAP + 3);
    const rec = spawn(NODE, [join(ROOT, 'tools/site-broll.mjs'), `http://127.0.0.1:${PORT}/`, 'ch-' + id, String(sec)], { stdio: ['ignore', 'pipe', 'inherit'] });
    const enc = spawn('nice', ['-n', '10', FF, '-nostdin', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-vf', 'scale=1280:720:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'fast', '-crf', '16', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    rec.stdout.pipe(enc.stdin);
    await new Promise(r => enc.on('close', r));
    console.log('b-roll', id, dur(out).toFixed(1), 's');
  }
} finally { server.kill(); }

// 2. the cut: [source, start, duration] per clip, chapter by chapter; tank footage between the data chapters
const A = join(M, 'reel-a.mp4'), B = join(M, 'reel-b.mp4'), br = id => join(W, `br-${id}.mp4`);
const len = id => ND[id] + GAP;
const plan = [
  { ch: 'title', clips: [[A, 2, 4.6]] },
  { ch: 'intro', clips: [[A, 64, len('intro')]] },
  { ch: 'box', clips: [[B, 0.5, len('box')]] },
  { ch: 'bodies', clips: [[br('bodies'), 1, len('bodies') * 0.62], [A, 30, len('bodies') * 0.38]] },
  { ch: 'minds', clips: [[br('minds'), 1, len('minds') * 0.62], [B, 22, len('minds') * 0.38]] },
  { ch: 'chemistry', clips: [[br('chemistry'), 1, len('chemistry') * 0.6], [A, 42, len('chemistry') * 0.4]] },
  { ch: 'history', clips: [[br('history'), 0.6, len('history')]] },
  { ch: 'lab', clips: [[br('lab'), 1, len('lab') * 0.65], [B, 31, len('lab') * 0.35]] },
  { ch: 'habitats', clips: [[B, 40, len('habitats')]] },
  { ch: 'machine', clips: [[A, 50, len('machine')]] },
  { ch: 'yours', clips: [[B, 84.5, len('yours')]] },
  { ch: 'end', clips: [[A, 6.6, 9]] },   // under a near-opaque end card
];
// every clip after the first loses XF seconds to its dissolve, so pad each by XF to keep chapter timing exact
let k = 0; const files = [];
for (const seg of plan) for (const [i, c] of seg.clips.entries()) {
  const f = join(W, `c${String(k++).padStart(2, '0')}.mp4`), d = c[2] + (files.length ? XF : 0);
  ff(['-ss', String(c[1]), '-i', c[0], '-t', d.toFixed(3), '-vf', 'scale=1280:720,fps=30,format=yuv420p,setsar=1', '-an', '-c:v', 'libx264', '-preset', 'fast', '-crf', '16', f], 'clip ' + f);
  files.push({ f, d, ch: i === 0 ? seg.ch : null });
}
// chapter start times on the final timeline
let t = 0; const starts = {};
files.forEach((c, i) => { if (c.ch) starts[c.ch] = i === 0 ? 0 : t - XF; t += i === 0 ? c.d : c.d - XF; });
const total = t; console.log('film length', total.toFixed(1), 's'); console.log(Object.entries(starts).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(' · '));

// 3. score
const score = join(W, 'score.wav');
spawnSync(NODE, [join(ROOT, 'tools/score.mjs'), String(Math.ceil(total + 1)), score, '11'], { stdio: 'inherit' });

// 4. filter graph: dissolves, cards, narration, ducked score
const cards = join(M, 'cards'); const inputs = []; const fg = [];
files.forEach(c => inputs.push('-i', c.f));
let v = '[0:v]', off = 0;
for (let i = 1; i < files.length; i++) { off += files[i - 1].d; const o = `[x${i}]`; fg.push(`${v}[${i}:v]xfade=transition=fade:duration=${XF}:offset=${(off - i * XF).toFixed(3)}${o}`); v = o; }   // clip i starts at sum(d<i) - i*XF
const nIn = files.length; let ci = nIn;
const overlay = (png, t0, t1) => { inputs.push('-loop', '1', '-t', (t1 - t0 + 1).toFixed(2), '-i', join(cards, png)); const o = `[o${ci}]`; fg.push(`[${ci}:v]format=rgba,fade=t=in:st=0:d=0.7:alpha=1,fade=t=out:st=${(t1 - t0 - 0.7).toFixed(2)}:d=0.7:alpha=1,setpts=PTS+${t0.toFixed(3)}/TB[cd${ci}]`, `${v}[cd${ci}]overlay=0:0:enable='between(t,${t0.toFixed(2)},${t1.toFixed(2)})'${o}`); v = o; ci++; };
overlay('title.png', 0.4, 4.6);
// chapters that open on site B-roll already show their heading on screen, so they get no card
for (const id of ['box', 'bodies', 'habitats', 'machine', 'yours']) overlay(`ch-${id}.png`, starts[id] + 0.4, starts[id] + 4.2);
overlay('end.png', starts.end + 0.2, total - 0.1);
fg.push(`${v}fade=t=in:st=0:d=1.2,fade=t=out:st=${(total - 1.5).toFixed(2)}:d=1.5[vout]`);
// narration: each chapter 0.6 s after its picture starts (intro after the title)
const nIds = Object.keys(ND), aLabels = [];
for (const id of nIds) { inputs.push('-i', nar(id)); const at = Math.round((starts[id] + (id === 'intro' ? 0.3 : 0.6)) * 1000); fg.push(`[${ci}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${at}|${at}[n${ci}]`); aLabels.push(`[n${ci}]`); ci++; }
fg.push(`${aLabels.join('')}amix=inputs=${aLabels.length}:normalize=0,apad=whole_dur=${total.toFixed(2)},asplit=2[voice][key]`);
inputs.push('-i', score); fg.push(`[${ci}:a]volume=0.55[mus]`, `[mus][key]sidechaincompress=threshold=0.03:ratio=6:attack=60:release=900:makeup=1[duck]`, `[voice][duck]amix=inputs=2:normalize=0,atrim=0:${total.toFixed(2)},loudnorm=I=-16:TP=-1.5:LRA=11[aout]`);
writeFileSync(join(W, 'graph.txt'), fg.join(';\n'));
const out = join(M, 'film-master.mp4');   // web encodes (720p, 540p) are made from this below
ff([...inputs, '-/filter_complex', join(W, 'graph.txt'), '-map', '[vout]', '-map', '[aout]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-t', total.toFixed(2), out], 'final');
ff(['-i', out, '-c:v', 'libx264', '-preset', 'slow', '-crf', '27', '-tune', 'film', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', join(ROOT, 'site/media/film-720.tmp.mp4')], 'web 720');
renameSync(join(ROOT, 'site/media/film-720.tmp.mp4'), join(ROOT, 'site/media/film-720.mp4'));   // atomic: an interrupted render never leaves a broken film
ff(['-i', out, '-vf', 'scale=960:-2', '-c:v', 'libx264', '-preset', 'slow', '-crf', '29', '-tune', 'film', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', join(ROOT, 'site/media/film-540.tmp.mp4')], 'web 540');
renameSync(join(ROOT, 'site/media/film-540.tmp.mp4'), join(ROOT, 'site/media/film-540.mp4'));
ff(['-ss', '2.5', '-i', out, '-frames:v', '1', '-q:v', '3', join(ROOT, 'site/media/film-poster.jpg')], 'poster');
console.log(out, dur(out).toFixed(1), 's', (statSync(out).size / 1e6).toFixed(1), 'MB');
