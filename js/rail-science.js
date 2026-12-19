// Scientific telemetry for the showcase rail: dense instrument panels (water, chemistry, plankton, sediment, budgets,
// benthos, corals, demography, species), the genome and brain of the animal being filmed, population genetics, and a
// small rotating heat map of one environmental field. Everything here is read-only and runs at most ~1 Hz (the brain
// diagram repaints at 2 Hz); nothing touches the simulation.
import { nameClusters } from './behaviour.js';
import { updateOrganTypes, LAMBDA } from './organ-types.js';
import { NX, NY, N, DX, LY, LZ } from './terrain.js';
import { P } from './params.js';
import { density } from './chem.js';
import { rgbCss } from './species.js';
import { KIND, express as devExpress, distance as devDist } from './evo/genome.js';
import { LOCI } from './genome.js';
import { develop as devDevelop } from './evo/develop.js';
import { organDescriptors, biomech2 } from './evo/biomech2.js';
import { eyesOf, visualRange, reflectance, capacity, nosesOf, chemoInputs, bergPurcell, K_D, linesOf, lateralInputs, K_VIS, ampullaeOf, bioField } from './evo/sense.js';
import { soundLevels } from './env-signal.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fin = v => typeof v === 'number' && Number.isFinite(v);
const fmt = (v, d = 1) => fin(v) ? (Math.abs(v) >= 1e5 ? v.toExponential(1) : v.toFixed(d)) : '–';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const INK = 'rgba(223,232,230,0.9)', MUTE = 'rgba(223,232,230,0.68)', FAINT = 'rgba(223,232,230,0.42)', HAIR = 'rgba(223,232,230,0.12)';
const font = (px, kind = 'sans') => `${px}px ${kind === 'mono' ? '"IBM Plex Mono", monospace' : '"IBM Plex Sans", sans-serif'}`;
const C = { T: '#e8ab84', pH: '#a3b8ef', O2: '#7fcfc4', NH4: '#c8a2e0', NO3: '#a9cc8d', PO4: '#e3b3c8', PAR: '#e7d48c', ZOO: '#8fc1d8', chl: '#93d1a0', sed: '#c9b08a', neu: '#a6b2b4', warm: '#e88a76', bio: '#d6c48a' };
const OKC = '#a9cc8d', WARNC = '#d9b46c', BADC = '#e88a76';
const GENE = { axis: '#e7d48c', mod: '#e3b3c8', hox: '#8fc1d8', node: '#c8a2e0', conn: '#a9cc8d' };

function canvas2d(cv) {
  const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}
function spark(cv, ys, col) {
  const { ctx, w, h } = canvas2d(cv); ys = ys.filter(fin); if (ys.length < 2 || !w) return;
  let a = Infinity, b = -Infinity; for (const v of ys) { if (v < a) a = v; if (v > b) b = v; }
  const pad = (b - a) * 0.15 || Math.abs(b) * 0.02 || 1; a -= pad; b += pad;
  ctx.beginPath(); ys.forEach((v, i) => { const x = i / (ys.length - 1) * w, y = h - 1 - (v - a) / (b - a) * (h - 2); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
  ctx.strokeStyle = col; ctx.globalAlpha = 0.9; ctx.lineWidth = 1.1; ctx.stroke();
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.globalAlpha = 0.1; ctx.fillStyle = col; ctx.fill(); ctx.globalAlpha = 1;
}
const sumObj = o => { let s = 0; for (const k in o) s += o[k] || 0; return s; };
const sd = (a, m) => { if (a.length < 2) return 0; let s = 0; for (const v of a) s += (v - m) * (v - m); return Math.sqrt(s / (a.length - 1)); };
const mean = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0;

// palettes (perceptual, muted to sit on the dark glass)
const lerpC = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function makeLUT(stops, mute = 0.86) {
  const S = stops.map(hex), lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const u = i / 255 * (S.length - 1), k = Math.min(S.length - 2, Math.floor(u)), c = lerpC(S[k], S[k + 1], u - k), g = (c[0] + c[1] + c[2]) / 3;
    for (let q = 0; q < 3; q++) lut[i * 3 + q] = (c[q] * 0.85 + g * 0.15) * mute;
  }
  return lut;
}
const VIRIDIS = makeLUT(['#440154', '#482878', '#3e4989', '#31688e', '#26828e', '#1f9e89', '#35b779', '#6ece58', '#b5de2b', '#fde725']);
const DIVERG = makeLUT(['#3a6a9e', '#6f9bbd', '#b4c7d0', '#d8d4c8', '#dcb68e', '#cf8458', '#b04e36'], 0.9);
const lutCss = (lut, t) => { const i = clamp(Math.round(t * 255), 0, 255) * 3; return `rgb(${lut[i] | 0},${lut[i + 1] | 0},${lut[i + 2] | 0})`; };

// ---------------------------------------------------------------------------------------------------------------
export function installScience(rail) {
  const sci = new Science(rail);
  // slot the new panels into the rotation: environment after Water, genetics after Genetics
  const at = name => rail.panels.findIndex(p => p[0] === name);
  const env = sci.envPanels(), gen = sci.genPanels();
  const iw = at('Water'); rail.panels.splice(iw >= 0 ? iw + 1 : rail.panels.length, 0, ...env);
  const ig = at('Genetics'); rail.panels.splice(ig >= 0 ? ig + 1 : rail.panels.length, 0, ...gen);
  rail.dwell = 14; rail.t = rail.dwell;
  return sci;
}

class Science {
  constructor(rail) {
    this.rail = rail; this.samples = []; this.hist = {}; this.acc = 0; this.brainAcc = 0; this.cache = new Map(); this.lastSim = null; this.last = null;
    this.mini = new MiniMap(this);
  }
  get sim() { return this.rail.sim; }
  // -------------------------------------------------------------- sampling of counters (rates per day over a ~3-day window)
  counters() {
    const sim = this.sim, env = sim.env, fx = env.flux, b = sim.biota, bn = sim.benthos;
    return {
      day: sim.day, gpp: fx.gpp || 0, resp: fx.resp || 0, feed: fx.feed || 0, skim: fx.skim || 0, skimN: fx.skimN || 0, skimP: fx.skimP || 0, denit: fx.denit || 0,
      burial: fx.burial || 0, nfix: fx.nfix || 0, refug: fx.refug || 0, wc: fx.wc || 0, airO2: fx.airO2 || 0, airCO2: fx.airCO2 || 0,
      calcB: b.calcified || 0, calcC: bn ? bn.calc || 0 : 0, births: b.births || 0, deaths: sumObj(b.deaths), eggs: b.eggsLaid || 0,
      spawns: sim.spawns || 0, hybrids: sim.hybridSpawns || 0, dev: b.devEvents ? b.devEvents.length : 0, innov: sim.innov ? sim.innov.next : 0,
      TN: (env.diag.TN || 0) * env.volume, TP: (env.diag.TP || 0) * env.volume,
    };
  }
  // per-day rate over roughly the last minute of wall time (one sim day is a real day at 1x, so "now", not a daily mean)
  rate(key, secs = 60) {
    const s = this.samples, cur = s[s.length - 1]; if (!cur || s.length < 8) return null;
    const old = s[Math.max(0, s.length - 1 - secs)], span = cur.day - old.day; if (!(span > 1e-5)) return null;
    const v = (cur[key] - old[key]) / span; return fin(v) ? v : null;
  }
  frame(dt) {
    const sim = this.sim; if (!sim || !sim.env) return;
    if (this.lastSim !== sim) { this.lastSim = sim; this.samples = []; this.hist = {}; this.cache.clear(); }
    this.acc += dt; this.mini.frame(dt);
    if (this.acc >= 1) {
      this.acc = 0;
      try {
        const c = this.counters(), s = this.samples, l = s[s.length - 1];
        if (l && c.day < l.day) { this.samples = []; this.hist = {}; }
        this.samples.push(c); if (this.samples.length > 400) this.samples.shift();
        const d = sim.env.diag, h = this.hist;
        for (const k in d) if (fin(d[k])) { const a = h[k] || (h[k] = []); a.push(d[k]); if (a.length > 240) a.shift(); }
        for (const k of ['gpp', 'resp', 'denit', 'skim', 'burial', 'feed']) { const r = this.rate(k); if (r !== null) { const a = h['r_' + k] || (h['r_' + k] = []); a.push(r); if (a.length > 120) a.shift(); } }
      } catch (e) { console.error(e); }
    }
    if ((this.brainAcc += dt) >= 0.5 && this.rail.panels[this.rail.i] && this.rail.panels[this.rail.i][0] === 'Brain' && !this.rail.fading) { this.brainAcc = 0; try { this.paintBrain(); } catch (e) { console.error(e); } }
  }
  ready(name) {
    const sim = this.sim;
    if (name === 'Genome' || name === 'Brain') { const f = this.subject(); return !!(f && f.g && f.g.dev && (name === 'Genome' || f.brain)); }
    if (name === 'Pop. genetics' || name === 'Genetic distance') return sim.species.alive().filter(s => s.count > 0).length > 1;
    if (name === 'Budgets') return this.samples.length > 8 && this.rate('gpp') !== null;
    if (name === 'Organ types') return !!updateOrganTypes(sim);
    if (name === 'Senses') { const f = this.subject(); return !!(P.organGenomes && f && f.g && f.g.dev); }
    if (name === 'Corals') return sim.biota.fish.some(f => f.cap && f.cap.symb > 0.3);
    return undefined;
  }
  // the animal the camera is filming (or the last one it filmed, or the most interesting brain)
  subject() {
    const sim = this.sim, w = typeof window !== 'undefined' ? window.halocline : null, f = w && w.dir && w.dir.shot ? w.dir.shot.f : null;
    if (f && !f.dead && f.g) { this.lastSubj = f; return f; }
    if (this.lastSubj && !this.lastSubj.dead && sim.biota.fish.includes(this.lastSubj)) return this.lastSubj;
    let best = null, bs = -1;
    for (const q of sim.biota.fish) { if (q.dead || !q.brain || !q.g || !q.g.dev) continue; const s = q.brain.src.length + q.M * 0.001; if (s > bs) { bs = s; best = q; } }
    return (this.lastSubj = best);
  }
  speciesTop(n = 6) { return this.sim.species.alive().filter(s => s.count > 0).sort((a, b) => b.count - a.count).slice(0, n); }
  memo(key, ttl, fn) { const t = performance.now(), c = this.cache.get(key); if (c && t - c.t < ttl * 1000) return c.v; const v = fn(); this.cache.set(key, { t, v }); return v; }

  // -------------------------------------------------------------- html helpers
  // row: label, value, unit, options {k: series key, col, ok:[lo,hi], warn:[lo,hi], d: decimals}
  row(label, v, d, unit, o = {}) {
    const col = o.col || C.neu;
    let st = o.on === undefined ? '' : o.on ? OKC : '';
    if (o.ok && fin(v)) st = v >= o.ok[0] && v <= o.ok[1] ? OKC : o.warn && v >= o.warn[0] && v <= o.warn[1] ? WARNC : BADC;
    let id = '';
    if (o.k) { const ys = (this.sim.analytics.s[o.k] && this.sim.analytics.s[o.k].length > 3 ? this.sim.analytics.s[o.k].slice(-160) : this.hist[o.k]) || null; if (ys && ys.length > 2) { id = `s${this.sid.length}`; this.sid.push([id, ys.slice(-160), col]); } }
    return `<div class="sr"><span class="l"><i class="sd" style="background:${col}"></i>${label}</span><span class="v">${o.txt !== undefined ? esc(o.txt) : fmt(v, d)}${o.txt === undefined && unit ? `<small>${esc(unit)}</small>` : ''}</span>${id ? `<canvas data-s="${id}"></canvas>` : '<i></i>'}<b class="st" style="background:${st || 'transparent'}"></b></div>`;
  }
  head(t) { return `<div class="sh">${esc(t)}</div>`; }
  note(t) { return `<div class="note">${t}</div>`; }
  page(...parts) {
    this.sid = [];
    return parts;
  }
  show(html) {
    const body = $('#p-body'); if (!body) return;
    body.innerHTML = `<div class="sci">${html}</div>`;
    for (const [id, ys, col] of this.sid) { const cv = body.querySelector(`canvas[data-s="${id}"]`); if (cv) spark(cv, ys, col); }
  }
  mk(title, fn) { return [title, () => { this.sid = []; this.after = null; try { const html = fn.call(this); if (html != null) this.show(html); if (this.after) this.after(); } catch (e) { console.error(e); } }]; }

  // -------------------------------------------------------------- environment panels
  envPanels() {
    return [
      this.mk('Physics', this.pWater), this.mk('Carbonate', this.pCarb), this.mk('Nitrogen & P', this.pNP),
      this.mk('Plankton', this.pPlankton), this.mk('Microbes', this.pMicro), this.mk('Sediment', this.pSed),
      this.mk('Budgets', this.pBudget), this.mk('Light', this.pLight), this.mk('Benthos', this.pBenthos),
      this.mk('Corals', this.pCoral), this.mk('Demography', this.pDemo), this.mk('Life history', this.pLife), ...(this.sim.envs ? [this.mk('Habitats', this.pSections)] : []), this.mk('Species traits', this.pTraits),
    ];
  }
  genPanels() {
    return [this.mk('Genome', this.pGenome), this.mk('Brain', this.pBrain), this.mk('Pop. genetics', this.pPopgen), this.mk('Genetic distance', this.pDist), this.mk('Mutation', this.pMut), this.mk('Organ types', this.pOrgans), this.mk('Senses', this.pSenses)];
  }
  rowProfile(f) {   // horizontal mean of a field per row (bottom -> top)
    const env = this.sim.env, out = new Float32Array(NY), n = new Float32Array(NY);
    for (const c of env.water) { const j = (c / NX) | 0; out[j] += f(c); n[j]++; }
    for (let j = 0; j < NY; j++) out[j] = n[j] ? out[j] / n[j] : NaN;
    return out;
  }
  pWater() {
    const sim = this.sim, env = sim.env, d = env.diag, F = env.f;
    let tmin = 99, tmax = -99; for (const c of env.water) { const t = F.T[c]; if (t < tmin) tmin = t; if (t > tmax) tmax = t; }
    const Tp = this.rowProfile(c => F.T[c]), Sp = this.rowProfile(c => F.S[c]), Up = this.rowProfile(c => Math.hypot(env.u[c], env.v[c]));
    const top = [], bot = []; for (let j = NY - 4; j < NY; j++) if (fin(Tp[j])) top.push(Tp[j]); for (let j = 0; j < NY; j++) if (fin(Tp[j]) && bot.length < 3) bot.push(Tp[j]);
    const dT = mean(top) - mean(bot), rho = density(d.T, d.S, P.alphaT, P.betaS);
    const rt = density(mean(top), mean(this.rowProfile(c => F.S[c]).filter(fin)), P.alphaT, P.betaS), rb = density(mean(bot), d.S, P.alphaT, P.betaS);
    const N2 = 9.81 / 1025 * (rb - rt) / Math.max(0.3, LY - 0.3);
    const hm = (v, n) => `<div class="mini" data-prof="${n}"></div>`;
    const html = this.head('Thermal & haline') +
      this.row('Temperature', d.T, 2, '°C', { k: 'T', col: C.T, ok: [24, 27.5], warn: [22, 29.5] }) +
      this.row('T min – max', 0, 0, '', { txt: `${fmt(tmin, 2)} – ${fmt(tmax, 2)}`, col: C.T }) +
      this.row('Salinity', d.S, 2, 'psu', { k: 'S', col: C.neu, ok: [33, 36], warn: [31, 38] }) +
      this.row('Density σt', rho - 1000, 2, 'kg/m³', { col: C.neu }) +
      this.row('Sump temperature', F.T[N], 2, '°C', { col: C.T }) + this.row('Room temperature', sim.roomT ? sim.roomT() : NaN, 1, '°C', { col: C.neu }) +
      this.head('Stratification') +
      this.row('ΔT top − bottom', dT, 2, 'K', { col: C.T, ok: [-0.4, 0.4], warn: [-1, 1] }) +
      this.row('Buoyancy N²', N2 * 1e4, 2, '×10⁻⁴ s⁻²', { col: C.neu }) +
      this.head('Flow') +
      this.row('Mean speed', d.meanSpeed * 100, 2, 'cm/s', { k: 'meanSpeed', col: C.ZOO }) + this.row('Peak speed', d.maxSpeed * 100, 1, 'cm/s', { col: C.ZOO }) +
      this.head('Equipment') +
      this.row('Heater', 0, 0, '', { col: C.warm, txt: d.heater ? `on · ${P.heaterW} W` : 'off', on: d.heater }) + this.row('Chiller', 0, 0, '', { col: C.ZOO, txt: d.chiller ? `on · ${P.chillerW} W` : 'off', on: d.chiller }) +
      this.row('Circulation pump', P.pumpOn ? P.pumpVel * 100 : 0, 0, 'cm/s jet', { col: C.O2, on: P.pumpOn }) +
      `<canvas class="prof" id="wprof"></canvas>` + this.note('Profiles bottom to top: temperature, salinity, speed. Dot: within the usual reef range.');
    this.after = () => this.profiles($('#wprof'), [[Tp, C.T, 'T'], [Sp, C.neu, 'S'], [Up, C.ZOO, 'speed']]);
    return html;
  }
  profiles(cv, list) {
    if (!cv) return;
    const { ctx, w, h } = canvas2d(cv); if (!w) return;
    const gw = w / list.length;
    list.forEach(([arr, col, name], q) => {
      const x0 = q * gw + 4, x1 = (q + 1) * gw - 4; let a = Infinity, b = -Infinity; for (const v of arr) if (fin(v)) { a = Math.min(a, v); b = Math.max(b, v); }
      if (!(b > a)) { b = a + 1e-6; } const pad = (b - a) * 0.1 + 1e-9;
      ctx.strokeStyle = HAIR; ctx.strokeRect(x0 - 0.5, 2.5, x1 - x0, h - 5);
      ctx.beginPath(); let m = 0; arr.forEach((v, j) => { if (!fin(v)) return; const x = x0 + (v - a + pad) / (b - a + 2 * pad) * (x1 - x0), y = h - 3 - j / (NY - 1) * (h - 6); m ? ctx.lineTo(x, y) : ctx.moveTo(x, y); m++; });
      ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = FAINT; ctx.font = font(9, 'mono'); ctx.textAlign = 'left'; ctx.fillText(name, x0 + 2, 11); ctx.textAlign = 'right'; ctx.fillText(fmt(b, b > 10 ? 1 : 2), x1 - 2, 11); ctx.fillText(fmt(a, a > 10 ? 1 : 2), x1 - 2, h - 5);
    });
  }
  pCarb() {
    const sim = this.sim, d = sim.env.diag, R = this.rate.bind(this);
    const airC = R('airCO2'), airO = R('airO2'), calc = (R('calcB') || 0) + (R('calcC') || 0);
    return this.head('Carbonate') +
      this.row('pH (total scale)', d.pH, 3, '', { k: 'pH', col: C.pH, ok: [7.9, 8.4], warn: [7.6, 8.6] }) +
      this.row('Total alkalinity', d.TA, 0, 'µeq/kg', { k: 'TA', col: C.pH, ok: [2200, 2900], warn: [1900, 3200] }) +
      this.row('DIC', d.DIC, 0, 'µmol/kg', { k: 'DIC', col: C.pH }) +
      this.row('pCO₂', d.pCO2, 0, 'µatm', { k: 'pCO2', col: C.pH, ok: [150, 700], warn: [70, 1200] }) +
      this.row('CO₃²⁻', d.CO3, 0, 'µmol/kg', { col: C.pH }) + this.row('HCO₃⁻', d.HCO3, 0, 'µmol/kg', { col: C.pH }) +
      this.row('Ω aragonite', d.omega, 2, '', { k: 'omega', col: C.pH, ok: [3, 8], warn: [2, 10] }) +
      this.head('Oxygen') +
      this.row('Dissolved O₂', d.O2, 0, 'µM', { k: 'O2', col: C.O2, ok: [180, 320], warn: [120, 380] }) +
      this.row('O₂ saturation', d.O2sat, 0, '%', { k: 'O2sat', col: C.O2, ok: [85, 125], warn: [60, 160] }) +
      this.row('O₂ at the bed', d.bedO2, 0, 'µM', { k: 'bedO2', col: C.O2, ok: [150, 400], warn: [80, 450] }) +
      this.row('O₂ 2nd percentile', d.minO2, 0, 'µM', { k: 'minO2', col: C.O2, ok: [120, 400], warn: [60, 450] }) +
      this.head('Air exchange · calcification') +
      this.row('CO₂ invasion', airC, 1, 'mmol/d', { col: C.pH }) + this.row('O₂ invasion', airO, 0, 'mmol/d', { col: C.O2 }) +
      this.row('CaCO₃ deposited', calc, 2, 'mmol/d', { col: C.neu }) +
      this.note('Total-scale constants (Millero), Ω = [Ca][CO₃] / K<sub>sp</sub>. Dots: green inside reef range.');
  }
  pNP() {
    const d = this.sim.env.diag, din = d.DIN, dip = d.PO4, rat = dip > 1e-6 ? din / dip : NaN, tnp = d.TP > 1e-6 ? d.TN / d.TP : NaN;
    return this.head('Nitrogen') +
      this.row('Ammonium + NH₃', d.NH4, 2, 'µM', { k: 'NH4', col: C.NH4, ok: [0, 5], warn: [0, 15] }) +
      this.row('Un-ionised NH₃', d.NH3, 3, 'µM', { k: 'NH3', col: C.NH4, ok: [0, 0.1], warn: [0, 0.4] }) +
      this.row('Nitrite', d.NO2, 2, 'µM', { k: 'NO2', col: C.NH4, ok: [0, 1], warn: [0, 4] }) +
      this.row('Nitrate', d.NO3, 1, 'µM', { k: 'NO3', col: C.NO3, ok: [0, P.wcNO3], warn: [0, P.wcNO3 * 3] }) +
      this.row('DIN (NH₄+NO₂+NO₃)', din, 1, 'µM', { col: C.NO3 }) +
      this.row('Total N (all pools in water)', d.TN, 1, 'µM', { k: 'TN', col: C.NO3 }) +
      this.head('Phosphorus') +
      this.row('Phosphate', d.PO4, 3, 'µM', { k: 'PO4', col: C.PO4, ok: [0, P.wcPO4], warn: [0, P.wcPO4 * 3] }) +
      this.row('Total P', d.TP, 2, 'µM', { k: 'TP', col: C.PO4 }) +
      this.row('Sump NH₄', d.sumpNH4, 2, 'µM', { col: C.NH4 }) +
      this.head('Stoichiometry') +
      this.row('DIN : DIP', rat, 1, '(Redfield 16)', { col: C.neu }) + this.row('TN : TP', tnp, 1, '', { col: C.neu }) +
      this.row('Limiting nutrient', 0, 0, '', { col: C.PO4, txt: !fin(rat) ? '–' : rat > 16 ? 'phosphorus' : 'nitrogen' }) +
      this.note(`Keeper acts at NO₃ > ${P.wcNO3} µM or PO₄ > ${P.wcPO4} µM. Dots: green below the action level.`);
  }
  pPlankton() {
    const d = this.sim.env.diag, zeu = d.kd > 1e-6 ? Math.min(LY, 4.605 / d.kd) : LY, poc = (d.PHY + d.ZOO + d.BAC + d.DET);
    return this.head('Plankton') +
      this.row('Chlorophyll-a', d.chl, 2, 'mg/m³', { k: 'chl', col: C.chl, ok: [0, 3], warn: [0, 10] }) +
      this.row('Phytoplankton C', d.PHY, 2, 'µM C', { k: 'PHY', col: C.chl }) +
      (d.phyESD ? this.row('Mean cell size (evolving)', d.phyESD, 1, 'µm · started at 5', { col: C.chl }) : '') +
      this.row('Zooplankton C', d.ZOO, 2, 'µM C', { k: 'ZOO', col: C.ZOO }) +
      this.row('Bacterioplankton C', d.BAC, 2, 'µM C', { k: 'BAC', col: C.bio }) +
      this.row('Zoo : phyto', d.PHY > 1e-6 ? d.ZOO / d.PHY : NaN, 2, '', { col: C.ZOO }) +
      this.head('Organic matter') +
      this.row('Dissolved organic C', d.DOC, 1, 'µM', { k: 'DOC', col: C.sed }) +
      this.row('Detritus POC', d.DET, 2, 'µM', { k: 'DET', col: C.sed }) +
      this.row('Total POC', poc, 2, 'µM', { col: C.sed }) +
      this.head('Optics') +
      this.row('Attenuation Kd', d.kd, 3, 'm⁻¹', { k: 'kd', col: C.PAR }) +
      this.row('PAR at surface', d.surfPAR, 0, 'µmol/m²/s', { col: C.PAR }) + this.row('PAR at the bed', d.bedPAR, 0, 'µmol/m²/s', { k: 'bedPAR', col: C.PAR }) +
      this.row('Euphotic depth (1 %)', zeu, 2, `m of ${fmt(LY, 2)}`, { col: C.PAR }) +
      this.note('Kd = Kw + k<sub>chl</sub>·Chl + k<sub>CDOM</sub>·DOC + k<sub>det</sub>·(DET+BAC). Zooplankton graze with Holling III.');
  }
  pMicro() {
    const sim = this.sim, env = sim.env, d = env.diag, R = this.rate.bind(this), th = d.T - 20;
    const thn = Math.pow(P.nitrTheta, th), O2 = d.O2;
    const nit = (P.aobMu / P.aobYield) * d.AOB * d.NH4 / (P.aobKsN + d.NH4) * O2 / (P.aobKsO + O2) * thn;
    const nitO = (P.nobMu / P.nobYield) * d.NOB * d.NO2 / (P.nobKsN + d.NO2) * O2 / (P.nobKsO + O2) * thn;
    return this.head('Nitrifiers') +
      this.row('AOB biomass (water)', d.AOB, 3, 'µM C', { k: 'AOB', col: C.NH4 }) + this.row('NOB biomass (water)', d.NOB, 3, 'µM C', { k: 'NOB', col: C.NO3 }) +
      this.row('AOB in the sump biofilter', d.sumpAOB, 2, 'µM C', { k: 'sumpAOB', col: C.NH4 }) +
      this.row('NH₄ → NO₂ (potential)', nit, 2, 'µM/d', { col: C.NH4 }) + this.row('NO₂ → NO₃ (potential)', nitO, 2, 'µM/d', { col: C.NO3 }) +
      this.row('Temperature factor θ^(T−20)', thn, 2, '', { col: C.T }) +
      this.head('Removal') +
      this.row('Denitrification', R('denit'), 2, 'mmol N/d', { k: 'r_denit', col: C.NO3 }) +
      this.row('Skimmer export', R('skim'), 1, 'mmol/d', { k: 'r_skim', col: C.sed }) + this.row('Skimmer', 0, 0, '', { col: C.neu, txt: P.skimOn ? `on · ${fmt(P.skimEff * 100, 1)} %/pass` : 'off', on: P.skimOn }) +
      this.row('Refugium N uptake', R('refug'), 2, 'mmol N/d', { col: C.chl }) +
      this.head('Disease') +
      this.row('Pathogen load', d.PATH, 3, '', { k: 'PATH', col: C.warm, ok: [0, 0.1], warn: [0, 0.5] }) +
      this.row('UV steriliser', 0, 0, '', { col: C.neu, txt: P.uvOn ? `on · ${fmt(P.uvKill * 100, 0)} %` : 'off', on: P.uvOn }) +
      this.note('Double-Monod kinetics in biofilm; potentials use the tank-mean fields (actual rates are cell-by-cell).');
  }
  pSed() {
    const sim = this.sim, env = sim.env, d = env.diag, R = this.rate.bind(this);
    let mat = 0, sedp = 0, opd = 0, rpdMin = 1e9, rpdMax = 0, h2sMax = 0;
    for (let i = 0; i < NX; i++) { mat += env.MAT[i]; sedp += env.SEDP[i]; opd += env.OPD[i]; rpdMin = Math.min(rpdMin, env.RPD[i]); rpdMax = Math.max(rpdMax, env.RPD[i]); h2sMax = Math.max(h2sMax, env.H2S[i]); }
    const bur = R('burial');
    return this.head('Sediment organic matter') +
      this.row('Organic C', d.SOC, 0, 'mmol/m²', { k: 'SOC', col: C.sed }) + this.row('Sediment P (sorbed)', sedp / NX, 1, 'mmol/m²', { col: C.PO4 }) +
      this.row('Burial of C', bur, 1, 'mmol/d', { col: C.sed }) + this.row('Mat (cyanobacterial) index', mat / NX, 2, '', { col: C.chl }) +
      this.head('Redox structure') +
      this.row('O₂ penetration depth', opd / NX * 1000, 1, 'mm', { k: 'OPD', col: C.O2 }) +
      this.row('Redox discontinuity (RPD)', d.RPD * 1000, 1, 'mm', { k: 'RPD', col: C.sed, ok: [6, 80], warn: [2, 200] }) +
      this.row('RPD min / max', rpdMin * 1000, 1, `mm · ${fmt(rpdMax * 1000, 1)}`, { col: C.sed }) +
      this.row('Sulfide (mean)', d.H2S, 2, 'mmol/m²', { k: 'H2S', col: C.warm, ok: [0, 1], warn: [0, 5] }) + this.row('Sulfide (peak column)', h2sMax, 2, 'mmol/m²', { col: C.warm }) +
      this.head('Metabolism') +
      this.row('Sediment O₂ demand', d.SOD, 1, 'mmol/m²/d', { k: 'SOD', col: C.O2 }) +
      this.row('Denitrification', R('denit'), 2, 'mmol N/d', { col: C.NO3 }) +
      this.row('Bed-water O₂', d.bedO2, 0, 'µM', { k: 'bedO2', col: C.O2 }) +
      this.note('Oxidant cascade O₂ → NO₃ → SO₄²⁻; sulfide appears only when the nitrate and oxygen supply is exhausted.');
  }
  pBudget() {
    const sim = this.sim, R = this.rate.bind(this), env = sim.env;
    const gpp = R('gpp'), resp = R('resp'), ncp = gpp !== null && resp !== null ? gpp - resp : null, pr = gpp !== null && resp > 1e-9 ? gpp / resp : NaN;
    const feed = R('feed'), nPerC = (P.feedProtein / 6.25 / 14.007 * 1000) / (18000 / 467), pPerC = (0.012 / 30.97 * 1000) / (18000 / 467);
    const nIn = feed !== null ? feed * nPerC : null, nfix = R('nfix') || 0, pIn = feed !== null ? feed * pPerC : null;
    const skN = R('skimN') || 0, skP = R('skimP') || 0, bur = R('burial') || 0, den = R('denit') || 0, ref = R('refug') || 0, wc = R('wc') || 0;
    const dTN = R('TN'), dTP = R('TP');
    const calc = (R('calcB') || 0) + (R('calcC') || 0);
    return this.head('Carbon · per day') +
      this.row('GPP', gpp, 1, 'mmol C/d', { k: 'r_gpp', col: C.chl }) + this.row('Respiration', resp, 1, 'mmol C/d', { k: 'r_resp', col: C.warm }) +
      this.row('Net production', ncp, 1, 'mmol C/d', { col: C.NO3 }) + this.row('P : R', pr, 2, '', { col: C.neu, ok: [0.8, 1.6], warn: [0.4, 3] }) +
      this.row('Calcification', calc, 2, 'mmol/d', { col: C.neu }) + this.row('Feed input', feed, 1, 'mmol C/d', { col: C.bio }) +
      this.head('Nitrogen · mmol N/d') +
      this.row('In: feed', nIn, 2, '', { col: C.bio }) + this.row('In: N₂ fixation', nfix, 2, '', { col: C.chl }) +
      this.row('Out: skimmer', skN, 2, '', { col: C.sed }) + this.row('Out: burial', bur * 16 / 106, 2, '', { col: C.sed }) +
      this.row('Out: denitrification', den, 2, '', { col: C.NO3 }) + this.row('Out: refugium', ref, 2, '', { col: C.chl }) +
      this.row('Out: water change', wc, 2, '', { col: C.warm }) + this.row('Net in water column', dTN, 2, '', { col: C.NO3 }) +
      this.head('Phosphorus · mmol P/d') +
      this.row('In: feed', pIn, 3, '', { col: C.bio }) + this.row('Out: skimmer', skP, 3, '', { col: C.sed }) + this.row('Out: burial', bur / 106, 3, '', { col: C.sed }) +
      this.row('Out: refugium', ref / 16, 3, '', { col: C.chl }) + this.row('Net in water column', dTP, 3, '', { col: C.PO4 }) +
      this.note('Per-day rates measured over the last minute (they follow the light cycle). GPP and respiration count plankton and macrophytes; benthic and symbiont carbon are in the Benthos and Corals panels.');
  }
  pLight() {
    const sim = this.sim, env = sim.env, d = env.diag, lvl = env.lightLevel, hour = sim.hour;
    const dli = P.lampPAR * Math.max(0, P.photoperiod - P.ramp) * 3600e-6 + P.lampPAR * P.ramp * 3600e-6;
    let canopy = 0, nc = 0; for (const c of env.water) { if (env.canopy[c] > 0) { canopy += env.canopy[c]; nc++; } }
    const prof = this.rowProfile(c => env.light[c]);
    const html = this.head('Lamp') +
      this.row('Lamp level', lvl * 100, 0, '%', { col: C.PAR }) + this.row('Surface PAR', d.surfPAR, 0, 'µmol/m²/s', { col: C.PAR }) +
      this.row('Photoperiod', P.photoperiod, 1, `h · on ${fmt(P.lightsOn, 1)}`, { col: C.PAR }) + this.row('Light integral', dli, 1, 'mol/m²/d', { col: C.PAR }) +
      this.row('Clock', hour, 1, 'h', { col: C.neu }) +
      this.head('In the water') +
      this.row('PAR at the bed', d.bedPAR, 0, 'µmol/m²/s', { k: 'bedPAR', col: C.PAR }) + this.row('Bed / surface', d.surfPAR > 1e-3 ? d.bedPAR / d.surfPAR * 100 : NaN, 1, '%', { col: C.PAR }) +
      this.row('Kd (PAR)', d.kd, 3, 'm⁻¹', { k: 'kd', col: C.PAR }) + this.row('Euphotic depth', d.kd > 1e-6 ? Math.min(LY, 4.605 / d.kd) : LY, 2, 'm', { col: C.PAR }) +
      this.row('Canopy shading', nc ? canopy / nc : 0, 2, '', { col: C.chl }) +
      this.head('Refugium (reverse cycle)') +
      this.row('Refugium PAR', P.refugPAR * (1 - lvl), 0, 'µmol/m²/s', { col: C.chl }) +
      `<canvas class="prof" id="lprof" style="height:clamp(54px,8vh,90px)"></canvas>` + this.note('Left: lamp curve over 24 h (marker: now). Right: horizontal-mean PAR with depth (log scale).');
    this.after = () => {
      const cv = $('#lprof'); if (!cv) return; const { ctx, w, h } = canvas2d(cv); if (!w) return; const hw = w * 0.5 - 6;
      ctx.strokeStyle = HAIR; ctx.strokeRect(0.5, 2.5, hw, h - 5);
      ctx.beginPath(); for (let k = 0; k <= 96; k++) { const hr = k / 4, y = h - 4 - env.lampLevel(hr) * (h - 10), x = 0.5 + hr / 24 * hw; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.strokeStyle = C.PAR; ctx.lineWidth = 1.2; ctx.stroke();
      const nx = 0.5 + hour / 24 * hw; ctx.strokeStyle = INK; ctx.beginPath(); ctx.moveTo(nx, 2); ctx.lineTo(nx, h - 2); ctx.stroke();
      const x0 = w * 0.5 + 6, x1 = w - 1; ctx.strokeStyle = HAIR; ctx.strokeRect(x0 + 0.5, 2.5, x1 - x0 - 1, h - 5);
      let mx = 1e-6; for (const v of prof) if (fin(v)) mx = Math.max(mx, v); const lo = Math.log10(mx / 1000);
      ctx.beginPath(); let m = 0; prof.forEach((v, j) => { if (!fin(v) || v <= 0) return; const x = x0 + clamp((Math.log10(v) - lo) / (Math.log10(mx) - lo), 0, 1) * (x1 - x0 - 2) + 1, y = h - 3 - j / (NY - 1) * (h - 6); m ? ctx.lineTo(x, y) : ctx.moveTo(x, y); m++; });
      ctx.strokeStyle = C.PAR; ctx.stroke();
    };
    return html;
  }
  pBenthos() {
    const sim = this.sim, bn = sim.benthos; if (!bn) return this.note('No benthos model in this tank.');
    const t = bn.totals(); let A = t.area, vd = 0, nrock = 0, graz = 0, turfC = 0, tmax = 0, ccaRock = 0, areaRock = 0, matMax = 0;
    for (let k = 0; k < bn.n; k++) { const a = bn.area[k]; vd += (bn.def[k] - t.def) ** 2 * a; graz += bn.grazed[k]; if (bn.sub[k] === 2) { ccaRock += bn.cca[k] * a; areaRock += a; } tmax = Math.max(tmax, bn.turf[k]); matMax = Math.max(matMax, bn.mat[k]); }
    const defSd = Math.sqrt(vd / Math.max(1e-9, A)), turfPer = t.turf / Math.max(1e-9, A), matPer = t.mat / Math.max(1e-9, A);
    const cover = [['Turf algae', turfPer, 'mmol C/m²', C.chl], ['Mat cyano', matPer, 'mmol C/m²', C.warm]];
    const bars = `<div class="bars" style="gap:5px">${[['Coralline algae (CCA)', t.ccaCover * 100, C.PO4], ['CCA on rock only', areaRock ? ccaRock / areaRock * 100 : 0, C.PO4]].map(([l, v, c]) => `<div class="bar"><span class="l">${l}</span><span class="v">${fmt(v, 1)}<small>% cover</small></span><span class="t"><i style="width:${clamp(v, 0, 100)}%;background:${c}"></i></span></div>`).join('')}</div>`;
    return this.head('Cover') + bars + cover.map(([l, v, u, c]) => this.row(l, v, 1, u, { col: c })).join('') +
      this.row('Turf peak', tmax, 0, 'mmol C/m²', { col: C.chl }) + this.row('Mat peak', matMax, 1, 'mmol C/m²', { col: C.warm }) +
      this.head('Turf chemical defence') +
      this.row('Defence d, mean', t.def, 3, '', { col: C.bio }) + this.row('Defence d, sd', defSd, 3, '', { col: C.bio }) +
      this.row('Patches · area', bn.n, 0, `· ${fmt(A, 1)} m²`, { col: C.neu }) +
      this.head('Flows') +
      this.row('Grazing (EMA)', graz / 467, 1, 'mmol C/d', { col: C.bio }) + this.row('Benthic GPP', bn.flux ? bn.flux.gpp : NaN, 2, 'mmol C', { col: C.chl }) +
      this.row('Sloughing', bn.flux ? bn.flux.slough : NaN, 2, 'mmol C', { col: C.sed }) + this.row('CCA CaCO₃', this.rate('calcC'), 2, 'mmol/d', { col: C.neu }) +
      this.note('Defence is selected by grazers (adaptive dynamics: costs growth, lowers losses). Mats win when nutrients stay high and grazing fails.');
  }
  pCoral() {
    const sim = this.sim, d = sim.env.diag, cor = sim.biota.fish.filter(f => !f.dead && f.cap && f.cap.symb > 0.3);
    const n = cor.length, bl = cor.filter(f => (f.bleach || 0) > 0.5).length, bm = mean(cor.map(f => f.bleach || 0)), dh = mean(cor.map(f => f.dhd || 0));
    const tol = cor.map(f => f.symTol ?? 0.2), tm = mean(tol), ts = sd(tol, tm), sh = mean(cor.map(f => 1 - 0.35 * (f.symTol ?? 0.2))), dhMax = cor.reduce((m, f) => Math.max(m, f.dhd || 0), 0);
    const anom = mean(cor.map(f => d.T - (f.ph.Topt + 1)));
    const heat = sim.heat ? `heatwave +${fmt(sim.heat.amp, 1)} K until day ${Math.floor(sim.heat.until)}` : 'none now';
    const bySp = new Map(); for (const f of cor) { const o = bySp.get(f.sp) || { n: 0, b: 0 }; o.n++; o.b += f.bleach || 0; bySp.set(f.sp, o); }
    const list = [...bySp].sort((a, b) => b[1].n - a[1].n).slice(0, 4).map(([id, o]) => { const s = sim.species.get(id); return `<div class="bar"><span class="sp"><span class="sw" style="background:${s ? rgbCss(s.color) : '#999'}"></span>${esc(s ? s.name : '#' + id)}</span><span class="v">${o.n}<small>· ${fmt(o.b / o.n * 100, 0)} % bleached</small></span><span class="t"><i style="width:${clamp(o.b / o.n * 100, 0, 100)}%;background:${C.warm}"></i></span></div>`; }).join('');
    return this.head('Holobionts') +
      this.row('Symbiont-bearing colonies', n, 0, '', { col: C.PO4 }) + this.row('Bleached (> 50 %)', n ? bl / n * 100 : 0, 1, `% · ${bl}`, { col: C.warm, ok: [0, 5], warn: [0, 25] }) +
      this.row('Mean bleaching state', bm * 100, 1, '%', { col: C.warm }) +
      this.head('Heat stress') +
      this.row('Heating days, mean', dh, 2, '°C·d', { col: C.T }) + this.row('Heating days, max', dhMax, 2, '°C·d', { col: C.T }) +
      this.row('Water − (T<sub>opt</sub>+1 °C)', anom, 2, 'K', { col: C.T }) + this.row('Forcing', 0, 0, '', { col: C.neu, txt: heat }) +
      this.head('Symbiont community') +
      this.row('Tolerance mean', tm, 3, '', { col: C.bio }) + this.row('Tolerance sd', ts, 3, '', { col: C.bio }) +
      this.row('Carbon share to host', sh * 100, 1, '%', { col: C.chl }) +
      this.row('Symbiont capacity', mean(cor.map(f => f.cap.symb)), 2, '', { col: C.chl }) +
      `<div class="bars" style="gap:5px">${list}</div>` +
      this.note('Tolerant symbionts (Durusdinium-like) survive heat but pass on a smaller share of their carbon; shuffling happens under stress.');
  }
  pDemo() {
    const sim = this.sim, b = sim.biota, R = this.rate.bind(this), live = b.fish.filter(f => !f.dead), mob = live.filter(f => !f.sessile);
    const juv = mob.filter(f => !f.mature).length, ad = mob.length - juv;
    const ages = live.map(f => f.age || 0).sort((a, c) => a - c), q = p => ages.length ? ages[Math.min(ages.length - 1, Math.floor(ages.length * p))] : NaN;
    const an = sim.analytics, W = 5, births = an.births.filter(e => e.day > sim.day - W).length / W, deaths = an.deathsRec.filter(e => e.day > sim.day - W).length / W;
    // size spectrum: log10 mass bins
    const bins = new Float32Array(16), lo = -2.5, step = 0.4; let m3 = 0;
    for (const f of live) { const k = clamp(Math.floor((Math.log10(Math.max(1e-3, f.M)) - lo) / step), 0, bins.length - 1); bins[k]++; m3 += f.M; }
    const sexM = live.filter(f => f.male).length;
    const html = this.head('Flows') +
      this.row('Births (5 d mean)', births, 1, '/d', { col: C.NO3 }) + this.row('Deaths (5 d mean)', deaths, 1, '/d', { col: C.warm }) +
      this.row('Net change', births - deaths, 1, '/d', { col: C.neu }) +
      this.row('Eggs in the tank', b.eggs.length, 0, '', { col: C.PO4 }) +
      (() => { const pe = b.eggs.filter(e => e.pel != null && !e.dead), lv = pe.filter(e => e.hatch != null); return pe.length ? this.row('Life stages adrift (P8)', pe.length, 0, '', { col: C.ZOO, txt: `${pe.length - lv.length} embryos · ${lv.length} larvae · ${lv.filter(e => sim.day - e.hatch >= P.pldMin).length} ready to settle` }) : ''; })() +
      this.row('Generations (max)', live.reduce((m, f) => Math.max(m, f.gen), 0), 0, '', { col: C.bio }) +
      this.head('Structure') +
      this.row('Animals', live.length, 0, `· ${mob.length} mobile · ${live.length - mob.length} sessile`, { k: 'fishN', col: C.ZOO }) +
      this.row('Juveniles', mob.length ? juv / mob.length * 100 : NaN, 0, `% · ${juv}/${ad}`, { col: C.NO3 }) +
      this.row('Age median', q(0.5), 0, `d · p90 ${fmt(q(0.9), 0)}`, { col: C.neu }) + this.row('Sex ratio (♂ share)', live.length ? sexM / live.length * 100 : NaN, 0, '%', { col: C.neu }) +
      this.row('Total biomass', m3, 0, 'g', { k: 'fishB', col: C.ZOO }) +
      `<canvas class="prof" id="sspec" style="height:clamp(56px,8.5vh,96px)"></canvas><div class="note" style="display:flex;justify-content:space-between"><span>0.003 g</span><span>log₁₀ body mass</span><span>8 kg</span></div>`;
    this.after = () => {
      const cv = $('#sspec'); if (!cv) return; const { ctx, w, h } = canvas2d(cv); if (!w) return; const mx = Math.max(1, ...bins), bw = w / bins.length;
      bins.forEach((v, i) => { const bh = v > 0 ? Math.max(1, Math.log1p(v) / Math.log1p(mx) * (h - 4)) : 0; ctx.fillStyle = lutCss(VIRIDIS, i / (bins.length - 1)); ctx.globalAlpha = 0.85; ctx.fillRect(i * bw + 1, h - 2 - bh, bw - 2, bh); });
      ctx.globalAlpha = 1; ctx.fillStyle = FAINT; ctx.font = font(9, 'mono'); ctx.textAlign = 'right'; ctx.fillText(`peak ${mx}`, w - 2, 9);
    };
    return html;
  }
  pSections() {   // M9: the three coupled water sections, front to back
    const sim = this.sim, b = sim.biota, es = sim.envs || [], names = es.length === 3 ? ['Lagoon', 'Crest', 'Back reef'] : es.map((_, s) => 'Section ' + (s + 1));
    const n = es.map(() => 0), ses = es.map(() => 0), sp = es.map(() => new Set());
    for (const f of b.fish) { if (f.dead) continue; const s = b.envOf(f).sec || 0; n[s] += f.nInd || 1; if (f.sessile) ses[s] += f.nInd || 1; sp[s].add(f.sp); }
    return es.map((e, s) => { const d = e.secDiag || e.diag;
      return this.head(names[s]) +
        this.row('Flow', d.meanSpeed * 100, 2, 'cm/s', { col: C.neu }) +
        this.row('Light at the bed', d.bedPAR, 0, 'µmol/m²/s', { col: C.PAR }) +
        this.row('Oxygen', d.O2, 0, 'µM', { col: C.O2 }) +
        this.row('Nitrate', d.NO3, 1, 'µM', { col: C.NO3 }) +
        this.row('Animals', n[s], 0, '', { col: C.neu }) +
        this.row('Sessile', ses[s], 0, '', { col: C.neu }) +
        this.row('Species', sp[s].size, 0, '', { col: C.neu }); }).join('');
  }

  pLife() {   // P8: heritable life history, super-individuals, colonies and territory
    const b = this.sim.biota, live = b.fish.filter(f => !f.dead), mob = live.filter(f => !f.sessile), col = live.filter(f => f.sessile);
    const avg = (a, g) => a.length ? a.reduce((s, f) => s + g(f), 0) / a.length : NaN;
    const mem = live.reduce((s, f) => s + (f.nInd || 1), 0), si = live.filter(f => (f.nInd || 1) > 1).length;
    const pl = b._pldLog || [], pls = pl.slice().sort((x, y) => x - y), pq = p => pls.length ? pls[Math.min(pls.length - 1, Math.floor(p * pls.length))] : NaN;
    const ram = col.filter(f => f.genet != null).length;
    return this.head('Timing and larvae') +
      this.row('Spawning interval', avg(live, f => f.ph.batch ?? 2.5), 1, 'd', { col: C.PO4 }) +
      this.row('Larval competence', avg(live, f => f.ph.pld ?? 4), 1, 'd', { col: C.ZOO }) +
      this.row('Realised drift', pq(0.5), 1, 'd', { col: C.ZOO }) +
      this.row('Larval choosiness', avg(live, f => f.ph.settle ?? 0.4), 2, '', { col: C.NO3 }) +
      this.head('Crowds, ground, colonies') +
      this.row('Animals', mem, 0, '', { col: C.neu }) +
      this.row('Super-individuals', si, 0, '', { col: C.neu }) +
      this.row('Aggression', avg(mob, f => f.ph.aggr ?? 0), 2, '', { col: C.warm }) +
      this.row('Holding a home', live.filter(f => f.homeX != null).length, 0, '', { col: C.warm }) +
      this.row('Contests', b.terrN || 0, 0, '', { col: C.warm }) +
      this.row('Clonal budding', avg(col, f => f.ph.clonal ?? 0), 2, '', { col: C.bio }) +
      this.row('Clone ramets', ram, 0, '', { col: C.bio });
  }
  pTraits() {
    const sps = this.speciesTop(7), live = this.sim.biota.fish;
    const rows = sps.map(s => {
      const fs = live.filter(f => f.sp === s.id && !f.dead); if (!fs.length) return '';
      const M = mean(fs.map(f => f.M)), g = mean(fs.map(f => f.gen)), Tp = mean(fs.map(f => f.ph.Topt)), dt = mean(fs.map(f => f.ph.diet));
      return `<span class="sp"><span class="sw" style="background:${rgbCss(s.color)}"></span>${esc(s.name.split(' ')[0])}</span><span>${fs.length}</span><span>${M >= 100 ? fmt(M, 0) : fmt(M, 1)}</span><span>${fmt(g, 0)}</span><span>${fmt(Tp, 1)}</span><span>${fmt(dt, 2)}</span>`;
    }).join('');
    const st = this.sim.species;
    return `<div class="gt gtw"><span></span><span>n</span><span>mass g</span><span>gen</span><span>T<sub>opt</sub></span><span>diet</span>${rows}</div>` +
      this.head('Registry') + this.row('Species alive', st.alive().length, 0, `of ${st.list.length} ever`, { col: C.bio }) +
      this.row('Extinctions', st.list.filter(s => s.extinct !== null).length, 0, '', { col: C.warm }) +
      this.row('Mean P<sub>crit</sub> (top species)', mean(sps.map(s => s.mean && s.mean.pcrit).filter(fin)), 0, 'µM O₂', { col: C.O2 }) +
      this.note('Diet: 0 = plants and detritus, 1 = animal prey. T<sub>opt</sub>: thermal optimum of the species mean.');
  }

  // -------------------------------------------------------------- the featured animal: genome
  pGenome() {
    const f = this.subject(), sim = this.sim;
    if (!f || !f.g || !f.g.dev) return this.head('Genome') + this.note('No animal with a developmental genome is on camera.');
    const dev = f.g.dev, ex = devExpress(dev), cnt = { mod: 0, hox: 0, node: 0, conn: 0 }, silent = ex.filter(g => !g.on).length;
    for (const g of ex) if (g.on && cnt[g.t] !== undefined) cnt[g.t]++;
    const u = this.unionGenes(dev); let het = 0, hemi = 0; for (const e of u) { if (e.a && e.b) { if (e.het) het++; } else hemi++; }
    const sp = sim.species.get(f.sp), mom = sim.biota.fish.find(q => q.id === f.mom), dad = sim.biota.fish.find(q => q.id === f.dad);
    const qa = f.g.a, qb = f.g.b; let qHet = 0; for (let i = 0; i < qa.length; i++) if (qa[i] !== qb[i]) qHet++;
    const html = `<div class="who"><span class="sp"><span class="sw" style="background:${sp ? rgbCss(sp.color) : '#999'}"></span>${esc(sp ? sp.name : 'unknown')}</span><span class="v">gen ${f.gen}</span></div>` +
      `<div class="note">${f.male ? '♂' : '♀'} · ${fmt(f.M, f.M > 100 ? 0 : f.M > 1 ? 1 : 3)} g · age ${fmt(f.age, 0)} d · ${esc(String(f.bodyPlan || '').slice(0, 52))}</div>` +
      `<canvas class="prof" id="gcv" style="height:clamp(86px,13vh,140px)"></canvas>` +
      `<div class="legend">${Object.entries(GENE).map(([k, c]) => `<span><i class="sw" style="background:${c}"></i>${k === 'mod' ? 'module' : k === 'conn' ? 'synapse' : k === 'node' ? 'neuron' : k}</span>`).join('')}</div>` +
      this.head('Developmental genome') +
      this.row('Gene copies a | b', dev.a.length + dev.b.length, 0, `${dev.a.length} | ${dev.b.length}`, { col: C.neu }) +
      this.row('Modules · Hox', cnt.mod, 0, `· ${cnt.hox}`, { col: GENE.mod }) + this.row('Neurons · synapses', cnt.node, 0, `· ${cnt.conn}`, { col: GENE.conn }) +
      this.row('Silent (disabled)', silent, 0, `of ${ex.length}`, { col: C.neu }) +
      this.row('Heterozyg.', het, 0, `· ${hemi} hemi`, { col: C.PAR }) +
      this.row('Quant. loci het.', qa.length ? qHet / qa.length * 100 : NaN, 0, `% of ${qa.length}`, { col: C.PAR }) +
      this.head('Descent') +
      this.row('Parents', 0, 0, '', { col: C.neu, txt: `#${f.mom ?? '–'}${mom ? '' : ' †'} · #${f.dad ?? '–'}${dad ? '' : ' †'}` }) +
      this.row('Brain', f.brain ? f.brain.nHid : 0, 0, f.brain ? `hid · ${f.brain.nIn} in · ${f.brain.nOut} out` : '', { col: GENE.node }) +
      this.note('Strips: haplotype a, haplotype b aligned by innovation id; bright = expressed, hollow = silent, yellow tick = heterozygous, amber = on one strand only. Bottom: 244 inherited quantitative loci.');
    this.after = () => this.paintGenome(f, u);
    return html;
  }
  unionGenes(dev) {
    const A = dev.a, B = dev.b, out = []; let i = 0, j = 0;
    const same = (x, y) => {
      if (x.on !== y.on) return true;
      for (const k of ['nSeg', 'elong', 'taper', 'flat', 'radial', 'size', 'grad', 'gut', 'pos', 'w', 's', 'bias', 'plast', 'tgt', 'act', 'k', 'rep']) if (x[k] !== undefined && Math.abs(x[k] - y[k]) > 1e-4) return true;
      if (x.p) for (let q = 0; q < x.p.length; q++) if (Math.abs(x.p[q] - y.p[q]) > 1e-4) return true;
      return false;
    };
    while (i < A.length || j < B.length) {
      const a = A[i], b = B[j];
      if (b === undefined || (a !== undefined && a.id < b.id)) { out.push({ a, b: null }); i++; } else if (a === undefined || b.id < a.id) { out.push({ a: null, b }); j++; } else { out.push({ a, b, het: same(a, b) }); i++; j++; }
    }
    return out;
  }
  paintGenome(f, u) {
    const cv = $('#gcv'); if (!cv) return; const { ctx, w, h } = canvas2d(cv); if (!w) return;
    const n = u.length || 1, rowH = Math.max(8, (h - 30) / 3), y = [3, 3 + rowH + 3, 3 + 2 * (rowH + 3)], nb = Math.min(n, w), cw = w / nb;
    const lab = (t, yy) => { ctx.fillStyle = FAINT; ctx.font = font(8.5, 'mono'); ctx.textAlign = 'left'; ctx.fillText(t, 2, yy); };
    const strip = (key, yy) => {
      for (let b = 0; b < nb; b++) {
        const s0 = Math.floor(b * n / nb), s1 = Math.max(s0 + 1, Math.floor((b + 1) * n / nb)); let pick = null, hetB = false, hemiB = false;
        for (let q = s0; q < s1; q++) { const e = u[q], g = e[key]; if (e.het) hetB = true; if (!e.a || !e.b) hemiB = true; if (g && (!pick || (g.on && !pick.on))) pick = g; }
        const x = b * cw;
        if (pick) { const c = GENE[pick.t] || '#999'; if (pick.on) { ctx.fillStyle = c; ctx.globalAlpha = 0.85; ctx.fillRect(x, yy, Math.max(1, cw - (cw > 3 ? 0.8 : 0)), rowH); } else { ctx.strokeStyle = c; ctx.globalAlpha = 0.5; ctx.strokeRect(x + 0.5, yy + 0.5, Math.max(0.5, cw - 1), rowH - 1); } }
        else { ctx.fillStyle = HAIR; ctx.globalAlpha = 1; ctx.fillRect(x, yy + rowH / 2, Math.max(1, cw - 0.5), 1); }
        ctx.globalAlpha = 1;
        if (key === 'a') { if (hetB) { ctx.fillStyle = C.PAR; ctx.fillRect(x, y[2] - 1, Math.max(1, cw - 0.4), 4); } else if (hemiB) { ctx.fillStyle = C.T; ctx.globalAlpha = 0.7; ctx.fillRect(x, y[2] + 1, Math.max(1, cw - 0.4), 2); ctx.globalAlpha = 1; } }
      }
    };
    strip('a', y[0]); strip('b', y[1]);
    // quantitative loci barcode, coloured by locus class, bright when heterozygous
    const qa = f.g.a, qb = f.g.b, L = qa.length, qy = y[2] + 7, qh = Math.max(7, h - qy - 2), qw = w / L;
    const KC = { q: '#8fc1d8', nn: '#c8a2e0', ms: '#8a9a9e', mhc: '#e3b3c8' };
    for (let i = 0; i < L; i++) {
      const hetq = qa[i] !== qb[i], c = KC[LOCI[i] && LOCI[i].kind] || '#a6b2b4';
      ctx.fillStyle = hetq ? C.PAR : c; ctx.globalAlpha = hetq ? 0.95 : 0.35; ctx.fillRect(i * qw, qy, Math.max(0.7, qw - 0.2), qh);
    }
    ctx.globalAlpha = 1;
  }
  // -------------------------------------------------------------- the featured animal: brain
  pBrain() {
    const f = this.subject(), sim = this.sim;
    if (!f || !f.brain) return this.head('Brain') + this.note('The animal on camera has no neural controller (sessile or plant-like body).');
    const b = f.brain, sp = sim.species.get(f.sp), M = b.src.length; let drift = 0, dmax = 0, plastic = 0, dpl = 0, emax = 0, kmax = -1;
    for (let k = 0; k < M; k++) { const dd = Math.abs(b.w[k] - b.w0[k]); drift += dd; if (b.eta[k] !== 0) { plastic++; dpl += dd; } if (dd > dmax) { dmax = dd; kmax = k; } }
    const name = i => i < b.nIn ? b.inNames[i] : i >= b.N - b.nOut ? b.outNames[i - (b.N - b.nOut)] : 'h' + (i - b.nIn + 1);
    const ws = Array.from(b.w), pos = ws.filter(v => v > 0).length;
    const html = `<div class="who"><span class="sp"><span class="sw" style="background:${sp ? rgbCss(sp.color) : '#999'}"></span>${esc(sp ? sp.name : 'unknown')}</span><span class="v">#${f.id}</span></div>` +
      `<canvas class="prof" id="bcv" style="height:clamp(190px,33vh,360px)"></canvas>` +
      `<div class="legend"><span><i class="sw" style="background:#7fcfc4"></i>excitatory</span><span><i class="sw" style="background:#e88a76"></i>inhibitory</span><span>dashed: plastic</span><span><i class="sw" style="background:#e7d48c"></i>active</span></div>` +
      this.head('Network') +
      this.row('Hidden neurons', b.nHid, 0, `· ${b.nIn} in · ${b.nOut} out`, { col: GENE.node }) +
      this.row('Synapses (+ / −)', M, 0, `${pos} / ${M - pos}`, { col: GENE.conn }) + this.row('Plastic synapses', plastic, 0, `${M ? fmt(plastic / M * 100, 0) : 0} %`, { col: C.PAR }) +
      (f.gateG != null ? this.head('Controller (P5 hybrid gate)') +
        this.row('Gate g (physical share)', f.gateG * 100, 1, '% of drives from organ senses', { col: C.NO3 }) +
        this.row('Population mean g', this.memo('gateMean', 20, () => { let s = 0, n = 0; for (const q of sim.biota.fish) if (!q.dead && q.gateG != null) { s += q.gateG; n++; } return n ? s / n * 100 : NaN; }), 1, '% · legacy removed at 95 %', { col: C.NO3 }) +
        (f.mot ? this.row('Motor: thrust · yaw · pitch', 0, 0, '', { col: C.warm, txt: `${fmt(50 * (f.mot[0] + 1), 0)} % · ${fmt(f.mot[1], 2)} · ${fmt(f.mot[2], 2)}` }) : this.row('Motor outputs', 0, 0, '', { col: C.neu, txt: 'none (brain built before C3)' })) : '') +
      this.head('Learning (w vs inherited w⁰)') +
      this.row('Mean drift |w − w⁰|', M ? drift / M : 0, 3, '', { col: C.PAR }) + this.row('Plastic mean drift', plastic ? dpl / plastic : 0, 3, '', { col: C.PAR }) +
      this.row('Max change', dmax, 3, '', { col: C.warm }) +
      this.row('Reward mean m̄', b.mavg || 0, 3, '', { col: C.neu }) +
      this.row('Pain · mode', 0, 0, '', { col: C.neu, txt: `${fmt(f.pain, 2)} · ${String(f.mode || '')}` }) +
      (f.cnsF != null && f.brain ? this.row('Nervous system', 0, 0, '', { col: C.neu, txt: `${fmt(f.cnsF * 100, 2)} % of mass · ${Math.min(f.brain.N - f.brain.nIn - f.brain.nOut, f.brain.hCap ?? 1e9)}/${f.brain.hCap ?? '–'} hidden neurons · upkeep ×${fmt(f.brainMult, 3)}` }) : '') +
      (f.disp > 0.02 ? this.row('Colour display', 0, 0, '', { col: C.PAR, txt: `chromatophores ${(f.disp * 100).toFixed(0)} % expanded (seen ${(1 + 3 * f.disp).toFixed(1)}x brighter)` }) : '') +
      (f.infected && f.strain && sim.biota.strainOf ? (() => { const st = sim.biota.strainOf(f.strain); return st ? this.row('Infection', 0, 0, '', { col: C.warm, txt: `strain ${st.id} (${st.how === 'jump' ? 'jumped from another species' : st.how === 'mutation' ? 'a mutant' : 'from the reservoir'}) · key ${st.key} · virulence ${st.vir.toFixed(2)}/d · MHC recognition ${(sim.biota.recog(f.ph, st.key) * 100).toFixed(0)} %` }) : ''; })() : '') +
      (f.par > 0.05 ? this.row('Ectoparasites', 0, 0, '', { col: C.NH4, txt: `${f.par.toFixed(1)} attached · ${((sim.parasites?.pool) || 0).toFixed(0)} free larvae in the tank` }) : '') +
      (f.stungDay != null && sim.day - f.stungDay < 0.05 ? this.row('Stung', 0, 0, '', { col: C.warm, txt: `by a stinging host ${((sim.day - f.stungDay) * 1440).toFixed(0)} min ago` }) : '') +
      (f.shelterDay != null && sim.day - f.shelterDay < 0.05 ? this.row('Sheltering', 0, 0, '', { col: C.O2, txt: 'inside a stinging host it is tolerated by (mucus match)' }) : '') +
      (f.beh !== undefined && sim.behav ? this.row('Observed behaviour', 0, 0, '', { col: C.warm, txt: `${this.memo('behNames', 20, () => nameClusters(sim))[f.beh] || '…'} (cluster ${f.beh + 1}/${sim.behav.c.length})` }) : '');
    this.after = () => this.paintBrain();
    return html;
  }
  paintBrain() {
    const cv = $('#bcv'); if (!cv) return; const f = this.subject(); if (!f || !f.brain) return; const b = f.brain;
    const { ctx, w, h } = canvas2d(cv); if (!w) return;
    const { nIn, N: NN, nOut } = b, M = b.src.length, oS = NN - nOut;
    // visible nodes: inputs and outputs that carry at least one synapse, and all hidden neurons
    const outDeg = new Float32Array(NN), inDeg = new Float32Array(NN);
    for (let k = 0; k < M; k++) { outDeg[b.src[k]] += Math.abs(b.w[k]); inDeg[b.dst[k]] += Math.abs(b.w[k]); }
    let ins = [], outs = [], hid = [];
    for (let i = 0; i < nIn; i++) if (outDeg[i] > 0) ins.push(i);
    for (let j = oS; j < NN; j++) if (inDeg[j] > 0) outs.push(j);
    for (let j = nIn; j < oS; j++) hid.push(j);
    if (ins.length > 18) ins = ins.sort((a, c) => outDeg[c] - outDeg[a]).slice(0, 18).sort((a, c) => a - c);
    const nm = i => i < nIn ? b.inNames[i] : i >= oS ? b.outNames[i - oS] : '';
    const LW = 46, RW = 62, x0 = LW, x1 = w - RW, pos = new Map();
    const place = (list, x) => list.forEach((i, q) => pos.set(i, [x, 8 + (q + 0.5) / list.length * (h - 16)]));
    place(ins, x0); place(outs, x1);
    // hidden layers by distance from the inputs (breadth-first over forward synapses)
    const depth = new Map(); let frontier = new Set(ins); const adj = new Map(); for (let k = 0; k < M; k++) { const s = b.src[k]; (adj.get(s) || adj.set(s, []).get(s)).push(b.dst[k]); }
    for (let d = 1; d <= 3 && frontier.size; d++) { const nx = new Set(); for (const s of frontier) for (const t of adj.get(s) || []) if (t >= nIn && t < oS && !depth.has(t)) { depth.set(t, d); nx.add(t); } frontier = nx; }
    const nD = Math.max(1, ...depth.values(), 1), layers = Array.from({ length: nD }, () => []);
    for (const j of hid) layers[Math.min(nD, depth.get(j) || 1) - 1].push(j);
    layers.forEach((L, d) => { const x = x0 + (x1 - x0) * ((d + 1) / (nD + 1)); L.forEach((j, q) => pos.set(j, [x + ((q % 2) ? 4 : -4), 8 + (q + 0.5) / L.length * (h - 16)])); });
    // edges
    ctx.lineCap = 'round';
    for (let k = 0; k < M; k++) {
      const p = pos.get(b.src[k]), q = pos.get(b.dst[k]); if (!p || !q) continue;
      const wt = b.w[k], act = Math.min(1, Math.abs(wt * b.a[b.src[k]]));
      ctx.strokeStyle = wt >= 0 ? '#7fcfc4' : '#e88a76'; ctx.globalAlpha = 0.12 + 0.55 * Math.min(1, Math.abs(wt) / 2) * (0.35 + 0.65 * act); ctx.lineWidth = Math.min(2.6, 0.4 + Math.abs(wt) * 0.9);
      ctx.setLineDash(b.eta[k] !== 0 ? [3, 2] : []);
      ctx.beginPath(); const mx = (p[0] + q[0]) / 2; if (b.src[k] === b.dst[k]) { ctx.arc(p[0], p[1] - 6, 5, 0, 6.3); } else { ctx.moveTo(p[0], p[1]); ctx.bezierCurveTo(mx, p[1], mx, q[1], q[0], q[1]); }
      ctx.stroke();
      if (Math.abs(b.w[k] - b.w0[k]) > 0.05) { ctx.setLineDash([]); ctx.globalAlpha = 0.9; ctx.fillStyle = C.PAR; ctx.fillRect(mx - 1.5, (p[1] + q[1]) / 2 - 1.5, 3, 3); }
    }
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    // nodes
    for (const [i, [x, y]] of pos) {
      const a = b.a[i], m = Math.min(1, Math.abs(a));
      ctx.beginPath(); ctx.arc(x, y, i < nIn ? 2.6 : i >= oS ? 3.2 : 3, 0, 6.3);
      ctx.fillStyle = a >= 0 ? `rgba(231,212,140,${0.12 + 0.88 * m})` : `rgba(143,166,230,${0.12 + 0.88 * m})`; ctx.fill();
      ctx.strokeStyle = i >= nIn && i < oS ? GENE.node : 'rgba(223,232,230,0.5)'; ctx.lineWidth = 0.8; ctx.stroke();
    }
    ctx.font = font(9); ctx.fillStyle = MUTE;
    const clip = (t, px) => { while (t.length > 3 && ctx.measureText(t).width > px) t = t.slice(0, -2) + '…'; return t; };
    ctx.textAlign = 'right'; for (const i of ins) { const [x, y] = pos.get(i); ctx.fillStyle = MUTE; ctx.fillText(clip(nm(i), LW - 8), x - 6, y + 3); }
    ctx.textAlign = 'left'; for (const j of outs) { const [x, y] = pos.get(j); ctx.fillStyle = MUTE; ctx.fillText(clip(nm(j), RW - 28), x + 6, y + 3); ctx.fillStyle = FAINT; ctx.font = font(8.5, 'mono'); ctx.fillText(b.a[j].toFixed(2), w - 24, y + 3); ctx.font = font(9); }
    const hiddenIn = nIn - ins.length; if (hiddenIn > 0) { ctx.fillStyle = FAINT; ctx.textAlign = 'right'; ctx.fillText(`+${hiddenIn} unwired`, LW - 4, h - 1); }
  }
  // -------------------------------------------------------------- population genetics
  pPopgen() {
    const sim = this.sim, an = sim.analytics, sps = this.speciesTop(6), live = sim.biota.fish.filter(f => !f.dead);
    const rows = this.memo('popgen', 8, () => sps.map(s => {
      const fs = live.filter(f => f.sp === s.id), pg = an.popgen(s.id);
      // developmental genome: share of gene copies that are heterozygous or on one strand only, over up to 24 animals
      let hs = 0, nn = 0, sm = fs.slice(0, 24);
      for (const f of sm) { if (!f.g.dev) continue; const u = this.unionGenes(f.g.dev); if (u.length) { let h = 0; for (const e of u) if (!e.a || !e.b || e.het) h++; hs += h / u.length; nn++; } }
      const cv = k => { const v = fs.map(f => f.ph[k]).filter(fin), m = mean(v); return Math.abs(m) > 1e-9 ? sd(v, m) / Math.abs(m) * 100 : NaN; };
      return { s, n: fs.length, pg, hdev: nn ? hs / nn : NaN, cvM: cv('logMmax'), cvT: cv('Topt'), cvD: cv('diet'), cvP: cv('pcrit') };
    }));
    const t1 = rows.map(r => `<span class="sp"><span class="sw" style="background:${rgbCss(r.s.color)}"></span>${esc(r.s.name.split(' ')[0])}</span><span>${r.n}</span><span>${r.pg ? fmt(r.pg.Ho, 2) : '–'}</span><span>${r.pg ? fmt(r.pg.He, 2) : '–'}</span><span>${r.pg ? fmt(r.pg.Fis, 2) : '–'}</span><span>${fmt(r.hdev * 100, 0)}%</span>`).join('');
    const t2 = rows.map(r => `<span class="sp"><span class="sw" style="background:${rgbCss(r.s.color)}"></span>${esc(r.s.name.split(' ')[0])}</span><span>${fmt(r.cvM, 0)}</span><span>${fmt(r.cvT, 1)}</span><span>${fmt(r.cvD, 0)}</span><span>${fmt(r.cvP, 0)}</span><span>${r.pg ? fmt(r.pg.Ne, 0) : '–'}</span>`).join('');
    return this.head('Neutral loci + body-plan genes') +
      `<div class="gt gtw"><span></span><span>n</span><span>H<sub>o</sub></span><span>H<sub>e</sub></span><span>F<sub>IS</sub></span><span>H<sub>dev</sub></span>${t1}</div>` +
      this.head('Trait variation (CV %)') +
      `<div class="gt gtw"><span></span><span>mass</span><span>T<sub>opt</sub></span><span>diet</span><span>P<sub>crit</sub></span><span>N<sub>e</sub></span>${t2}</div>` +
      this.note('H<sub>o</sub>/H<sub>e</sub>: observed and expected heterozygosity at 12 neutral microsatellites; F<sub>IS</sub> = 1 − H<sub>o</sub>/H<sub>e</sub>. H<sub>dev</sub>: share of developmental gene copies that are heterozygous or present on one strand only.');
  }
  pDist() {
    const sim = this.sim, sps = this.speciesTop(8), live = sim.biota.fish;
    const reps = this.memo('dist', 10, () => {
      const R = sps.map(s => { const fs = live.filter(f => f.sp === s.id && !f.dead && f.g.dev); const f = fs[Math.floor(fs.length / 2)]; return f ? { s, ex: devExpress(f.g.dev) } : null; }).filter(Boolean);
      const D = R.map(a => R.map(b => a === b ? 0 : devDist(a.ex, b.ex)));
      return { R, D };
    });
    const { R, D } = reps, n = R.length; let mx = 0, near = null, far = null;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const v = D[i][j]; mx = Math.max(mx, v); if (!near || v < near[0]) near = [v, i, j]; if (!far || v > far[0]) far = [v, i, j]; }
    const cells = n ? `<div class="hm" style="grid-template-columns:repeat(${n + 1},1fr)"><i></i>${R.map((r, j) => `<b style="color:${rgbCss(r.s.color)}">${j + 1}</b>`).join('')}${R.map((r, i) => `<b style="color:${rgbCss(r.s.color)}">${i + 1}</b>` + D[i].map((v, j) => `<u style="background:${i === j ? 'transparent' : lutCss(VIRIDIS, mx > 0 ? v / mx : 0)}" title="${fmt(v, 2)}"></u>`).join('')).join('')}</div>` : '';
    const legend = R.map((r, i) => `<span><b style="color:${rgbCss(r.s.color)}">${i + 1}</b> <span class="sp">${esc(r.s.name)}</span></span>`).join('');
    const pair = (p, l) => p ? this.row(l, p[0], 2, `${p[1] + 1} – ${p[2] + 1}`, { col: C.bio }) : '';
    const viab = d => 100 / (1 + Math.pow(d / P.hybridD50, 4));
    return this.head('Body-plan distance') + cells + `<div class="legend" style="gap:2px 10px">${legend}</div>` +
      pair(near, 'Closest pair') + pair(far, 'Most distant pair') + this.row('Hybrid viability', far ? viab(far[0]) : NaN, 0, '% at max · D50 ' + fmt(P.hybridD50, 2), { col: C.PO4 }) +
      this.row('Hybrid spawns', sim.hybridSpawns || 0, 0, `of ${sim.spawns || 0}`, { col: C.PO4 }) +
      this.note('D = structural (genes present in one genome only) + parametric differences between expressed body-plan genomes, one representative animal per species. Brighter is further apart.');
  }
  pOrgans() {
    const sim = this.sim, T = updateOrganTypes(sim); if (!T) return null;
    const fo = T.types.filter(t => t.founder), nv = T.types.filter(t => !t.founder);
    const live = nv.filter(t => t.carriers > 0).sort((a, b) => b.carriers - a.carriers), est = nv.filter(t => t.est !== null);
    const pc = t => T.n ? t.carriers / T.n * 100 : 0;
    const line = t => `<div class="row"><span class="l">${esc(t.label)}</span><span class="v">${fmt(pc(t), 1)}<small>% · day ${Math.floor(t.first)}${t.est !== null ? ' · est.' : ''}</small></span></div>`;
    return this.head('Organs of the living') +
      this.row('Animals with organ bodies', T.n, 0, '', { col: C.bio }) + this.row('Organs per animal', T.n ? T.nOrg / T.n : NaN, 1, '', { col: C.neu }) +
      this.row('Founder organ types', fo.length, 0, `· ${fo.filter(t => t.carriers > 0).length} still carried`, { col: C.neu }) +
      this.row('New organ types seen', nv.length, 0, `· ${live.length} carried now`, { col: C.NO3 }) +
      this.row('Established inventions', est.length, 0, '≥ 5 % for 30 d', { col: C.PO4 }) +
      this.head('Most carried new types') + (live.slice(0, 6).map(line).join('') || this.note('None yet: every organ is still within reach of a founder type.')) +
      this.note(`Organ space: length, aspect, flattening, cavity, joints, branching, taper, placement and the mix of 12 tissues at base and tip. A new type is an organ farther than λ = ${LAMBDA} from every known type (online DP-means); founder types were frozen at the organ switch-over, day ${Math.floor(T.day0)}.`);
  }
  pMut() {
    const sim = this.sim, b = sim.biota, ev = b.devEvents || [];
    const cen = this.memo('census', 10, () => {
      const live = b.fish.filter(f => !f.dead && f.g && f.g.dev), ids = new Map(); let copies = 0, syn = 0;
      for (const f of live) {
        const seen = new Set();
        for (const h of [f.g.dev.a, f.g.dev.b]) for (const g of h) { copies++; if (!seen.has(g.id)) { seen.add(g.id); const o = ids.get(g.id) || { t: g.t, n: 0 }; o.n++; ids.set(g.id, o); } }
        for (const g of f.g.dev.a) if (g.t === 'conn' && g.on) syn++;
      }
      const T = { axis: 0, mod: 0, hox: 0, node: 0, conn: 0 }, nov = { mod: 0, hox: 0, node: 0, conn: 0 }; let priv = 0, fixed = 0, novel = 0;
      for (const [id, o] of ids) { T[o.t] = (T[o.t] || 0) + 1; if (o.n === 1) priv++; if (o.n >= 0.9 * live.length) fixed++; if (id >= 100000) { novel++; if (nov[o.t] !== undefined) nov[o.t]++; } }
      return { n: live.length, pan: ids.size, T, nov, priv, fixed, novel, per: live.length ? copies / live.length / 2 : 0, syn: live.length ? syn / live.length : 0 };
    });
    const bars = [['Modules', cen.nov.mod, GENE.mod], ['Hox', cen.nov.hox, GENE.hox], ['Neurons', cen.nov.node, GENE.node], ['Synapses', cen.nov.conn, GENE.conn]];
    const mx = Math.max(1, ...bars.map(x => x[1]));
    const spe = sim.species.list.filter(s => s.parent !== null && !s.founder), last = spe.slice(-3).reverse();
    return this.head('Gene pool of the living') +
      this.row('Distinct genes (pangenome)', cen.pan, 0, '', { col: C.bio }) + this.row('Genes per animal', cen.per, 1, '', { col: C.neu }) +
      this.row('Fixed (≥ 90 % carry)', cen.fixed, 0, '', { col: C.neu }) + this.row('Private (one carrier)', cen.priv, 0, '', { col: C.PAR }) +
      this.row('Synapses per animal', cen.syn, 1, '', { col: GENE.conn }) +
      this.head('Genes that arose in the tank') +
      this.row('Innovations issued', sim.innov ? sim.innov.next - 100000 : 0, 0, '', { col: C.bio }) + this.row('Still carried by someone', cen.novel, 0, '', { col: C.NO3 }) +
      `<div class="bars" style="gap:5px">${bars.map(([l, v, c]) => `<div class="bar"><span class="l">${l}</span><span class="v">${v}</span><span class="t"><i style="width:${v / mx * 100}%;background:${c}"></i></span></div>`).join('')}</div>` +
      this.head('Hybrids and species') +
      this.row('Hybrid spawns', sim.hybridSpawns || 0, 0, `of ${sim.spawns || 0}`, { col: C.PO4 }) + this.row('Hybrid fraction', sim.spawns ? (sim.hybridSpawns || 0) / sim.spawns * 100 : NaN, 2, '%', { col: C.PO4 }) +
      this.row('Speciations', spe.length, 0, `· ${sim.species.list.filter(s => s.extinct !== null).length} extinct`, { col: C.NO3 }) +
      last.map(s => `<div class="row"><span class="l sp"><span class="sw" style="background:${rgbCss(s.color)}"></span>${esc(s.name)}</span><span class="v"><small>day ${Math.floor(s.born)}</small></span></div>`).join('') +
      this.note(`Innovation numbers are the permanent ids of genes created by duplication, retargeting and new parts${ev.length ? `; ${ev.length} structural events logged in new gametes` : ''}.`);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// the mini field map: a heat map of the tank section that cycles through environmental fields
const MAPS = [
  { name: 'Temperature anomaly', unit: '°C', f: (e, c) => e.f.T[c], anom: true, dp: 2 },
  { name: 'Dissolved oxygen', unit: 'µM', f: (e, c) => e.f.O2[c], dp: 0 },
  { name: 'pH (total)', unit: '', f: (e, c) => e.pH[c], dp: 3 },
  { name: 'Nitrate', unit: 'µM', f: (e, c) => e.f.NO3[c], dp: 1 },
  { name: 'Phosphate', unit: 'µM', f: (e, c) => e.f.PO4[c], dp: 3 },
  { name: 'Chlorophyll-a', unit: 'mg/m³', f: (e, c) => e.f.PHY[c] * 12 * P.chlC, dp: 2 },
  { name: 'Light (PAR)', unit: 'µmol/m²/s', f: (e, c) => e.light[c], dp: 0 },
  { name: 'Blue light 460 nm', unit: 'µmol/m²/s', f: (e, c) => e.spec ? e.spec[N + c] : NaN, dp: 0 },
  { name: 'Red:blue ratio (610:460)', unit: '', f: (e, c) => e.spec && e.spec[N + c] > 0.05 ? e.spec[3 * N + c] / e.spec[N + c] : NaN, dp: 3 },
  { name: 'Animal odour (stable bins)', unit: 'nmol C', f: (e, c) => { if (!e.odour) return NaN; let s = 0; for (let b = 4; b < 8; b++) s += e.odour[b * N + c]; return s * 1e6; }, dp: 1 },
  { name: 'Decay cue (carcass amines)', unit: 'nmol C', f: (e, c) => e.odour ? (e.odour[c] + e.odour[N + c]) * 1e6 : NaN, dp: 2 },
  { name: 'Flow speed', unit: 'cm/s', f: (e, c) => Math.hypot(e.u[c], e.v[c]) * 100, dp: 2 },
];
class MiniMap {
  constructor(sci) {
    this.sci = sci; this.k = 0; this.t = 8; this.paint = 9; this.built = false;
    this.off = document.createElement('canvas'); this.off.width = NX; this.off.height = NY; this.octx = this.off.getContext('2d'); this.img = this.octx.createImageData(NX, NY);
  }
  build() {
    const rail = $('#rail'), tick = rail && rail.querySelector('.tick'); if (!rail || !tick) return false;
    const el = document.createElement('div'); el.id = 'minimap';
    el.innerHTML = '<div class="mm-h"><span id="mm-n"></span><span id="mm-u"></span></div><canvas id="mm-c"></canvas><div class="mm-b"><canvas id="mm-bar"></canvas></div><div class="mm-s"><span id="mm-lo"></span><span id="mm-mid"></span><span id="mm-hi"></span></div>';
    rail.insertBefore(el, tick); this.el = el; this.built = true; return true;
  }
  frame(dt) {
    if (!this.built && !this.build()) return;
    this.t += dt; this.paint += dt;
    if (this.t >= 10) { this.t = 0; this.k = (this.k + 1) % MAPS.length; this.paint = 9; this.el.classList.add('mmf'); setTimeout(() => this.el && this.el.classList.remove('mmf'), 600); }
    if (this.paint >= 1) { this.paint = 0; try { this.draw(); } catch (e) { console.error(e); } }
  }
  draw() {
    const sim = this.sci.sim, env = sim.env, M = MAPS[this.k], cv = $('#mm-c'); if (!env || !cv) return;
    const vals = new Float32Array(NX * NY); let lo = Infinity, hi = -Infinity, sum = 0, n = 0;
    for (const c of env.water) { const v = M.f(env, c); vals[c] = v; if (!fin(v)) continue; if (v < lo) lo = v; if (v > hi) hi = v; sum += v; n++; }
    if (!n) return; const mu = sum / n; let a = lo, b = hi;
    if (M.anom) { const m = Math.max(Math.abs(lo - mu), Math.abs(hi - mu), 0.05); a = mu - m; b = mu + m; } else { const fl = Math.max(1e-6, 0.04 * Math.abs(mu)); if (b - a < fl) { a = mu - fl / 2; b = mu + fl / 2; } }
    const lut = M.anom ? DIVERG : VIRIDIS, d = this.img.data, sol = env.solid;
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const c = i + j * NX, o = ((NY - 1 - j) * NX + i) * 4;
      if (sol[c] || !fin(vals[c])) { d[o] = 14; d[o + 1] = 20; d[o + 2] = 23; d[o + 3] = 255; continue; }
      const t = clamp((vals[c] - a) / (b - a), 0, 1), q = Math.round(t * 255) * 3;
      d[o] = lut[q]; d[o + 1] = lut[q + 1]; d[o + 2] = lut[q + 2]; d[o + 3] = 255;
    }
    this.octx.putImageData(this.img, 0, 0);
    const { ctx, w, h } = canvas2d(cv); if (!w) return;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(this.off, 0, 0, w, h);
    ctx.strokeStyle = HAIR; ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
    const bar = $('#mm-bar'), bc = canvas2d(bar);
    if (bc.w) for (let x = 0; x < bc.w; x++) { ctx.fillStyle = lutCss(lut, x / (bc.w - 1)); bc.ctx.fillStyle = ctx.fillStyle; bc.ctx.fillRect(x, 0, 1.5, bc.h); }
    $('#mm-n').textContent = M.name; $('#mm-u').textContent = M.anom ? `${M.unit} · mean ${fmt(mu, 2)}` : M.unit;
    const sh = v => M.anom ? (v - mu >= 0 ? '+' : '') + fmt(v - mu, M.dp) : fmt(v, M.dp);
    $('#mm-lo').textContent = sh(a); $('#mm-mid').textContent = M.anom ? '' : fmt(mu, M.dp) + ' mean'; $('#mm-hi').textContent = sh(b);
  }
  // P4: the sensor arrays of the animal on camera, from its organs (shadow: physics computed, brain wiring is P5)
  pSenses() {
    const f = this.subject(), sim = this.sim, env = sim.env; if (!f || !f.g || !f.g.dev) return null;
    const an = this.memo('sense' + f.id, 30, () => {
      const body = devDevelop(devExpress(f.g.dev)), org = organDescriptors(body), W = biomech2(body, org).widthR || 0.2;
      return { eyes: eyesOf(org, f.L), noses: nosesOf(org, f.L, W), lines: linesOf(org, f.L, W), amp: ampullaeOf(org, f.L) };
    });
    const sp = sim.species.get(f.sp), c = env.cellAt(f.x, f.y), cm = v => fmt(v * 100, 1);
    let html = `<div class="who"><span class="sp"><span class="sw" style="background:${sp ? rgbCss(sp.color) : '#999'}"></span>${esc(sp ? sp.name : 'unknown')}</span><span class="v">#${f.id} · ${cm(f.L)} cm</span></div>`;
    // vision
    html += this.head('Eyes (photoreceptor organs)');
    if (an.eyes.length) {
      const e = an.eyes.reduce((a, b) => capacity(b) > capacity(a) ? b : a);
      const rho = reflectance(f.ph), A = 0.03 * 0.03 * 0.25, r = env.spec ? visualRange(an.eyes, env, c, A, rho, K_VIS) : NaN;
      html += this.row('Eye organs', an.eyes.length, 0, an.eyes.some(x => x.paired) ? '· paired' : '', { col: C.PAR }) +
        this.row('Aperture', e.D * 1000, 2, 'mm', { col: C.PAR }) + this.row('Cup depth', e.depth * 1000, 2, 'mm', { col: C.PAR }) +
        this.row('Angular blur', e.blur * 180 / Math.PI, 0, '° (pinhole D / depth)', { col: C.PAR }) +
        this.row('Sees a 3 cm animal at', r * 100, 1, 'cm here, now', { col: C.bio });
    } else html += this.note('No photoreceptor organs: blind.');
    // smell
    html += this.head('Chemoreceptors (CHE organs)');
    if (an.noses.length) {
      const rd = chemoInputs(an.noses, env, f, null);
      html += this.row('Receptor organs', an.noses.length, 0, `· ${rd.length} receptor genes`, { col: C.NO3 }) +
        this.row('Receptor size a', Math.max(...an.noses.map(n => n.a)) * 1000, 2, 'mm', { col: C.NO3 }) +
        rd.slice(0, 4).map(e => { const conc = K_D * e.level / Math.max(1e-9, 1 - e.level);
          return this.row(`Tuned s = ${fmt(e.mu, 2)}`, e.level * 100, 0, `% sat · ${conc > 0 ? conc.toExponential(0) : '0'} M${e.diff ? ` · R−L ${e.diff > 0 ? '+' : ''}${fmt(e.diff * 100, 1)}` : ''}`, { col: C.NO3 }); }).join('') +
        this.note(`Counting-noise floor (Berg & Purcell): ±${fmt(Math.min(999, 100 * bergPurcell(an.noses[0].a, 1e-10)), 1)} % at 0.1 nM. s is the odour axis: 0 decay cue, 0.57–1 lineage metabolites.`);
    } else html += this.note('No chemoreceptor organs.');
    // lateral line
    html += this.head('Lateral line (MEC organs)');
    if (an.lines.length) {
      const near = [];
      for (const q of sim.biota.fish) { if (q === f || q.dead) continue; const d = Math.hypot(q.x - f.x, q.y - f.y, (q.z || 0) - (f.z || 0)); if (d < 3 * f.L) near.push({ x: q.x, y: q.y, z: q.z || 0, U: q.U || 0, a: 0.1 * q.L }); }
      const rd = lateralInputs(an.lines, f, near, Math.hypot(env.u[c], env.v[c])), best = Math.max(0, ...rd.map(r => r.snr));
      html += this.row('Neuromast organs', an.lines.length, 0, `· ${an.lines.filter(n => n.canal).length} canal`, { col: C.O2 }) +
        this.row('Swimmers within 3 BL', near.length, 0, '', { col: C.O2 }) + this.row('Strongest SNR', best, 1, best >= 1 ? '· detecting' : '', { col: C.O2 });
    } else html += this.note('No mechanoreceptor organs.');
    // P9 electroreception (only when the tank has it on)
    if (P.electroOn) {
      html += this.head('Electroreceptors (MEC + GLA ampullae)');
      if (an.amp.length) {
        let E = 0; for (const q of sim.biota.fish) { if (q === f || q.dead) continue; const d = Math.hypot(q.x - f.x, q.y - f.y, (q.z || 0) - (f.z || 0)); if (d < 1) E += bioField(0.1 * q.L, d); }
        const th = Math.min(...an.amp.map(a => a.eth));
        html += this.row('Ampullary organs', an.amp.length, 0, '', { col: C.PO4 }) + this.row('Threshold', th * 1e7, 1, 'nV/cm', { col: C.PO4 }) +
          this.row('Field here', E * 1e7, 1, `nV/cm${E >= th ? ' · detecting' : ''}`, { col: C.PO4 });
      } else html += this.note('No ampullae: needs an organ with both hair cells (MEC) and a jelly canal (GLA).');
    }
    const snd = this.memo('sound', 5, () => soundLevels(sim));
    html += this.head('Sound field') + this.row('Low band (< 300 Hz)', snd.low, 0, 'dB re 1 µPa', { col: C.PO4 }) + this.row('High band', snd.high, 0, 'dB re 1 µPa', { col: C.PO4 });
    return html + this.note(`Computed from this animal's organs: eyes by aperture and cup (Land & Nilsson), smell by receptor area and tuning, lateral line by the dipole near field (Coombs)${P.electroOn ? ', ampullae by the bioelectric field (Kalmijn)' : ''}. Wired into its brain through the heritable gate (P5).`);
  }

}
