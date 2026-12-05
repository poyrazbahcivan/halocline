// Boot, main loop, adaptive time stepping, selection and keyboard control.
import { Simulation, DT_B } from './sim.js';
import { Renderer } from './render.js';
import { UI, LENSES } from './ui.js';
import { P } from './params.js';

const $ = s => document.querySelector(s);
const SPEEDS = [1, 4, 16, 64];

function fail(msg) {
  $('#boot').hidden = false;
  $('#boot').innerHTML = `<div class="bootbox"><h1>Halocline could not start</h1><p>${String(msg).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</p><p>The renderer needs WebGL 2 with floating-point textures (any current desktop or mobile browser).</p></div>`;
}

async function boot() {
  const bar = $('#bootbar i'), note = $('#bootnote');
  const tick = () => new Promise(r => setTimeout(r, 0));
  note.textContent = 'Building tank geometry and filling the water column';
  await tick();
  const sim = new Simulation(4127, 0);
  let renderer;
  try { renderer = new Renderer($('#gl'), sim); } catch (e) { console.error(e); fail(e.message); return; }
  // spin-up through the night so the system opens mid-morning with history in every chart
  const target = 10.4 / 24, start = sim.day;
  note.textContent = 'Cycling the system: circulation, nitrifiers, carbonate equilibrium';
  while (sim.day < target) {
    const t0 = performance.now();
    while (performance.now() - t0 < 40 && sim.day < target) sim.advance(64);
    bar.style.width = ((sim.day - start) / (target - start) * 100).toFixed(1) + '%';
    await tick();
  }
  const app = {
    speed: 1, paused: false, stepMs: 0.6,
    setSpeed(s) { this.speed = s; document.querySelectorAll('#speeds button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.s === s)); },
    togglePause() { this.paused = !this.paused; $('#play').setAttribute('aria-pressed', !this.paused); $('#play').textContent = this.paused ? 'Run' : 'Pause'; },
    select(f) { sim.selected = f; sim.selectedDeath = null; ui.side = 'specimen'; document.querySelectorAll('#sidetabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.t === 'specimen')); ui.renderSide(true); document.body.classList.add('has-sel'); },
    deselect() { sim.selected = null; renderer.cam.follow = null; ui.renderSide(true); document.body.classList.remove('has-sel'); },
  };
  const ui = new UI(sim, renderer, app);
  app.setSpeed(1);
  $('#boot').hidden = true;

  window.addEventListener('keydown', e => {
    if (e.target.closest('input, select, textarea')) return;
    if (e.code === 'Space') { e.preventDefault(); app.togglePause(); }
    else if (/^Digit[1-4]$/.test(e.code)) app.setSpeed(SPEEDS[+e.code.slice(5) - 1]);
    else if (e.key === 'f' || e.key === 'F') { if (sim.selected) { renderer.cam.follow = sim.selected; renderer.cam.zoom = Math.max(renderer.cam.zoom, 2.6); } }
    else if (e.key === 'Escape') app.deselect();
    else if (e.key === 'l' || e.key === 'L') { const i = LENSES.findIndex(l => l.id === ui.lens.id); ui.setLens(LENSES[(i + 1) % LENSES.length].id); }
    else if (e.key === 'r' || e.key === 'R') $('#resetview').click();
  });
  const ro = new ResizeObserver(() => renderer.resize()); ro.observe($('#gl'));

  let last = performance.now(), frames = 0, fpsT = 0, stepsAcc = 0, realized = 1, perfT = 0, perfN = 0;
  const loop = now => {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    // adaptive: keep simulation work inside ~20 ms per frame
    if (!app.paused) {
      const want = app.speed;
      const budget = 20;
      const n = Math.max(1, Math.min(want, Math.floor(budget / Math.max(0.05, app.stepMs))));
      const t0 = performance.now();
      sim.advance(n);
      const ms = performance.now() - t0;
      app.stepMs = app.stepMs * 0.9 + (ms / n) * 0.1;
      stepsAcc += n;
      if (sim.selected && sim.selected.dead) app.deselect();
    }
    try { renderer.render(dt); } catch (e) { console.error(e); fail(e.message); return; }
    ui.frame(dt);
    frames++; fpsT += dt;
    // adaptive resolution: hold ~50+ fps on slower GPUs, recover when there is headroom
    perfT += dt; perfN++;
    if (perfT > 2) {
      const avg = perfT / perfN;
      if (avg > 1 / 40 && renderer.scale > 0.5) { renderer.scale = Math.max(0.5, renderer.scale - 0.15); renderer.resize(); }
      else if (avg < 1 / 57 && renderer.scale < 1) { renderer.scale = Math.min(1, renderer.scale + 0.1); renderer.resize(); }
      perfT = 0; perfN = 0;
    }
    if (fpsT > 0.5) {
      realized = stepsAcc / fpsT * DT_B;
      const dayMin = 86400 / P.chrono / Math.max(1e-6, realized) / 60;
      $('#rate').textContent = app.paused ? 'paused' : `×${realized.toFixed(realized < 10 ? 1 : 0)} · 1 day ≈ ${dayMin < 1 ? (dayMin * 60).toFixed(0) + ' s' : dayMin.toFixed(1) + ' min'} · ${(frames / fpsT).toFixed(0)} fps`;
      frames = 0; fpsT = 0; stepsAcc = 0;
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  window.halocline = { sim, renderer, ui, app };
}

boot().catch(e => { console.error(e); fail(e.message || e); });
