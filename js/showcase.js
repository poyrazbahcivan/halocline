// Showcase: the tank alone on a screen, filmed by an automatic camera director,
// with a quiet telemetry rail. showcase.html?speed=N sets the pace (default 3, max 8); #fresh starts a new tank.
import { Simulation, DT_B } from './sim.js';
import { Renderer } from './render.js';
import { P } from './params.js';
import { FOUNDERS } from './genome.js';
import { rgbCss } from './species.js';
import { LX, LY, LZ, ROCK_Z, rockFront, rockBack } from './terrain.js';
import { Rail } from './showcase-rail.js';
import { saveTank, loadTank, clearTank, importSnapshot } from './persist.js';
import { keeper } from './keeper.js';
import { observatory } from './novelty.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t * t * (3 - 2 * t);
const clock = day => { const h = ((day % 1) + 1) % 1 * 24; return `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`; };
const MODE = { foraging: 'foraging', fleeing: 'fleeing', schooling: 'schooling', guarding: 'guarding its nest', resting: 'resting', exploring: 'exploring', courting: 'courting' };

// ------------------------------------------------------------------ camera director
const NOVELTY_W = 2.5;   // max interest bonus for the most novel living body plans (typical interest is 0.3-2 before bonuses)
class Director {
  constructor(sim, cam) {
    this.sim = sim; this.cam = cam; this.rng = Math.random;
    this.shot = null; this.t = 0; this.last = '';
    this.goal = { tx: LX / 2, ty: LY * 0.47, tz: LZ * 0.45, yaw: 0, pitch: 0.04, zoom: 1.25 };
    this.cut('wide', true);
  }
  interest(f) {
    if (f.dead) return -1;
    let s = 0.3 + Math.min(1, f.L * 12);
    if (f.tgt && f.tgt.type === 'fish') s += 4;
    if (f.mode === 'courting') s += 3.5;
    if (f.mode === 'guarding') s += 2.5;
    if (f.age < 3) s += 1.2;
    if (f.infected) s += 1;
    const sp = this.sim.species.get(f.sp);
    if (sp && sp.count < 8) s += 2;              // rare lineages get screen time
    s += NOVELTY_W * observatory.novelty(f);     // morphologically novel creatures (js/novelty.js): a weighted term, 0..NOVELTY_W
    if (f.x < 0.35 || f.x > LX - 0.35) s *= 0.3;  // avoid the glass corners
    return s * (0.6 + 0.8 * this.rng());
  }
  /** Diver view: the camera enters the water and circles the subject (any direction, 360°) to find the clearest line
   *  of sight past seagrass shoots and rock; null if every direction is blocked. Camera only: nothing in the tank moves. */
  view(f) {
    const sim = this.sim, ter = sim.ter, T = [f.x, f.y + f.L * 0.5, f.z];
    const dist = Math.min(0.4, Math.max(0.14, f.L * 7));
    const inRock = (x, y, z) => { const h = ter.rockAt(x, y); return h > 0 && z > ROCK_Z - rockFront(h) - 0.015 && z < ROCK_Z + rockBack(h) + 0.015; };
    const plants = sim.biota.plants.filter(p => Math.abs(p.x - f.x) < dist + 0.1 && Math.abs(p.z - f.z) < dist + 0.1);
    let best = null, bs = 1e9;
    for (let a = 0; a < 16; a++) for (const pitch of [0.12, 0.3, 0.5]) {
      const yaw = a / 16 * Math.PI * 2 - Math.PI;
      const e = [T[0] + Math.sin(yaw) * Math.cos(pitch) * dist, T[1] + Math.sin(pitch) * dist, T[2] - Math.cos(yaw) * Math.cos(pitch) * dist];
      if (e[0] < 0.06 || e[0] > LX - 0.06 || e[2] < 0.04 || e[2] > LZ - 0.04 || e[1] > LY - 0.14 || e[1] < ter.sandAt(e[0], e[2]) + 0.03) continue;
      let occ = 0;
      for (let k = 0; k < 12; k++) {
        const u = k / 12 * 0.88, x = e[0] + (T[0] - e[0]) * u, y = e[1] + (T[1] - e[1]) * u, z = e[2] + (T[2] - e[2]) * u;
        if (inRock(x, y, z)) occ += 6;
        for (const p of plants) if (y < p.yb + (p.top || 0.1) && Math.hypot(p.x - x, p.z - z) < 0.035) occ += 1;
      }
      const sc = occ + 0.15 * Math.abs(yaw) + 0.3 * Math.abs(pitch - 0.25);   // mild preference for a front-ish, slightly raised view
      if (sc < bs) { bs = sc; best = { yaw, pitch, dist, occ }; }
    }
    return best && best.occ < 3 ? best : null;
  }
  pickFish() {
    observatory.update(this.sim);
    let best = null, bs = 0;
    for (const f of this.sim.biota.fish) { const s = this.interest(f); if (s > bs && f.id !== this.lastId) { bs = s; best = f; } }
    return best;
  }
  /** random pick from a list, favouring novel bodies (weight 1 + 2 x novelty) */
  weighted(list) {
    observatory.update(this.sim);
    const w = list.map(f => 1 + 2 * observatory.novelty(f)); let t = this.rng() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < list.length; i++) if ((t -= w[i]) <= 0) return list[i];
    return list[list.length - 1];
  }
  cut(kind, instant = false) {
    const sim = this.sim, r = this.rng;
    const pool = ['wide', 'follow', 'follow', 'follow', 'reef', 'reef', 'detail', 'glide'].filter(k => k !== this.last || k === 'follow');
    kind = kind || pool[Math.floor(r() * pool.length)];
    let shot;
    if (kind === 'follow') {
      const f = this.pickFish();
      if (!f) kind = 'wide';
      else { shot = { kind, f, dur: 16 + r() * 12, zoom: 2.7 + r() * 1.1, yaw0: (r() - 0.5) * 0.5, yaw1: (r() - 0.5) * 0.7, pitch: 0.02 + r() * 0.12 }; this.lastId = f.id; }
    }
    if (kind === 'reef') {
      // the bottom-dwellers: rotate through kinds (corals, anemones, crabs ...) so every group gets screen time
      const byKind = new Map();
      for (const f of sim.biota.fish) if (!f.dead && f.body && (f.sessile || f.benthic) && f.x > 0.3 && f.x < LX - 0.3 && this.view(f)) {
        const k = Rail.prototype.group.call(null, f); if (!byKind.has(k)) byKind.set(k, []); byKind.get(k).push(f);
      }
      const kinds = [...byKind.keys()].filter(k => k !== this.lastKind);
      if (!kinds.length) kind = 'wide';
      else {
        const k = kinds[Math.floor(r() * kinds.length)], list = byKind.get(k), f = this.weighted(list);
        this.lastKind = k;
        const v = this.view(f);
        shot = { kind, f, group: k, dist: v.dist, dur: 14 + r() * 8, zoom: 1, yaw0: v.yaw - 0.15, yaw1: v.yaw + 0.15, pitch: v.pitch };
      }
    }
    if (kind === 'detail') {
      const pl = sim.biota.plants[Math.floor(r() * sim.biota.plants.length)];
      if (!pl) kind = 'wide';
      else shot = { kind, x0: pl.x - 0.12, x1: pl.x + 0.12, y: pl.yb + 0.12, z: pl.z, dur: 14 + r() * 8, zoom: 2.3 + r() * 0.6, yaw0: (r() - 0.5) * 0.4, yaw1: (r() - 0.5) * 0.4, pitch: 0.06 + r() * 0.08 };
    }
    if (kind === 'glide') {
      const dir = r() < 0.5 ? 1 : -1;
      shot = { kind, x0: LX / 2 - dir * LX * 0.24, x1: LX / 2 + dir * LX * 0.24, y: 0.5, z: LZ * 0.45, dur: 20 + r() * 8, zoom: 2.3 + r() * 0.4, yaw0: -dir * 0.1, yaw1: dir * 0.1, pitch: 0.0 + r() * 0.05 };
    }
    if (kind === 'wide') shot = { kind, dur: 16 + r() * 8, zoom: 1.22 + r() * 0.12, yaw0: (r() - 0.5) * 0.3, yaw1: (r() - 0.5) * 0.3, pitch: 0.02 + r() * 0.05 };
    this.shot = shot; this.t = 0; this.last = kind;
    const dissolve = !instant && (r() < 0.45 || kind === 'reef' || this.prevKind === 'reef');
    this.prevKind = kind;
    if (dissolve) { $('#veil').classList.add('on'); this.snapAt = 0.9; } else this.snapAt = instant ? 0 : -1;
    this.caption(shot);
  }
  caption(shot) {
    const el = $('#caption'); el.classList.remove('on');
    clearTimeout(this.capT);
    this.capT = setTimeout(() => {
      let a = '', b = '';
      if (shot.text) [a, b] = shot.text;
      else if (shot.kind === 'follow' && !shot.f.dead) {
        const f = shot.f, sp = this.sim.species.get(f.sp);
        a = sp ? sp.name : 'Unknown';
        const parts = [f.male ? 'male' : 'female', f.gen ? `generation ${f.gen}` : 'founder', `${(f.L * 1000).toFixed(0)} mm`];
        const act = f.tgt && f.tgt.type === 'fish' ? 'hunting' : MODE[f.mode];
        if (act) parts.push(act);
        b = parts.join(' · ');
      } else if (shot.kind === 'reef') {
        const f = shot.f, sp = this.sim.species.get(f.sp);
        a = sp ? sp.name : shot.group;
        const parts = [shot.group.replace(/s$/, '').toLowerCase(), f.gen ? `generation ${f.gen}` : 'founder', `${(f.L * 1000).toFixed(0)} mm`];
        if (f.photo > 1 && f.cap && f.cap.symb > 0.5) parts.push(`symbionts feed it ${f.photo.toFixed(0)} J a day`);
        if ((f.bleach || 0) > 0.3) parts.push('bleaching');
        b = parts.join(' · ');
      } else if (shot.kind === 'detail') { a = 'Seagrass and macroalgae'; b = 'shoots grow on light, nitrogen and phosphate'; }
      else if (shot.kind === 'glide') { a = 'The sand bed'; b = 'microbes here turn waste into nitrate, and nitrogen gas'; }
      else { const d = this.sim.env.diag; a = `${this.sim.biota.fish.length} fish`; b = `${this.sim.species.alive().length} species · ${d.T.toFixed(1)} °C · pH ${d.pH.toFixed(2)}`; }
      el.querySelector('.cap-name').textContent = a; el.querySelector('.cap-sub').textContent = b;
      el.classList.add('on');
      this.capHide = setTimeout(() => el.classList.remove('on'), 9000);
    }, 1500);
  }
  update(dt) {
    const s = this.shot, c = this.cam, g = this.goal;
    this.t += dt;
    const u = clamp(this.t / s.dur, 0, 1), e = ease(u);
    if (s.kind === 'follow') {
      if (s.f.dead) { this.cut('wide'); return; }
      // keep the aim inside the glass so close shots never look at the side walls or the stand
      const m = 0.18 + 0.9 / s.zoom;
      g.tx = clamp(s.f.x, m, LX - m); g.ty = clamp(s.f.y, 0.42, LY - 0.3); g.tz = clamp(s.f.z, 0.15, LZ - 0.15);
    } else if (s.kind === 'reef') {
      if (s.f.dead) { this.cut('wide'); return; }
      g.tx = s.f.x; g.ty = s.f.y + s.f.L * 0.5; g.tz = s.f.z;
    } else if (s.kind === 'detail' || s.kind === 'glide') {
      g.tx = lerp(s.x0, s.x1, e); g.ty = s.y; g.tz = s.z;
    } else { g.tx = LX / 2; g.ty = LY * 0.47; g.tz = LZ * 0.45; }
    g.zoom = s.zoom; g.yaw = lerp(s.yaw0, s.yaw1, e); g.pitch = s.pitch; g.dist = s.kind === 'reef' ? s.dist : null;
    // critically damped approach: slow, weighted camera
    const kPos = 1 - Math.exp(-dt / (s.kind === 'follow' ? 0.9 : 1.6)), kRot = 1 - Math.exp(-dt / 2.2);
    if (this.snapAt >= 0 && this.t >= this.snapAt) { Object.assign(c, g); this.snapAt = -1; $('#veil').classList.remove('on'); }
    for (const k of ['tx', 'ty', 'tz']) c[k] += (g[k] - c[k]) * kPos;
    for (const k of ['yaw', 'pitch', 'zoom']) c[k] += (g[k] - c[k]) * kRot;
    if (c.dist != null && g.dist != null) c.dist += (g.dist - c.dist) * kRot;
    c.follow = null;
    if (this.t > s.dur) this.cut();
  }
}

// ------------------------------------------------------------------ keeper: the showcase never runs dry

async function boot() {
  const bar = $('#bootbar i'), tick = () => new Promise(r => setTimeout(r, 0));
  // persistence: resume the saved tank unless a fresh start was requested (kiosk/fresh.sh or #fresh)
  // embed mode (public site, showcase.html?embed): the visitor's own tank, simulated in their browser; no engine, no telemetry
  const EMBED = new URLSearchParams(location.search).has('embed');
  if (EMBED) document.body.classList.add('embed');
  // lite (phones): a lower computational population ceiling (super-individuals take over sooner), 24 fps, lower render scale
  const LITE = new URLSearchParams(location.search).has('lite');
  if (LITE) P.maxFish = Math.min(P.maxFish, 700);
  if (new URLSearchParams(location.search).has('clean')) document.body.classList.add('clean');   // footage capture: picture only
  let token = '';
  if (!EMBED) try { const r = await fetch('kiosk/fresh-token.txt', { cache: 'no-store' }); if (r.ok) token = (await r.text()).trim(); } catch (e) { /* no token file */ }
  let stored = null; try { stored = localStorage.getItem('halocline-fresh-token'); } catch (e) { /* storage blocked */ }
  const fresh = location.hash === '#fresh' || (token && token !== stored);
  let sim = null, engine = null;
  // engine mode: a background process evolves the tank at full speed; the screen plays real-time samples of it
  if (!EMBED) try {
    const st = await fetch('data/status.json', { cache: 'no-store' });
    if (st.ok) { $('.bootbox p').textContent = 'Loading the evolving tank'; const got = importSnapshot(await (await fetch('data/tank.json', { cache: 'no-store' })).text()); if (got) { sim = got.sim; engine = got.snap; } }
  } catch (e) { console.warn('No engine snapshot, running the tank locally', e); }
  if (!engine) try {
    if (fresh) { await clearTank(); try { localStorage.setItem('halocline-fresh-token', token); } catch (e) { /* ignore */ } }
    else { const got = await loadTank(); if (got) { sim = got.sim; $('.bootbox p').textContent = `Resuming day ${Math.floor(sim.day)}`; } }
  } catch (e) { console.warn('Could not restore the saved tank', e); }
  if (!sim) {
    sim = new Simulation((Date.now() % 100000) | 0, 0);
    const target = 9.5 / 24;
    while (sim.day < target) { const t0 = performance.now(); while (performance.now() - t0 < 40 && sim.day < target) sim.advance(64); bar.style.width = (sim.day / target * 100).toFixed(0) + '%'; await tick(); }
  } else bar.style.width = '100%';
  const renderer = new Renderer($('#gl'), sim);
  sim.biota.viewLOD = f => renderer.onScreen(f);    // display copy: full behaviour rate only where the camera looks
  renderer.view = { floor: 0.68, gain: 1.32, amb: 2.2, sat: 1.14, vivid: 0.75 };   // brighter, gallery-lit tank; nights read as cool blue
  const save = () => engine ? Promise.resolve() : saveTank(sim).catch(e => console.warn('Save failed', e));
  if (!engine) {
    if (!sim.flags.savedOnce) { sim.flags.savedOnce = true; save(); }
    setInterval(save, 3 * 60 * 1000);
    addEventListener('pagehide', save);
  }
  // samples of the engine play at natural speed; a stand-alone tank runs ×3 so it still evolves visibly
  const SPEED = Math.max(1, Math.min(8, +(new URLSearchParams(location.search).get('speed')) || (engine ? 1 : 3)));
  const dir = new Director(sim, renderer.cam), rail = new Rail(sim);
  new ResizeObserver(() => renderer.resize()).observe($('#gl'));
  // keep the loading screen up while shaders compile and the first frames settle, so start-up stutter is never seen
  setTimeout(() => $('#boot').classList.add('out'), 3500);
  if (engine) setTimeout(() => dir.caption({ text: [`Day ${Math.floor(sim.day)}`, `generation ${engine.gen} · live sample of the evolving tank`] }), 5000);
  let last = performance.now(), stepMs = 0.6, perfT = 0, perfN = 0, keepT = 0, fpsT = 0, fpsN = 0, hitches = 0;
  // pacing: a steady frame rate (default 30) at a fixed render scale beats a jittery 60 at a blurry, hunting resolution
  const QS = new URLSearchParams(location.search), FPS = +(QS.get('fps') || (LITE ? 24 : 30)), FIX = QS.get('scale') || (LITE ? '0.6' : '0.85');
  if (FIX) { renderer.scale = Math.max(0.4, Math.min(1, +FIX)); renderer.resize(); }
  // embedded in the public site: the page pauses the tank while it is scrolled out of view, so the story scrolls smoothly
  let paused = false, pausedT = 0;
  if (EMBED) addEventListener('message', e => { if (e.data?.haloclineCmd === 'pause' && !paused) { paused = true; save(); } else if (e.data?.haloclineCmd === 'play') { paused = false; last = performance.now(); } });
  const loop = now => {
    if (paused) {   // off screen: keep the biology going on a small CPU budget (~4 ms a frame at ~20 fps), draw nothing
      if (now - last > 50) { const dtp = Math.min(0.1, (now - last) / 1000); last = now; sim.advance(Math.max(1, Math.min(Math.round(SPEED * dtp / DT_B) || 1, Math.floor(4 / Math.max(0.05, stepMs))))); pausedT += dtp;
        if (pausedT > 5) { pausedT = 0; try { parent.postMessage({ halocline: 1, day: sim.day, fish: sim.biota.fish.length, species: sim.species.alive().filter(s => s.count > 0).length, gen: sim.biota.fish.reduce((m, f) => Math.max(m, f.gen), 0), fps: 0 }, '*'); } catch (e) { /* no parent */ } } }
      requestAnimationFrame(loop); return;
    }
    if (now - last < 1000 / FPS - 4) { requestAnimationFrame(loop); return; }
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    // behaviour in real time (natural swimming); #fast runs the biology four times quicker
    const want = Math.round(SPEED * dt / DT_B) || 1;
    const n = Math.max(1, Math.min(want, Math.floor(18 / Math.max(0.05, stepMs))));
    const t0 = performance.now(); sim.advance(n); stepMs = stepMs * 0.9 + (performance.now() - t0) / n * 0.1;
    keepT += dt; if (keepT > 5 && !engine) { keepT = 0; keeper(sim); }
    dir.update(dt);
    renderer.render(dt);
    rail.frame(dt);
    perfT += dt; perfN++;
    fpsT += dt; fpsN++; if (dt > 0.05) hitches++;
    if (fpsT > 10 && EMBED) { try { parent.postMessage({ halocline: 1, day: sim.day, fish: sim.biota.fish.length, species: sim.species.alive().filter(s => s.count > 0).length, gen: sim.biota.fish.reduce((m, f) => Math.max(m, f.gen), 0), fps: +(fpsN / fpsT).toFixed(1) }, '*'); } catch (e) { /* no parent */ } fpsT = 0; fpsN = 0; hitches = 0; }
    if (fpsT > 10) { const gl = renderer.gl, ext = gl.getExtension('WEBGL_debug_renderer_info');
      fetch('perf', { method: 'POST', body: JSON.stringify({ at: Date.now(), fps: +(fpsN / fpsT).toFixed(1), hitches, scale: +renderer.scale.toFixed(2), canvas: [renderer.W, renderer.H], stepMs: +stepMs.toFixed(3), fish: sim.biota.fish.length, gpuMs: renderer.gpuMs || null, gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '?' }) }).catch(() => {});
      fpsT = 0; fpsN = 0; hitches = 0; }
    if (perfT > 3 && FIX) { perfT = 0; perfN = 0; }
    if (perfT > 3) { const avg = perfT / perfN; if (avg > 1 / 38 && renderer.scale > 0.55) { renderer.scale -= 0.1; renderer.resize(); } else if (avg < 1 / 56 && renderer.scale < 1) { renderer.scale = Math.min(1, renderer.scale + 0.05); renderer.resize(); } perfT = 0; perfN = 0; }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  window.halocline = { get sim() { return sim; }, renderer, dir, rail, get engine() { return engine; }, get stepMs() { return stepMs; } };
  // every few minutes, cut to the engine's newest state: a new chapter of the same evolving tank
  if (engine) {
    const veil = $('#veil');
    setInterval(async () => {
      try {
        const st = await (await fetch('data/status.json', { cache: 'no-store' })).json();
        if (!(st.savedAt > engine.savedAt + 30000)) return;
        const got = importSnapshot(await (await fetch('data/tank.json', { cache: 'no-store' })).text());
        if (!got) return;
        veil.classList.add('on'); await new Promise(r => setTimeout(r, 1300));
        sim = got.sim; engine = got.snap; renderer.sim = sim; dir.sim = sim; rail.sim = sim; rail.t = rail.dwell;
        renderer.fieldsOnce = false; dir.lastId = null; dir.cut('wide', true);
        dir.caption({ text: [`Day ${Math.floor(sim.day)}`, `generation ${engine.gen} · ${sim.biota.fish.length} fish · evolving ${Math.round(engine.engine?.daysPerHour || 0)} days an hour off screen`] });
        setTimeout(() => veil.classList.remove('on'), 400);
      } catch (e) { console.warn('Chapter refresh failed', e); }
    }, 5 * 60 * 1000);
  }
  // unattended screen: recover from a lost GPU context, and reload daily (from the save) to keep memory clean
  $('#gl').addEventListener('webglcontextlost', e => { e.preventDefault(); save().then(() => setTimeout(() => location.reload(), 1000)); });
  setTimeout(() => save().then(() => location.reload()), 24 * 3600 * 1000);
}
boot().catch(e => { console.error(e); $('#boot').innerHTML = `<div class="bootbox"><h1>Halocline</h1><p>${esc(e.message || e)}</p></div>`; setTimeout(() => location.reload(), 30000); });
