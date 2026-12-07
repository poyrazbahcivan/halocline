// Transparent telemetry rail for the showcase: one panel at a time, slowly rotating.
import { P } from './params.js';
import { rgbCss } from './species.js';
import { K } from './evo/genome.js';
import { observatory } from './novelty.js';
import { colonyKind, partsByRole } from './render-parts.js';
import { installScience } from './rail-science.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clock = day => { const h = ((day % 1) + 1) % 1 * 24; return `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`; };
const fmt = (v, d) => Number.isFinite(v) ? v.toFixed(d) : '–';
// one soft hue per variable
const WATER = [
  ['T', 'Temperature', '°C', 2, '#e8ab84'], ['pH', 'pH', '', 2, '#a3b8ef'], ['O2sat', 'Oxygen', '% sat.', 0, '#7fcfc4'],
  ['NH4', 'Ammonia', 'µM', 2, '#c8a2e0'], ['NO3', 'Nitrate', 'µM', 1, '#a9cc8d'], ['PO4', 'Phosphate', 'µM', 2, '#e3b3c8'],
  ['bedPAR', 'Light at the bed', 'µmol/m²/s', 0, '#e7d48c'], ['ZOO', 'Zooplankton', 'µM C', 2, '#8fc1d8'], ['chl', 'Chlorophyll', 'mg/m³', 2, '#93d1a0'],
];
const CAUSE = { predation: '#e88a76', starvation: '#d9b46c', senescence: '#a6b2b4', hypoxia: '#7f9be6', ammonia: '#b897dc', thermal: '#6fc6bd', disease: '#df86ad', sulfide: '#c9c27a', background: '#5d6f74', nitrite: '#93c98a' };
const CAUSE_NAME = { predation: 'eaten', starvation: 'starved', senescence: 'old age', background: 'other', hypoxia: 'low oxygen', thermal: 'heat', disease: 'disease', ammonia: 'ammonia', sulfide: 'sulfide', nitrite: 'nitrite' };

function canvas2d(cv) {
  const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}
function spark(cv, ys, col) {
  const { ctx, w, h } = canvas2d(cv); if (ys.length < 2 || !w) return;
  let a = Infinity, b = -Infinity; for (const v of ys) { if (v < a) a = v; if (v > b) b = v; }
  const pad = (b - a) * 0.15 || Math.abs(b) * 0.02 || 1; a -= pad; b += pad;
  ctx.beginPath(); ys.forEach((v, i) => { const x = i / (ys.length - 1) * w, y = h - (v - a) / (b - a) * h; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
  ctx.strokeStyle = col; ctx.globalAlpha = 0.9; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.globalAlpha = 0.1; ctx.fillStyle = col; ctx.fill(); ctx.globalAlpha = 1;
}
const font = (px, kind = 'sans') => `${kind === 'serif' ? 'italic ' : ''}${px}px ${kind === 'mono' ? '"IBM Plex Mono", monospace' : kind === 'serif' ? '"IBM Plex Serif", serif' : '"IBM Plex Sans", sans-serif'}`;
const INK = 'rgba(223,232,230,0.9)', MUTE = 'rgba(223,232,230,0.68)', FAINT = 'rgba(223,232,230,0.42)', HAIR = 'rgba(223,232,230,0.12)';

export class Rail {
  constructor(sim, dwell = 18) {
    this.sim = sim; this.dwell = dwell; this.i = -1; this.t = dwell; this.paint = 9;
    this.panels = [
      ['Reef life', () => this.reef()], ['Water', () => this.water()], ['Population', () => this.population()], ['Evolution', () => this.evolution()],
      ['Lineages', () => this.lineages()], ['Causes of death', () => this.mortality()], ['Food web', () => this.foodweb()],
      ['Genetics', () => this.genetics()], ['Disparity', () => this.disparity()], ['Novelty', () => this.novelty()], ['Phylogeny', () => this.phylogeny()], ['Recently', () => this.events()],
    ];
    this.sci = installScience(this);
    $('#p-dots').innerHTML = this.panels.map(() => '<i></i>').join('');
  }
  get fs() { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fs')) || 14; }
  frame(dt) {
    const sim = this.sim;
    $('#c-day').textContent = 'Day ' + Math.floor(sim.day);
    $('#c-hour').textContent = clock(sim.day);
    const lvl = sim.env.lightLevel;
    $('#c-phase').textContent = lvl > 0.98 ? 'daylight' : lvl > 0.02 ? (sim.hour < 14 ? 'dawn' : 'dusk') : 'night';
    if ((this.genT = (this.genT || 0) + dt) > 1) { this.genT = 0; $('#c-gen').textContent = 'gen ' + sim.biota.fish.reduce((m, f) => Math.max(m, f.gen), 0); }
    this.t += dt; this.paint += dt;
    if (this.sci) this.sci.frame(dt);
    $('#p-prog').style.width = Math.min(100, this.t / this.dwell * 100).toFixed(1) + '%';
    if (this.t >= this.dwell) { this.t = 0; this.next(); return; }
    if (this.paint >= 1 && !this.fading) { this.paint = 0; this.draw(false); }
  }
  next() {
    const el = $('#panel');
    this.fading = true; el.classList.add('fade');
    setTimeout(() => {
      this.i = (this.i + 1) % this.panels.length;
      for (let k = 0; k < this.panels.length && !this.ready(this.panels[this.i][0]); k++) this.i = (this.i + 1) % this.panels.length;
      $('#p-title').textContent = this.panels[this.i][0];
      [...$('#p-dots').children].forEach((d, k) => d.classList.toggle('on', k === this.i));
      this.draw(true);
      el.classList.remove('fade'); this.fading = false;
    }, this.i < 0 ? 0 : 1100);
  }
  ready(name) {
    const sim = this.sim, an = sim.analytics;
    if (this.sci) { const r = this.sci.ready(name); if (r !== undefined) return r; }
    if (name === 'Evolution') return [...an.traits.values()].some(a => a.length > 5) && sim.day > 2;
    if (name === 'Causes of death') return an.deathsRec.some(d => sim.day - d.day < 3);
    if (name === 'Genetics') return sim.species.alive().some(s => s.count > 3);
    if (name === 'Food web') return sim.biota.flows.size > 0;
    if (name === 'Lineages') return sim.day > 1;
    if (name === 'Disparity' || name === 'Novelty') { observatory.update(sim); return observatory.n > 3 && (name === 'Novelty' || observatory.hist.length > 2); }
    if (name === 'Phylogeny') return sim.species.list.length > 2;
    if (name === 'Reef life') return sim.biota.fish.length > 0;
    if (name === 'Recently') return sim.events.length > 1;
    return an.t.length > 3;
  }
  draw(fresh) { this.fresh = fresh; try { this.panels[this.i][1](); } catch (e) { console.error(e); } }
  html(s) { if (this.fresh) $('#p-body').innerHTML = s; }
  speciesShown() { return this.sim.species.alive().filter(s => s.count > 0).sort((a, b) => b.count - a.count).slice(0, 6); }

  // what kind of animal a body is, read from its anatomy (not from its founder label, so evolved forms move groups)
  group(f) {
    const b = f.body; if (!b) return 'Fish';
    const R = partsByRole(b);                                      // by kind (module bodies) or function (organ bodies)
    const fin = R.fin.length, limb = R.limb.length, shell = R.shell.length, filt = R.filt.length, tent = R.tent.length, spine = R.spine.length, ant = R.ant.length;
    if (f.sessile) {
      const ck = f.colony ?? colonyKind(f);                       // same body-feature rules the renderer uses
      if (ck === 1 || ck === 2) return 'Corals'; if (ck === 4) return 'Soft corals'; if (ck === 5) return 'Zoanthids'; if (ck === 6) return 'Ascidians'; if (ck === 7) return 'Bivalves'; if (filt && shell) return 'Fan worms'; if (filt) return 'Sponges'; return tent ? 'Anemones' : 'Other sessile';
    }
    if (b.radial) return spine ? 'Urchins' : 'Drifting polyps';
    if (limb && fin && ant) return 'Shrimps';                       // walking legs + swimmerets + antennae
    // a finned swimmer in a jointed cuticle is a swimming crustacean even after it loses legs or antennae (live tank
    // 2026-12-06: most shrimp lineages had lost their antennae); fish carry almost no armour (<= 0.04), shrimp >= 0.14
    if (fin && (f.cap ? f.cap.swimBL > 3 : true)) return f.cap && f.cap.armour >= 0.1 && b.nSeg >= 4 ? 'Shrimps' : 'Fish';
    if (shell && b.nSeg <= 2) return 'Snails';                        // one shell, a muscular foot
    if (limb && shell) return 'Crabs';                                // jointed legs under a carapace
    return b.nSeg >= 6 ? 'Worms' : 'Other crawlers';
  }
  reef() {
    const sim = this.sim, fish = sim.biota.fish.filter(f => !f.dead);
    const groups = new Map(), plans = new Set(), bySp = new Map();
    let colonies = 0, bleached = 0;
    for (const f of fish) {
      const g = this.group(f); groups.set(g, (groups.get(g) || 0) + 1);
      if (f.bodyPlan) plans.add(f.bodyPlan);
      bySp.set(f.sp, (bySp.get(f.sp) || 0) + 1);
      if (g === 'Corals' || g === 'Soft corals' || g === 'Zoanthids') { colonies++; if ((f.bleach || 0) > 0.5) bleached++; }
    }
    // Shannon diversity -> effective number of species (Hill number of order 1; Jost 2006)
    let H = 0; for (const n of bySp.values()) { const p = n / fish.length; H -= p * Math.log(p); }
    const COL = { Fish: '#8fc1d8', Corals: '#e3b3c8', 'Soft corals': '#d6c48a', Zoanthids: '#9fc79a', Ascidians: '#c9bfd8', Bivalves: '#b79f9a', Anemones: '#c8a2e0', 'Fan worms': '#e8ab84', Sponges: '#e7d48c', Urchins: '#a3b8ef', Crabs: '#e88a76', Shrimps: '#df86ad', Snails: '#a6b2b4', Worms: '#93d1a0', 'Fan worms': '#e8ab84' };
    const mx = Math.max(1, ...groups.values());
    const bn = sim.benthos, bt = bn ? bn.totals() : null;
    const ccaPct = bt ? bt.ccaCover * 100 : 0;
    let turfC = 0, matC = 0; if (bn) { let a = 0; for (let k = 0; k < bn.n; k++) { a += bn.area[k]; turfC += Math.min(1, bn.turf[k] / 220) * bn.area[k]; matC += Math.min(1, bn.mat[k] / 220) * bn.area[k]; } turfC = turfC / a * 100; matC = matC / a * 100; }
    this.html(`<div class="row"><span class="l">Species alive</span><span class="big" id="rs"></span></div>
      <div class="row"><span class="l">Effective species (Shannon)</span><span class="v" id="rh"></span></div>
      <div class="row"><span class="l">Distinct body plans</span><span class="v" id="rp"></span></div>
      <div class="note">Animals by kind, read from their anatomy</div><div id="rg"></div>
      <div class="note">Living surfaces</div><div id="rb"></div>`);
    $('#rs').textContent = String(bySp.size);
    $('#rh').textContent = fmt(Math.exp(H), 1);
    $('#rp').textContent = String(plans.size);
    $('#rg').innerHTML = [...groups].sort((a, b) => b[1] - a[1]).map(([g, n]) => `<div class="row"><span class="l"><span class="sw" style="background:${COL[g] || '#ccc'}"></span>${g}</span><span class="v">${n}</span><span style="display:block;height:3px;margin:2px 0 4px;width:${(n / mx * 100).toFixed(0)}%;background:${COL[g] || '#ccc'};opacity:.6"></span></div>`).join('');
    $('#rb').innerHTML = (bt ? [['Coralline algae', ccaPct, '#e3b3c8'], ['Algal turf', turfC, '#a9cc8d'], ['Cyanobacterial mat', matC, '#c9c27a']] : []).map(([l, v, c]) => `<div class="row"><span class="l"><span class="sw" style="background:${c}"></span>${l}</span><span class="v">${fmt(v, 0)}<small>% cover</small></span></div>`).join('')
      + (colonies ? `<div class="row"><span class="l">Coral colonies bleached</span><span class="v">${bleached} / ${colonies}</span></div>` : '');
  }
  water() {
    const an = this.sim.analytics, n = Math.min(an.t.length, 300);
    this.html(WATER.map(([k, l, u, , c]) => `<div class="row"><span class="l"><span class="sw" style="background:${c}"></span>${l}</span><span class="v" id="wv-${k}"></span><canvas id="ws-${k}"></canvas></div>`).join(''));
    for (const [k, , u, d, c] of WATER) {
      const s = an.s[k]; if (!s || !s.length) continue;
      $('#wv-' + k).innerHTML = `${fmt(s[s.length - 1], d)}<small>${esc(u)}</small>`;
      spark($('#ws-' + k), s.slice(-n), c);
    }
  }
  population() {
    const sim = this.sim, an = sim.analytics, sps = this.speciesShown();
    this.html(`<canvas class="fig" id="pp" style="height:34vh"></canvas><div class="bars" id="pl"></div><div class="row"><span class="l">Fish biomass</span><span class="v" id="pb"></span></div><div class="row"><span class="l">Eggs in the tank</span><span class="v" id="pe"></span></div>`);
    const pop = an.pop.slice(-360), { ctx, w, h } = canvas2d($('#pp'));
    if (pop.length > 1) {
      const ids = [...new Set(pop.flatMap(p => Object.keys(p.c)))].map(Number);
      let mx = 1; for (const p of pop) { let s = 0; for (const k in p.c) s += p.c[k]; mx = Math.max(mx, s); }
      const base = new Float32Array(pop.length), fx = i => i / (pop.length - 1) * w, fy = v => h - 2 - v / mx * (h - 6);
      for (const id of ids) {
        const s = sim.species.get(id); if (!s) continue;
        const ys = pop.map(p => p.c[id] || 0);
        ctx.beginPath(); ys.forEach((v, i) => { const y = fy(base[i] + v); i ? ctx.lineTo(fx(i), y) : ctx.moveTo(fx(i), y); });
        for (let i = ys.length - 1; i >= 0; i--) ctx.lineTo(fx(i), fy(base[i]));
        ctx.closePath(); ctx.fillStyle = rgbCss(s.color, 0.55); ctx.fill();
        ys.forEach((v, i) => base[i] += v);
      }
      ctx.fillStyle = FAINT; ctx.font = font(this.fs * 0.8, 'mono'); ctx.textAlign = 'left'; ctx.fillText(`day ${Math.floor(pop[0].t)}`, 0, h - 4); ctx.textAlign = 'right'; ctx.fillText('now', w, h - 4);
    }
    $('#pl').innerHTML = sps.map(s => `<div class="row"><span class="l"><span class="sw" style="background:${rgbCss(s.color)}"></span><span class="sp">${esc(s.name)}</span></span><span class="v">${s.count}</span></div>`).join('');
    $('#pb').innerHTML = `${fmt(sim.biota.fish.reduce((a, f) => a + f.M, 0), 0)}<small>g</small>`;
    $('#pe').textContent = String(sim.biota.eggs.length);
  }
  evolution() {
    const sim = this.sim, an = sim.analytics, sps = this.speciesShown().slice(0, 5);
    const gen = sim.biota.fish.reduce((m, f) => Math.max(m, f.gen), 0);
    const born = an.births.filter(b => sim.day - b.day < 1).length;
    this.html(`<div class="row"><span class="l">Deepest generation</span><span class="big" id="eg"></span></div><div class="row"><span class="l">Born in the last day</span><span class="v" id="eb"></span></div>
      <div class="gt dd" id="ed"></div>
      <div class="note">Species means over time</div>
      <div class="row"><span class="l">Adult size</span><span class="v"><small>grams, log scale</small></span><canvas id="e1" style="height:9vh"></canvas></div>
      <div class="row"><span class="l">Diet</span><span class="v"><small>plants → fish</small></span><canvas id="e2" style="height:9vh"></canvas></div>
      <div class="row"><span class="l">Thermal optimum</span><span class="v"><small>°C</small></span><canvas id="e3" style="height:9vh"></canvas></div>`);
    $('#eg').textContent = String(gen); $('#eb').textContent = String(born);
    // drift since founding: how far each lineage has moved from its first recorded mean
    const pct = (a, b) => { const v = (b - a) / Math.max(1e-6, Math.abs(a)) * 100; return (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1) + '%'; };
    $('#ed').innerHTML = '<span>Since founding</span><span>size</span><span>diet</span><span>T<sub>opt</sub></span>' + sps.map(s => { const a = an.traits.get(s.id) || []; if (a.length < 2) return ''; const f = a[0], l = a[a.length - 1];
      return `<span class="sp"><span class="sw" style="background:${rgbCss(s.color)}"></span>${esc(s.name.split(' ')[0])}</span><span>${pct(10 ** f.logMmax, 10 ** l.logMmax)}</span><span>${pct(f.diet, l.diet)}</span><span>${(l.Topt - f.Topt >= 0 ? '+' : '−') + Math.abs(l.Topt - f.Topt).toFixed(2)}°</span>`; }).join('');
    for (const [id, key] of [['e1', 'logMmax'], ['e2', 'diet'], ['e3', 'Topt']]) {
      const { ctx, w, h } = canvas2d($('#' + id));
      const series = sps.map(s => [s, (an.traits.get(s.id) || []).slice(-300)]).filter(([, a]) => a.length > 1);
      if (!series.length) continue;
      let t0 = Infinity, t1 = -Infinity, a = Infinity, b = -Infinity;
      for (const [, arr] of series) for (const p of arr) { t0 = Math.min(t0, p.t); t1 = Math.max(t1, p.t); a = Math.min(a, p[key]); b = Math.max(b, p[key]); }
      const pad = (b - a) * 0.2 || 0.05; a -= pad; b += pad;
      ctx.strokeStyle = HAIR; ctx.beginPath(); ctx.moveTo(0, h - 0.5); ctx.lineTo(w, h - 0.5); ctx.stroke();
      for (const [s, arr] of series) {
        ctx.beginPath(); arr.forEach((p, i) => { const x = (p.t - t0) / Math.max(1e-6, t1 - t0) * w, y = h - (p[key] - a) / (b - a) * h; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
        ctx.strokeStyle = rgbCss(s.color, 0.9); ctx.lineWidth = 1.4; ctx.stroke();
      }
    }
  }
  lineages() {
    const sim = this.sim, L = sim.species.list, out = [];
    const walk = s => { out.push(s); for (const c of L.filter(c => c.parent === s.id)) walk(c); };
    for (const s of L.filter(s => !s.parent)) walk(s);
    const rows = out.slice(-14);
    this.html(`<canvas class="fig" id="lt" style="height:${Math.min(60, 8 + rows.length * 5.2)}vh"></canvas><div class="note" id="ln"></div>`);
    const { ctx, w, h } = canvas2d($('#lt')), now = sim.day, rh = h / Math.max(1, rows.length), y = new Map();
    rows.forEach((s, i) => y.set(s.id, (i + 0.5) * rh));
    const fx = t => t / Math.max(1, now) * w * 0.4;
    ctx.font = font(this.fs * 0.92, 'serif'); ctx.textBaseline = 'middle';
    for (const s of rows) {
      const yy = y.get(s.id), xa = fx(s.born), xb = fx(s.extinct ?? now), dead = s.extinct !== null;
      if (s.parent && y.has(s.parent)) { ctx.strokeStyle = FAINT; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(xa, y.get(s.parent)); ctx.lineTo(xa, yy); ctx.stroke(); }
      ctx.strokeStyle = rgbCss(s.color, dead ? 0.35 : 0.95); ctx.lineWidth = dead ? 1 : 1.5 + Math.sqrt(s.count) * 0.35;
      ctx.beginPath(); ctx.moveTo(xa, yy); ctx.lineTo(xb, yy); ctx.stroke();
      ctx.fillStyle = dead ? FAINT : INK; let nm = s.name + (dead ? ' †' : ''); while (nm.length > 4 && ctx.measureText(nm).width > w * 0.56) nm = nm.slice(0, -2); if (nm !== s.name + (dead ? ' †' : '')) nm += '…'; ctx.fillText(nm, w * 0.44, yy);
    }
    const spec = L.filter(s => s.parent).length, ext = L.filter(s => s.extinct !== null).length;
    $('#ln').textContent = `${L.length} species so far: ${spec} arose in the tank, ${ext} extinct. A lineage splits when its genomes form two stable clusters.`;
  }
  disparity() {
    const sim = this.sim, o = observatory; o.update(sim);
    const hist = o.hist.slice(), rows = [...o.bySp].map(([id, v]) => [sim.species.get(id), v]).filter(([s, v]) => s && v.n > 1).sort((a, b) => b[1].d - a[1].d).slice(0, 6);
    const dmax = Math.max(1e-6, ...rows.map(r => r[1].d));
    this.html(`<div class="row"><span class="l">Morphological disparity</span><span class="big" id="dv"></span></div>
      <div class="row"><span class="l">Over this session</span><span class="v"><small>mean distance to the centroid</small></span><canvas id="ds" style="height:9vh"></canvas></div>
      <div class="note">Spread of body plans inside each species</div><div class="bars" id="db"></div>`);
    $('#dv').textContent = fmt(o.disparity, 2);
    spark($('#ds'), hist.map(h => h.d), '#a3b8ef');
    $('#db').innerHTML = rows.map(([s, v]) => `<div class="bar"><span class="sp">${esc(s.name)}</span><span class="v">${v.d.toFixed(2)}</span><span class="t"><i style="width:${(v.d / dmax * 100).toFixed(0)}%;background:${rgbCss(s.color, 0.9)}"></i></span></div>`).join('');
  }
  novelty() {
    const sim = this.sim, o = observatory; o.update(sim);
    const top = o.top.filter(t => !t.f.dead).slice(0, 6), mx = Math.max(1e-6, ...top.map(t => t.score));
    this.html(`<div class="note">Living animals whose bodies are farthest from everything else, now or in the past</div>
      <div class="bars">${top.map(t => { const s = sim.species.get(t.f.sp); return `<div class="bar"><span class="sp"><span class="sw" style="background:${s ? rgbCss(s.color) : '#ccc'}"></span>${esc(s ? s.name : 'Unknown')}</span><span class="v">${this.group(t.f).replace(/s$/, '').toLowerCase()} · ${t.score.toFixed(2)}</span><span class="t"><i style="width:${(t.score / mx * 100).toFixed(0)}%;background:${s ? rgbCss(s.color, 0.9) : '#aaa'}"></i></span></div>`; }).join('')}</div>
      <div class="note">Score is the mean distance in body-plan space to the 8 nearest bodies among the living and an archive of ${o.archive.length} past forms.</div>`);
  }
  phylogeny() {
    const sim = this.sim, L = sim.species.list, kids = new Map(); for (const s of L) if (s.parent) { if (!kids.has(s.parent)) kids.set(s.parent, []); kids.get(s.parent).push(s); }
    const size = s => 1 + (kids.get(s.id) || []).reduce((a, c) => a + size(c), 0);
    // largest trees first; cap the leaves so the figure stays legible
    const roots = L.filter(s => !s.parent).sort((a, b) => size(b) - size(a) || a.id - b.id);
    const leaves = []; let nodes = 0;
    const tips = s => { const c = kids.get(s.id); return c && c.length ? c.reduce((a, k) => a + tips(k), 0) : 1; };
    const shown = []; let used = 0; for (const r of roots) { const t = tips(r); if (used + t > 18) continue; used += t; shown.push(r); }
    const depthMax = Math.max(1, ...shown.map(function d(s) { const c = kids.get(s.id); return c && c.length ? 1 + Math.max(...c.map(d)) : 0; }));
    const lay = new Map();                                           // species -> {depth, y}
    const walk = (s, d) => { const c = kids.get(s.id); if (!c || !c.length) { lay.set(s.id, { d, y: leaves.length, s }); leaves.push(s); return lay.get(s.id).y; } const ys = c.map(k => walk(k, d + 1)); const y = (Math.min(...ys) + Math.max(...ys)) / 2; lay.set(s.id, { d, y, s }); return y; };
    const rootYs = shown.map(r => walk(r, 0));
    const living = L.filter(s => s.extinct === null).length, ext = L.length - living;
    this.html(`<canvas class="fig" id="ph" style="height:${Math.min(58, 10 + leaves.length * 3.4)}vh"></canvas><div class="note" id="pn"></div>`);
    const { ctx, w, h } = canvas2d($('#ph')), rh = h / Math.max(1, leaves.length), x0 = 6, x1 = w * 0.5;
    const X = d => x0 + (depthMax ? d / depthMax : 0) * (x1 - x0 - 8), Y = y => (y + 0.5) * rh;
    ctx.font = font(this.fs * 0.9, 'serif'); ctx.textBaseline = 'middle'; ctx.lineWidth = 1;
    const node = (s, d, y) => {
      const dead = s.extinct !== null; ctx.strokeStyle = FAINT;
      for (const k of kids.get(s.id) || []) { const m = lay.get(k.id); ctx.beginPath(); ctx.moveTo(X(d), Y(y)); ctx.lineTo(X(d), Y(m.y)); ctx.lineTo(X(m.d), Y(m.y)); ctx.stroke(); node(k, m.d, m.y); }
      ctx.beginPath(); ctx.arc(X(d), Y(y), 3, 0, 7);
      if (dead) { ctx.strokeStyle = rgbCss(s.color, 0.55); ctx.stroke(); } else { ctx.fillStyle = rgbCss(s.color, 0.95); ctx.fill(); }
    };
    if (shown.length > 1) { ctx.strokeStyle = FAINT; ctx.beginPath(); ctx.moveTo(x0 - 3, Y(Math.min(...rootYs))); ctx.lineTo(x0 - 3, Y(Math.max(...rootYs))); ctx.stroke(); for (let i = 0; i < shown.length; i++) { ctx.beginPath(); ctx.moveTo(x0 - 3, Y(rootYs[i])); ctx.lineTo(X(0), Y(rootYs[i])); ctx.stroke(); } }
    shown.forEach((r, i) => node(r, 0, rootYs[i]));
    for (const s of leaves) { const m = lay.get(s.id), dead = s.extinct !== null; ctx.fillStyle = dead ? FAINT : INK; let nm = s.name + (dead ? ' †' : ''); const full = nm; while (nm.length > 4 && ctx.measureText(nm).width > w - x1 - 4) nm = nm.slice(0, -2); if (nm !== full) nm += '…'; ctx.fillText(nm, x1, Y(m.y)); }
    const split = L.filter(s => s.parent).length;
    $('#pn').textContent = `${living} living, ${ext} extinct (hollow). ${split} species arose in the tank; the rest are founders.${roots.length > shown.length ? ' Smaller trees are left out.' : ''}`;
  }
  mortality() {
    const sim = this.sim, recent = sim.analytics.deathsRec.filter(d => sim.day - d.day < 3);
    const by = new Map(); const tot = {};
    for (const d of recent) { if (!by.has(d.sp)) by.set(d.sp, {}); const o = by.get(d.sp); o[d.cause] = (o[d.cause] || 0) + 1; tot[d.cause] = (tot[d.cause] || 0) + 1; }
    const rows = [...by.entries()].map(([id, o]) => [sim.species.get(id), o, Object.values(o).reduce((a, b) => a + b, 0)]).filter(r => r[0]).sort((a, b) => b[2] - a[2]).slice(0, 6);
    const causes = Object.keys(tot).sort((a, b) => tot[b] - tot[a]);
    this.html(`<div class="row"><span class="l">Deaths, last three days</span><span class="big">${recent.length}</span></div><div class="bars">${rows.map(([s, o, n]) =>
      `<div class="bar"><span class="sp">${esc(s.name)}</span><span class="v">${n}</span><span class="t">${causes.filter(c => o[c]).map(c => `<i style="width:${(o[c] / n * 100).toFixed(1)}%;background:${CAUSE[c] || '#888'}"></i>`).join('')}</span></div>`).join('')}</div>
      <div class="legend">${causes.slice(0, 7).map(c => `<span><span class="sw" style="background:${CAUSE[c] || '#888'}"></span>${CAUSE_NAME[c] || c} ${Math.round(tot[c] / recent.length * 100)}%</span>`).join('')}</div>`);
  }
  foodweb() {
    const sim = this.sim, flows = sim.biota.flows, sps = this.speciesShown();
    this.html(`<canvas class="fig" id="fw" style="height:44vh"></canvas><div class="note">Height is trophic level, from realised diets. Line weight is energy flow.</div>`);
    const { ctx, w, h } = canvas2d($('#fw'));
    const res = { zoo: ['Plankton', 2.1, '#8fc1d8'], plant: ['Plants', 1, '#93d1a0'], det: ['Detritus', 1, '#c4ab83'], pellet: ['Pellets', 1.6, '#d9a273'], corpse: ['Carrion', 1.8, '#a6b2b4'] };
    const nodes = new Map();
    Object.entries(res).forEach(([k, [n, tl, c]], i, all) => nodes.set(k, { name: n, tl, color: c, r: 4, x: (i + 0.5) / all.length }));
    sps.forEach((s, i) => nodes.set('sp' + s.id, { name: s.name, tl: s.tl ?? 2.5, color: rgbCss(s.color), r: 4 + Math.min(9, Math.sqrt(s.biomass || 1) * 0.9), x: sps.length > 1 ? 0.15 + 0.7 * i / (sps.length - 1) : 0.5, sp: true }));
    const tmax = Math.max(3.2, ...[...nodes.values()].map(n => n.tl)), top = this.fs * 2.2, bot = this.fs * 1.6;
    const fy = tl => h - bot - (tl - 1) / (tmax - 1) * (h - top - bot);
    const edges = []; for (const [k, v] of flows) { const [src, dst] = k.split('>'); const from = src.includes(':') ? 'sp' + src.split(':')[1] : src; if (nodes.has(from) && nodes.has('sp' + dst)) edges.push([from, 'sp' + dst, v]); }
    const vmax = Math.max(1, ...edges.map(e => e[2]));
    for (const [a, b, v] of edges) {
      const A = nodes.get(a), B = nodes.get(b), xa = A.x * w, xb = B.x * w, ya = fy(A.tl), yb = fy(B.tl);
      ctx.strokeStyle = 'rgba(190,215,220,0.28)'; ctx.lineWidth = 0.4 + 4 * Math.sqrt(v / vmax);
      ctx.beginPath(); if (a === b) ctx.arc(xa + 9, ya, 7, 0, 7); else { ctx.moveTo(xa, ya); ctx.bezierCurveTo(xa, (ya + yb) / 2, xb, (ya + yb) / 2, xb, yb); } ctx.stroke();
    }
    ctx.textAlign = 'center';
    for (const n of nodes.values()) {
      const x = n.x * w, y = fy(n.tl);
      ctx.beginPath(); ctx.arc(x, y, n.r, 0, 7); ctx.fillStyle = n.color; ctx.fill();
      ctx.font = n.sp ? font(this.fs * 0.82, 'serif') : font(this.fs * 0.78); ctx.fillStyle = n.sp ? INK : MUTE;
      const label = n.sp ? n.name.split(' ')[0] : n.name;
      ctx.fillText(label, Math.max(ctx.measureText(label).width / 2, Math.min(w - ctx.measureText(label).width / 2, x)), n.sp ? y - n.r - 6 : y + n.r + this.fs);
    }
  }
  genetics() {
    const sim = this.sim, an = sim.analytics, sps = this.speciesShown().filter(s => s.count > 3).slice(0, 4);
    const g = sps.map(s => [s, an.popgen(s.id)]).filter(([, p]) => p);
    const top = g[0];
    this.html(`<div class="note">Neutral microsatellites: observed vs expected heterozygosity</div><div class="bars">${g.map(([s, p]) =>
      `<div class="bar"><span class="sp">${esc(s.name.split(' ')[0])}</span><span class="v">${p.Ho.toFixed(2)} / ${p.He.toFixed(2)}</span><span class="t"><i style="width:${(p.Ho * 100).toFixed(0)}%;background:${rgbCss(s.color, 0.9)}"></i></span></div>`).join('')}</div>
      <div class="gt"><span></span><span>N<sub>e</sub></span><span>F<sub>IS</sub></span><span>alleles</span>${g.map(([s, p]) => `<span class="sp"><span class="sw" style="background:${rgbCss(s.color)}"></span>${esc(s.name.split(' ')[0])}</span><span>${p.Ne.toFixed(0)}</span><span>${p.Fis.toFixed(2)}</span><span>${p.alleles.toFixed(1)}</span>`).join('')}</div>
      ${top ? `<div class="note">Immune genes (MHC), <span class="sp">${esc(top[0].name)}</span></div><div class="bars">${top[1].mhc.slice(0, 6).map(([a, n]) => `<div class="bar"><span>${esc(a)}</span><span class="v">${(n / (2 * top[1].n)).toFixed(2)}</span><span class="t"><i style="width:${(n / (2 * top[1].n) * 100).toFixed(0)}%;background:#c8a2e0"></i></span></div>`).join('')}</div><div class="note">${(() => { const ks = (this.sim.biota.strains || []).filter(st => st.sp === top[0].id && st.n > 0); if (!ks.length) return 'No pathogen is circulating in this species now. Alleles near a pathogen\'s key recognise it, so rare alleles and heterozygotes resist, and pathogens evolve away from common alleles.'; const keys = [...new Set(ks.map(st => st.key))].slice(0, 6).join(', '); return `${ks.reduce((a, st) => a + st.n, 0)} infected by ${ks.length} strain${ks.length > 1 ? 's' : ''}, keys ${keys}. Alleles within ~${P.pathKeyW} of a key recognise it, so selection favours them while that strain circulates.`; })()}</div>` : ''}`);
  }
  events() {
    const tidy = t => t.replace(/\s*\((D|peak) = [^)]*\)/g, '').replace(/\s*\(peak \d+\)/g, '');
    const ev = this.sim.events.filter(e => e.type !== 'keeper' || /restock/i.test(e.text)).slice(-7).reverse();
    this.html(`<ol class="ev">${ev.map(e => `<li><b>Day ${Math.floor(e.day)} · ${clock(e.day)}</b>${esc(tidy(e.text))}</li>`).join('')}</ol>`);
  }
}
