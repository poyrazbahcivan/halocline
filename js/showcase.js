// Showcase: the tank alone on a screen, filmed by an automatic camera director,
// with a quiet telemetry rail. Open showcase.html (or showcase.html#fast for 4x biology).
import { Simulation, DT_B } from './sim.js';
import { Renderer } from './render.js';
import { P } from './params.js';
import { FOUNDERS } from './genome.js';
import { rgbCss } from './species.js';
import { LX, LY, LZ } from './terrain.js';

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
    if (f.x < 0.15 || f.x > LX - 0.15) s *= 0.4;  // avoid the glass corners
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
    $('#f-shot').textContent = { wide: 'Wide view', follow: 'Tracking', detail: 'Seagrass bed', glide: 'Along the bed' }[kind] + (shot.f ? ` · #${shot.f.id}` : '');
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
      g.tx = clamp(s.f.x, 0.25, LX - 0.25); g.ty = clamp(s.f.y, 0.2, LY - 0.15); g.tz = clamp(s.f.z, 0.1, LZ - 0.1);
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

// ------------------------------------------------------------------ telemetry rail
class Rail {
  constructor(sim) { this.sim = sim; this.t = 9; this.seen = 0; this.sparks = new Map(); }
  frame(dt) {
    const sim = this.sim, d = sim.env.diag;
    $('#c-day').textContent = 'Day ' + Math.floor(sim.day);
    $('#c-hour').textContent = clock(sim.day);
    const lvl = sim.env.lightLevel;
    $('#c-phase').textContent = lvl > 0.98 ? 'daylight' : lvl > 0.02 ? (sim.hour < 14 ? 'dawn' : 'dusk') : 'night';
    this.t += dt;
    if (this.t < 1) return;
    this.t = 0;
    const set = (id, v) => { const el = $(id); if (el.textContent !== v) el.textContent = v; };
    set('#w-T', d.T.toFixed(2)); set('#w-pH', d.pH.toFixed(2)); set('#w-O2', d.O2sat.toFixed(0));
    set('#w-NH3', d.NH3.toFixed(2)); set('#w-NO3', d.NO3.toFixed(1)); set('#w-PAR', d.bedPAR.toFixed(0));
    const fish = sim.biota.fish;
    set('#k-gen', String(fish.reduce((m, f) => Math.max(m, f.gen), 0)));
    const today = Math.floor(sim.day);
    set('#k-born', String(sim.analytics.births.filter(b => Math.floor(b.day) === today).length));
    set('#k-sp', `${sim.species.alive().length} / ${sim.species.list.length}`);
    this.population();
    this.events();
    set('#f-time', new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  }
  population() {
    const sim = this.sim, el = $('#pop');
    const list = sim.species.list.filter(s => s.extinct === null || sim.day - s.extinct < 3).sort((a, b) => b.count - a.count).slice(0, 7);
    const key = list.map(s => s.id + ':' + (s.extinct !== null)).join(',');
    if (key !== this.popKey) {
      this.popKey = key;
      el.innerHTML = list.map(s => `<div class="sp${s.extinct !== null ? ' gone' : ''}" data-id="${s.id}"><span class="sw" style="background:${rgbCss(s.color)}"></span><span class="nm">${esc(s.name)}</span><span class="n"></span><canvas></canvas></div>`).join('');
    }
    const pop = sim.analytics.pop, n = Math.min(pop.length, 240), sl = pop.slice(-n);
    for (const row of el.querySelectorAll('.sp')) {
      const id = +row.dataset.id, s = sim.species.get(id);
      row.querySelector('.n').textContent = s.extinct !== null ? 'extinct' : String(s.count);
      row.querySelector('.sw').style.background = rgbCss(s.color);
      const cv = row.querySelector('canvas'), w = cv.clientWidth, h = cv.clientHeight, dpr = devicePixelRatio || 1;
      if (!w || sl.length < 2) continue;
      if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
      const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      const ys = sl.map(p => p.c[id] || 0), mx = Math.max(4, ...ys);
      ctx.beginPath(); ys.forEach((v, i) => { const x = i / (ys.length - 1) * w, y = h - 1 - v / mx * (h - 3); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.strokeStyle = rgbCss(s.color, 0.85); ctx.lineWidth = 1.2; ctx.stroke();
      ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fillStyle = rgbCss(s.color, 0.12); ctx.fill();
    }
  }
  events() {
    const ev = this.sim.events.filter(e => e.type !== 'keeper' || /restock/i.test(e.text)).slice(-4).reverse();
    const key = ev.map(e => e.day).join(',');
    if (key === this.evKey) return;
    this.evKey = key;
    const tidy = t => t.replace(/\s*\((D|peak) = [^)]*\)/g, '').replace(/\s*\(peak \d+\)/g, '');
    $('#events').innerHTML = ev.map(e => `<li><b>Day ${Math.floor(e.day)} · ${clock(e.day)}</b>${esc(tidy(e.text))}</li>`).join('');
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
  const sim = new Simulation((Date.now() % 100000) | 0, 0);
  const renderer = new Renderer($('#gl'), sim);
  const target = 9.5 / 24;
  while (sim.day < target) { const t0 = performance.now(); while (performance.now() - t0 < 40 && sim.day < target) sim.advance(64); bar.style.width = (sim.day / target * 100).toFixed(0) + '%'; await tick(); }
  const fast = location.hash === '#fast';
  const dir = new Director(sim, renderer.cam), rail = new Rail(sim);
  new ResizeObserver(() => renderer.resize()).observe($('#gl'));
  $('#boot').classList.add('out');
  let last = performance.now(), stepMs = 0.6, perfT = 0, perfN = 0, keepT = 0;
  const loop = now => {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    // behaviour in real time (natural swimming); #fast runs the biology four times quicker
    const want = Math.round((fast ? 4 : 1) * dt / DT_B) || 1;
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
  window.halocline = { sim, renderer, dir };
  // unattended screen: recover from a lost GPU context, and start a fresh tank every three days
  $('#gl').addEventListener('webglcontextlost', e => { e.preventDefault(); setTimeout(() => location.reload(), 2000); });
  setTimeout(() => location.reload(), 72 * 3600 * 1000);
}
boot().catch(e => { console.error(e); $('#boot').innerHTML = `<div class="bootbox"><h1>Halocline</h1><p>${esc(e.message || e)}</p></div>`; setTimeout(() => location.reload(), 30000); });
