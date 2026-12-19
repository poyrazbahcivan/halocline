// Assemble a cut of the film from its rendered clips (tools/film-render.mjs) and its mastered audio
// (tools/film-audio.mjs). Clips are joined frame-exact (stream copy), checked against the timeline length, and
// encoded to the deliverables:
//   data/site-media/<cut>-master-2160p60.mp4  4K60 master for upload (x264 CRF 15, AAC 320k)
//   site/media/<cut>-1080.mp4                 1080p60 from the 4K frames (lanczos: 4x supersampled), CRF 18, AAC 256k
//   site/media/<cut>-720.mp4                  720p60 for phones, CRF 21, AAC 192k
//   site/media/<cut>-poster.jpg               a frame from the second line
// usage: node tools/film-assemble.mjs <film|pitch>
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';
const ROOT = new URL('..', import.meta.url).pathname, CUT = process.argv[2] || 'film';
const FFDIR = join(os.homedir(), 'kalman/tools/catt-venv/lib/python3.12/site-packages/imageio_ffmpeg/binaries');
const FF = join(FFDIR, readdirSync(FFDIR).find(f => f.startsWith('ffmpeg-linux')));
const W = join(ROOT, `data/site-media/${CUT}-work`), A = join(ROOT, `data/site-media/${CUT}-audio`);
const ff = (args, label) => { console.log('·', label); const r = spawnSync('nice', ['-n', '8', FF, '-nostdin', '-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] }); if (r.status) throw new Error(label + ' failed'); };
const frames = f => { const r = spawnSync(FF, ['-nostdin', '-i', f, '-map', '0:v:0', '-c', 'copy', '-f', 'null', '-'], { encoding: 'utf8' }); const m = [...r.stderr.matchAll(/frame=\s*(\d+)/g)].pop(); return m ? +m[1] : 0; };
const tl = JSON.parse(readFileSync(join(A, 'timeline.json'), 'utf8')), FPS = 60, want = Math.round(tl.total * FPS);
const clips = readdirSync(W).filter(f => /^clip-\d+\.mkv$/.test(f)).sort();
// contiguity: every clip must start where the previous ended
let at = 0;
for (const c of clips) { const s = +c.match(/\d+/)[0], n = frames(join(W, c)); if (s !== at) throw new Error(`gap: ${c} starts at ${s}, expected ${at}`); at = s + n; }
if (at !== want) throw new Error(`clips cover ${at} frames, timeline needs ${want}`);
writeFileSync(join(W, 'list.txt'), clips.map(c => `file '${join(W, c)}'`).join('\n') + '\n');
const joined = join(W, 'joined.mkv');
ff(['-f', 'concat', '-safe', '0', '-i', join(W, 'list.txt'), '-c', 'copy', joined], `join ${clips.length} clips (${at} frames)`);
const mix = join(A, 'mix.wav'), out = join(ROOT, 'site/media'), master = join(ROOT, `data/site-media/${CUT}-master-2160p60.mp4`);
const common = ['-movflags', '+faststart', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-shortest'];
ff(['-i', joined, '-i', mix, '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '320k', ...common, master], '4K60 master');
ff(['-i', joined, '-i', mix, '-map', '0:v', '-map', '1:a', '-vf', 'scale=1920:1080:flags=lanczos+accurate_rnd+full_chroma_int', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-maxrate', '14M', '-bufsize', '28M', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '256k', ...common, join(out, `${CUT}-1080.mp4`)], '1080p60 (4x supersampled)');
ff(['-i', joined, '-i', mix, '-map', '0:v', '-map', '1:a', '-vf', 'scale=1280:720:flags=lanczos+accurate_rnd+full_chroma_int', '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-maxrate', '6M', '-bufsize', '12M', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', ...common, join(out, `${CUT}-720.mp4`)], '720p60');
const pt = tl.lines[Math.min(1, tl.lines.length - 1)].start + 1.5;
ff(['-ss', pt.toFixed(2), '-i', joined, '-frames:v', '1', '-vf', 'scale=1920:1080:flags=lanczos', '-q:v', '2', join(out, `${CUT}-poster.jpg`)], 'poster');
for (const f of [master, join(out, `${CUT}-1080.mp4`), join(out, `${CUT}-720.mp4`)]) {
  const r = spawnSync(FF, ['-nostdin', '-i', f, '-f', 'null', '-'], { encoding: 'utf8' });
  const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(r.stderr), err = r.stderr.split('\n').filter(l => /error/i.test(l)).length;
  console.log(f.replace(ROOT, ''), d ? d.slice(1).join(':') : '?', err ? `${err} decode errors` : 'decodes clean');
}
