// Instrument panels, charts and controls. All drawing is Canvas 2D at device resolution.
import { P, PARAMS, PARAM_GROUPS, PRESETS, resetParams } from './params.js';
import { CHEM_SERIES, SEL_TRAITS, TRAIT_LABEL } from './analytics.js';
import { LOCI, CHROMS, IN_NAMES, OUT_NAMES, NI, NH, NO, FOUNDERS } from './genome.js';
import { CAUSES } from './biota.js';
import { rgbCss } from './species.js';
import { NX, NY, LX, LY, LZ } from './terrain.js';
import { nh3Fraction } from './chem.js';
import { CMAPS } from './render.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 2) => (v == null || !isFinite(v)) ? '–' : Math.abs(v) >= 1000 ? v.toFixed(0) : Math.abs(v) >= 100 ? v.toFixed(Math.min(d, 1)) : v.toFixed(d);
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const clock = day => { const h = ((day % 1) + 1) % 1 * 24; return `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`; };
const COL = { ink: '#dce6e4', mute: '#8a9ea2', faint: '#4d5f64', line: '#1d2b31', accent: '#ff6b4a', ok: '#4fc3a1', warn: '#e8b04a', bad: '#ff5a4a', grid: 'rgba(140,170,175,0.09)' };

function canvas2d(cv) {
  const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.max(10, r.width), H = Math.max(10, r.height);
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  ctx.font = '12px "IBM Plex Sans", system-ui, sans-serif'; ctx.textBaseline = 'middle';
  return { ctx, W, H };
}
function spark(cv, ys, color, lo, hi) {
  const { ctx, W, H } = canvas2d(cv);
  if (!ys || ys.length < 2) return;
  const n = Math.min(ys.length, 240), s = ys.slice(-n);
  let mn = lo ?? Math.min(...s), mx = hi ?? Math.max(...s);
  if (mx - mn < 1e-9) { mx += 1e-3; mn -= 1e-3; }
  ctx.beginPath();
  s.forEach((v, i) => { const x = i / (n - 1) * (W - 2) + 1, y = H - 2 - (v - mn) / (mx - mn) * (H - 4); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
  ctx.strokeStyle = color; ctx.lineWidth = 1.25; ctx.stroke();
  ctx.lineTo(W - 1, H); ctx.lineTo(1, H); ctx.closePath(); ctx.fillStyle = color.replace(/[\d.]+\)$/, '0.10)'); ctx.fill();
}
function niceTicks(lo, hi, n = 5) {
  const span = hi - lo || 1, step0 = span / n, mag = Math.pow(10, Math.floor(Math.log10(step0))), r = step0 / mag;
  const step = (r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10) * mag;
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}
function axes(ctx, x0, y0, x1, y1, xs, ys, xl, yl, fx = v => v, fy = v => v) {
  ctx.strokeStyle = COL.grid; ctx.lineWidth = 1; ctx.fillStyle = COL.mute; ctx.font = '11px "IBM Plex Mono", monospace';
  for (const t of ys) { const y = fy(t); ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); ctx.textAlign = 'right'; ctx.fillText(fmtTick(t), x0 - 6, y); }
  for (const t of xs) { const x = fx(t); ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke(); ctx.textAlign = 'center'; ctx.fillText(fmtTick(t), x, y1 + 12); }
  ctx.font = '12px "IBM Plex Sans", sans-serif'; ctx.fillStyle = COL.mute;
  if (xl) { ctx.textAlign = 'right'; ctx.fillText(xl, x1, y1 + 28); }
  if (yl) { ctx.textAlign = 'left'; ctx.fillText(yl, x0, y0 - 12); }
}
const fmtTick = t => Math.abs(t) >= 1000 ? (t / 1000) + 'k' : Math.abs(t) < 0.01 && t !== 0 ? t.toExponential(0) : String(+t.toPrecision(3));

// ---------------------------------------------------------------- lenses
export const LENSES = [
  { id: 'none', name: 'Natural light' },
  { id: 'T', name: 'Temperature', unit: '°C', cmap: 'thermal', f: (e, c) => e.f.T[c], auto: 0.3 },
  { id: 'O2', name: 'Dissolved oxygen', unit: 'µM', cmap: 'oxy', f: (e, c) => e.f.O2[c], lo: 0, hi: 260 },
  { id: 'pH', name: 'pH (total scale)', unit: '', cmap: 'phase', f: (e, c) => e.pH[c], auto: 0.05 },
  { id: 'NH3', name: 'Un-ionised ammonia', unit: 'µM', cmap: 'amp', f: (e, c) => e.f.NH4[c] * nh3Fraction(e.f.T[c], e.pH[c]), lo: 0, auto: 0.02 },
  { id: 'NO3', name: 'Nitrate', unit: 'µM', cmap: 'matter', f: (e, c) => e.f.NO3[c], lo: 0, auto: 0.5 },
  { id: 'PO4', name: 'Phosphate', unit: 'µM', cmap: 'matter', f: (e, c) => e.f.PO4[c], lo: 0, auto: 0.05 },
  { id: 'chl', name: 'Chlorophyll-a', unit: 'mg m⁻³', cmap: 'algae', f: (e, c) => e.f.PHY[c] * 12 * P.chlC, lo: 0, auto: 0.05 },
  { id: 'ZOO', name: 'Zooplankton', unit: 'µM C', cmap: 'deep', f: (e, c) => e.f.ZOO[c], lo: 0, auto: 0.1 },
  { id: 'DOC', name: 'Dissolved organic C', unit: 'µM', cmap: 'matter', f: (e, c) => e.f.DOC[c], auto: 1 },
  { id: 'PAR', name: 'Photosynthetic irradiance', unit: 'µmol m⁻² s⁻¹', cmap: 'haline', f: (e, c) => e.light[c], lo: 0, auto: 5 },
  { id: 'PATH', name: 'Pathogen load', unit: 'units', cmap: 'amp', f: (e, c) => e.f.PATH[c], lo: 0, auto: 0.01 },
  { id: 'flow', name: 'Flow speed + tracers', unit: 'cm s⁻¹', cmap: 'speed', f: (e, c) => Math.hypot(e.u[c], e.v[c]) * 100, lo: 0, auto: 0.5 },
];

export class UI {
  constructor(sim, renderer, app) {
    this.sim = sim; this.r = renderer; this.app = app;
    this.side = 'water'; this.dock = 'lineage';
    this.traitX = 'diet'; this.traitY = 'logMmax'; this.selSp = null; this.logFilter = 'all';
    this.lens = LENSES[0];
    this.buildTop(); this.buildSide(); this.buildDock(); this.buildParams(); this.bindStage();
    sim.onEvent = e => this.onEvent(e);
    for (const e of sim.events) this.onEvent(e, true);
    this.t = 0;
  }

  // ---------------------------------------------------------------- top bar
  buildTop() {
    const sel = $('#lens');
    sel.innerHTML = LENSES.map(l => `<option value="${l.id}">${esc(l.name)}</option>`).join('');
    sel.onchange = () => this.setLens(sel.value);
    $$('#speeds button').forEach(b => b.onclick = () => this.app.setSpeed(+b.dataset.s));
    $('#play').onclick = () => this.app.togglePause();
    $('#act-feed').onclick = () => this.sim.feedNow();
    $('#act-wc').onclick = () => this.sim.waterChange(0.2);
    $('#act-outbreak').onclick = () => this.sim.outbreak();
    const stock = $('#act-stock');
    stock.innerHTML = '<option value="">Stock fish…</option>' + FOUNDERS.map((f, i) => `<option value="${i}">${esc(f.genus + ' ' + f.epithet)} × 6</option>`).join('');
    stock.onchange = () => { if (stock.value !== '') this.sim.stock(+stock.value, 6); stock.value = ''; };
    const sc = $('#act-scenario');
    sc.innerHTML = '<option value="">Scenario…</option>' + PRESETS.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
    sc.onchange = () => { if (sc.value) { this.sim.applyPreset(sc.value); this.syncParams(); } sc.value = ''; };
  }

  setLens(id) {
    this.lens = LENSES.find(l => l.id === id) || LENSES[0];
    $('#lens').value = this.lens.id;
    this.r.lensCmap = this.lens.cmap || this.r.lensCmap;
    this.r.setLens(this.lens.id);
    this.updateLens(true);
  }
  updateLens(force) {
    const l = this.lens, key = $('#lenskey');
    if (l.id === 'none') { key.hidden = true; return; }
    const env = this.sim.viewEnv, data = this.r.lensData;
    let mn = Infinity, mx = -Infinity;
    const vals = new Float32Array(NX * NY);
    for (let c = 0; c < NX * NY; c++) { if (env.solid[c]) continue; const v = l.f(env, c); vals[c] = v; if (v < mn) mn = v; if (v > mx) mx = v; }
    let lo = l.lo ?? mn, hi = l.hi ?? mx;
    if (l.hi == null) { const span = Math.max(l.auto || 0.1, hi - lo); hi = lo + span; }
    if (l.lo == null && l.hi == null) { const mid = (mn + mx) / 2, span = Math.max(l.auto, mx - mn); lo = mid - span / 2; hi = mid + span / 2; }
    this.lensRange = [lo, hi];
    for (let c = 0; c < NX * NY; c++) { data[c * 2] = env.solid[c] ? 0 : (vals[c] - lo) / (hi - lo); data[c * 2 + 1] = env.solid[c] ? 0 : 1; }
    this.r.setLens(l.id, data);
    const ticks = niceTicks(lo, hi, 4);
    this.r.lensContours = Math.max(4, Math.min(16, (ticks.length - 1) * 2));
    key.hidden = false;
    key.innerHTML = `<div class="lk-name">${esc(l.name)}${l.unit ? ` <span>${esc(l.unit)}</span>` : ''}</div>
      <div class="lk-bar" style="background:linear-gradient(90deg,${CMAPS[l.cmap].join(',')})"></div>
      <div class="lk-ticks"><span>${fmt(lo, 2)}</span><span>${fmt((lo + hi) / 2, 2)}</span><span>${fmt(hi, 2)}</span></div>
      <div class="lk-note">Vertical section through the water column; white lines are isopleths.</div>`;
  }

  // ---------------------------------------------------------------- side panel
  buildSide() {
    $$('#sidetabs button').forEach(b => b.onclick = () => { this.side = b.dataset.t; $$('#sidetabs button').forEach(x => x.setAttribute('aria-selected', x === b)); this.renderSide(true); });
    // water readouts
    const G = [
      ['Physical', [['T', 'Temperature', '°C', 2, [24, 27.5], [22.5, 29.5]], ['S', 'Salinity', 'psu', 2, [33.5, 36.5], [32, 38]], ['meanSpeed', 'Mean current', 'cm/s', 2, null, null, 100], ['heater', 'Heater', '', 0], ['surfPAR', 'Surface PAR', 'µmol/m²/s', 0], ['bedPAR', 'PAR at the bed', 'µmol/m²/s', 0], ['kd', 'Kd (PAR)', 'm⁻¹', 3]]],
      ['Gases & carbonate', [['O2', 'Dissolved O₂', 'µM', 0, [150, 400], [90, 500]], ['O2sat', 'O₂ saturation', '%', 0, [80, 130], [55, 160]], ['minO2', 'Low-O₂ tail (2nd pct.)', 'µM', 0, [90, 400], [60, 500]], ['pH', 'pH (total)', '', 3, [7.9, 8.4], [7.75, 8.55]], ['pCO2', 'pCO₂', 'µatm', 0, [250, 800], [150, 1200]], ['DIC', 'DIC', 'µmol/kg', 0], ['TA', 'Total alkalinity', 'µeq/kg', 0, [2000, 2700], [1800, 3000]], ['omega', 'Ω aragonite', '', 2, [2.5, 6], [1.5, 8]]]],
      ['Nitrogen & phosphorus', [['NH4', 'Total ammonia', 'µM', 2, [0, 5], [0, 15]], ['NH3', 'Un-ionised NH₃', 'µM', 3, [0, 0.6], [0, 1.2]], ['NO2', 'Nitrite', 'µM', 2, [0, 2], [0, 8]], ['NO3', 'Nitrate', 'µM', 1, [0, 40], [0, 120]], ['PO4', 'Phosphate', 'µM', 2, [0, 2], [0, 6]], ['TN', 'System total N', 'µM', 0], ['TP', 'System total P', 'µM', 2]]],
      ['Plankton & organic matter', [['chl', 'Chlorophyll-a', 'mg/m³', 2, [0, 3], [0, 6]], ['ZOO', 'Zooplankton', 'µM C', 2], ['BAC', 'Bacterioplankton', 'µM C', 2], ['DOC', 'DOC', 'µM', 0], ['DET', 'Detrital POC', 'µM', 2], ['PATH', 'Pathogen load', 'units', 3, [0, 0.2], [0, 1]]]],
      ['Sediment', [['SOC', 'Sediment organic C', 'mmol/m²', 0], ['SOD', 'Sediment O₂ demand', 'mmol/m²/d', 1], ['OPD', 'O₂ penetration', 'mm', 2, null, null, 1000], ['RPD', 'Redox discontinuity', 'mm', 1, null, null, 1000], ['H2S', 'Sulfide inventory', 'mmol/m²', 1, [0, 30], [0, 60]], ['bedO2', 'O₂ at the bed', 'µM', 0, [120, 400], [60, 500]]]],
      ['Sump & refugium', [['sumpNH4', 'Sump ammonia', 'µM', 2], ['sumpAOB', 'Biofilter AOB', 'µM C', 1], ['refZ', 'Refugium copepods', 'mmol C', 0]]],
    ];
    this.water = G;
    const seriesOf = k => this.sim.analytics.s[k];
    $('#p-water').innerHTML = G.map(([g, rows]) => `<h3>${esc(g)}</h3><div class="rows">` + rows.map(([k, label, unit]) =>
      `<div class="rd" data-k="${k}"><span class="dot"></span><span class="lb">${esc(label)}</span><span class="v" id="w-${k}">–</span><span class="u">${esc(unit)}</span>${seriesOf(k) ? `<canvas class="sp" id="ws-${k}"></canvas>` : '<span class="sp"></span>'}</div>`).join('') + '</div>').join('');
    $('#varcount').textContent = `${PARAMS.length} parameters · ${CHEM_SERIES.length} recorded series · 17 transported fields`;
    $('#psearch').placeholder = `Search ${PARAMS.length} parameters`;
  }

  renderSide(force) {
    $$('.sidepane').forEach(p => p.hidden = p.id !== 'p-' + this.side);
    if (this.side === 'water') this.renderWater();
    else if (this.side === 'specimen') this.renderSpecimen(force);
    else this.renderSpecies();
  }

  renderWater() {
    const d = this.sim.env.diag, an = this.sim.analytics;
    for (const [, rows] of this.water) for (const [k, , , dp, okR, warnR, mul] of rows) {
      let v = d[k]; if (k === 'heater') v = d.heater ? 1 : 0; if (k === 'refZ') v = d.refZ;
      if (v == null) { const s = an.s[k]; v = s && s.length ? s[s.length - 1] : null; }
      const el = $('#w-' + k); if (!el) continue;
      const val = v == null ? null : v * (mul || 1);
      el.textContent = k === 'heater' ? (d.heater ? 'on' : 'off') : fmt(val, dp);
      const row = el.parentElement;
      let st = '';
      if (okR && v != null) st = (v >= okR[0] && v <= okR[1]) ? 'ok' : (v >= warnR[0] && v <= warnR[1]) ? 'warn' : 'bad';
      row.dataset.st = st;
      const cv = $('#ws-' + k);
      if (cv) spark(cv, an.s[k], st === 'bad' ? 'rgba(255,90,74,1)' : st === 'warn' ? 'rgba(232,176,74,1)' : 'rgba(120,190,200,1)');
    }
  }

  renderSpecimen(force) {
    const sim = this.sim, f = sim.selected, el = $('#p-specimen');
    if (!f) {
      el.innerHTML = sim.selectedDeath ? `<p class="empty">Specimen #${sim.selectedDeath.id} died on day ${sim.selectedDeath.day?.toFixed(1)} (${esc(sim.selectedDeath.cause)}).</p><p class="empty">Click any fish in the tank to inspect it.</p>`
        : `<p class="empty">Click any fish in the tank to inspect its genome, physiology and neural controller.</p><p class="empty">Keys: <kbd>F</kbd> follow · <kbd>Esc</kbd> release · <kbd>Space</kbd> pause · <kbd>1</kbd>–<kbd>4</kbd> speed · <kbd>L</kbd> next lens.</p>`;
      this.specId = null; return;
    }
    const sp = sim.species.get(f.sp), ph = f.ph, b = sim.biota;
    if (this.specId !== f.id || force) {
      this.specId = f.id;
      el.innerHTML = `
        <div class="sp-head"><span class="sw" style="background:${rgbCss(sp.color)}"></span><div><div class="sp-name">${esc(sp.name)}</div>
        <div class="sp-sub">#${f.id} · ${f.male ? '♂ male' : '♀ female'} · generation ${f.gen} · <span id="s-mode"></span></div></div></div>
        <div class="btnrow"><button id="s-follow">Follow</button><button id="s-release">Release</button></div>
        <div class="kv" id="s-kv"></div>
        <h3>Behavioural drives</h3><div id="s-dr" class="bars"></div>
        <h3>Neural controller <span class="h3n">14 → 8 recurrent → 7, weights are genes</span></h3><canvas id="s-nn" class="nn"></canvas>
        <h3>Karyogram <span class="h3n">top row maternal, bottom paternal</span></h3><canvas id="s-kar" class="kar"></canvas>
        <h3>Phenotype</h3><div class="pheno" id="s-ph"></div>`;
      $('#s-follow').onclick = () => { this.r.cam.follow = f; this.r.cam.zoom = Math.max(this.r.cam.zoom, 2.6); };
      $('#s-release').onclick = () => this.app.deselect();
      const keys = ['logMmax', 'depthR', 'gape', 'diet', 'depthPref', 'Topt', 'Tbreadth', 'pcrit', 'nh3Tol', 'metab', 'ageMat', 'eggE', 'kappa', 'senesc', 'school', 'aggr', 'bold', 'choosy', 'prefHue', 'vision', 'hue', 'sat', 'ornament', 'spawnSite'];
      $('#s-ph').innerHTML = keys.map(k => {
        const l = LOCI.find(x => x.name === k); const v = ph[k], t = (v - l.min) / (l.max - l.min);
        return `<div class="ph"><span>${esc(l.label)}</span><span class="phv">${fmt(v, 2)}${l.unit ? ' ' + esc(l.unit) : ''}</span><span class="phb"><i style="width:${(t * 100).toFixed(1)}%"></i></span></div>`;
      }).join('') + `<div class="ph"><span>MHC genotype</span><span class="phv">α ${ph.mhcA}/${ph.mhcB} · β ${ph.mhcC}/${ph.mhcD}</span><span></span></div>`;
      this.drawKaryogram($('#s-kar'), f);
    }
    $('#s-mode').textContent = f.mode;
    const fe = sim.biota.envOf(f), T = fe.f.T[fe.cellAt(f.x, f.y)], O = fe.f.O2[fe.cellAt(f.x, f.y)];
    const cap = b.reserveCap(f), gut = b.gutCap(f);
    const kv = [
      ['Age', fmt(f.age, 1) + ' d'], ['Mass', fmt(f.M, f.M < 1 ? 3 : 2) + ' g'], ['Length', (f.L * 1000).toFixed(0) + ' mm'],
      ['Reserve', (f.E / cap * 100).toFixed(0) + ' %'], ['Gut fill', (f.gut / gut * 100).toFixed(0) + ' %'], ['Health', (f.health * 100).toFixed(0) + ' %'],
      ['Speed', fmt(f.U / Math.max(0.005, f.L), 2) + ' BL/s'], ['Tail beat', fmt(f.beat, 1) + ' Hz'], ['Thermal perf.', (f.perf * 100).toFixed(0) + ' %'],
      ['T here', fmt(T, 2) + ' °C'], ['O₂ here', fmt(O, 0) + ' µM'], ['Infection', f.infected > 0 ? (f.infected * 100).toFixed(0) + ' %' : (f.immune > 0 ? 'immune' : 'none')],
      ['Mature', f.mature ? 'yes' : 'no'], ['Offspring', String(f.offspring)], ['Parents', f.mom ? `#${f.mom} × #${f.dad}` : 'founder'],
    ];
    $('#s-kv').innerHTML = kv.map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join('');
    $('#s-dr').innerHTML = OUT_NAMES.map((n, i) => `<div class="bar"><span>${n}</span><span class="bt"><i style="width:${(f.dr[i] * 100).toFixed(0)}%"></i></span><span class="bv">${f.dr[i].toFixed(2)}</span></div>`).join('');
    this.drawNN($('#s-nn'), f);
  }

  drawNN(cv, f) {
    const { ctx, W, H } = canvas2d(cv);
    const w = f.ph.nn, xs = [70, W / 2, W - 62];
    const yI = i => 10 + i * (H - 20) / (NI - 1), yH = h => 24 + h * (H - 48) / (NH - 1), yO = o => 20 + o * (H - 40) / (NO - 1);
    ctx.lineWidth = 1;
    for (let h = 0; h < NH; h++) for (let i = 0; i < NI; i++) {
      const v = w[h * NI + i]; if (Math.abs(v) < 0.6) continue;
      ctx.strokeStyle = v > 0 ? `rgba(79,195,161,${Math.min(0.8, Math.abs(v) / 5 * (0.3 + Math.abs(f.lastIn[i])))})` : `rgba(255,107,74,${Math.min(0.8, Math.abs(v) / 5 * (0.3 + Math.abs(f.lastIn[i])))})`;
      ctx.beginPath(); ctx.moveTo(xs[0], yI(i)); ctx.lineTo(xs[1], yH(h)); ctx.stroke();
    }
    for (let o = 0; o < NO; o++) for (let h = 0; h < NH; h++) {
      const v = w[NI * NH + NH + o * NH + h]; if (Math.abs(v) < 0.6) continue;
      ctx.strokeStyle = v > 0 ? `rgba(79,195,161,${Math.min(0.85, Math.abs(v) / 5 * (0.3 + Math.abs(f.hid[h])))})` : `rgba(255,107,74,${Math.min(0.85, Math.abs(v) / 5 * (0.3 + Math.abs(f.hid[h])))})`;
      ctx.beginPath(); ctx.moveTo(xs[1], yH(h)); ctx.lineTo(xs[2], yO(o)); ctx.stroke();
    }
    const node = (x, y, a) => { ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 7); ctx.fillStyle = `rgba(220,230,228,${0.15 + 0.85 * Math.min(1, Math.abs(a))})`; ctx.fill(); ctx.strokeStyle = COL.faint; ctx.stroke(); };
    ctx.font = '11px "IBM Plex Sans", sans-serif'; ctx.fillStyle = COL.mute;
    for (let i = 0; i < NI; i++) { node(xs[0], yI(i), f.lastIn[i]); ctx.textAlign = 'right'; ctx.fillStyle = COL.mute; ctx.fillText(IN_NAMES[i], xs[0] - 9, yI(i)); }
    for (let h = 0; h < NH; h++) { node(xs[1], yH(h), f.hid[h]); const r = w[NI * NH + h]; if (Math.abs(r) > 0.3) { ctx.beginPath(); ctx.arc(xs[1] + 8, yH(h) - 6, 5, 3.6, 2.4 + 6.28); ctx.strokeStyle = r > 0 ? 'rgba(79,195,161,0.6)' : 'rgba(255,107,74,0.6)'; ctx.stroke(); } }
    for (let o = 0; o < NO; o++) { node(xs[2], yO(o), f.dr[o]); ctx.textAlign = 'left'; ctx.fillStyle = COL.mute; ctx.fillText(OUT_NAMES[o], xs[2] + 9, yO(o)); }
  }

  drawKaryogram(cv, f) {
    const { ctx, W, H } = canvas2d(cv);
    const chroms = CHROMS.filter(c => c.id !== 'sex');
    const rowH = (H - 10) / chroms.length;
    ctx.font = '11px "IBM Plex Sans", sans-serif';
    const cm = CMAPS.haline.map(h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
    const col = t => { t = Math.max(0, Math.min(1, t)) * (cm.length - 1); const k = Math.min(cm.length - 2, Math.floor(t)), q = t - k; return `rgb(${cm[k].map((c, i) => Math.round(c + (cm[k + 1][i] - c) * q)).join(',')})`; };
    chroms.forEach((c, ci) => {
      const idx = LOCI.map((l, i) => i).filter(i => LOCI[i].chr === c.id);
      const y = 4 + ci * rowH, x0 = 92, w = W - x0 - 4;
      ctx.fillStyle = COL.mute; ctx.textAlign = 'right'; ctx.fillText(c.name.split(' · ')[1] || c.name, x0 - 6, y + rowH / 2 - 1);
      const cw = w / idx.length;
      idx.forEach((li, k) => {
        const l = LOCI[li];
        for (const [h, arr] of [[0, f.g.a], [1, f.g.b]]) {
          const t = (arr[li] - l.min) / (l.max - l.min);
          ctx.fillStyle = col(t);
          ctx.fillRect(x0 + k * cw, y + h * (rowH * 0.42) + 1, Math.max(0.6, cw - (cw > 3 ? 0.6 : 0)), rowH * 0.4 - 1);
        }
      });
    });
  }

  renderSpecies() {
    const sim = this.sim, an = sim.analytics;
    const alive = sim.species.list.filter(s => s.extinct === null && s.count > 0).sort((a, b) => b.count - a.count);
    const ext = sim.species.list.filter(s => s.extinct !== null);
    $('#p-species').innerHTML = alive.map(s => {
      const par = s.parent ? sim.species.get(s.parent) : null;
      const m = s.mean;
      return `<div class="spc" data-sp="${s.id}"><div class="sp-head"><span class="sw" style="background:${rgbCss(s.color)}"></span><div><div class="sp-name">${esc(s.name)}</div>
        <div class="sp-sub">${s.founder ? 'founder lineage' : 'arose day ' + s.born.toFixed(1) + ' from ' + esc(par ? par.name : '?')}</div></div><b class="cnt">${s.count}</b></div>
        <canvas class="spk" id="spk-${s.id}"></canvas>
        <div class="kv small"><div><span>Biomass</span><b>${fmt(s.biomass, 1)} g</b></div><div><span>Trophic level</span><b>${fmt(s.tl ?? 2, 2)}</b></div><div><span>Eggs</span><b>${s.eggs}</b></div>
        <div><span>Mean L</span><b>${((m.L || 0) * 1000).toFixed(0)} mm</b></div><div><span>Diet index</span><b>${fmt(m.diet, 2)}</b></div><div><span>T<sub>opt</sub></span><b>${fmt(m.Topt, 1)} °C</b></div></div></div>`;
    }).join('') + (ext.length ? `<h3>Extinct</h3><div class="extl">${ext.map(s => `<div><span class="sw" style="background:${rgbCss(s.color)}"></span><i>${esc(s.name)}</i> <span class="mute">day ${s.born.toFixed(0)}–${s.extinct.toFixed(0)}, peak ${s.peak}</span></div>`).join('')}</div>` : '');
    for (const s of alive) {
      const ys = an.pop.map(p => p.c[s.id] || 0);
      const cv = $('#spk-' + s.id); if (cv) spark(cv, ys, rgbCss(s.color));
    }
    $$('#p-species .spc').forEach(d => d.onclick = () => {
      const id = +d.dataset.sp, fish = sim.biota.fish.filter(f => f.sp === id);
      if (fish.length) this.app.select(fish[Math.floor(Math.random() * fish.length)]);
    });
  }

  // ---------------------------------------------------------------- dock
  buildDock() {
    $$('#docktabs button').forEach(b => b.onclick = () => { this.dock = b.dataset.t; $$('#docktabs button').forEach(x => x.setAttribute('aria-selected', x === b)); $$('.dockpane').forEach(p => p.hidden = p.id !== 'd-' + this.dock); this.renderDock(true); });
    const opts = Object.entries(TRAIT_LABEL).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
    $('#tx').innerHTML = opts; $('#ty').innerHTML = opts; $('#tx').value = this.traitX; $('#ty').value = this.traitY;
    $('#tx').onchange = e => { this.traitX = e.target.value; this.renderDock(true); };
    $('#ty').onchange = e => { this.traitY = e.target.value; this.renderDock(true); };
    $$('#logf button').forEach(b => b.onclick = () => { this.logFilter = b.dataset.f; $$('#logf button').forEach(x => x.setAttribute('aria-pressed', x === b)); this.renderLog(); });
    $('#dockToggle').onclick = () => document.body.classList.toggle('dock-min');
  }

  renderDock(force) {
    const k = this.dock;
    if (k === 'lineage') this.drawMuller();
    else if (k === 'phylo') this.drawPhylo();
    else if (k === 'traits') this.drawTraits();
    else if (k === 'selection') this.drawSelection();
    else if (k === 'genetics') this.drawGenetics();
    else if (k === 'web') this.drawWeb();
    else if (k === 'chem') this.drawChem(force);
    else if (k === 'mort') this.drawMortality();
    else if (k === 'log' && force) this.renderLog();
  }

  speciesOrder() {
    const L = this.sim.species.list, out = [];
    const kids = id => L.filter(s => s.parent === id);
    const walk = s => { out.push(s); for (const c of kids(s.id)) walk(c); };
    for (const s of L.filter(s => !s.parent)) walk(s);
    return out;
  }

  drawMuller() {
    const cv = $('#c-lineage'), { ctx, W, H } = canvas2d(cv), an = this.sim.analytics;
    const pop = an.pop; if (pop.length < 2) return;
    const order = this.speciesOrder();
    const x0 = 46, x1 = W - 150, y0 = 24, y1 = H - 34;
    const t0 = pop[0].t, t1 = pop[pop.length - 1].t;
    let mx = 1; for (const p of pop) { let s = 0; for (const k in p.c) s += p.c[k]; mx = Math.max(mx, s); }
    const fx = t => x0 + (t - t0) / Math.max(1e-6, t1 - t0) * (x1 - x0), fy = v => y1 - v / mx * (y1 - y0);
    axes(ctx, x0, y0, x1, y1, niceTicks(t0, t1, 6), niceTicks(0, mx, 4), 'day', 'individuals (stacked, ordered by descent)', fx, fy);
    const base = new Float32Array(pop.length);
    const labels = [];
    for (const s of order) {
      const ys = pop.map(p => p.c[s.id] || 0);
      if (!ys.some(v => v > 0)) continue;
      ctx.beginPath();
      pop.forEach((p, i) => { const x = fx(p.t), y = fy(base[i] + ys[i]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      for (let i = pop.length - 1; i >= 0; i--) ctx.lineTo(fx(pop[i].t), fy(base[i]));
      ctx.closePath(); ctx.fillStyle = rgbCss(s.color, 0.85); ctx.fill();
      ctx.strokeStyle = 'rgba(8,14,16,0.6)'; ctx.lineWidth = 0.8; ctx.stroke();
      const last = pop.length - 1;
      if (ys[last] > 0) labels.push([s, fy(base[last] + ys[last] / 2), ys[last]]);
      for (let i = 0; i < pop.length; i++) base[i] += ys[i];
    }
    ctx.font = 'italic 12px "IBM Plex Serif", serif'; ctx.textAlign = 'left';
    let lastY = -99;
    labels.sort((a, b) => a[1] - b[1]).forEach(([s, y, n]) => { y = Math.max(y, lastY + 15); lastY = y; ctx.fillStyle = rgbCss(s.color); ctx.fillText(`${s.name} (${n})`, x1 + 8, y); });
  }

  drawPhylo() {
    const cv = $('#c-phylo'), { ctx, W, H } = canvas2d(cv), sim = this.sim;
    const order = this.speciesOrder(); if (!order.length) return;
    const now = sim.day, x0 = 30, x1 = W - 230, y0 = 38, y1 = H - 30;
    const fx = t => x0 + t / Math.max(1, now) * (x1 - x0);
    const row = new Map(); order.forEach((s, i) => row.set(s.id, y0 + (i + 0.5) * (y1 - y0) / order.length));
    axes(ctx, x0, y0 - 8, x1, y1, niceTicks(0, now, 6), [], 'day', 'species tree (branch width ∝ current abundance)', fx, () => 0);
    for (const s of order) {
      const y = row.get(s.id), xa = fx(s.born), xb = fx(s.extinct ?? now);
      if (s.parent) { ctx.strokeStyle = COL.faint; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(xa, row.get(s.parent)); ctx.lineTo(xa, y); ctx.stroke(); }
      ctx.strokeStyle = rgbCss(s.color, s.extinct !== null ? 0.45 : 1); ctx.lineWidth = s.extinct !== null ? 1.5 : 2 + Math.sqrt(s.count) * 0.7;
      ctx.beginPath(); ctx.moveTo(xa, y); ctx.lineTo(xb, y); ctx.stroke();
      if (s.extinct !== null) { ctx.fillStyle = COL.mute; ctx.fillText('†', xb + 4, y); }
      ctx.font = 'italic 12px "IBM Plex Serif", serif'; ctx.fillStyle = s.extinct !== null ? COL.faint : COL.ink; ctx.textAlign = 'left';
      ctx.fillText(s.name + (s.extinct === null ? `  ${s.count}` : ''), Math.max(xb, x1) + 12, y);
      ctx.font = '12px "IBM Plex Sans", sans-serif';
    }
  }

  drawTraits() {
    const cv = $('#c-traits'), { ctx, W, H } = canvas2d(cv), sim = this.sim;
    const lx = LOCI.find(l => l.name === this.traitX), ly = LOCI.find(l => l.name === this.traitY);
    const fish = sim.biota.fish; if (!fish.length) return;
    let ax = Infinity, bx = -Infinity, ay = Infinity, by = -Infinity;
    for (const f of fish) { const x = f.ph[this.traitX], y = f.ph[this.traitY]; ax = Math.min(ax, x); bx = Math.max(bx, x); ay = Math.min(ay, y); by = Math.max(by, y); }
    const px = (bx - ax) * 0.08 || (lx.max - lx.min) * 0.05, py = (by - ay) * 0.08 || (ly.max - ly.min) * 0.05;
    ax -= px; bx += px; ay -= py; by += py;
    const x0 = 52, x1 = W - 16, y0 = 22, y1 = H - 36;
    const fx = v => x0 + (v - ax) / (bx - ax) * (x1 - x0), fy = v => y1 - (v - ay) / (by - ay) * (y1 - y0);
    axes(ctx, x0, y0, x1, y1, niceTicks(ax, bx, 6), niceTicks(ay, by, 4), TRAIT_LABEL[this.traitX], TRAIT_LABEL[this.traitY], fx, fy);
    for (const f of fish) {
      const s = sim.species.get(f.sp);
      ctx.beginPath(); ctx.arc(fx(f.ph[this.traitX]), fy(f.ph[this.traitY]), 2 + Math.min(5, f.L * 60), 0, 7);
      ctx.fillStyle = rgbCss(s.color, f.mature ? 0.85 : 0.45); ctx.fill();
      if (f === sim.selected) { ctx.strokeStyle = COL.accent; ctx.lineWidth = 2; ctx.stroke(); }
    }
    // species centroids with ±1 SD crosses
    for (const s of sim.species.alive()) {
      const g = fish.filter(f => f.sp === s.id); if (g.length < 3) continue;
      const mx = g.reduce((a, f) => a + f.ph[this.traitX], 0) / g.length, my = g.reduce((a, f) => a + f.ph[this.traitY], 0) / g.length;
      const sx = Math.sqrt(g.reduce((a, f) => a + (f.ph[this.traitX] - mx) ** 2, 0) / g.length), sy = Math.sqrt(g.reduce((a, f) => a + (f.ph[this.traitY] - my) ** 2, 0) / g.length);
      ctx.strokeStyle = rgbCss(s.color); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(fx(mx), fy(my), Math.abs(fx(mx + sx) - fx(mx)) + 1, Math.abs(fy(my + sy) - fy(my)) + 1, 0, 0, 7); ctx.stroke();
      ctx.font = 'italic 12px "IBM Plex Serif", serif'; ctx.fillStyle = COL.ink; ctx.textAlign = 'left'; const tw = ctx.measureText(s.name).width; ctx.fillText(s.name, Math.max(x0 + 4, Math.min(fx(mx) + 6, x1 - tw - 2)), Math.max(y0 + 12, fy(my) - 10));
    }
  }

  drawSelection() {
    const sim = this.sim, an = sim.analytics, el = $('#selbody');
    const sps = sim.species.alive().filter(s => s.count > 0);
    if (!this.selSp || !sps.find(s => s.id === this.selSp)) this.selSp = sps.sort((a, b) => b.count - a.count)[0]?.id;
    const chips = sps.map(s => `<button class="chip" aria-pressed="${s.id === this.selSp}" data-sp="${s.id}"><span class="sw" style="background:${rgbCss(s.color)}"></span>${esc(s.name)}</button>`).join('');
    const sel = an.selection(this.selSp), h2 = an.heritability(this.selSp);
    const maxB = Math.max(0.4, ...sel.rows.map(r => Math.abs(r.beta) + r.se));
    const rowsHtml = sel.rows.length ? sel.rows.map(r => {
      const l = (r.beta - r.se) / maxB, h = (r.beta + r.se) / maxB, sig = Math.abs(r.t) > 2;
      return `<tr><td>${esc(TRAIT_LABEL[r.trait])}</td><td class="num">${r.beta.toFixed(3)}</td><td class="num">±${r.se.toFixed(3)}</td><td class="num">${r.S.toFixed(3)}</td>
      <td class="ci"><span class="zero"></span><span class="ci-l" style="left:${50 + l * 50}%;width:${(h - l) * 50}%"></span><span class="ci-p ${sig ? (r.beta > 0 ? 'pos' : 'neg') : ''}" style="left:${50 + r.beta / maxB * 50}%"></span></td></tr>`;
    }).join('') : `<tr><td colspan="5" class="mute">${esc(sel.note || `Needs ≥ 40 completed lifetimes of born individuals (have ${sel.n}).`)}</td></tr>`;
    const h2Html = h2.map(r => `<tr><td>${esc(TRAIT_LABEL[r.trait])}</td><td class="num">${r.h2 == null ? '–' : r.h2.toFixed(2)}</td><td class="num">${r.se == null ? '–' : '±' + r.se.toFixed(2)}</td><td class="num">${r.n}</td></tr>`).join('');
    el.innerHTML = `<div class="chips">${chips}</div><div class="two">
      <div><h4>Directional selection gradients β (Lande & Arnold 1983)</h4><p class="note">Multiple regression of relative lifetime reproductive success on standardised traits, from ${sel.n} completed lifetimes. Bars are ±1 SE; filled dots |t| > 2.</p>
      <div class="scroll"><table class="tbl"><thead><tr><th>Trait</th><th class="num">β</th><th class="num">SE</th><th class="num">S</th><th>β, scaled</th></tr></thead><tbody>${rowsHtml}</tbody></table></div></div>
      <div><h4>Narrow-sense heritability h²</h4><p class="note">Slope of offspring on mid-parent phenotype (Falconer), recent births.</p>
      <div class="scroll"><table class="tbl"><thead><tr><th>Trait</th><th class="num">h²</th><th class="num">SE</th><th class="num">n</th></tr></thead><tbody>${h2Html}</tbody></table></div></div></div>`;
    $$('#selbody .chip').forEach(b => b.onclick = () => { this.selSp = +b.dataset.sp; this.drawSelection(); });
  }

  drawGenetics() {
    const sim = this.sim, an = sim.analytics, el = $('#genbody');
    const sps = sim.species.alive().filter(s => s.count > 1).sort((a, b) => b.count - a.count);
    const rows = sps.map(s => {
      const g = an.popgen(s.id); if (!g) return '';
      const hw = g.hwChi > 3.84;
      return `<tr><td><span class="sw" style="background:${rgbCss(s.color)}"></span><i>${esc(s.name)}</i></td><td class="num">${g.n}</td><td class="num">${g.nm}:${g.nf}</td><td class="num">${g.Ne.toFixed(0)}</td>
        <td class="num">${g.Ho.toFixed(3)}</td><td class="num">${g.He.toFixed(3)}</td><td class="num">${g.Fis.toFixed(3)}</td><td class="num">${g.Gst == null ? '–' : g.Gst.toFixed(4)}</td><td class="num">${g.alleles.toFixed(1)}</td>
        <td class="num">${g.mhcHet.toFixed(2)}</td><td class="num ${hw ? 'warnc' : ''}">${g.hwChi.toFixed(2)}${hw ? ' *' : ''}</td></tr>`;
    }).join('');
    const top = sps[0] ? an.popgen(sps[0].id) : null;
    const mhcBars = top ? top.mhc.slice(0, 14).map(([a, n]) => `<div class="bar"><span>${esc(a)}</span><span class="bt"><i style="width:${(n / (2 * top.n) * 100).toFixed(1)}%"></i></span><span class="bv">${(n / (2 * top.n)).toFixed(2)}</span></div>`).join('') : '';
    el.innerHTML = `<div class="two"><div><h4>Population genetics, 12 neutral microsatellites + MHC</h4>
      <div class="scroll"><table class="tbl"><thead><tr><th>Species</th><th class="num">n</th><th class="num">♂:♀</th><th class="num">N<sub>e</sub></th><th class="num">H<sub>o</sub></th><th class="num">H<sub>e</sub></th><th class="num">F<sub>IS</sub></th><th class="num">G<sub>ST</sub></th><th class="num">A/locus</th><th class="num">MHC het.</th><th class="num">HW χ²</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="note">N<sub>e</sub> from sex ratio, 4N<sub>m</sub>N<sub>f</sub>/(N<sub>m</sub>+N<sub>f</sub>). G<sub>ST</sub> (Nei 1973) between the left and right halves of the tank. HW χ² on MHC class II-α, 1 d.f.; * p &lt; 0.05.</p></div>
      <div><h4>MHC allele frequencies${sps[0] ? ', ' + esc(sps[0].name) : ''}</h4><div class="bars">${mhcBars}</div><p class="note">Negative frequency-dependent selection: pathogens adapt to common alleles, so rare MHC alleles confer resistance.</p></div></div>`;
  }

  drawWeb() {
    const cv = $('#c-web'), { ctx, W, H } = canvas2d(cv), sim = this.sim, flows = sim.biota.flows;
    const nodes = new Map();
    const res = { zoo: ['Zooplankton', 2.1, '#9cc7d6'], plant: ['Macrophytes', 1, '#6fae5a'], det: ['Detritus', 1, '#b39b72'], pellet: ['Pellets', 1.6, '#c0844b'], corpse: ['Carcasses', 1.8, '#8b8f93'] };
    const sps = sim.species.alive().filter(s => s.count > 0);
    for (const [k, [n, tl, c]] of Object.entries(res)) nodes.set(k, { name: n, tl, color: c, size: 7, x: 0 });
    for (const s of sps) nodes.set('sp' + s.id, { name: s.name, tl: s.tl ?? 2.5, color: rgbCss(s.color), size: 6 + Math.sqrt(s.biomass) * 1.4, sp: s });
    const edges = [];
    for (const [k, v] of flows) {
      const [src, dst] = k.split('>');
      let from = src;
      if (src.startsWith('fish:')) from = 'sp' + src.split(':')[1];
      else if (src.startsWith('egg:')) from = 'sp' + src.split(':')[1];
      if (!nodes.has(from) || !nodes.has('sp' + dst)) continue;
      edges.push([from, 'sp' + dst, v, src.startsWith('egg:')]);
    }
    const x0 = 40, x1 = W - 40, y0 = 58, y1 = H - 24;
    const tls = [...nodes.values()].map(n => n.tl), tmax = Math.max(3.2, ...tls);
    const fy = tl => y1 - (tl - 1) / (tmax - 1) * (y1 - y0);
    const resK = Object.keys(res), spK = [...nodes.keys()].filter(k => k.startsWith('sp'));
    resK.forEach((k, i) => { nodes.get(k).x = x0 + (i + 0.5) / resK.length * (x1 - x0); });
    spK.sort((a, b) => nodes.get(a).tl - nodes.get(b).tl).forEach((k, i) => { nodes.get(k).x = x0 + (x1 - x0) * (0.18 + 0.64 * (spK.length > 1 ? i / (spK.length - 1) : 0.5)); });
    // trophic grid
    ctx.strokeStyle = COL.grid; ctx.fillStyle = COL.mute; ctx.font = '11px "IBM Plex Mono", monospace';
    for (let t = 1; t <= Math.floor(tmax); t++) { ctx.beginPath(); ctx.moveTo(x0, fy(t)); ctx.lineTo(x1, fy(t)); ctx.stroke(); ctx.textAlign = 'left'; ctx.fillText('TL ' + t, 4, fy(t)); }
    const vmax = Math.max(1, ...edges.map(e => e[2]));
    for (const [a, b, v, egg] of edges) {
      const A = nodes.get(a), B = nodes.get(b);
      ctx.strokeStyle = egg ? 'rgba(232,176,74,0.55)' : 'rgba(170,200,205,0.35)'; ctx.lineWidth = 0.5 + 7 * Math.sqrt(v / vmax);
      ctx.beginPath(); const ya = fy(A.tl), yb = fy(B.tl);
      if (a === b) { ctx.arc(A.x + 16, ya, 12, 0, 7); } else { ctx.moveTo(A.x, ya); ctx.bezierCurveTo(A.x, (ya + yb) / 2, B.x, (ya + yb) / 2, B.x, yb); }
      ctx.stroke();
    }
    for (const [, n] of nodes) {
      const y = fy(n.tl);
      ctx.beginPath(); ctx.arc(n.x, y, Math.min(26, n.size), 0, 7); ctx.fillStyle = n.color; ctx.fill(); ctx.strokeStyle = '#0a1114'; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = n.sp ? 'italic 12px "IBM Plex Serif", serif' : '12px "IBM Plex Sans", sans-serif';
      ctx.fillStyle = COL.ink; ctx.textAlign = 'center'; ctx.fillText(n.name + (n.sp ? ` · TL ${n.tl.toFixed(2)}` : ''), n.x, y - Math.min(26, n.size) - 9);
    }
  }

  drawChem(force) {
    const el = $('#chemgrid'), an = this.sim.analytics;
    if (force || !el.children.length) el.innerHTML = CHEM_SERIES.map(([k, n, u]) => `<div class="cm"><div class="cmh"><span>${esc(n)}</span><b id="cv-${k}">–</b><i>${esc(u)}</i></div><canvas id="cc-${k}"></canvas><div class="cmr" id="cr-${k}"></div></div>`).join('');
    for (const [k] of CHEM_SERIES) {
      const s = an.s[k]; if (!s.length) continue;
      const v = s[s.length - 1];
      $('#cv-' + k).textContent = fmt(v, 3);
      const n = Math.min(s.length, 400), sl = s.slice(-n);
      $('#cr-' + k).textContent = `${fmt(Math.min(...sl), 2)} – ${fmt(Math.max(...sl), 2)}`;
      spark($('#cc-' + k), sl, 'rgba(120,190,200,1)');
    }
  }

  drawMortality() {
    const cv = $('#c-mort'), { ctx, W, H } = canvas2d(cv), sim = this.sim, rec = sim.analytics.deathsRec;
    const sps = [...new Set(rec.map(r => r.sp))].map(id => sim.species.get(id)).filter(Boolean);
    if (!sps.length) { ctx.fillStyle = COL.mute; ctx.fillText('No deaths recorded yet.', 20, 30); return; }
    const causeCol = { predation: '#ff6b4a', starvation: '#e8b04a', senescence: '#8a9ea2', hypoxia: '#5b7cfa', ammonia: '#b05cd6', thermal: '#2ec4b6', disease: '#e04f8e', sulfide: '#c9c24a', background: '#4d5f64', nitrite: '#7bc96f', hybrid: '#ffffff' };
    const x0 = 210, x1 = W - 20, rowH = Math.min(34, (H - 60) / sps.length);
    ctx.font = '12px "IBM Plex Sans", sans-serif';
    sps.forEach((s, i) => {
      const r = rec.filter(d => d.sp === s.id), y = 20 + i * rowH;
      const c = {}; for (const d of r) c[d.cause] = (c[d.cause] || 0) + 1;
      const meanAge = r.reduce((a, d) => a + d.age, 0) / r.length;
      ctx.fillStyle = COL.ink; ctx.textAlign = 'right'; ctx.font = 'italic 12px "IBM Plex Serif", serif'; ctx.fillText(s.name, x0 - 10, y + rowH * 0.35);
      ctx.font = '11px "IBM Plex Mono", monospace'; ctx.fillStyle = COL.mute; ctx.fillText(`n ${r.length} · age ${meanAge.toFixed(1)} d`, x0 - 10, y + rowH * 0.75);
      let x = x0;
      for (const k of Object.keys(causeCol)) { const n = c[k] || 0; if (!n) continue; const w = n / r.length * (x1 - x0); ctx.fillStyle = causeCol[k]; ctx.fillRect(x, y + 3, Math.max(1, w - 1), rowH - 8); if (w > 60) { ctx.fillStyle = '#0a1114'; ctx.textAlign = 'left'; ctx.fillText(`${k} ${Math.round(n / r.length * 100)}%`, x + 5, y + rowH / 2 - 1); } x += w; }
    });
    let lx = x0, ly = H - 16;
    ctx.font = '11px "IBM Plex Sans", sans-serif';
    for (const [k, c] of Object.entries(causeCol)) { if (k === 'hybrid') continue; ctx.fillStyle = c; ctx.fillRect(lx, ly - 5, 10, 10); ctx.fillStyle = COL.mute; ctx.textAlign = 'left'; ctx.fillText(k, lx + 14, ly); lx += ctx.measureText(k).width + 30; if (lx > W - 80) { lx = x0; ly -= 16; } }
  }

  renderLog() {
    const ev = this.sim.events.filter(e => this.logFilter === 'all' || e.type === this.logFilter || (this.logFilter === 'evo' && ['speciation', 'extinction', 'hybrid'].includes(e.type)));
    $('#logbody').innerHTML = ev.slice(-300).reverse().map(e => `<div class="ev ev-${esc(e.type)}"><span class="evt">Day ${Math.floor(e.day)} ${clock(e.day)}</span><span class="evk">${esc(e.type)}</span><span>${esc(e.text)}</span></div>`).join('');
  }

  onEvent(e, quiet) {
    if (this.dock === 'log') this.renderLog();
    if (quiet) return;
    if (['speciation', 'extinction', 'alarm', 'hybrid'].includes(e.type)) {
      const t = document.createElement('div'); t.className = 'toast t-' + e.type; t.textContent = e.text;
      $('#toasts').prepend(t);
      setTimeout(() => t.classList.add('out'), 7000); setTimeout(() => t.remove(), 7600);
      while ($('#toasts').children.length > 4) $('#toasts').lastChild.remove();
    }
  }

  // ---------------------------------------------------------------- parameters
  buildParams() {
    const el = $('#parambody');
    $('#presets').innerHTML = PRESETS.map(p => `<button class="preset" data-p="${p.id}"><b>${esc(p.name)}</b><span>${esc(p.desc)}</span></button>`).join('');
    $$('#presets .preset').forEach(b => b.onclick = () => { this.sim.applyPreset(b.dataset.p); this.syncParams(); });
    el.innerHTML = PARAM_GROUPS.map(g => `<section class="pg" data-g="${esc(g)}"><h4>${esc(g)}</h4>` + PARAMS.filter(p => p.group === g).map(p =>
      `<div class="prm" data-k="${p.key}" data-s="${esc((p.label + ' ' + p.desc + ' ' + p.key + ' ' + g).toLowerCase())}">
        <label for="pr-${p.key}" title="${esc(p.desc)}">${esc(p.label)}</label>
        ${p.bool ? `<input type="checkbox" id="pr-${p.key}">` : `<input type="range" id="pr-${p.key}" min="${p.min}" max="${p.max}" step="${p.step}">`}
        <output id="po-${p.key}"></output><span class="pu">${esc(p.unit === 'on/off' ? '' : p.unit)}</span><p class="pd">${esc(p.desc)}</p></div>`).join('') + '</section>').join('');
    for (const p of PARAMS) {
      const inp = $('#pr-' + p.key);
      inp.oninput = () => { P[p.key] = p.bool ? (inp.checked ? 1 : 0) : +inp.value; this.syncParam(p); };
      inp.ondblclick = () => { P[p.key] = p.def; this.syncParam(p); };
    }
    $('#psearch').oninput = e => {
      const q = e.target.value.trim().toLowerCase();
      $$('.prm').forEach(r => r.hidden = q && !r.dataset.s.includes(q));
      $$('.pg').forEach(g => g.hidden = !$$('.prm', g).some(r => !r.hidden));
    };
    $('#preset-reset').onclick = () => { resetParams(); this.syncParams(); this.sim.log('keeper', 'All parameters reset to reference values.'); };
    this.syncParams();
  }
  syncParam(p) {
    const inp = $('#pr-' + p.key), out = $('#po-' + p.key), v = P[p.key];
    if (p.bool) inp.checked = !!v; else inp.value = v;
    out.textContent = p.bool ? (v ? 'on' : 'off') : (Math.abs(v) < 0.01 && v !== 0 ? v.toExponential(1) : +(+v).toPrecision(4));
    inp.closest('.prm').classList.toggle('changed', v !== p.def);
  }
  syncParams() { for (const p of PARAMS) this.syncParam(p); }

  // ---------------------------------------------------------------- stage interaction + HUD
  bindStage() {
    const cv = $('#gl'), cam = this.r.cam;
    let drag = null, moved = 0;
    cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, b: e.button, yaw: cam.yaw, pitch: cam.pitch, tx: cam.tx, ty: cam.ty }; moved = 0; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', e => {
      const r = cv.getBoundingClientRect();
      this.hover = [e.clientX - r.left, e.clientY - r.top];
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; moved = Math.max(moved, Math.hypot(dx, dy));
      if (moved < 4) return;
      if (drag.b === 2 || e.shiftKey) {
        const k = 1.6 / (cv.clientHeight * cam.zoom);
        cam.follow = null; cam.tx = drag.tx - dx * k; cam.ty = drag.ty + dy * k;
      } else {
        cam.yaw = Math.max(-0.75, Math.min(0.75, drag.yaw + dx * 0.004));
        cam.pitch = Math.max(-0.35, Math.min(0.6, drag.pitch + dy * 0.003));
      }
    });
    cv.addEventListener('pointerup', e => {
      if (drag && moved < 4) { const r = cv.getBoundingClientRect(); const f = this.r.pick(e.clientX - r.left, e.clientY - r.top); if (f) this.app.select(f); else if (e.button === 0) this.app.deselect(); }
      drag = null;
    });
    cv.addEventListener('pointerleave', () => { this.hover = null; });
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('wheel', e => {
      e.preventDefault();
      const z0 = cam.zoom; cam.zoom = Math.max(0.8, Math.min(9, cam.zoom * Math.exp(-e.deltaY * 0.0015)));
      if (!cam.follow && this.hover) {
        const r = cv.getBoundingClientRect(), nx = this.hover[0] / r.width - 0.5, ny = this.hover[1] / r.height - 0.5;
        const span = (LY + 0.4), k = span * (1 / z0 - 1 / cam.zoom);
        cam.tx = Math.max(0, Math.min(LX, cam.tx + nx * k * r.width / r.height)); cam.ty = Math.max(0, Math.min(LY, cam.ty - ny * k));
      }
      if (cam.zoom <= 0.85) { cam.tx += (LX / 2 - cam.tx) * 0.3; cam.ty += (LY * 0.47 - cam.ty) * 0.3; }
    }, { passive: false });
    $('#resetview').onclick = () => { Object.assign(cam, { tx: LX / 2, ty: LY * 0.5, tz: LZ * 0.45, yaw: 0, pitch: 0.04, zoom: 1.1, follow: null }); };
  }

  drawHUD() {
    const cv = $('#hud'), { ctx, W, H } = canvas2d(cv), sim = this.sim, r = this.r;
    const f = sim.selected;
    if (f) {
      const p = r.project(f.x, f.y, f.z);
      if (p) {
        const rad = Math.max(14, f.L * r.pxScale / p[2] * 0.62) * (cv.clientHeight / r.H * (r.W / cv.clientWidth));
        const R = Math.max(16, rad);
        ctx.strokeStyle = COL.accent; ctx.lineWidth = 1.5;
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { ctx.beginPath(); ctx.moveTo(p[0] + sx * R, p[1] + sy * R * 0.6); ctx.lineTo(p[0] + sx * R, p[1] + sy * (R * 0.6 + 7)); ctx.moveTo(p[0] + sx * R, p[1] + sy * (R * 0.6 + 7)); ctx.lineTo(p[0] + sx * (R - 7), p[1] + sy * (R * 0.6 + 7)); ctx.stroke(); }
        const sp = sim.species.get(f.sp);
        const label = `${sp.name}  #${f.id} ${f.male ? '♂' : '♀'}  ${f.mode}`;
        ctx.font = 'italic 12px "IBM Plex Serif", serif';
        const tw = ctx.measureText(label).width;
        let lx = p[0] + R + 10, ly = p[1] - R * 0.6 - 12;
        if (lx + tw + 12 > W) lx = p[0] - R - 10 - tw - 12;
        ctx.fillStyle = 'rgba(8,14,16,0.72)'; ctx.fillRect(lx, ly - 10, tw + 12, 20);
        ctx.fillStyle = COL.ink; ctx.textAlign = 'left'; ctx.fillText(label, lx + 6, ly);
      }
    }
    if (this.hover && !f) {
      const h = r.pick(this.hover[0], this.hover[1]);
      cv.style.cursor = h ? 'pointer' : 'grab';
      if (h) {
        const sp = sim.species.get(h.sp), t = `${sp.name} · ${(h.L * 1000).toFixed(0)} mm`;
        ctx.font = 'italic 12px "IBM Plex Serif", serif'; const tw = ctx.measureText(t).width;
        ctx.fillStyle = 'rgba(8,14,16,0.72)'; ctx.fillRect(this.hover[0] + 12, this.hover[1] - 22, tw + 12, 20);
        ctx.fillStyle = COL.ink; ctx.textAlign = 'left'; ctx.fillText(t, this.hover[0] + 18, this.hover[1] - 12);
      }
    }
    // scale bar at the front glass: 10 cm
    const a = r.project(LX - 0.2, 0.03, 0), b = r.project(LX - 0.1, 0.03, 0);
    if (a && b && b[0] < W && b[1] < H) {
      const y = Math.min(H - 14, a[1] + 18);
      ctx.strokeStyle = 'rgba(220,230,228,0.7)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(a[0], y - 4); ctx.lineTo(a[0], y); ctx.lineTo(b[0], y); ctx.lineTo(b[0], y - 4); ctx.stroke();
      ctx.fillStyle = 'rgba(220,230,228,0.75)'; ctx.font = '11px "IBM Plex Mono", monospace'; ctx.textAlign = 'center'; ctx.fillText('10 cm', (a[0] + b[0]) / 2, y - 10);
    }
  }

  // ---------------------------------------------------------------- per-frame
  frame(dt) {
    this.t += dt;
    const sim = this.sim;
    $('#day').textContent = 'Day ' + Math.floor(sim.day);
    $('#hour').textContent = clock(sim.day);
    const lvl = sim.env.lightLevel;
    $('#phase').textContent = lvl > 0.98 ? 'photoperiod' : lvl > 0.02 ? (sim.hour < 14 ? 'dawn ramp' : 'dusk ramp') : 'night';
    const nf = sim.biota.fish.length;
    $('#census').textContent = `${nf} fish · ${sim.species.alive().filter(s => s.count > 0).length} species · ${sim.biota.eggs.length} eggs · gen ≤ ${this.maxGen ?? 0}`;
    this.drawHUD();
    if (this.lens.id !== 'none' && ((this.lensT = (this.lensT || 0) + dt) > 0.25)) { this.lensT = 0; this.updateLens(); }
    if ((this.sideT = (this.sideT || 0) + dt) > 0.25) { this.sideT = 0; this.renderSide(); this.maxGen = sim.biota.fish.reduce((m, f) => Math.max(m, f.gen), 0); }
    if ((this.dockT = (this.dockT || 0) + dt) > (this.dock === 'traits' ? 0.25 : 1)) { this.dockT = 0; if (!document.body.classList.contains('dock-min')) this.renderDock(); }
    this.renderLegend();
  }

  renderLegend() {
    if ((this.legT = (this.legT || 0) + 1) % 30) return;
    const sps = this.sim.species.alive().filter(s => s.count > 0).sort((a, b) => b.count - a.count);
    $('#legend').innerHTML = sps.map(s => `<button class="leg" data-sp="${s.id}" title="Inspect a random ${esc(s.name)}"><span class="sw" style="background:${rgbCss(s.color)}"></span><i>${esc(s.name)}</i><b>${s.count}</b></button>`).join('');
    $$('#legend .leg').forEach(b => b.onclick = () => { const fish = this.sim.biota.fish.filter(f => f.sp === +b.dataset.sp); if (fish.length) this.app.select(fish[Math.floor(Math.random() * fish.length)]); });
  }
}
