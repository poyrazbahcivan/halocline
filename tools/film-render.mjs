// Offline renderer for "Halocline: a short film". Opens film.html in headless Chromium on the real GPU (Intel UHD 630
// via Mesa), CSS 1920x1080 at device scale 2: every frame is drawn at 3840x2160 and captured losslessly (PNG), one
// simulation step (1/60 s) per frame, no wall clock. Each contiguous run of shots of one scene becomes one clip:
// data/site-media/film-work/clip-<startFrame>.mkv (x264 CRF 8, 8-bit 4:2:0, 3840x2160 60p; the master).
// usage: node tools/film-render.mjs <scene: main|v3day|v3night> [--cut film|pitch] [--from F] [--to F] [--test N] [--fps 60]
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { readdirSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';
const require = createRequire(import.meta.url);
const { chromium } = require(os.homedir() + '/.local/lib/node_modules/@playwright/cli/node_modules/playwright-core');
const ROOT = new URL('..', import.meta.url).pathname;
const FFDIR = join(os.homedir(), 'kalman/tools/catt-venv/lib/python3.12/site-packages/imageio_ffmpeg/binaries');
const FF = join(FFDIR, readdirSync(FFDIR).find(f => f.startsWith('ffmpeg-linux')));
const A = process.argv.slice(2), opt = k => { const i = A.indexOf(k); return i >= 0 ? A[i + 1] : null; };
const SCENE = A[0] || 'main', FPS = +(opt('--fps') || 60), FROM = +(opt('--from') || 0), TO = +(opt('--to') || 1e9), TEST = +(opt('--test') || 0), PRE = opt('--pre') == null ? null : +opt('--pre'), PORT = +(opt('--port') || 8790), CUT = opt('--cut') || 'film';
const OUT = join(ROOT, `data/site-media/${CUT}-work`);
mkdirSync(OUT, { recursive: true });

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 900));
const exe = (() => { const d = readdirSync(os.homedir() + '/.cache/ms-playwright').filter(d => /^chromium-\d+$/.test(d)).sort().pop(); return `${os.homedir()}/.cache/ms-playwright/${d}/chrome-linux64/chrome`; })();
const browser = await chromium.launch({ executablePath: exe, headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-gl=angle', '--use-angle=gl-egl', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--js-flags=--max-old-space-size=6144'] });
let failed = false;
try {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', e => { console.error('pageerror:', e.message); });
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.error('console:', m.text().slice(0, 300)); });
  page.setDefaultTimeout(0);
  const URL_ = `http://127.0.0.1:${PORT}/film.html?fps=${FPS}&cut=${CUT}`;
  await page.goto(URL_);
  const t0 = Date.now();
  const info = await page.evaluate(k => film.ready(k), SCENE);
  console.log(`scene ${SCENE} ready in ${((Date.now() - t0) / 1000).toFixed(0)} s:`, JSON.stringify(info));
  let segs = await page.evaluate(k => film.segments(k), SCENE);
  segs = segs.map(([a, b]) => [Math.max(a, FROM), Math.min(b, TO)]).filter(([a, b]) => b > a);
  if (TEST) segs = [[segs[0][0], segs[0][0] + TEST]];
  const cdp = await ctx.newCDPSession(page);
  if (A.includes('--preview')) {
    // one frame from inside every shot: run the sim through each shot without drawing, draw the chosen frame
    const pv = await page.evaluate(k => film.previewFrames(k), SCENE), dir = join(OUT, 'preview'); mkdirSync(dir, { recursive: true });
    const { writeFileSync } = await import('node:fs');
    for (const p of pv) {
      for (let i = p.a; i < p.at; i++) await page.evaluate(i => film.frame(i, true), i);
      await page.evaluate(i => film.frame(i), p.at);
      const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90, fromSurface: true });
      writeFileSync(join(dir, `${String(p.i).padStart(2, '0')}-${p.kind}.jpg`), Buffer.from(shot.data, 'base64'));
      console.log('preview', p.i, p.kind);
    }
    segs.length = 0;
  }
  // two-pass framing: pass 1 runs the clips that need rendering without drawing and records where each filmed animal goes;
  // a fresh page (the same tank: the biology is deterministic and camera-independent) then renders with those paths
  if (!A.includes('--no-plan') && segs.length) {
    const { readFileSync: rf0 } = await import('node:fs');
    const todo = [];
    for (const [a, b] of segs) {
      const out = join(OUT, `${TEST ? 'test' : 'clip'}-${String(a).padStart(6, '0')}.mkv`), sidecar = out + '.shots.json';
      const sig = JSON.stringify(await page.evaluate(([a, b]) => film.shotsIn(a, b), [a, b]));
      if (!TEST && existsSync(out) && statSync(out).size > 1e6 && existsSync(sidecar) && rf0(sidecar, 'utf8') === sig) { console.log('have', out); continue; }
      todo.push([a, b]);
    }
    segs = todo;
    if (segs.length) {
      const tp = Date.now();
      // --pre P: run the tank from frame P (a shot boundary) up to the clip without drawing, so a re-shot clip sees the tank
      // as it was in sequence (every fresh start is the same moment: separate re-shoots would film the same animal doing the same thing)
      const preroll = async () => { if (PRE != null) for (let i = PRE; i < segs[0][0]; i++) await page.evaluate(i => film.frame(i, true), i); };
      await preroll();
      await page.evaluate(() => film.recStart());
      for (const [a, b] of segs) for (let i = a; i < b; i++) await page.evaluate(i => film.frame(i, true), i);
      const plan = await page.evaluate(() => film.recGet());
      console.log(`plan: ${Object.keys(plan).length} subject paths in ${((Date.now() - tp) / 1000).toFixed(0)} s`);
      await page.goto(URL_); await page.evaluate(k => film.ready(k), SCENE); await page.evaluate(p => film.setPlan(p), plan); await preroll();
    }
  }
  for (const [a, b] of segs) {
    const out = join(OUT, `${TEST ? 'test' : 'clip'}-${String(a).padStart(6, '0')}.mkv`);
    const sig = JSON.stringify(await page.evaluate(([a, b]) => film.shotsIn(a, b), [a, b])), sidecar = out + '.shots.json';
    const { readFileSync: rf, writeFileSync: wf } = await import('node:fs');
    if (!TEST && existsSync(out) && statSync(out).size > 1e6 && existsSync(sidecar) && rf(sidecar, 'utf8') === sig) { console.log('have', out); continue; }
    const enc = spawn('nice', ['-n', '5', FF, '-nostdin', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-',
      '-c:v', 'libx264', '-preset', 'medium', '-x264-params', 'rc-lookahead=20', '-crf', '8', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-r', String(FPS), out + '.part.mkv'], { stdio: ['pipe', 'inherit', 'inherit'] });
    let encErr = null; enc.stdin.on('error', e => { encErr = e; });
    const done = new Promise(r => enc.on('close', r));
    const ts = Date.now();
    for (let i = a; i < b; i++) {
      await page.evaluate(i => film.frame(i), i);
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
      if (encErr) throw new Error('encoder pipe: ' + encErr.message);
      if (!enc.stdin.write(Buffer.from(shot.data, 'base64'))) await Promise.race([new Promise(r => enc.stdin.once('drain', r)), done.then(c => { throw new Error('encoder exited ' + c); })]);
      if ((i - a) % 120 === 0) console.log(`  frame ${i} (${i - a + 1}/${b - a}) ${((Date.now() - ts) / (i - a + 1)).toFixed(0)} ms/frame`);
    }
    enc.stdin.end(); const code = await done;
    if (code) throw new Error('encoder exit ' + code);
    const { renameSync } = await import('node:fs'); renameSync(out + '.part.mkv', out);
    if (!TEST) wf(sidecar, sig);
    console.log('clip', out, b - a, 'frames');
  }
} catch (e) { failed = true; console.error(e); }
finally { await browser.close().catch(() => {}); server.kill(); }
process.exit(failed ? 1 : 0);
