// Showcase: the tank alone on a screen, filmed by an automatic camera director,
// with a quiet telemetry rail. showcase.html?speed=N sets the pace (default 3, max 8); #fresh starts a new tank.
import { Simulation, DT_B } from './sim.js';
import { Renderer } from './render.js';
import { P } from './params.js';
import { FOUNDERS } from './genome.js';
import { rgbCss } from './species.js';
import { LX, LY, LZ } from './terrain.js';
import { Rail } from './showcase-rail.js';
import { saveTank, loadTank, clearTank } from './persist.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t * t * (3 - 2 * t);
const clock = day => { const h = ((day % 1) + 1) % 1 * 24; return `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`; };
const MODE = { foraging: 'foraging', fleeing: 'fleeing', schooling: 'schooling', guarding: 'guarding its nest', resting: 'resting', exploring: 'exploring', courting: 'courting' };

// ------------------------------------------------------------------ camera director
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
    if (f.x < 0.35 || f.x > LX - 0.35) s *= 0.3;  // avoid the glass corners
    return s * (0.6 + 0.8 * this.rng());
  }
  pickFish() {
    let best = null, bs = 0;
    for (const f of this.sim.biota.fish) { const s = this.interest(f); if (s > bs && f.id !== this.lastId) { bs = s; best = f; } }
    return best;
  }
  cut(kind, instant = false) {
    const sim = this.sim, r = this.rng;
    const pool = ['wide', 'follow', 'follow', 'follow', 'detail', 'glide'].filter(k => k !== this.last || k === 'follow');
    kind = kind || pool[Math.floor(r() * pool.length)];
    let shot;
    if (kind === 'follow') {
      const f = this.pickFish();
      if (!f) kind = 'wide';
      else { shot = { kind, f, dur: 16 + r() * 12, zoom: 2.7 + r() * 1.1, yaw0: (r() - 0.5) * 0.5, yaw1: (r() - 0.5) * 0.7, pitch: 0.02 + r() * 0.12 }; this.lastId = f.id; }
    }
    if (kind === 'detail') {
      const pl = sim.biota.plants[Math.floor(r() * sim.biota.plants.length)];
      if (!pl) kind = 'wide';
      else shot = { kind, x0: pl.x - 0.12, x1: pl.x + 0.12, y: pl.yb + 0.12, z: pl.z, dur: 14 + r() * 8, zoom: 2.3 + r() * 0.6, yaw0: (r() - 0.5) * 0.4, yaw1: (r() - 0.5) * 0.4, pitch: 0.06 + r() * 0.08 };
    }
    if (kind === 'glide') {
      const dir = r() < 0.5 ? 1 : -1;
      shot = { kind, x0: LX / 2 - dir * LX * 0.24, x1: LX / 2 + dir * LX * 0.24, y: 0.36, z: LZ * 0.45, dur: 20 + r() * 8, zoom: 2.3 + r() * 0.4, yaw0: -dir * 0.1, yaw1: dir * 0.1, pitch: 0.0 + r() * 0.05 };
    }
    if (kind === 'wide') shot = { kind, dur: 16 + r() * 8, zoom: 1.22 + r() * 0.12, yaw0: (r() - 0.5) * 0.3, yaw1: (r() - 0.5) * 0.3, pitch: 0.02 + r() * 0.05 };
    this.shot = shot; this.t = 0; this.last = kind;
    const dissolve = !instant && r() < 0.45;
    if (dissolve) { $('#veil').classList.add('on'); this.snapAt = 0.9; } else this.snapAt = instant ? 0 : -1;
    this.caption(shot);
  }
  caption(shot) {
    const el = $('#caption'); el.classList.remove('on');
    clearTimeout(this.capT);
    this.capT = setTimeout(() => {
      let a = '', b = '';
      if (shot.kind === 'follow' && !shot.f.dead) {
        const f = shot.f, sp = this.sim.species.get(f.sp);
        a = sp ? sp.name : 'Unknown';
        const parts = [f.male ? 'male' : 'female', f.gen ? `generation ${f.gen}` : 'founder', `${(f.L * 1000).toFixed(0)} mm`];
        const act = f.tgt && f.tgt.type === 'fish' ? 'hunting' : MODE[f.mode];
        if (act) parts.push(act);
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
    } else if (s.kind === 'detail' || s.kind === 'glide') {
      g.tx = lerp(s.x0, s.x1, e); g.ty = s.y; g.tz = s.z;
    } else { g.tx = LX / 2; g.ty = LY * 0.47; g.tz = LZ * 0.45; }
    g.zoom = s.zoom; g.yaw = lerp(s.yaw0, s.yaw1, e); g.pitch = s.pitch;
    // critically damped approach: slow, weighted camera
    const kPos = 1 - Math.exp(-dt / (s.kind === 'follow' ? 0.9 : 1.6)), kRot = 1 - Math.exp(-dt / 2.2);
    if (this.snapAt >= 0 && this.t >= this.snapAt) { Object.assign(c, g); this.snapAt = -1; $('#veil').classList.remove('on'); }
    for (const k of ['tx', 'ty', 'tz']) c[k] += (g[k] - c[k]) * kPos;
    for (const k of ['yaw', 'pitch', 'zoom']) c[k] += (g[k] - c[k]) * kRot;
    c.follow = null;
    if (this.t > s.dur) this.cut();
  }
}

// ------------------------------------------------------------------ keeper: the showcase never runs dry
function keeper(sim) {
  const counts = new Map();
  for (const f of sim.biota.fish) counts.set(f.sp, (counts.get(f.sp) || 0) + 1);
  for (let k = 0; k < FOUNDERS.length; k++) {
    const fd = FOUNDERS[k];
    const root = s => { while (s.parent) s = sim.species.get(s.parent); return s.id; };
    const living = sim.species.list.filter(s => s.extinct === null && root(s) === fd.spId);
    const n = living.reduce((a, s) => a + (counts.get(s.id) || 0), 0);
    if (n < 3) { sim.stock(k, 6, true); sim.log('keeper', `Keeper restocked 6 × ${fd.genus} ${fd.epithet}.`); }
  }
}

async function boot() {
  const bar = $('#bootbar i'), tick = () => new Promise(r => setTimeout(r, 0));
  // persistence: resume the saved tank unless a fresh start was requested (kiosk/fresh.sh or #fresh)
  let token = '';
  try { const r = await fetch('kiosk/fresh-token.txt', { cache: 'no-store' }); if (r.ok) token = (await r.text()).trim(); } catch (e) { /* no token file */ }
  let stored = null; try { stored = localStorage.getItem('halocline-fresh-token'); } catch (e) { /* storage blocked */ }
  const fresh = location.hash === '#fresh' || (token && token !== stored);
  let sim = null;
  try {
    if (fresh) { await clearTank(); try { localStorage.setItem('halocline-fresh-token', token); } catch (e) { /* ignore */ } }
    else { const got = await loadTank(); if (got) { sim = got.sim; $('.bootbox p').textContent = `Resuming day ${Math.floor(sim.day)}`; } }
  } catch (e) { console.warn('Could not restore the saved tank', e); }
  if (!sim) {
    sim = new Simulation((Date.now() % 100000) | 0, 0);
    const target = 9.5 / 24;
    while (sim.day < target) { const t0 = performance.now(); while (performance.now() - t0 < 40 && sim.day < target) sim.advance(64); bar.style.width = (sim.day / target * 100).toFixed(0) + '%'; await tick(); }
  } else bar.style.width = '100%';
  const renderer = new Renderer($('#gl'), sim);
  renderer.view = { floor: 0.55, gain: 1.45, amb: 2.2 };   // brighter, gallery-lit tank; nights read as cool blue
  const save = () => saveTank(sim).catch(e => console.warn('Save failed', e));
  if (!sim.flags.savedOnce) { sim.flags.savedOnce = true; save(); }
  setInterval(save, 3 * 60 * 1000);
  addEventListener('pagehide', save);
  const SPEED = Math.max(1, Math.min(8, +(new URLSearchParams(location.search).get('speed')) || 3));   // biology and behaviour together, ×3 by default
  const dir = new Director(sim, renderer.cam), rail = new Rail(sim);
  new ResizeObserver(() => renderer.resize()).observe($('#gl'));
  $('#boot').classList.add('out');
  let last = performance.now(), stepMs = 0.6, perfT = 0, perfN = 0, keepT = 0;
  const loop = now => {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    // behaviour in real time (natural swimming); #fast runs the biology four times quicker
    const want = Math.round(SPEED * dt / DT_B) || 1;
    const n = Math.max(1, Math.min(want, Math.floor(18 / Math.max(0.05, stepMs))));
    const t0 = performance.now(); sim.advance(n); stepMs = stepMs * 0.9 + (performance.now() - t0) / n * 0.1;
    keepT += dt; if (keepT > 5) { keepT = 0; keeper(sim); }
    dir.update(dt);
    renderer.render(dt);
    rail.frame(dt);
    perfT += dt; perfN++;
    if (perfT > 3) { const avg = perfT / perfN; if (avg > 1 / 38 && renderer.scale > 0.55) { renderer.scale -= 0.1; renderer.resize(); } else if (avg < 1 / 56 && renderer.scale < 1) { renderer.scale = Math.min(1, renderer.scale + 0.05); renderer.resize(); } perfT = 0; perfN = 0; }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  window.halocline = { sim, renderer, dir, rail, get stepMs() { return stepMs; } };
  // unattended screen: recover from a lost GPU context, and reload daily (from the save) to keep memory clean
  $('#gl').addEventListener('webglcontextlost', e => { e.preventDefault(); save().then(() => setTimeout(() => location.reload(), 1000)); });
  setTimeout(() => save().then(() => location.reload()), 24 * 3600 * 1000);
}
boot().catch(e => { console.error(e); $('#boot').innerHTML = `<div class="bootbox"><h1>Halocline</h1><p>${esc(e.message || e)}</p></div>`; setTimeout(() => location.reload(), 30000); });
