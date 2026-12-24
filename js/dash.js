// Halocline Observatory: an interactive companion to the tank. Renders data/dash.json (whole-tank science, js/dash-export.js)
// and data/specimens.json (real individuals, js/specimen-export.js) as views: Overview, Specimens, Evolution, Ecosystem,
// Minds, Genetics, Ledger. Every panel carries a reading: how to read it (Guided mode) and what it says right now.
// Plain canvas and one WebGL viewer (the monitor's own shaders), no libraries. Design language of the showcase rail.

import { SpecimenView } from './dash-specimen.js';
const $ = s => document.querySelector(s);
const INK = '#dfe8e6', MUTE = 'rgba(223,232,230,.72)', FAINT = 'rgba(223,232,230,.46)', HAIR = 'rgba(223,232,230,.11)', BG = '#05090b';
const MONO = '500 11px "IBM Plex Mono", monospace', SANS = '11px "IBM Plex Sans", sans-serif', SERIF = 'italic 12px "IBM Plex Serif", serif';
const VAR = { T: '#e8ab84', pH: '#a3b8ef', O2: '#7fcfc4', O2sat: '#7fcfc4', NH4: '#c8a2e0', NH3: '#c8a2e0', NO2: '#b7a6d9', NO3: '#a9cc8d', PO4: '#e3b3c8', PAR: '#e7d48c', light: '#e7d48c', bedPAR: '#e7d48c',
  ZOO: '#8fc1d8', PHY: '#93d1a0', chl: '#93d1a0', phyESD: '#93d1a0', BAC: '#d6c48a', DOC: '#c9b08a', DET: '#c9b08a', pCO2: '#a3b8ef', omega: '#8fc1d8', TA: '#a6b2b4', DIC: '#a6b2b4', S: '#a6b2b4', speed: '#8fc1d8',
  fishN: '#dfe8e6', fishB: '#dfe8e6', eggs: '#e7d48c', plantC: '#93d1a0' };
const TIS = { MUS: '#e88a76', MIN: '#dfe8e6', EPI: '#c9b08a', CHR: '#e3b3c8', PHO: '#e7d48c', CHE: '#a9cc8d', MEC: '#8fc1d8', CIL: '#7fcfc4', GLA: '#c8a2e0', SYM: '#93d1a0', LIN: '#a3b8ef', NRV: '#f2d59b' };
const TIS_NAME = { MUS: 'muscle', MIN: 'mineral skeleton', EPI: 'skin', CHR: 'pigment cells', PHO: 'light receptors', CHE: 'smell and taste receptors', MEC: 'touch and flow receptors', CIL: 'beating cilia', GLA: 'glands', SYM: 'symbiotic algae', LIN: 'gas-exchange lining', NRV: 'nerve' };
const SRC = { zoo: '#8fc1d8', plant: '#93d1a0', turf: '#a9cc8d', det: '#c9b08a', pellet: '#e7d48c', corpse: '#a6b2b4', parasite: '#c8a2e0' };
const SRC_TL = { plant: 1, turf: 1, det: 1, pellet: 1.4, zoo: 2.3, corpse: 2.6, parasite: 3 };
const CAUSE = { predation: '#e88a76', starvation: '#d6c48a', senescence: '#a6b2b4', background: '#8fc1d8', hypoxia: '#7fcfc4', disease: '#c8a2e0', poisoned: '#a9cc8d', stung: '#e7d48c', ammonia: '#e3b3c8', thermal: '#e8ab84' };
const CAUSE_NAME = { predation: 'eaten', starvation: 'starved', senescence: 'old age', background: 'accident or illness', hypoxia: 'too little oxygen', disease: 'disease', poisoned: 'poisoned by prey', stung: 'stung', ammonia: 'ammonia', thermal: 'heat' };
const CLU = ['#e8ab84', '#7fcfc4', '#a3b8ef', '#e7d48c', '#c8a2e0', '#a9cc8d', '#e3b3c8', '#8fc1d8'];
const BEH_F = ['speed', 'turning', 'climb', 'height', 'neighbours', 'near object', 'looming', 'feeding', 'light', 'touch'];
let D = null, SP = new Map(), SPEC = null, SEL = null;

// ---------------------------------------------------------------- helpers
function cvs(sel) {
  const cv = typeof sel === 'string' ? $(sel) : sel, dpr = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  cv._hits = []; return { g, w, h, cv };
}
// hit regions: tooltip html, and optionally a species id that a click opens in the Specimens view
const hit = (cv, x, y, r, html, sp) => cv._hits.push({ x, y, r, html, sp });
const tip = $('#tip');
function showTip(html, x, y) { tip.innerHTML = html; tip.style.opacity = 1; tip.style.left = Math.min(innerWidth - tip.offsetWidth - 12, x + 14) + 'px'; tip.style.top = Math.min(innerHeight - tip.offsetHeight - 12, y + 14) + 'px'; }
function hideTip() { tip.style.opacity = 0; }
function hitAt(e) {
  const cv = e.target.closest && e.target.tagName === 'CANVAS' ? e.target : null;
  if (!cv || !cv._hits) return null;
  const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
  let best = null, bd = 1e9;
  for (const h of cv._hits) { const d = h.test ? (h.test(x, y) ? 0 : 1e9) : Math.hypot(h.x - x, h.y - y) - h.r; if (d < bd && d < 6) { bd = d; best = h; } }
  return best;
}
document.addEventListener('mousemove', e => {
  if (e.target.id === 'spc') return;
  const h = hitAt(e), cv = e.target.tagName === 'CANVAS' ? e.target : null;
  if (cv && cv._hits) cv.style.cursor = h && h.sp != null ? 'pointer' : '';
  if (h && h.html) showTip(h.html + (h.sp != null ? '<span class="t">click to inspect this species</span>' : ''), e.clientX, e.clientY); else if (!e.target.closest('[data-tip]')) hideTip();
});
document.addEventListener('click', e => { const h = hitAt(e); if (h && h.sp != null) openSpecies(h.sp); });
document.addEventListener('mouseover', e => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t) showTip(t.dataset.tip, e.clientX, e.clientY); });
document.addEventListener('mouseout', e => { if (e.target.closest && e.target.closest('[data-tip]')) hideTip(); });
const fmt = (v, d = 2) => v == null || !Number.isFinite(+v) ? '–' : Math.abs(v) >= 1e4 ? (+v).toExponential(2) : (+v).toFixed(d);
const rgba = (hex, a) => { if (!hex || hex[0] !== '#') hex = '#a6b2b4'; const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
const mix = (h1, h2, t) => { const a = parseInt(h1.slice(1), 16), b = parseInt(h2.slice(1), 16), c = (s) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t); return `rgb(${c(16)},${c(8)},${c(0)})`; };
const spName = id => SP.get(id)?.name || `species ${id}`;
const spCol = id => SP.get(id)?.c || '#a6b2b4';
const spAlpha = id => SEL == null || SEL === id ? 1 : 0.25;    // dim every species but the selected one
const em = s => `<i>${s}</i>`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, w, ws = w + 's') => `${n.toLocaleString()} ${n === 1 ? w : ws}`;
function legend(el, items) { let L = el.querySelector('.legend'); if (!L) { L = document.createElement('div'); L.className = 'legend'; const r = el.querySelector('.read'); r ? el.insertBefore(L, r) : el.appendChild(L); } L.innerHTML = items.map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join(''); }
function ramp(hex) { return t => t < 0.5 ? mix('#071218', hex, t * 2) : mix(hex, '#f4f1e8', (t - 0.5) * 2 * 0.75); }

// ---------------------------------------------------------------- tree of life (radial lineage-through-time)
function tree() {
  const { g, w, h, cv } = cvs('#p-tree canvas'), cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 125, r0 = 26, now = D.day;
  const P = D.phylo, by = new Map(P.map(s => [s.id, s])), kids = new Map();
  for (const s of P) { const p = by.has(s.p) ? s.p : null; if (!kids.has(p)) kids.set(p, []); kids.get(p).push(s); }
  for (const v of kids.values()) v.sort((a, b) => a.b - b.b);
  const order = [];
  const walk = s => { const k = kids.get(s.id) || [], half = Math.ceil(k.length / 2); k.slice(0, half).forEach(walk); order.push(s); k.slice(half).forEach(walk); };
  (kids.get(null) || []).forEach(walk);
  const ang = new Map(), N = order.length; order.forEach((s, i) => ang.set(s.id, -Math.PI / 2 + 0.06 + (i + 0.5) / N * (Math.PI * 2 - 0.12)));
  const rad = t => r0 + (R - r0) * Math.max(0, Math.min(1, t / Math.max(1, now)));
  // time rings
  g.font = MONO; g.textAlign = 'left';
  const step = now > 2000 ? 500 : now > 500 ? 100 : 50;
  for (let t = step; t < now; t += step) { g.beginPath(); g.arc(cx, cy, rad(t), 0, Math.PI * 2); g.strokeStyle = HAIR; g.lineWidth = 1; g.stroke(); g.fillStyle = FAINT; g.fillText(`day ${t}`, cx + 4, cy - rad(t) - 3); }
  g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.strokeStyle = 'rgba(223,232,230,.22)'; g.setLineDash([2, 4]); g.stroke(); g.setLineDash([]);
  const glow = g.createRadialGradient(cx, cy, 0, cx, cy, r0); glow.addColorStop(0, 'rgba(143,193,216,.35)'); glow.addColorStop(1, 'rgba(143,193,216,0)');
  g.fillStyle = glow; g.beginPath(); g.arc(cx, cy, r0, 0, Math.PI * 2); g.fill();
  // branches: extinct first (beneath), then living
  const draw = (s, liveOnly) => {
    const alive = s.x === null, a = ang.get(s.id), rb = rad(s.b), re = rad(alive ? now : s.x);
    if (alive !== liveOnly) return;
    const par = by.get(s.p), pa = par ? ang.get(par.id) : a;
    g.strokeStyle = alive ? s.c : rgba(s.c.length === 7 ? s.c : '#a6b2b4', 0.32);
    g.lineWidth = alive ? 1.2 + 2.2 * Math.log10(1 + s.n) : 0.8;
    if (par) { g.beginPath(); g.arc(cx, cy, rb, Math.min(a, pa), Math.max(a, pa)); g.lineWidth = alive ? 1 : 0.6; g.stroke(); g.lineWidth = alive ? 1.2 + 2.2 * Math.log10(1 + s.n) : 0.8; }
    g.beginPath(); g.moveTo(cx + Math.cos(a) * (par ? rb : r0), cy + Math.sin(a) * (par ? rb : r0)); g.lineTo(cx + Math.cos(a) * re, cy + Math.sin(a) * re); g.stroke();
    const ex = cx + Math.cos(a) * re, ey = cy + Math.sin(a) * re;
    if (alive) {
      g.fillStyle = s.c; g.beginPath(); g.arc(ex, ey, 2 + 1.6 * Math.log10(1 + s.n), 0, Math.PI * 2); g.fill();
      g.save(); g.translate(cx + Math.cos(a) * (R + 10), cy + Math.sin(a) * (R + 10)); const flip = Math.cos(a) < 0; g.rotate(flip ? a + Math.PI : a);
      g.textAlign = flip ? 'right' : 'left'; g.font = SERIF; g.fillStyle = INK; g.fillText(`${s.name}`, 0, 4); g.restore();
    } else { g.strokeStyle = rgba('#dfe8e6', 0.35); g.lineWidth = 1; g.beginPath(); g.moveTo(ex - 2.5, ey); g.lineTo(ex + 2.5, ey); g.moveTo(ex, ey - 2.5); g.lineTo(ex, ey + 2.5); g.stroke(); }
    hit(cv, ex, ey, 7, `${em(s.name)}<br>born day ${fmt(s.b, 1)}${s.f ? ' · founder' : ''}<br>${alive ? `${s.n} alive · trophic level ${fmt(s.tl, 2)}` : `extinct day ${fmt(s.x, 1)}`}${par ? `<br>from ${em(par.name)}` : ''}`, alive ? s.id : null);
  };
  P.forEach(s => draw(s, false)); P.forEach(s => draw(s, true));
  g.font = MONO; g.fillStyle = FAINT; g.textAlign = 'center'; g.fillText('day 0', cx, cy + 4);
  g.textAlign = 'left'; g.fillText(`${P.length} lineages · ${P.filter(s => s.x === null).length} living · ${P.filter(s => s.x !== null).length} extinct`, 10, h - 10);
}

// ---------------------------------------------------------------- population streamgraph
let RANGE = 30;
function stream() {
  const el = $('#schips'); el.innerHTML = [[30, 'last 30 days'], [300, 'last 300 days'], [0, 'all time']].map(([v, l]) => `<button class="${v === RANGE ? 'on' : ''}" data-v="${v}">${l}</button>`).join('');
  el.onclick = e => { const v = e.target.dataset.v; if (v !== undefined) { RANGE = +v; stream(); readings(); } };
  const { g, w, h, cv } = cvs('#p-stream canvas'), pad = { l: 44, r: 12, t: 8, b: 24 }, pts = RANGE ? D.pop.filter(p => p.t >= D.day - RANGE) : D.pop;
  if (pts.length < 2) return;
  const ids = []; for (const p of pts) for (const k in p.c) if (!ids.includes(+k)) ids.push(+k);
  ids.sort((a, b) => (by(a) - by(b))); function by(id) { return SP.get(id)?.b ?? 0; }
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t, X = t => pad.l + (t - t0) / Math.max(1e-9, t1 - t0) * (w - pad.l - pad.r);
  const tot = pts.map(p => ids.reduce((s, id) => s + (p.c[id] || 0), 0)), mx = Math.max(...tot), Y = v => (h - pad.b + pad.t) / 2 + v / mx * (h - pad.t - pad.b) * 0.5;
  const layers = ids.map(() => []);
  pts.forEach((p, i) => { let y = -tot[i] / 2; ids.forEach((id, k) => { const v = p.c[id] || 0; layers[k].push([X(p.t), Y(y), Y(y + v)]); y += v; }); });
  layers.forEach((L, k) => {
    const col = spCol(ids[k]); g.beginPath(); L.forEach(([x, y0], i) => i ? g.lineTo(x, y0) : g.moveTo(x, y0)); for (let i = L.length - 1; i >= 0; i--) g.lineTo(L[i][0], L[i][2]); g.closePath();
    const gr = g.createLinearGradient(0, pad.t, 0, h - pad.b); gr.addColorStop(0, rgba(col, 0.75)); gr.addColorStop(0.5, rgba(col, 0.95)); gr.addColorStop(1, rgba(col, 0.75)); g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(5,9,11,.55)'; g.lineWidth = 0.6; g.stroke();
    cv._hits.push({ test: (x, y) => { const i = Math.round((x - pad.l) / (w - pad.l - pad.r) * (L.length - 1)); const q = L[Math.max(0, Math.min(L.length - 1, i))]; return q && y >= Math.min(q[1], q[2]) && y <= Math.max(q[1], q[2]); },
      get html() { return ''; } });
    const hh = cv._hits[cv._hits.length - 1]; hh.sp = ids[k]; Object.defineProperty(hh, 'html', { get: () => `${em(spName(ids[k]))}<br>${ids[k] in pts[pts.length - 1].c ? pts[pts.length - 1].c[ids[k]] + ' now' : 'gone'} · peak ${Math.max(...pts.map(p => p.c[ids[k]] || 0))}` });
  });
  g.font = MONO; g.fillStyle = FAINT; g.textAlign = 'center';
  for (let i = 0; i <= 5; i++) { const t = t0 + (t1 - t0) * i / 5; g.textAlign = i === 0 ? 'left' : i === 5 ? 'right' : 'center'; g.fillText('day ' + (t1 - t0 < 50 ? t.toFixed(1) : Math.round(t)), X(t), h - 6); }
  g.textAlign = 'left'; g.fillText(`max ${mx} animals`, 4, 12);
  const first = pts[0].c, last = pts[pts.length - 1].c, d = ids.map(id => [id, (last[id] || 0) - (first[id] || 0)]).sort((a, b) => b[1] - a[1]);
  const born = ids.filter(id => !(id in first) && id in last), gone = ids.filter(id => id in first && !(id in last)), win = RANGE ? `the last ${RANGE} days` : 'the whole run';
  NOW.stream = `Over ${win} the tank went from ${tot[0].toLocaleString()} to ${tot[tot.length - 1].toLocaleString()} animals. ${d[0] && d[0][1] > 0 ? `${sp$(d[0][0])} gained the most (+${d[0][1]})` : ''}${d.length && d[d.length - 1][1] < 0 ? `${d[0][1] > 0 ? ', ' : ''}${sp$(d[d.length - 1][0])} lost the most (${d[d.length - 1][1]})` : ''}.${born.length ? ` New in this window: ${born.map(sp$).join(', ')}.` : ''}${gone.length ? ` Gone: ${gone.map(sp$).join(', ')}.` : ''}`;
}

// ---------------------------------------------------------------- water-column section
let FIELD = 'O2';
function field() {
  const el = $('#p-field'), keys = Object.keys(D.fields).filter(k => k !== 'solid');
  if (!keys.includes(FIELD)) FIELD = keys[0];
  $('#fchips').innerHTML = keys.map(k => `<button class="${k === FIELD ? 'on' : ''}" data-k="${k}">${k}</button>`).join('');
  $('#fchips').onclick = e => { const k = e.target.dataset.k; if (k) { FIELD = k; field(); readings(); } };
  const { g, w, h, cv } = cvs('#p-field canvas'), { NX, NY, LX, LY } = D.geo, f = D.fields[FIELD], solid = D.fields.solid;
  const cw = w / NX, ch = Math.min(h - 40, w * LY / LX) / NY, H0 = NY * ch;
  const vals = f.filter((v, i) => !solid[i] && Number.isFinite(v)).sort((a, b) => a - b), lo = vals[Math.floor(vals.length * 0.02)], hi = vals[Math.floor(vals.length * 0.98)];
  const C = ramp(VAR[FIELD] || '#8fc1d8');
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const c = i + j * NX, y = H0 - (j + 1) * ch;
    if (solid[c]) { g.fillStyle = (i + j) % 2 ? '#1b2529' : '#182124'; } else g.fillStyle = C(Math.max(0, Math.min(1, (f[c] - lo) / Math.max(1e-12, hi - lo))));
    g.fillRect(i * cw, y, cw + 0.6, ch + 0.6);
  }
  for (const a of D.animals) {
    const [x, y, , sp, L, ses] = a, px = x / LX * w, py = H0 - y / LY * H0, r = Math.max(1.2, Math.min(6, L / 18));
    g.fillStyle = spCol(sp); g.globalAlpha = ses ? 0.95 : 0.8; g.beginPath(); ses ? g.rect(px - r, py - r, 2 * r, 2 * r) : g.arc(px, py, r, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
  }
  // colour bar + probe
  const bw = Math.min(260, w * 0.4), by = H0 + 8;
  for (let i = 0; i < bw; i++) { g.fillStyle = C(i / bw); g.fillRect(10 + i, by, 1.2, 8); }
  g.font = MONO; g.fillStyle = MUTE; g.textAlign = 'left'; g.fillText(fmt(lo, 3), 10, by + 20); g.textAlign = 'right'; g.fillText(fmt(hi, 3), 10 + bw, by + 20);
  g.textAlign = 'left'; g.fillText(`${FIELD} · ${D.animals.length} animals (squares: sessile)`, 20 + bw, by + 8);
  cv._hits.push({ test: (x, y) => y < H0, get html() { return ''; } });
  const probe = cv._hits[cv._hits.length - 1];
  { let top = 0, nt = 0, bot = 0, nb = 0; for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const c = i + j * NX; if (solid[c] || !Number.isFinite(f[c])) continue; if (j >= NY * 0.66) { top += f[c]; nt++; } else if (j < NY * 0.33) { bot += f[c]; nb++; } }
    top /= nt || 1; bot /= nb || 1; const rel = (top - bot) / (Math.abs(top) + Math.abs(bot) || 1);
    NOW.field = `${FIELD} spans ${fmt(lo, 3)} to ${fmt(hi, 3)} across the water. ${Math.abs(rel) < 0.03 ? 'The water is well mixed from top to bottom.' : `It is ${rel > 0 ? 'higher near the surface' : 'higher near the bed'} (${fmt(top, 3)} against ${fmt(bot, 3)}).`}${FIELD === 'O2' ? ' Oxygen is made by algae in the light and used by every animal and bacterium.' : ''}`; }
  cv.onmousemove = e => { const b = cv.getBoundingClientRect(), i = Math.floor((e.clientX - b.left) / cw), j = Math.floor((H0 - (e.clientY - b.top)) / ch), c = i + j * NX;
    probe.html = i >= 0 && i < NX && j >= 0 && j < NY ? (solid[c] ? 'rock' : `${FIELD} ${fmt(f[c], 4)}<br>x ${fmt((i + 0.5) / NX * LX, 2)} m · height ${fmt((j + 0.5) / NY * LY, 2)} m`) : ''; };
}

// ---------------------------------------------------------------- food web
function web() {
  const { g, w, h, cv } = cvs('#p-web canvas'), pad = 30, fl = D.flows;
  const node = new Map(), nd = k => { if (!node.has(k)) node.set(k, { k, in: 0, out: 0 }); return node.get(k); };
  const edges = [];
  for (const [src, sp, J] of fl) {
    const from = /^(fish|egg):/.test(src) ? +src.split(':')[1] : src; const kind = src.split(':')[0];
    if (!SP.has(sp)) continue; nd(from).out += J; nd(sp).in += J; edges.push({ from, to: sp, J, kind });
  }
  const tl = k => typeof k === 'number' ? (SP.get(k)?.tl ?? 2.5) : (SRC_TL[k] ?? 1);
  const N = [...node.values()], tmax = Math.max(3.5, ...N.map(n => tl(n.k)));
  const Y = t => h - pad - (t - 1) / (tmax - 1) * (h - 2 * pad);
  // x: sources evenly along the bottom; species by barycentre of their food, then spread
  const srcs = N.filter(n => typeof n.k !== 'number'), sps = N.filter(n => typeof n.k === 'number');
  srcs.forEach((n, i) => { n.x = pad + (i + 0.5) / srcs.length * (w - 2 * pad); n.y = Y(tl(n.k)); });
  for (let it = 0; it < 3; it++) {
    for (const n of sps) { let s = 0, ws = 0; for (const e of edges) if (e.to === n.k) { const m = node.get(e.from); if (m.x !== undefined) { s += m.x * e.J; ws += e.J; } } n.bx = ws ? s / ws : w / 2; }
    sps.sort((a, b) => a.bx - b.bx).forEach((n, i) => { n.x = pad + (i + 0.5) / sps.length * (w - 2 * pad); n.y = Y(tl(n.k)); });
  }
  for (let t = 1; t <= Math.floor(tmax); t++) { g.strokeStyle = HAIR; g.beginPath(); g.moveTo(pad - 10, Y(t)); g.lineTo(w - 10, Y(t)); g.stroke(); g.font = MONO; g.fillStyle = FAINT; g.fillText(`TL ${t}`, 2, Y(t) - 3); }
  const jmax = Math.max(...edges.map(e => e.J), 1);
  edges.sort((a, b) => a.J - b.J).forEach(e => {
    const a = node.get(e.from), b = node.get(e.to), col = typeof e.from === 'number' ? spCol(e.from) : (SRC[e.from] || '#a6b2b4');
    g.strokeStyle = rgba(col.length === 7 ? col : '#a6b2b4', 0.18 + 0.6 * Math.log10(1 + e.J) / Math.log10(1 + jmax)); g.lineWidth = 0.4 + 5 * Math.log10(1 + e.J) / Math.log10(1 + jmax);
    const mx = (a.x + b.x) / 2 + (a.y - b.y) * 0.15; g.beginPath(); g.moveTo(a.x, a.y); g.quadraticCurveTo(mx, Math.min(a.y, b.y) - 20, b.x, b.y); g.stroke();
  });
  for (const n of N) {
    const isSp = typeof n.k === 'number', s = isSp ? D.species.find(q => q.id === n.k) : null, bio = s ? s.n * s.M : 0, r = isSp ? 4 + 3 * Math.sqrt(Math.log10(1 + bio * 10)) : 6;
    const col = isSp ? spCol(n.k) : (SRC[n.k] || '#a6b2b4'); g.fillStyle = col; g.beginPath(); isSp ? g.arc(n.x, n.y, r, 0, Math.PI * 2) : g.rect(n.x - r, n.y - r, 2 * r, 2 * r); g.fill();
    g.strokeStyle = BG; g.lineWidth = 1.5; g.stroke();
    g.font = isSp ? SERIF : SANS; g.fillStyle = MUTE; g.textAlign = 'center'; g.fillText(isSp ? spName(n.k).split(' ')[0] : n.k, n.x, n.y + r + 12);
    hit(cv, n.x, n.y, r + 2, `${isSp ? em(spName(n.k)) : n.k}<br>${isSp ? `trophic level ${fmt(tl(n.k), 2)}<br>intake ${fmt(n.in, 0)} J/d` : 'resource'}${n.out ? `<br>supplies ${fmt(n.out, 0)} J/d` : ''}`, isSp ? n.k : null);
  }
}

// ---------------------------------------------------------------- chemistry small multiples
function chem() {
  const want = ['T', 'O2', 'O2sat', 'pH', 'pCO2', 'omega', 'TA', 'phyESD', 'NH4', 'NO2', 'NO3', 'PO4', 'ZOO', 'BAC', 'DOC', 'fishN'];
  const S = D.series, keys = S.keys.filter(k => want.includes(k.k) && S.s[k.k]?.some(v => v !== null)).slice(0, 16), el = $('#chem'), moves = [];
  if (el.children.length !== keys.length) el.innerHTML = keys.map(k => `<div class="mult" data-k="${k.k}"><div class="h"><span>${k.l}</span><b></b></div><canvas></canvas></div>`).join('');
  for (const k of keys) {
    const box = el.querySelector(`[data-k="${k.k}"]`), v = S.s[k.k], cur = D.diag[k.k] ?? v[v.length - 1];
    box.querySelector('b').innerHTML = `${fmt(cur, Math.abs(cur) < 10 ? 2 : 1)}<small>${k.u}</small>`;
    const { g, w, h, cv } = cvs(box.querySelector('canvas')), ok = v.filter(Number.isFinite), lo = Math.min(...ok), hi = Math.max(...ok), col = VAR[k.k] || '#a6b2b4';
    const X = i => i / (v.length - 1) * w, Y = y => h - 3 - (y - lo) / Math.max(1e-12, hi - lo) * (h - 6);
    g.beginPath(); v.forEach((y, i) => Number.isFinite(y) && (i ? g.lineTo(X(i), Y(y)) : g.moveTo(X(i), Y(y)))); g.lineTo(w, h); g.lineTo(0, h); g.closePath();
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, rgba(col, 0.35)); gr.addColorStop(1, rgba(col, 0)); g.fillStyle = gr; g.fill();
    g.beginPath(); v.forEach((y, i) => Number.isFinite(y) && (i ? g.lineTo(X(i), Y(y)) : g.moveTo(X(i), Y(y)))); g.strokeStyle = col; g.lineWidth = 1.2; g.stroke();
    { const n = v.length, a = v.slice(Math.floor(n * 0.8)).filter(Number.isFinite), b = v.slice(Math.floor(n * 0.6), Math.floor(n * 0.8)).filter(Number.isFinite);
      if (a.length && b.length && k.k !== 'fishN') { const ma = sum(a) / a.length, mb = sum(b) / b.length; moves.push([k, (ma - mb) / (Math.abs(mb) || 1e-9), ma, mb]); } }
    cv._hits.push({ test: () => true, html: `${k.l}<br>range ${fmt(lo, 3)} – ${fmt(hi, 3)} ${k.u}<br>days ${fmt(S.t[0], 0)} – ${fmt(S.t[S.t.length - 1], 0)}` });
  }
  const mv = moves.filter(m => Number.isFinite(m[1])).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))[0];
  NOW.chem = mv && Math.abs(mv[1]) > 0.05 ? `The biggest recent change is in ${mv[0].l}: ${mv[1] > 0 ? 'up' : 'down'} ${fmt(Math.abs(mv[1]) * 100, 0)} % over the latest fifth of the record (${fmt(mv[3], 2)} → ${fmt(mv[2], 2)} ${mv[0].u}).` : 'Chemistry has been stable over the latest fifth of the record: no quantity moved by more than 5 %.';
}

// ---------------------------------------------------------------- trait space (PCA biplot with trajectories)
function traits() {
  const { g, w, h, cv } = cvs('#p-traits canvas'), K = D.selTraits, paths = Object.entries(D.traits).map(([id, a]) => [+id, a.filter(o => K.every(k => Number.isFinite(o[k])))]).filter(([, a]) => a.length);
  const all = paths.flatMap(([, a]) => a); if (all.length < 3) return;
  const mu = K.map(k => all.reduce((s, o) => s + o[k], 0) / all.length), sd = K.map((k, j) => Math.sqrt(all.reduce((s, o) => s + (o[k] - mu[j]) ** 2, 0) / all.length) || 1);
  const Z = o => K.map((k, j) => (o[k] - mu[j]) / sd[j]), n = K.length;
  const Cm = Array.from({ length: n }, () => new Array(n).fill(0)); for (const o of all) { const z = Z(o); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) Cm[i][j] += z[i] * z[j] / all.length; }
  const pc = []; let M = Cm.map(r => r.slice());
  for (let c = 0; c < 2; c++) {
    let v = new Array(n).fill(0).map((_, i) => 1 + i * 0.01);
    for (let it = 0; it < 200; it++) { const u = M.map(r => r.reduce((s, x, j) => s + x * v[j], 0)); const nn = Math.hypot(...u) || 1; v = u.map(x => x / nn); }
    const lam = v.reduce((s, x, i) => s + x * M[i].reduce((t, y, j) => t + y * v[j], 0), 0); pc.push({ v, lam });
    M = M.map((r, i) => r.map((x, j) => x - lam * v[i] * v[j]));
  }
  const tr = Cm.reduce((s, r, i) => s + r[i], 0), P = o => { const z = Z(o); return [z.reduce((s, x, i) => s + x * pc[0].v[i], 0), z.reduce((s, x, i) => s + x * pc[1].v[i], 0)]; };
  const pts = paths.map(([id, a]) => [id, a.map(P), a]), xs = pts.flatMap(p => p[1].map(q => q[0])), ys = pts.flatMap(p => p[1].map(q => q[1]));
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), pad = 34;
  const X = x => pad + (x - x0) / Math.max(1e-9, x1 - x0) * (w - 2 * pad), Y = y => h - pad - (y - y0) / Math.max(1e-9, y1 - y0) * (h - 2 * pad);
  g.strokeStyle = HAIR; g.beginPath(); g.moveTo(X(0), pad / 2); g.lineTo(X(0), h - pad / 2); g.moveTo(pad / 2, Y(0)); g.lineTo(w - pad / 2, Y(0)); g.stroke();
  // loadings (biplot arrows)
  const sc = Math.min(w, h) * 0.22; g.font = SANS;
  K.forEach((k, i) => { const ax = pc[0].v[i] * sc, ay = -pc[1].v[i] * sc; g.strokeStyle = 'rgba(223,232,230,.28)'; g.lineWidth = 1; g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(0) + ax, Y(0) + ay); g.stroke(); g.fillStyle = FAINT; g.fillText(k, X(0) + ax * 1.08 - 10, Y(0) + ay * 1.08); });
  for (const [id, q, a] of pts) {
    const col = spCol(id); g.globalAlpha = spAlpha(id);
    for (let i = 1; i < q.length; i++) { g.strokeStyle = rgba(col, 0.1 + 0.8 * i / q.length); g.lineWidth = 0.6 + 2 * i / q.length; g.beginPath(); g.moveTo(X(q[i - 1][0]), Y(q[i - 1][1])); g.lineTo(X(q[i][0]), Y(q[i][1])); g.stroke(); }
    const e = q[q.length - 1], last = a[a.length - 1], r = 3 + Math.sqrt(last.n || 1) / 3;
    g.fillStyle = col; g.beginPath(); g.arc(X(e[0]), Y(e[1]), r, 0, Math.PI * 2); g.fill(); g.strokeStyle = BG; g.stroke();
    g.font = SERIF; g.fillStyle = INK; g.fillText(spName(id).split(' ')[0], X(e[0]) + r + 4, Y(e[1]) + 4);
    hit(cv, X(e[0]), Y(e[1]), r + 3, `${em(spName(id))}<br>${a.length} samples, day ${fmt(a[0].t, 0)} → ${fmt(last.t, 0)}<br>${K.map(k => `${k} ${fmt(last[k], 2)}`).join(' · ')}`, id); g.globalAlpha = 1;
  }
  { const L = pts.map(([id, q]) => [id, q.reduce((a, p, i) => i ? a + Math.hypot(p[0] - q[i - 1][0], p[1] - q[i - 1][1]) : 0, 0), Math.hypot(q[q.length - 1][0] - q[0][0], q[q.length - 1][1] - q[0][1])]).sort((a, b) => b[2] - a[2]);
    const lk = K.map((k, i) => [k, pc[0].v[i]]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    NOW.traits = `The main axis (PC1, ${fmt(pc[0].lam / tr * 100, 0)} % of the differences) is mostly ${lk[0][0]} and ${lk[1][0]}. ${L[0] ? `${sp$(L[0][0])} has travelled furthest from where its record starts, the strongest directional evolution in the tank.` : ''}`; }
  g.font = MONO; g.fillStyle = FAINT; g.fillText(`PC1 ${fmt(pc[0].lam / tr * 100, 0)} % of variance`, w - 170, h - 8); g.save(); g.translate(12, pad + 120); g.rotate(-Math.PI / 2); g.fillText(`PC2 ${fmt(pc[1].lam / tr * 100, 0)} %`, 0, 0); g.restore();
}

// ---------------------------------------------------------------- focal brain
function brain() {
  const { g, w, h, cv } = cvs('#p-brain canvas'), b = D.brain; if (!b) return;
  const nIn = b.nIn, nOut = b.nOut, nHid = b.N - nIn - nOut, pos = new Array(b.N), mx = 60;
  const col = (n, i0, x, top, bot) => { for (let i = 0; i < n; i++) pos[i0 + i] = [x, top + (n === 1 ? 0.5 : i / (n - 1)) * (bot - top)]; };
  col(nIn, 0, mx, 24, h - 24); col(nOut, b.N - nOut, w - 140, 30, h - 30);
  const hc = [w * 0.45, h / 2], hr = Math.min(w * 0.18, h * 0.38);
  for (let i = 0; i < nHid; i++) { const a = i / Math.max(1, nHid) * Math.PI * 2 - Math.PI / 2; pos[nIn + i] = nHid === 1 ? hc : [hc[0] + Math.cos(a) * hr, hc[1] + Math.sin(a) * hr]; }
  const wmax = Math.max(...b.w.map(Math.abs), 1e-6);
  b.src.forEach((s, k) => {
    const [x0, y0] = pos[s], [x1, y1] = pos[b.dst[k]], v = b.w[k], a = Math.min(1, Math.abs(v) / wmax);
    g.strokeStyle = v >= 0 ? rgba('#e8ab84', 0.05 + 0.55 * a) : rgba('#8fc1d8', 0.05 + 0.55 * a); g.lineWidth = 0.4 + 2.2 * a;
    g.beginPath(); g.moveTo(x0, y0); g.bezierCurveTo((x0 + x1) / 2, y0, (x0 + x1) / 2, y1, x1, y1); g.stroke();
  });
  const act = v => v >= 0 ? mix('#16252b', '#e8ab84', Math.min(1, v)) : mix('#16252b', '#8fc1d8', Math.min(1, -v));
  for (let j = 0; j < b.N; j++) {
    const [x, y] = pos[j], isIn = j < nIn, isOut = j >= b.N - nOut, silent = !isIn && !isOut && b.hCap != null && j - nIn >= b.hCap, r = isIn ? 3 : isOut ? 6 : 7;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = silent ? BG : act(b.a[j]); g.fill(); g.strokeStyle = silent ? FAINT : 'rgba(223,232,230,.5)'; g.lineWidth = 1; if (silent) g.setLineDash([2, 2]); g.stroke(); g.setLineDash([]);
    if (isOut) { g.font = SANS; g.fillStyle = MUTE; g.textAlign = 'left'; { const k = j - (b.N - nOut), nm = b.outNames ? b.outNames[k] : `out ${k}`, dup = b.outNames && b.outNames.filter(q => q === nm).length > 1; g.fillText(dup ? `${nm} ${b.outNames.slice(0, k + 1).filter(q => q === nm).length}` : nm, x + 10, y + 4); } }
    hit(cv, x, y, r + 2, `${isIn ? 'input' : isOut ? 'output ' + (b.outNames?.[j - (b.N - nOut)] ?? '') : 'hidden neuron'} #${j}<br>activation ${fmt(b.a[j], 3)}${b.tau && b.tau[j] > 0 ? `<br>time constant ${fmt(b.tau[j], 3)} s` : ''}${silent ? '<br>silent: beyond nerve-tissue capacity' : ''}`);
  }
  g.font = SERIF; g.fillStyle = INK; g.textAlign = 'left'; g.fillText(`${b.name} #${b.id}`, 10, h - 8);
  g.font = MONO; g.fillStyle = FAINT; g.fillText(`${nIn} inputs · ${nHid} hidden${b.hCap != null ? ` (capacity ${b.hCap})` : ''} · ${nOut} outputs · ${b.src.length} synapses · warm excit., cool inhib.`, 200, h - 8);
}

// ---------------------------------------------------------------- brains across species
function brains() {
  const { g, w, h, cv } = cvs('#p-brains canvas'), S = D.species.filter(s => s.cns > 0 && s.hid[1] != null), pad = 38;
  if (!S.length) return;
  const lx = v => Math.log10(Math.max(1e-5, v)), xs = S.map(s => lx(s.cns)), x0 = Math.min(...xs) - 0.2, x1 = Math.max(...xs) + 0.2, ymax = Math.max(8, ...S.map(s => Math.max(s.hid[2], s.hCap ?? 0)));
  const X = v => pad + (lx(v) - x0) / (x1 - x0) * (w - pad - 12), Y = v => h - pad - Math.log2(1 + v) / Math.log2(1 + ymax) * (h - pad - 14);
  g.font = MONO; g.fillStyle = FAINT; g.strokeStyle = HAIR;
  for (let e = Math.ceil(x0); e <= x1; e++) { const x = pad + (e - x0) / (x1 - x0) * (w - pad - 12); g.beginPath(); g.moveTo(x, 10); g.lineTo(x, h - pad); g.stroke(); g.fillText(`${(10 ** e * 100).toPrecision(1)} %`, x - 12, h - pad + 14); }
  for (const v of [1, 3, 10, 30, 100, 300, 1000]) if (v <= ymax) { g.fillStyle = FAINT; g.fillText(v, 14, Y(v) + 3); g.strokeStyle = HAIR; g.beginPath(); g.moveTo(pad, Y(v)); g.lineTo(w - 12, Y(v)); g.stroke(); }
  g.fillText('nervous tissue, % of mass · dash = capacity', pad, h - 6); g.save(); g.translate(10, h - pad); g.rotate(-Math.PI / 2); g.fillText('hidden neurons', 0, 0); g.restore();
  for (const s of S) {
    const x = X(s.cns), c = s.c, r = 3 + Math.sqrt(s.n) / 4;
    g.strokeStyle = rgba(c, 0.8); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, Y(s.hid[0])); g.lineTo(x, Y(s.hid[2])); g.stroke();
    if (s.hCap != null) { g.strokeStyle = rgba(c, 0.6); g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x - 9, Y(s.hCap)); g.lineTo(x + 9, Y(s.hCap)); g.stroke(); g.setLineDash([]); }
    g.fillStyle = c; g.beginPath(); g.arc(x, Y(s.hid[1]), r, 0, Math.PI * 2); g.fill();
    hit(cv, x, Y(s.hid[1]), r + 3, `${em(s.name)}<br>nervous system ${fmt(s.cns * 100, 3)} % of mass<br>hidden neurons ${s.hid.join(' / ')} (10/50/90 %)<br>capacity ${s.hCap ?? '–'} · synapses ${fmt(s.syn, 0)}<br>metabolic ×${fmt(s.bMult, 3)} · gate g ${fmt(s.gate, 2)}`, s.id);
  }
}

// ---------------------------------------------------------------- behaviour clusters (polar glyphs)
function behav() {
  const B = D.behav, el = $('#behav'); if (!B) { el.textContent = 'no observations yet'; return; }
  const tot = B.n.reduce((a, b) => a + b, 0) || 1, ks = B.c.map((c, k) => k).filter(k => Number.isFinite(B.c[k][0])).sort((a, b) => B.n[b] - B.n[a]);
  if (el.children.length !== ks.length) el.innerHTML = ks.map(() => '<div class="glyph"><canvas></canvas><b></b><p></p></div>').join('');
  ks.forEach((k, i) => {
    const box = el.children[i], { g, w, h, cv } = cvs(box.querySelector('canvas')), cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 8, nF = BEH_F.length, col = CLU[k % CLU.length];
    for (const q of [0.33, 0.66, 1]) { g.beginPath(); for (let f = 0; f <= nF; f++) { const a = f / nF * Math.PI * 2 - Math.PI / 2; g[f ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * R * q, cy + Math.sin(a) * R * q); } g.strokeStyle = HAIR; g.stroke(); }
    const z = B.c[k].map((v, f) => (v - B.mean[f]) / (B.sd[f] || 1)), rr = f => R * (0.5 + Math.max(-2.5, Math.min(2.5, z[f])) / 5);
    g.beginPath(); for (let f = 0; f <= nF; f++) { const a = (f % nF) / nF * Math.PI * 2 - Math.PI / 2; g[f ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr(f % nF), cy + Math.sin(a) * rr(f % nF)); }
    g.fillStyle = rgba(col, 0.35); g.fill(); g.strokeStyle = col; g.lineWidth = 1.4; g.stroke();
    cv._hits.push({ test: () => true, html: BEH_F.map((n, f) => `${n} ${z[f] >= 0 ? '+' : ''}${fmt(z[f], 1)} sd`).join('<br>') });
    box.querySelector('b').textContent = B.names[k] || 'typical'; box.querySelector('p').textContent = `${fmt(B.n[k] / tot * 100, 1)} % of ${B.N.toLocaleString()} observations`;
  });
}

// ---------------------------------------------------------------- tissues (donuts)
function tissue() {
  const el = $('#tissue'), S = D.species.filter(s => s.organs != null).slice(0, 14), T = D.tissues;
  if (el.children.length !== S.length) el.innerHTML = S.map(() => '<div class="donut"><canvas></canvas><b></b><p></p></div>').join('');
  S.forEach((s, i) => {
    const box = el.children[i], { g, w, h, cv } = cvs(box.querySelector('canvas')), cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 4;
    let a = -Math.PI / 2; s.tis.forEach((v, t) => { if (!(v > 0)) return; const b = a + v * Math.PI * 2; g.beginPath(); g.arc(cx, cy, R, a, b); g.arc(cx, cy, R * 0.6, b, a, true); g.closePath(); g.fillStyle = TIS[T[t]]; g.fill(); a = b; });
    g.fillStyle = s.c; g.beginPath(); g.arc(cx, cy, R * 0.34, 0, Math.PI * 2); g.fill();
    g.font = MONO; g.fillStyle = BG; g.textAlign = 'center'; g.fillText(String(s.organs), cx, cy + 4);
    cv._hits.push({ test: () => true, sp: s.id, html: `${em(s.name)} · ${s.organs} organs<br>` + s.tis.map((v, t) => [T[t], v]).filter(([, v]) => v > 0.005).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${fmt(v * 100, 1)} %`).join('<br>') });
    box.querySelector('b').textContent = s.name; box.querySelector('p').textContent = `${s.n} alive · ${fmt(s.L, 0)} mm`;
  });
  legend($('#p-tissue'), T.map(t => [TIS[t], t]));
}

// ---------------------------------------------------------------- deaths (sunburst)
function deaths() {
  const { g, w, h, cv } = cvs('#p-death canvas'), C = D.deaths.causes, cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 10;
  const rows = Object.entries(C).map(([c, o]) => [c, Object.entries(o).map(([sp, n]) => [+sp, n]).sort((a, b) => b[1] - a[1])]).map(([c, s]) => [c, s, s.reduce((a, b) => a + b[1], 0)]).sort((a, b) => b[2] - a[2]);
  const tot = rows.reduce((a, r) => a + r[2], 0); if (!tot) { g.fillStyle = FAINT; g.font = SANS; g.fillText('no deaths recorded in the last 3 days', 10, 20); return; }
  let a = -Math.PI / 2;
  for (const [c, s, n] of rows) {
    const b = a + n / tot * Math.PI * 2, col = CAUSE[c] || '#a6b2b4';
    g.beginPath(); g.arc(cx, cy, R * 0.62, a, b); g.arc(cx, cy, R * 0.32, b, a, true); g.closePath(); g.fillStyle = col; g.fill(); g.strokeStyle = BG; g.lineWidth = 1.5; g.stroke();
    const mid = (a + b) / 2; cv._hits.push({ test: (x, y) => { const d = Math.hypot(x - cx, y - cy); let t = Math.atan2(y - cy, x - cx); if (t < -Math.PI / 2) t += Math.PI * 2; return d > R * 0.32 && d < R * 0.62 && t >= a && t <= b; }, html: `${c}<br>${n} deaths · ${fmt(n / tot * 100, 1)} %` });
    if (b - a > 0.3) { g.font = SANS; g.fillStyle = BG; g.textAlign = 'center'; g.fillText(c, cx + Math.cos(mid) * R * 0.47, cy + Math.sin(mid) * R * 0.47 + 4); }
    let a2 = a; for (const [sp, k] of s) { const b2 = a2 + k / tot * Math.PI * 2; g.beginPath(); g.arc(cx, cy, R, a2, b2); g.arc(cx, cy, R * 0.66, b2, a2, true); g.closePath(); g.fillStyle = spCol(sp); g.fill(); g.strokeStyle = BG; g.lineWidth = 0.8; g.stroke();
      const A0 = a2, B0 = b2; cv._hits.push({ test: (x, y) => { const d = Math.hypot(x - cx, y - cy); let t = Math.atan2(y - cy, x - cx); if (t < -Math.PI / 2) t += Math.PI * 2; return d > R * 0.66 && d < R && t >= A0 && t <= B0; }, html: `${em(spName(sp))}<br>${c}: ${k}` }); a2 = b2; }
    a = b;
  }
  g.font = '500 20px "IBM Plex Mono"'; g.fillStyle = INK; g.textAlign = 'center'; g.fillText(String(tot), cx, cy + 4); g.font = MONO; g.fillStyle = FAINT; g.fillText('deaths', cx, cy + 20);
}

// ---------------------------------------------------------------- lifespans (violins)
function lifespans() {
  NOW._life = [];
  const { g, w, h, cv } = cvs('#p-life canvas'), L = Object.entries(D.lifespan).map(([sp, a]) => [+sp, a.filter(Number.isFinite)]).filter(([, a]) => a.length >= 8).sort((a, b) => b[1].length - a[1].length).slice(0, 8);
  if (!L.length) return;
  const all = L.flatMap(([, a]) => a).sort((a, b) => a - b), ymax = all[Math.floor(all.length * 0.98)] || 1, pad = 30, cw = (w - pad) / L.length;
  const Y = v => h - 34 - Math.sqrt(Math.min(1, v / ymax)) * (h - 48);
  g.font = MONO; g.fillStyle = FAINT; for (let i = 0; i <= 4; i++) { const v = ymax * i / 4; g.fillText(fmt(v, 0), 2, Y(v) + 3); g.strokeStyle = HAIR; g.beginPath(); g.moveTo(pad, Y(v)); g.lineTo(w, Y(v)); g.stroke(); }
  L.forEach(([sp, a], i) => {
    const cx = pad + (i + 0.5) * cw, bw = ymax / 18, bins = 40, dens = new Array(bins).fill(0);
    for (const v of a) for (let b = 0; b < bins; b++) { const y = (b + 0.5) / bins * ymax, z = (v - y) / bw; dens[b] += Math.exp(-z * z / 2); }
    const dm = Math.max(...dens), half = cw * 0.42, col = spCol(sp);
    g.beginPath(); for (let b = 0; b < bins; b++) g.lineTo(cx + dens[b] / dm * half, Y((b + 0.5) / bins * ymax)); for (let b = bins - 1; b >= 0; b--) g.lineTo(cx - dens[b] / dm * half, Y((b + 0.5) / bins * ymax)); g.closePath();
    g.fillStyle = rgba(col, 0.55); g.fill(); g.strokeStyle = col; g.lineWidth = 1; g.stroke();
    const s = a.slice().sort((x, y) => x - y), med = s[Math.floor(s.length / 2)]; g.fillStyle = INK; g.fillRect(cx - half * 0.5, Y(med) - 1, half, 2);
    g.font = SERIF; g.fillStyle = MUTE; g.textAlign = 'center'; { let nm = spName(sp).split(' ')[0]; while (nm.length > 3 && g.measureText(nm).width > cw - 6) nm = nm.replace(/\.$/, '').slice(0, -1) + '.'; if (g.measureText(nm).width > cw - 6) nm = nm.slice(0, 3) + '.'; g.fillText(nm, cx, h - 18); } g.font = MONO; g.fillStyle = FAINT; g.fillText(`n ${a.length}`, cx, h - 5);
    cv._hits.push({ test: (x) => Math.abs(x - cx) < cw / 2, html: `${em(spName(sp))}<br>median ${fmt(med, 1)} d · max ${fmt(s[s.length - 1], 1)} d<br>${a.length} recorded deaths`, sp });
    (NOW._life ||= []).push([sp, med]);
  });
  g.textAlign = 'left';
  const Ls = (NOW._life || []).sort((a, b) => b[1] - a[1]); NOW.life = Ls.length > 1 ? `Longest-lived: ${sp$(Ls[0][0])}, a median of ${fmt(Ls[0][1], 0)} days at death. Shortest: ${sp$(Ls[Ls.length - 1][0])}, ${fmt(Ls[Ls.length - 1][1], 0)} days.` : '';
}

// ---------------------------------------------------------------- parasites
function parasites() {
  const { g, w, h, cv } = cvs('#p-par canvas'), P = D.parasites, pad = 34;
  g.font = MONO; g.fillStyle = MUTE; g.fillText(`free larvae in the tank: ${fmt(P.pool, 0)}`, pad, 14);
  if (D.sting) { const st = Object.entries(D.sting.stung).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([sp, n]) => `${spName(+sp).split(' ')[0]} ${n}`).join(' · '), sh = Object.values(D.sting.shelter).reduce((a, b) => a + b, 0);
    g.fillStyle = FAINT; g.fillText(`stung by hosts, last 6 h: ${st || 'none'}  ·  sheltering guests: ${sh}`, pad, 30); }
  if (!P.loads.length) { g.fillStyle = FAINT; g.fillText('no host currently carries parasites', pad, 48); return; }
  const xm = Math.max(...P.loads.map(l => l[2])), ym = Math.max(...P.loads.map(l => l[1]));
  const X = v => pad + v / xm * (w - pad - 10), Y = v => h - pad - Math.sqrt(v / ym) * (h - pad - 48);
  g.strokeStyle = HAIR; g.beginPath(); g.moveTo(pad, 22); g.lineTo(pad, h - pad); g.lineTo(w - 6, h - pad); g.stroke();
  g.fillStyle = FAINT; g.fillText('host length, mm', w - 110, h - 10); g.fillText(fmt(ym, 1), 4, Y(ym) + 4); g.fillText(fmt(xm, 0), X(xm) - 14, h - pad + 13);
  for (const [sp, n, L] of P.loads) { const x = X(L), y = Y(n); g.fillStyle = rgba(spCol(sp), 0.75); g.beginPath(); g.arc(x, y, 2.6, 0, Math.PI * 2); g.fill(); hit(cv, x, y, 4, `${em(spName(sp))}<br>${fmt(n, 1)} parasites · ${L} mm`); }
}

// ---------------------------------------------------------------- balance: diversity, epidemics, plant bed
let BWIN = 300;
function balance() {
  const Bl = D.balance; if (!Bl) { $('#balS').innerHTML = '<p class="note">Waiting for the engine to export balance data.</p>'; return; }
  $('#bchips').innerHTML = [[30, 'last 30 days'], [300, 'last 300 days'], [1e9, 'all time']].map(([v, l]) => `<button class="${BWIN === v ? 'on' : ''}" data-bw="${v}">${l}</button>`).join('');
  const { g, w, h, cv } = cvs('#p-bal canvas'), pad = 40, top = 14, bot = h - 26;
  const H = Bl.hist.filter(r => r[0] >= D.day - BWIN);
  if (H.length > 1) {
    const t0 = H[0][0], t1 = H[H.length - 1][0], X = t => pad + (t - t0) / Math.max(1e-6, t1 - t0) * (w - pad - 44);
    const em = Math.max(4, ...H.map(r => r[3])), Y = v => bot - v / em * (bot - top), Yd = v => bot - v * (bot - top);
    g.strokeStyle = HAIR; g.beginPath(); g.moveTo(pad, top); g.lineTo(pad, bot); g.lineTo(w - 44, bot); g.stroke();
    g.font = MONO; g.fillStyle = FAINT;
    for (const v of [1, Math.round(em / 2), em]) { g.fillText(String(v), 8, Y(v) + 4); g.strokeStyle = HAIR; g.beginPath(); g.moveTo(pad, Y(v)); g.lineTo(w - 44, Y(v)); g.stroke(); }
    for (const v of [0.5, 1]) g.fillText(fmt(v * 100, 0) + '%', w - 38, Yd(v) + 4);
    g.fillText('day ' + fmt(t0, 0), pad, h - 8); g.fillText('day ' + fmt(t1, 0), w - 44 - 60, h - 8);
    // species present (faint area), effective species (ink line), dominance (warm dashed)
    g.strokeStyle = 'rgba(143,193,216,.55)'; g.lineWidth = 1; g.setLineDash([1, 3]); g.beginPath(); H.forEach((r, i) => i ? g.lineTo(X(r[0]), Y(r[3])) : g.moveTo(X(r[0]), Y(r[3]))); g.stroke(); g.setLineDash([]);
    g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); H.forEach((r, i) => i ? g.lineTo(X(r[0]), Y(r[1])) : g.moveTo(X(r[0]), Y(r[1]))); g.stroke();
    g.strokeStyle = '#e0a458'; g.lineWidth = 1.4; g.setLineDash([4, 3]); g.beginPath(); H.forEach((r, i) => i ? g.lineTo(X(r[0]), Yd(r[2])) : g.moveTo(X(r[0]), Yd(r[2]))); g.stroke(); g.setLineDash([]); g.lineWidth = 1;
    const L = H[H.length - 1]; hit(cv, X(L[0]), Y(L[1]), 8, `now: ${fmt(L[1], 1)} effective species of ${L[3]} present<br>the commonest is ${fmt(L[2] * 100, 0)} % of all animals`);
    for (let i = 0; i < H.length; i += Math.max(1, Math.floor(H.length / 60))) { const r = H[i]; hit(cv, X(r[0]), Y(r[1]), 6, `day ${fmt(r[0], 1)}<br>${fmt(r[1], 1)} effective species · ${r[3]} present<br>commonest ${fmt(r[2] * 100, 0)} %`); }
    legend($('#p-bal'), [[INK, 'effective number of species'], ['rgba(143,193,216,.5)', 'species present'], ['#e0a458', 'share of the commonest (right axis)']]);
  }
  // epidemics: evolving pathogen lineages, grouped by the host species they live in
  const act = Bl.strains, ended = Bl.ended.slice().reverse();
  const dead = sum(act.map(s => s.killed)) + sum(Bl.ended.map(s => s.killed));
  const byHost = new Map();
  for (const s of act) { const h = byHost.get(s.sp) || { sp: s.sp, n: 0, strains: 0, roots: new Set(), vir: 0, jump: 0 }; h.n += s.n; h.strains++; h.roots.add(s.root); h.vir += s.vir * s.n; if (s.how === 'jump') h.jump++; byHost.set(s.sp, h); }
  const hosts = [...byHost.values()].sort((a, b) => b.n - a.n), hm = Math.max(1, ...hosts.map(h => h.n));
  const jumps = [...act, ...Bl.ended].filter(s => s.how === 'jump' && s.peak >= 3);
  $('#balS').innerHTML = `<h4>Pathogens · evolving lineages, by host</h4>` +
    (hosts.length ? hosts.slice(0, 7).map(h => `<div class="row"><span class="nm" data-sp="${h.sp}" style="cursor:pointer">${em(esc(spName(h.sp)))}</span><span class="bar" data-tip="${h.n} infected now · ${plural(h.strains, 'strain', 'strains')} from ${plural(h.roots.size, 'lineage', 'lineages')} · mean virulence ${fmt(h.vir / Math.max(1, h.n), 2)} health/day${h.jump ? ` · ${h.jump} arrived by host jump` : ''}"><i style="width:${h.n / hm * 100}%;background:${spCol(h.sp)}"></i></span><span class="num">${h.n}</span></div>`).join('') : '<p class="note">No pathogen is circulating right now.</p>') +
    `<p class="note">${plural(Bl.nStrains ?? act.length, 'strain', 'strains')} circulating${ended.length ? `; ${plural(ended.length, 'outbreak', 'outbreaks')} have burned out, the largest reaching ${Math.max(...ended.map(s => s.peak))} animals` : ''}. ${jumps.length ? `${plural(jumps.length, 'host jump', 'host jumps')} so far, most recently into ${em(esc(spName(jumps.sort((a, b) => b.born - a.born)[0].sp)))}. ` : ''}Deaths from these pathogens: ${dead}.${(() => { const P = D.series?.s?.PATH, T = D.series?.t; if (!P || !T) return ''; const n = P.length - 1, i = T.findIndex(t => t >= D.day - 10); return P[n] != null ? ` Free-floating pathogens in the water: ${fmt(P[n], 0)} units${i >= 0 && P[i] != null ? ` (${fmt(P[i], 0)} ten days ago)` : ''}.` : ''; })()}${Bl.pool != null ? ` Free-living parasite larvae: ${fmt(Bl.pool, 0)}.` : ''}</p>`;
  // plant bed
  const pm = Math.max(1, ...Bl.plants.map(p => p.n));
  $('#balP').innerHTML = `<h4>Plant bed · ${sum(Bl.plants.map(p => p.n))} shoots · ${plural(Bl.varieties, 'variety', 'varieties')}</h4>` +
    Bl.plants.map(p => `<div class="row"><span class="nm" data-tip="${esc(p.what)}">${em(esc(p.name))}</span><span class="bar" data-tip="${p.n} shoots · ${fmt(p.C / 1000, 2)} mol C · ${p.vars} ${p.vars === 1 ? 'variety' : 'varieties'}"><i style="width:${p.n / pm * 100}%;background:#7fb069"></i></span><span class="num">${p.n}</span></div>`).join('') +
    (Bl.plantSp && Bl.plantSp.length ? (() => {
      const live = Bl.plantSp.filter(p => p.extinct == null), fresh = live.filter(p => !p.census), gone = Bl.plantSp.filter(p => p.extinct != null);
      return `<p class="note">${plural(live.length, 'plant species', 'plant species')} living${fresh.length ? `, ${fresh.length} formed since the census: ${fresh.slice(-4).map(p => `${em(esc(p.name))} (day ${fmt(p.born, 0)}, ${p.n} shoots)`).join(', ')}` : '; none has formed since the census yet'}${gone.length ? `. Lost recently: ${gone.map(p => em(esc(p.name))).join(', ')}` : ''}.</p>`;
    })() : '') +
    (Bl.labile != null ? `<p class="note">Fresh detritus on the sand: ${fmt(Bl.labile, 0)} of ${fmt(Bl.soc, 0)} mmol C/m² is still digestible.</p>` : '');
  const cur = H[H.length - 1], old = H[0];
  NOW.bal = cur ? `The tank holds ${cur[3]} species, but they count as ${fmt(cur[1], 1)} equally common ones; the commonest is ${fmt(cur[2] * 100, 0)} % of all animals${old && old !== cur ? ` (${fmt(old[2] * 100, 0)} % at the start of this window)` : ''}. ${hosts.length ? `Pathogens are circulating in ${plural(hosts.length, 'species', 'species')}, most in ${sp$(hosts[0].sp)} (${hosts[0].n} infected).` : 'No pathogen is circulating.'} ${plural(Bl.varieties, 'plant variety', 'plant varieties')} across ${Bl.plants.filter(p => p.n).length} forms.` : '';
}

// ---------------------------------------------------------------- genetics (dumbbells)
function genetics() {
  const { g, w, h, cv } = cvs('#p-gen canvas'), G = D.genetics.filter(x => x.g), pad = 96, rh = Math.min(30, (h - 30) / Math.max(1, G.length));
  const X = v => pad + v * (w - pad - 60);
  g.font = MONO; g.fillStyle = FAINT; [0, 0.25, 0.5, 0.75, 1].forEach(v => { g.fillText(v, X(v) - 6, h - 6); g.strokeStyle = HAIR; g.beginPath(); g.moveTo(X(v), 6); g.lineTo(X(v), h - 18); g.stroke(); });
  G.forEach((x, i) => {
    const y = 16 + i * rh, q = x.g, col = spCol(x.id);
    g.strokeStyle = rgba(col, 0.7); g.lineWidth = 3; g.beginPath(); g.moveTo(X(q.Ho), y); g.lineTo(X(q.He), y); g.stroke();
    g.fillStyle = INK; g.beginPath(); g.arc(X(q.Ho), y, 4, 0, Math.PI * 2); g.fill(); g.fillStyle = col; g.beginPath(); g.arc(X(q.He), y, 4, 0, Math.PI * 2); g.fill();
    g.font = SERIF; g.fillStyle = MUTE; g.textAlign = 'right'; g.fillText(spName(x.id).split(' ')[0], pad - 8, y + 4); g.textAlign = 'left';
    g.font = MONO; g.fillStyle = FAINT; g.fillText(`F ${fmt(q.Fis, 2)}`, w - 54, y + 4);
    hit(cv, X(q.He), y, 8, `${em(spName(x.id))}<br>Ho ${fmt(q.Ho)} (white) · He ${fmt(q.He)}<br>F_IS ${fmt(q.Fis)} · G_ST ${fmt(q.Gst, 4)}<br>Ne ${fmt(q.Ne, 0)} · alleles/locus ${fmt(q.alleles, 1)} · MHC het ${fmt(q.mhcHet)}`);
  });
}

// ---------------------------------------------------------------- selection gradients (forest plots)
function selection() {
  const { g, w, h, cv } = cvs('#p-sel canvas'), S = D.genetics.filter(x => x.sel.length).slice(0, 4);
  if (!S.length) { g.font = SANS; g.fillStyle = FAINT; g.fillText('needs ≥ 40 recorded deaths with known reproductive success per species', 10, 20); return; }
  const K = D.selTraits, cw = (w - 90) / S.length, rh = (h - 40) / K.length;
  g.font = SANS; g.fillStyle = MUTE; K.forEach((k, j) => g.fillText(k, 4, 30 + j * rh + 4));
  S.forEach((x, i) => {
    const x0 = 90 + i * cw, m = Math.max(0.05, ...x.sel.map(r => Math.abs(r.b) + r.se)), X = v => x0 + cw / 2 + v / m * (cw / 2 - 12), col = spCol(x.id);
    g.strokeStyle = 'rgba(223,232,230,.25)'; g.beginPath(); g.moveTo(X(0), 16); g.lineTo(X(0), h - 12); g.stroke();
    g.font = SERIF; g.fillStyle = INK; g.textAlign = 'center'; g.fillText(`${spName(x.id).split(' ')[0]} (n ${x.selN})`, x0 + cw / 2, 12); g.textAlign = 'left';
    for (const r of x.sel) {
      const j = K.indexOf(r.k), y = 30 + j * rh, sig = Math.abs(r.b) > 2 * r.se;
      g.strokeStyle = rgba(col, sig ? 0.9 : 0.4); g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(r.b - r.se), y); g.lineTo(X(r.b + r.se), y); g.stroke();
      g.fillStyle = sig ? col : BG; g.strokeStyle = col; g.beginPath(); g.arc(X(r.b), y, 4, 0, Math.PI * 2); g.fill(); g.stroke();
      hit(cv, X(r.b), y, 6, `${em(spName(x.id))} · ${r.k}<br>β = ${fmt(r.b, 4)} ± ${fmt(r.se, 4)}${sig ? '<br>significant (|β| > 2 SE)' : ''}`);
    }
  });
}

// ---------------------------------------------------------------- organ types
function organs() {
  const el = $('#organs'), T = (D.organTypes || []).slice().sort((a, b) => (a.founder - b.founder) || b.carriers - a.carriers);
  el.innerHTML = T.map(t => `<div class="card ${t.founder ? '' : 'new'}"><canvas></canvas><div><b>${t.label}</b><small>${t.founder ? 'founder form' : 'evolved · first day ' + fmt(t.first, 0)}</small><small>${t.carriers} carriers · peak ${t.peak}${t.est !== null ? ' · established' : ''}</small></div></div>`).join('') || '<p>no organ types recorded yet</p>';
  T.forEach((t, i) => {
    const { g, w, h } = cvs(el.children[i].querySelector('canvas')), cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 2, n = t.v.length;
    g.beginPath(); t.v.forEach((v, k) => { const a = k / n * Math.PI * 2 - Math.PI / 2, r = R * (0.25 + 0.75 * Math.max(0, Math.min(1, v))); g[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r); }); g.closePath();
    const col = t.founder ? '#a6b2b4' : '#a9cc8d'; g.fillStyle = rgba(col, 0.35); g.fill(); g.strokeStyle = col; g.lineWidth = 1; g.stroke();
  });
}

// ---------------------------------------------------------------- species ledger
let SORT = ['n', -1];
function table() {
  const cols = [['name', 'Species'], ['n', 'Alive'], ['mature', 'Mature'], ['gen', 'Gen'], ['L', 'Length mm'], ['M', 'Mass g'], ['diet', 'Diet'], ['tl', 'Trophic lvl'], ['swim', 'Swim BL/s'],
    ['armour', 'Armour'], ['toxic', 'Toxicity'], ['con', 'Conspicuous'], ['vision', 'Vision'], ['organs', 'Organs'], ['cns', 'CNS %'], ['syn', 'Synapses'], ['gate', 'Gate g'], ['bMult', 'Brain cost ×'], ['par', 'Parasites'], ['avers', 'Learned aversion'], ['health', 'Health']];
  const S = D.species.slice().sort((a, b) => { const x = a[SORT[0]], y = b[SORT[0]]; return (typeof x === 'string' ? x.localeCompare(y) : (x ?? -1e9) - (y ?? -1e9)) * SORT[1]; });
  const cell = (s, k) => k === 'name' ? `<td class="n"><i style="background:${s.c}"></i>${s.name}</td>` : `<td>${k === 'cns' ? fmt(s.cns * 100, 3) : fmt(s[k], ['n', 'mature', 'gen', 'organs'].includes(k) ? 0 : ['M', 'cns'].includes(k) ? 3 : 2)}</td>`;
  $('#table').innerHTML = `<table><tr>${cols.map(([k, l]) => `<th data-k="${k}">${l}${SORT[0] === k ? (SORT[1] > 0 ? ' ↑' : ' ↓') : ''}</th>`).join('')}</tr><tbody>${S.map(s => `<tr data-sp="${s.id}">${cols.map(([k]) => cell(s, k)).join('')}</tr>`).join('')}</tbody></table>`;
  $('#table').onclick = e => { const k = e.target.dataset.k; if (!k) return; SORT = [k, SORT[0] === k ? -SORT[1] : -1]; table(); };
}


function info() {
  const { g, w, h, cv } = cvs('#p-info canvas'), I = D.info, pad = 118;
  g.font = MONO; g.fillStyle = MUTE; g.fillText(`${D.displaying ?? 0} animals displaying now · ${I ? I.obs.toLocaleString() : 0} decisions observed`, 10, 14);
  if (!I) return;
  const rows = [...I.snd.map(o => [`sender · ${o.k}`, o.I, o.I0]), ['receiver response', I.rcv.I, I.rcv.I0]];
  const mx = Math.max(0.005, ...rows.flatMap(r => [r[1] || 0, r[2] || 0])) * 1.15, X = v => pad + v / mx * (w - pad - 20), rh = Math.min(34, (h - 60) / rows.length);
  rows.forEach(([k, a, b], i) => {
    const y = 36 + i * rh; g.font = SANS; g.fillStyle = MUTE; g.textAlign = 'right'; g.fillText(k, pad - 8, y + 9); g.textAlign = 'left';
    g.fillStyle = rgba('#e7d48c', a > b ? 0.9 : 0.35); g.fillRect(pad, y, Math.max(1, X(a || 0) - pad), 12);
    g.strokeStyle = INK; g.setLineDash([2, 2]); g.beginPath(); g.moveTo(X(b || 0), y - 3); g.lineTo(X(b || 0), y + 15); g.stroke(); g.setLineDash([]);
    cv._hits.push({ test: (x, yy) => yy > y - 3 && yy < y + 15, html: `${k}<br>I = ${fmt(a, 5)} bits<br>shuffled 95 % = ${fmt(b, 5)} bits${a > b ? '<br>above chance' : ''}` });
  });
  g.font = MONO; g.fillStyle = I.established ? '#a9cc8d' : FAINT; g.fillText(I.established ? 'communication established (both above chance)' : 'not yet established · dashed line: shuffled 95th percentile', 10, h - 6);
}

// ================================================================ live stream
const scr = $('#screen'), note = $('#scrnote');
let streamOn = false;
function connect() { if (VIEW !== 'overview' || document.hidden) return; streamOn = true; scr.src = 'stream.mjpg?' + Date.now(); }
function disconnect() { streamOn = false; scr.removeAttribute('src'); }
scr.onload = () => { note.textContent = 'live · about 6 frames per second'; };
scr.onerror = () => { if (!streamOn) return; note.textContent = 'monitor stream unavailable, retrying…'; setTimeout(() => streamOn && connect(), 5000); };
document.addEventListener('visibilitychange', () => { if (document.hidden) disconnect(); else if (VIEW === 'overview') connect(); });   // never stream to a hidden tab

// ================================================================ readings: how to read each figure, and what it says now
const NOW = {};
const sum = a => a.reduce((x, y) => x + y, 0);
const sp$ = id => `<i class="spl" data-sp="${id}" style="cursor:pointer">${esc(spName(id))}</i>`;
const dietWord = d => d < 0.2 ? 'plant eater' : d < 0.45 ? 'omnivore' : d < 0.7 ? 'hunter of small prey' : 'predator';
const FOOD = { det: 'detritus', detr: 'detritus', plant: 'algae and seagrass', turf: 'algal turf', zoo: 'zooplankton', bact: 'bacteria', pellet: 'food pellets', corpse: 'carcasses', parasite: 'parasites' };
const READ = {
  'p-live': { how: 'The same picture as the HDMI monitor beside the tank. The camera drifts on its own between animals; the panel on the right of the picture rotates through live measurements.' },
  'p-vitals': { how: 'Each tile is one property of the water with its recent history drawn underneath. The tag compares the value now with the range in which real coral reefs thrive.',
    now: () => { const v = NOW.vitals || []; const bad = v.filter(x => x.s !== 'ok' && x.s !== 'info'); return bad.length ? `${bad.map(x => x.l).join(', ')} ${bad.length === 1 ? 'is' : 'are'} outside the reef range; everything else is within it.` : 'Every measured property is within the range of a healthy reef.'; } },
  'p-cast': { how: 'Each card is a living species, named by the simulation when it split from its parent species. The bar is its share of all animals. Open a card to turn a real individual in 3D and look inside it.',
    now: () => { const S = D.species, tot = sum(S.map(s => s.n)), a = S[0], rare = S.filter(s => s.n <= 5); return `${plural(S.length, 'species', 'species')} are alive. ${sp$(a.id)} is the most common with ${a.n} animals, ${fmt(a.n / tot * 100, 0)} % of all.${rare.length ? ` ${plural(rare.length, 'species', 'species')} ${rare.length === 1 ? 'is' : 'are'} down to five animals or fewer and could vanish soon.` : ''}`; } },
  'p-stream': { how: 'Time runs left to right. Each coloured band is a species; its thickness is how many are alive. A band that starts part-way is a new species, one that pinches out went extinct. Choose the time window with the chips.',
    now: () => NOW.stream || '' },
  'p-tree': { how: 'The centre is day 0, when the founders were released. Each line is a lineage growing outward through time, and every fork is a speciation: one population that became two. Coloured tips are alive now (thicker means more individuals); grey lines ending in a small cross went extinct. Click a living tip to inspect it.',
    now: () => { const P = D.phylo, live = P.filter(s => s.x === null), ext = P.length - live.length, young = live.filter(s => !s.f).sort((a, b) => b.b - a.b)[0];
      return `${plural(P.length, 'lineage')} have existed; ${ext} went extinct (${fmt(ext / P.length * 100, 0)} %), about what the fossil record shows for real clades.${young ? ` The youngest living species, ${sp$(young.id)}, appeared on day ${fmt(young.b, 0)}${SP.get(young.p) ? `, branching from ${sp$(young.p)}` : ''}.` : ''}`; } },
  'p-traits': { how: 'Ten measured traits (adult size, body depth, diet, preferred temperature, oxygen tolerance, egg size, age at maturity, colour, schooling and gape) are folded into the two directions in which species differ most, the principal components. Each trail is one species moving through that space as it evolves, from faint (past) to bright (now). The grey arrows show which way each trait pulls.',
    now: () => NOW.traits || '' },
  'p-tissue': { how: 'Organs are built from twelve kinds of tissue, from muscle and mineral skeleton to light receptors and symbiotic algae. Each ring is the tissue mix across one species\' organs; the number in the middle is how many organs one animal has. Point at a ring for the exact shares.',
    now: () => { const S = D.species.filter(s => s.organs != null), T = D.tissues, top = k => S.slice().sort((a, b) => b.tis[T.indexOf(k)] - a.tis[T.indexOf(k)])[0];
      if (!S.length) return ''; const m = top('MUS'), n = top('MIN'), y = top('SYM'); return `Most muscular: ${sp$(m.id)} (${fmt(m.tis[T.indexOf('MUS')] * 100, 0)} % muscle). Most armoured: ${sp$(n.id)} (${fmt(n.tis[T.indexOf('MIN')] * 100, 0)} % mineral). ${y.tis[T.indexOf('SYM')] > 0.02 ? `Most solar-powered: ${sp$(y.id)} (${fmt(y.tis[T.indexOf('SYM')] * 100, 0)} % symbiotic algae).` : ''}`; } },
  'p-organs': { how: 'The observatory groups every organ in the tank by shape and tissue into types. Grey cards are forms the founders started with; green cards are forms evolution invented later. A type counts as established once at least 5 % of animals have carried it for 30 days. The star shape is the type\'s fingerprint.',
    now: () => { const T = D.organTypes || []; const nw = T.filter(t => !t.founder), est = nw.filter(t => t.est !== null), last = nw.slice().sort((a, b) => b.first - a.first)[0];
      return `${plural(T.length, 'organ type')} recorded, ${nw.length} of them new inventions${est.length ? `, ${est.length} established` : ''}.${last ? ` Most recent: "${esc(last.label)}", first seen on day ${fmt(last.first, 0)}.` : ''}`; } },
  'p-bal': { how: 'The white line is the effective number of species: how many equally common species would give the same diversity (the exponential of Shannon\'s index). With 17 species where one makes up most animals it can be as low as 3. The dashed line is the share of the single commonest species. Real reefs stay diverse because whatever becomes common attracts its own enemies, and nothing here is told whom to target. Pathogens are evolving lineages: each has a surface key that the host\'s immune (MHC) genes may or may not recognise, a virulence, and a host species. They spread by touch, so they take off only where hosts are crowded; they mutate, evolve away from the commonest immune genes, settle on an intermediate virulence and now and then jump to a related species. Plants suffer the same way from soil pathogens that build up under their own kind. Predators carry a heritable gene for how strongly they fix on prey they know. The left list shows the pathogens now circulating by host, the right one the plant forms on the sand.',
    now: () => NOW.bal || '' },
  'p-field': { how: 'A vertical slice through the tank: left to right is the tank\'s length, bottom to top is sand to surface. Rock is the checkered grey. Choose a quantity with the chips; pale colours are high values, dark ones low. Every dot is an animal in its species colour (squares are fixed to the reef). Point anywhere for the exact value.',
    now: () => NOW.field || '' },
  'p-web': { how: 'Squares along the bottom are food sources: algae, turf, detritus, plankton, carcasses. Circles are species, raised by trophic level (1 eats plants, 2 eats plant eaters, and so on). Each line is energy flowing from food to eater; wider lines carry more energy per day. Circle size is the species\' total biomass.',
    now: () => { const fl = D.flows.filter(f => SP.has(f[1])).sort((a, b) => b[2] - a[2]); if (!fl.length) return ''; const [src, sp, J] = fl[0], from = /^(fish|egg):/.test(src) ? sp$(+src.split(':')[1]) + (src.startsWith('egg') ? ' eggs' : '') : (FOOD[src] || src);
      const top = D.species.slice().sort((a, b) => (b.tl ?? 0) - (a.tl ?? 0))[0]; return `The largest single flow is ${from} into ${sp$(sp)}, ${fmt(J, 0)} J per day. The top of the food chain is ${sp$(top.id)} at trophic level ${fmt(top.tl, 1)}.`; } },
  'p-chem': { how: 'The water chemistry across the whole run. Each line has its own vertical scale, so read the shape (rising, falling, cycling with day and night), not the height. The number is the value now; point at a chart for its range.',
    now: () => NOW.chem || '' },
  'p-death': { how: 'The inner ring is why animals died over the last three days, the outer ring splits each cause by species. In a healthy reef most animals are eaten; starvation or suffocation dominating means the ecosystem is under stress.',
    now: () => { const C = Object.entries(D.deaths.causes).map(([c, o]) => [c, sum(Object.values(o)), o]).sort((a, b) => b[1] - a[1]); if (!C.length) return 'No deaths in the last three days.'; const tot = sum(C.map(c => c[1])), [c, n, o] = C[0], w = Object.entries(o).sort((a, b) => b[1] - a[1])[0];
      return `${tot} deaths in three days. The leading cause is ${CAUSE_NAME[c] || c} (${fmt(n / tot * 100, 0)} %), mostly ${sp$(+w[0])}.${c === 'predation' ? ' Predation leading is the normal state of a reef.' : c === 'starvation' ? ' Starvation leading means there is not enough food for everyone.' : ''}`; } },
  'p-life': { how: 'Each shape is the spread of ages at death for one species, wide where many died at that age. The white bar is the median. A bulge near zero means most die young (eggs and larvae are cheap), a bulge high up means most reach old age.',
    now: () => NOW.life || '' },
  'p-par': { how: 'Each dot is a host: its length across, the number of parasites it carries up. Bigger hosts offer more surface and usually carry more. Above the plot: animals stung by an anemone-like host in the last six hours, and the guests that tolerate a host\'s sting and shelter beside it, as clownfish do.',
    now: () => { const L = D.parasites.loads, by = {}; for (const [sp, n] of L) by[sp] = (by[sp] || 0) + n; const top = Object.entries(by).sort((a, b) => b[1] - a[1])[0], sh = sum(Object.values(D.sting?.shelter || {}));
      return `${fmt(D.parasites.pool, 0)} free parasite larvae drift in the water. ${top ? `${sp$(+top[0])} carries the most, ${fmt(top[1], 0)} in total.` : 'No animal carries parasites now.'} ${sh ? `${sh} animals are sheltering beside a stinging host.` : 'No sheltering partnership is active yet.'}`; } },
  'p-brain': { how: 'One real brain. Inputs on the left are senses and internal states, hidden neurons sit in the ring, outputs on the right are drives and muscles. Warm lines excite, cool lines inhibit, thicker is stronger. A neuron\'s colour is its activity at the last save. Dashed neurons are silent: the animal lacks the nerve tissue to run them.',
    now: () => D.brain ? `This is ${sp$(D.brain.sp)} #${D.brain.id}: ${D.brain.nIn} inputs, ${D.brain.N - D.brain.nIn - D.brain.nOut} hidden neurons, ${D.brain.nOut} outputs and ${D.brain.src.length} synapses. Open the Specimens view to see the brain of any species.` : '' },
  'p-brains': { how: 'Each dot is a species. Across: how much of its body is nervous tissue (log scale). Up: how many hidden neurons its brains use; the line spans the middle 80 % of individuals. The dash is the most its nerve tissue can run. Nerve tissue is the most expensive tissue there is, so brains only grow when they pay for themselves.',
    now: () => { const S = D.species.filter(s => s.hid[1] != null).sort((a, b) => b.hid[1] - a.hid[1]); return S.length ? `Biggest brains: ${sp$(S[0].id)}, a median of ${S[0].hid[1]} hidden neurons. Smallest: ${sp$(S[S.length - 1].id)} with ${S[S.length - 1].hid[1]}.` : ''; } },
  'p-behav': { how: 'The observer watches what animals do (speed, turning, height, neighbours, feeding, light, touch) and groups similar moments into kinds of behaviour, without being told what they are. Each glyph shows how one kind differs from the average moment: points outside the middle ring are above average.',
    now: () => { const B = D.behav; if (!B) return ''; const tot = sum(B.n), k = B.n.indexOf(Math.max(...B.n)); return `${B.N.toLocaleString()} moments observed. The most common kind is "${esc(B.names[k] || 'typical')}", ${fmt(B.n[k] / tot * 100, 0)} % of the time.`; } },
  'p-info': { how: 'Some animals can change colour. If a display carries a message, knowing it should tell you something about the sender\'s situation (threatened, courting, just fed, among kin), and receivers should react to it. Mutual information measures that, in bits. The dashed line is what chance produces when the data are shuffled; only a bar beyond it is a real signal.',
    now: () => { const I = D.info; if (!I) return ''; const up = I.snd.filter(o => o.I > o.I0); return I.established ? 'Communication is established: displays carry information and receivers respond.' : up.length ? `Displays carry a little information about ${up.map(o => o.k).join(' and ')}, but receivers do not yet respond. Communication is not established.` : `${D.displaying ?? 0} animals are displaying, but the displays carry no more information than chance. No language yet.`; } },
  'p-gen': { how: 'For each species the white dot is observed heterozygosity (how often an animal carries two different versions of a gene), the coloured dot what random mating would give. White well left of colour means inbreeding; F sums it up (0 none, 1 complete). Low values overall mean a population that went through a bottleneck.',
    now: () => { const G = D.genetics.filter(x => x.g); if (!G.length) return ''; const hi = G.slice().sort((a, b) => b.g.He - a.g.He)[0], inb = G.slice().sort((a, b) => b.g.Fis - a.g.Fis)[0];
      return `Most diverse: ${sp$(hi.id)} (He ${fmt(hi.g.He)}). ${inb.g.Fis > 0.05 ? `Most inbred: ${sp$(inb.id)} (F ${fmt(inb.g.Fis)}).` : 'No species shows notable inbreeding.'}`; } },
  'p-sel': { how: 'For each trait, β says how strongly lifetime reproductive success rises (right) or falls (left) as the trait increases, in standard deviations. The bar is ± one standard error. Filled dots clear two standard errors: selection is measurably acting on that trait right now.',
    now: () => { const rows = D.genetics.flatMap(x => x.sel.map(r => ({ ...r, id: x.id }))).filter(r => Math.abs(r.b) > 2 * r.se).sort((a, b) => Math.abs(b.b) / b.se - Math.abs(a.b) / a.se);
      return rows.length ? `Clearest selection: in ${sp$(rows[0].id)}, animals with ${rows[0].b > 0 ? 'higher' : 'lower'} ${rows[0].k} leave more offspring (β ${fmt(rows[0].b, 3)} ± ${fmt(rows[0].se, 3)}).` : 'No gradient clears two standard errors yet: selection is either weak or the samples are still small.'; } },
  'p-sec': { how: 'The model water is not one slice but three, front to back: an open-sand lagoon, the rock crest and the back reef behind it, where the pumps sit. Each has its own flow, light, chemistry, sediment and surfaces; they exchange water by mixing. Animals, larvae and plants live in the section at their depth and move between them through open water.',
    now: () => D.sections ? D.sections.map(q => `${q.name}: ${q.n} animals, ${q.nsp} species`).join(' · ') : '' },
  'p-lh': { how: 'Each row is one heritable life-history gene; each dot is a species\' average, sized by how many animals it has. Spawning interval trades many small clutches against fewer big ones. Larval drift sets how far offspring travel before they can settle, and choosiness how hard they search for a good spot. Aggression pays only for animals that hold a nest or grazing patch; egg guarding pays where eggs are eaten. Colonies can bud off clones. None of these values is set by hand after the founders: they evolve. When the tank nears its agent ceiling, siblings born together share one agent (a super-individual) so no one is silently lost.',
    now: () => NOW.lh || '' },
  'p-emerge': { how: 'Each card is a pre-registered experiment: does a behaviour or adaptation evolve on its own when the conditions for it exist? Every test runs 150 simulated days from the same starting tank twice, once as the test and once as a control with one ingredient removed, on 5 random seeds. Coloured line: the test run (green if that seed passed, red if it failed, yellow while running). Dashed line: its control. A test is accepted only if at least 3 of 5 seeds pass. The rules were fixed before the runs.',
    now: () => NOW.emerge || '' },
  'p-nb': { how: 'Every experiment, trial and fix attempt in order, including the ones that failed. Nothing is deleted or rewritten: when an entry turns out wrong, a later entry says so. Open an entry for its question, method, numbers and verdict. Updates to an earlier entry are marked with a prime (47′).',
    now: () => NOW.nb || '' },
  'p-table': { how: 'Every living species with its averages. Diet runs from 0 (plants) to 1 (meat). Swim speed is in body lengths per second. CNS % is the share of body mass that is nerve tissue. Click a column to sort, a row to inspect a real individual.' },
};
function readings() {
  for (const [id, r] of Object.entries(READ)) {
    const el = document.getElementById(id); if (!el || !el.closest('.view.on')) continue;
    const box = el.querySelector('.read'); if (!box) continue;
    let now = ''; try { now = r.now ? r.now() : ''; } catch (e) { console.error(id, e); }
    box.innerHTML = `${r.how ? `<p class="how">${r.how}</p>` : ''}${now ? `<p class="now">${now}</p>` : ''}`;
  }
}

// ================================================================ overview: story, vital signs, cast
function story() {
  const S = D.species, tot = D.animals.length, alive = D.phylo.filter(s => s.n > 0).length, P = D.pop;
  const at = t => { let best = P[0]; for (const p of P) if (p.t <= t) best = p; return best; }, then = at(D.day - 30), nThen = then ? sum(Object.values(then.c)) : tot;
  const ch = nThen ? (tot - nThen) / nThen : 0, a = S[0], young = D.phylo.filter(s => s.n > 0 && !s.f).sort((x, y) => y.b - x.b)[0];
  const C = Object.entries(D.deaths.causes).map(([c, o]) => [c, sum(Object.values(o))]).sort((x, y) => y[1] - x[1]);
  const d = D.diag, ext = D.phylo.filter(s => s.x !== null).length;
  const water = [d.T != null && `${fmt(d.T, 1)} °C`, d.O2sat != null && `oxygen at ${fmt(d.O2sat, 0)} % of saturation`, d.pH != null && `pH ${fmt(d.pH, 2)}`].filter(Boolean).join(', ');
  const ps = [
    `<p class="lead">Day ${Math.floor(D.day)}. ${tot.toLocaleString()} animals of ${alive} species share the tank.</p>`,
    `<p>Over the last 30 days the population ${Math.abs(ch) < 0.03 ? 'held steady' : ch > 0 ? `<b>grew by ${fmt(ch * 100, 0)} %</b>` : `<b>fell by ${fmt(-ch * 100, 0)} %</b>`} (from ${nThen.toLocaleString()}). The most common animal is ${sp$(a.id)}, a ${{ colony: 'colonial', fixed: 'reef-bound', bottom: 'bottom-dwelling', swim: 'swimming' }[category(a)]} ${feeder(a)} about ${fmt(a.L, 0)} mm long.</p>`,
    young ? `<p>The youngest species, ${sp$(young.id)}, appeared on day ${fmt(young.b, 0)}${SP.get(young.p) ? ` as an offshoot of ${sp$(young.p)}` : ''}. In all, ${plural(D.phylo.length, 'lineage')} have existed and ${ext} are gone.</p>` : '',
    C.length ? `<p>In the last three days ${sum(C.map(c => c[1]))} animals died, most often <b>${CAUSE_NAME[C[0][0]] || C[0][0]}</b>. The water is at ${water}.</p>` : `<p>The water is at ${water}.</p>`,
    `<p>${D.info?.established ? 'Colour displays now carry real messages between animals.' : `${D.displaying ?? 0} animals flash colour displays, but no shared signal has evolved yet.`} The engine is running at ${fmt(D.daysPerHour, 1)} simulated days per hour.</p>`,
  ];
  $('#story').innerHTML = ps.join('');
}
const VITALS = [['T', 'Temperature', '°C', 1, v => v >= 24 && v <= 29.5 ? 'ok' : v >= 22 && v <= 31 ? 'warn' : 'bad'], ['O2sat', 'Oxygen', '%', 0, v => v >= 80 ? 'ok' : v >= 60 ? 'warn' : 'bad'],
  ['pH', 'pH', '', 2, v => v >= 7.9 && v <= 8.45 ? 'ok' : v >= 7.7 ? 'warn' : 'bad'], ['NH4', 'Ammonia', 'µM', 2, v => v < 2 ? 'ok' : v < 8 ? 'warn' : 'bad'],
  ['NO3', 'Nitrate', 'µM', 1, v => v < 15 ? 'ok' : v < 40 ? 'warn' : 'bad'], ['PO4', 'Phosphate', 'µM', 2, v => v < 0.5 ? 'ok' : v < 1.5 ? 'warn' : 'bad'],
  ['omega', 'Aragonite saturation', 'Ω', 2, v => v >= 3 ? 'ok' : v >= 2.2 ? 'warn' : 'bad'], ['bedPAR', 'Light at the bed', 'µmol/m²/s', 0, () => 'info'], ['ZOO', 'Zooplankton', 'µM C', 2, () => 'info']];
const VTIP = { T: 'Reef corals do best between about 24 and 29 °C; above 30 °C they bleach.', O2sat: 'Share of the oxygen the water could hold. Below about 60 % animals start to suffocate.', pH: 'Acidity. Seawater sits near 8.1; lower pH makes it harder to build shells and skeletons.',
  NH4: 'Ammonia is excreted by animals and is toxic in excess; bacteria turn it into nitrate.', NO3: 'The end product of nitrogen recycling. A fertiliser for algae.', PO4: 'Phosphate, the other algal fertiliser. High values feed algal blooms.',
  omega: 'How easy it is to precipitate aragonite, the mineral of coral skeletons. Above 3 building is easy.', bedPAR: 'Photosynthetically usable light reaching the sand, which fuels algae and symbiotic corals. Swings with day and night.', ZOO: 'Tiny drifting animals, food for filter feeders and small fish.' };
function vitals() {
  const S = D.series, el = $('#vitals'), out = [];
  if (el.children.length !== VITALS.length) el.innerHTML = VITALS.map(([k]) => `<div class="vital" data-k="${k}" data-tip="${esc(VTIP[k])}"><div class="h"><span></span><span class="tag"></span></div><b></b><canvas></canvas></div>`).join('');
  for (const [k, l, u, dp, st] of VITALS) {
    const box = el.querySelector(`[data-k="${k}"]`), v = (S.s[k] || []).slice(-160), cur = D.diag[k] ?? v[v.length - 1], s = Number.isFinite(cur) ? st(cur) : 'info';
    out.push({ k, l, s });
    box.querySelector('.h span').textContent = l;
    const tg = box.querySelector('.tag'); tg.className = 'tag ' + s; tg.textContent = s === 'ok' ? 'reef range' : s === 'warn' ? 'marginal' : s === 'bad' ? 'out of range' : 'varies';
    box.querySelector('b').innerHTML = `${fmt(cur, dp)}<small>${u}</small>`;
    const { g, w, h } = cvs(box.querySelector('canvas')), ok = v.filter(Number.isFinite); if (ok.length < 2) continue;
    const lo = Math.min(...ok), hi = Math.max(...ok), col = VAR[k] || '#a6b2b4', X = i => i / (v.length - 1) * w, Y = y => h - 2 - (y - lo) / Math.max(1e-12, hi - lo) * (h - 4);
    g.beginPath(); v.forEach((y, i) => Number.isFinite(y) && (i ? g.lineTo(X(i), Y(y)) : g.moveTo(X(i), Y(y)))); g.strokeStyle = col; g.lineWidth = 1.2; g.stroke();
    g.lineTo(w, h); g.lineTo(0, h); g.closePath(); g.fillStyle = rgba(col, 0.12); g.fill();
  }
  NOW.vitals = out;
}
function category(s) {
  const sp = SPEC?.species.find(x => x.id === s.id)?.specimens[0];
  if (sp?.colony) return 'colony';
  if (sp ? sp.sessile : s.sessile > s.n / 2) return 'fixed';
  if (sp) return sp.benthic ? 'bottom' : 'swim';
  return s.swim >= 1 ? 'swim' : 'bottom';
}
const CATS = [['swim', 'Swimmers', 'move through open water'], ['bottom', 'Bottom dwellers', 'walk, crawl or burrow'], ['fixed', 'Fixed to the reef', 'anchored filter and sting feeders'], ['colony', 'Reef builders', 'corals and other colonies']];
function feeder(s) { const x = SPEC?.species.find(q => q.id === s.id)?.specimens[0]; if (x && x.cap.filter > 0.5 && s.sessile) return 'filter feeder'; if (x && x.cap.symb > 0.4) return 'solar-powered'; return dietWord(s.diet); }
function cast() {
  const S = D.species, tot = sum(S.map(s => s.n));
  $('#cast').innerHTML = S.map(s => `<div class="sp-card" data-sp="${s.id}"><b><i style="background:${s.c}"></i>${esc(s.name)}</b><span>${CATS.find(c => c[0] === category(s))[1].replace(/s$/, '').toLowerCase().replace('reef builder', 'reef builder')} · ${feeder(s)}</span><small>${s.n} alive · ${fmt(s.L, 0)} mm · gen ${s.gen}</small><div class="bar"><i style="width:${Math.max(1, s.n / tot * 100)}%;background:${s.c}"></i></div></div>`).join('');
}

// ================================================================ specimens: picker, 3D stage, inspector
let VIEWER = null, SPID = null, ROLE = 'typical', TAB = 'profile', ORG = -1, CUR = null;
const ROLE_NAME = { typical: 'Typical adult', largest: 'Largest', youngest: 'Youngest' };
const ROLE_TIP = { typical: 'The adult closest to the species\' median size, condition and age: a fair sample of the species.', largest: 'The biggest living individual of the species.', youngest: 'The most recently born individual.' };
const ORG_ROLE = { blade: ['fin', 'A flat muscular blade that pushes against the water: a fin or paddle for swimming.'], mouth: ['jaws', 'A hard, mineral-tipped lever at the front driven by muscle: it bites and grips food.'],
  eye: ['eye', 'Light receptors at its tip: it senses light, and with a cup or pit around them, the direction it comes from.'], gill: ['gill', 'A thin lining where blood meets water and takes up oxygen.'],
  tentacle: ['stinging tentacle', 'A soft arm whose glands make toxin: it stings prey and attackers.'], filter: ['filter fan', 'A surface of beating cilia that drives water through and strains out food particles.'],
  plate: ['armour plate', 'A flat sheet of mineral lying on the body: protection against bites.'], spine: ['spine', 'A tapering mineral spike: a defence that makes the animal hard to swallow.'],
  anchor: ['holdfast', 'A glandular base that cements the animal to the reef.'], leg: ['walking leg', 'A jointed, stiffened limb for walking on the bottom.'],
  float: ['float bladder', 'A closed, gas-filled chamber that makes the body lighter in water.'], chamber: ['pumping chamber', 'An open cavity lined with cilia that pumps water through the body.'],
  feeler: ['feeler', 'A long, thin organ dense with smell and touch receptors that probes the surroundings.'] };
const TNAMES = () => SPEC?.tissues || D.tissues;
function organName(o) {
  if (!o || o.kind === 'module') return 'body part';
  const side = o.side === -1 ? 'left ' : o.side === 1 ? 'right ' : '';
  if (o.roles && o.roles.length) return side + o.roles.map(r => ORG_ROLE[r]?.[0] || r).join(' and ');
  const fm = o.fb.map((v, t) => (v + o.ft[t]) / 2), T = TNAMES(), k = fm.indexOf(Math.max(...fm));
  return side + ({ MUS: 'muscle lobe', MIN: 'mineral knob', EPI: 'skin flap', CHR: 'pigment patch', PHO: 'light-sensing patch', CHE: 'smell patch', MEC: 'touch-sensitive patch', CIL: 'ciliated lobe', GLA: 'gland', SYM: 'symbiont pad', LIN: 'gas-exchange flap', NRV: 'nerve cord' }[T[k]] || 'organ');
}
function tisBar(fr, h = 8) { const T = TNAMES(); return `<div class="tbar" style="height:${h}px">${fr.map((v, t) => v > 0.004 ? `<i style="width:${v * 100}%;background:${TIS[T[t]]}" data-tip="${T[t]}: ${TIS_NAME[T[t]]} ${fmt(v * 100, 1)} %"></i>` : '').join('')}</div>`; }
function specimensOf(id) { return SPEC?.species.find(s => s.id === id)?.specimens || []; }

function picker() {
  const S = D.species.filter(s => specimensOf(s.id).length);
  $('#picker').innerHTML = CATS.map(([k, t, sub]) => { const L = S.filter(s => category(s) === k); return L.length ? `<div><h3>${t}<small>${sub}</small></h3>${L.map(s => `<div class="pick ${s.id === SPID ? 'on' : ''}" data-pick="${s.id}"><i style="background:${s.c}"></i><b>${esc(s.name)}</b><small>${s.n}</small></div>`).join('')}</div>` : ''; }).join('')
    || '<p class="note">Specimens appear after the engine\'s next save (about a minute).</p>';
}
function specimens() {
  if (!SPEC) { picker(); return; }
  if (!VIEWER) {
    VIEWER = new SpecimenView($('#spc'), { onHover: stageHover, onPick: stagePick });
    if (VIEWER.failed) { $('#spFail').hidden = false; $('#spFail').textContent = `The 3D viewer could not start (${VIEWER.failed}). Everything else on this page still works.`; }
  }
  if (SPID == null || !specimensOf(SPID).length) SPID = (D.species.find(s => specimensOf(s.id).length) || {}).id;
  picker();
  if (SPID == null) return;
  const list = specimensOf(SPID); let s = list.find(x => x.role === ROLE) || list[0]; ROLE = s.role;
  const changed = !CUR || CUR.id !== s.id;
  CUR = s;
  if (changed) { ORG = -1; VIEWER.show(s); }
  const sp = SP.get(SPID);
  $('#spName').textContent = sp?.name || '–'; $('#spName').style.color = '';
  $('#spPlan').textContent = planText(s);
  $('#spWho').innerHTML = list.map(x => `<button class="${x.role === ROLE ? 'on' : ''}" data-role="${x.role}" data-tip="${esc(ROLE_TIP[x.role])}">${ROLE_NAME[x.role]} · ${x.male ? '♂' : '♀'} ${fmt(x.L, 0)} mm</button>`).join('');
  inspector();
}
function planText(s) {
  const p = s.plan || ''; const m = p.match(/(radial|bilateral) · (\d+) seg · (\d+) organ/);
  if (!m) return p;
  return `${m[1] === 'radial' ? 'Radially symmetric, like a flower or an anemone' : 'Bilaterally symmetric, with a left and a right side'} · ${plural(+m[2], 'body segment')} · ${plural(+m[3], 'organ')}${s.colony ? ' · grows as a colony' : ''}`;
}
function stageHover(id, mouse, same) {
  if (!same && ORG === -1 && VIEWER) VIEWER.highlight(id >= 0 ? id : -1);
  document.querySelectorAll('.org.hl').forEach(e => e.classList.remove('hl'));
  if (id === -1 || !mouse) { hideTip(); if (ORG === -1) VIEWER.highlight(-1); return; }
  if (id === -2) { showTip(`${em('trunk')}<span class="t">the main body: its depth and width along the length come from the segment genes</span>`, mouse[2], mouse[3]); return; }
  const o = CUR.organs[id]; if (!o) return;
  const row = document.querySelector(`.org[data-o="${id}"]`); if (row) row.classList.add('hl');
  showTip(`${em(organName(o))} · organ ${id + 1}<br>${fmt(o.len, 1)} mm long${o.roles?.length ? '' : ''}<span class="t">click to inspect</span>`, mouse[2], mouse[3]);
}
function stagePick(id) {
  if (id >= 0) { ORG = id; TAB = 'anatomy'; VIEWER.highlight(id); inspector(); const r = document.querySelector(`.org[data-o="${id}"]`); r && r.scrollIntoView({ block: 'nearest' }); }
  else if (id === -1 && ORG !== -1) { ORG = -1; VIEWER.highlight(-1); if (TAB === 'anatomy') inspector(); }
}
function inspector() {
  document.querySelectorAll('#itabs button').forEach(b => b.classList.toggle('on', b.dataset.t === TAB));
  const s = CUR, body = $('#ibody'); if (!s) { body.innerHTML = ''; return; }
  try { body.innerHTML = TABS[TAB](s); (POST[TAB] || (() => {}))(s); } catch (e) { console.error(e); body.innerHTML = `<p class="note">This view could not be drawn: ${esc(e.message)}</p>`; }
}
const stat = (l, v, u = '', t = '') => `<div class="stat"${t ? ` data-tip="${esc(t)}"` : ''}><small>${l}</small><b>${v}${u ? `<em>${u}</em>` : ''}</b></div>`;
const MODE = { foraging: 'looking for food', exploring: 'exploring', resting: 'resting', guarding: 'guarding its eggs or territory', courting: 'courting', fleeing: 'fleeing', schooling: 'schooling', explore: 'exploring' };
const TABS = {
  profile(s) {
    const sp = D.species.find(x => x.id === s.sp) || {}, he = s.male ? 'He' : 'She', cat = category(sp);
    const where = s.colony ? 'grows as part of a colony fixed to the reef' : s.sessile ? 'lives fixed to the reef' : s.benthic ? 'lives on the bottom' : 'swims in open water';
    const food = s.cap.filter > 0.5 && s.sessile ? 'strains food from the water' : s.cap.symb > 0.4 ? 'gets much of its energy from symbiotic algae in its tissues' : `is a ${dietWord(s.ph.diet ?? sp.diet ?? 0.5)}`;
    const cmp = sp.L ? (s.L / sp.L - 1) : 0;
    return `<p class="lede">A ${s.mature ? 'mature' : 'young'} ${s.male ? 'male' : 'female'} <i>${esc(spName(s.sp))}</i>, ${fmt(s.L, 1)} mm long and ${s.M < 1 ? fmt(s.M * 1000, 0) + ' mg' : fmt(s.M, 2) + ' g'}, ${fmt(s.age, 0)} days old. ${he} ${where} and ${food}. ${s.mode ? `Right now ${he.toLowerCase()} is <b>${MODE[s.mode] || s.mode}</b>.` : ''}</p>
    <div class="stats">${[stat('Sex', s.male ? 'male' : 'female'), stat('Age', fmt(s.age, 1), 'days'), stat('Generation', s.gen, '', 'How many generations separate this animal from the founders released on day 0.'),
      stat('Length', fmt(s.L, 1), 'mm'), stat('Mass', s.M < 1 ? fmt(s.M * 1000, 0) : fmt(s.M, 2), s.M < 1 ? 'mg' : 'g'), stat('Energy reserve', fmt(s.E, 0), 'J', 'Stored energy: what it can burn before it starts to starve.'),
      stat('Health', fmt(s.health * 100, 0), '%', 'Condition: falls with starvation, low oxygen, injury and disease.'), stat('Parasites', fmt(s.par, 1), '', 'Number of parasites attached to it.'),
      stat('Trophic level', fmt(sp.tl, 2), '', 'Its species\' place in the food chain: 1 is a plant eater, 2 eats plant eaters, and so on.')].join('')}</div>
    <h4>Compared with its species</h4><p class="note">${Math.abs(cmp) < 0.05 ? 'About average size for its species.' : `${fmt(Math.abs(cmp) * 100, 0)} % ${cmp > 0 ? 'larger' : 'smaller'} than the species average of ${fmt(sp.L, 1)} mm (an average that counts the young).`} The species has ${sp.n} living members; ${sp.mature} are mature.</p>
    <h4>Its kind of animal</h4><p class="note">${CATS.find(c => c[0] === cat)[1]}: ${CATS.find(c => c[0] === cat)[2]}. ${planText(s)}.</p>
    <p class="note">Use the tabs to look inside: its organs, what it can sense, its brain, its genome, what its body can do, and where its species came from.</p>`;
  },
  anatomy(s) {
    const T = TNAMES(), O = s.organs, drawn = new Set(s.partOf);
    let card = '';
    if (ORG >= 0 && O[ORG]) {
      const o = O[ORG], roles = (o.roles || []).map(r => ORG_ROLE[r]?.[1]).filter(Boolean);
      const where = o.az == null ? '' : `${o.az < 0.3 ? 'on the back' : o.az > 0.7 ? 'underneath' : 'on the side'}, pointing ${o.fwd > 0.65 ? 'forward' : o.fwd < 0.35 ? 'backward' : 'outward'}`;
      const gp = o.gp ? ['toxin', 'mucus or cement', 'odour', 'light (luciferin)', 'digestive enzyme'].map((n, i) => [n, o.gp[i]]).filter(([, v]) => v > 0.3).map(([n]) => n) : [];
      card = `<div class="ocard"><h3>${esc(organName(o))}</h3>
        <p>${roles.length ? roles.join(' ') : 'No specialised function: a general-purpose structure that adds mass and surface. Many new inventions start like this before selection finds a use for them.'}</p>
        <div class="grad"><span>base</span>${tisBar(o.fb, 10)}<span>tip</span>${tisBar(o.ft, 10)}</div>
        <div class="kv"><span>Length</span><b>${fmt(o.len, 2)} mm</b><span>Thickness at base / tip</span><b>${fmt(o.r0 * 2, 2)} / ${fmt(o.rT * 2, 2)} mm</b><span>Mass</span><b>${fmt(o.mass, 2)} mg</b>
        ${o.joints ? `<span>Joints</span><b>${o.joints}</b>` : ''}${o.branch ? `<span>Branches at tip</span><b>${o.branch}</b>` : ''}${o.hollow > 0.05 ? `<span>Cavity</span><b>${o.open ? 'open' : 'closed'}</b>` : ''}
        ${where ? `<span>Attached</span><b style="font-family:var(--sans);font-weight:400">${where}</b>` : ''}${gp.length ? `<span>Glands make</span><b style="font-family:var(--sans);font-weight:400">${gp.join(', ')}</b>` : ''}
        <span>Gene</span><b>#${o.gene ?? '–'}</b><span>Shape class</span><b style="font-family:var(--sans);font-weight:400">${esc(o.label || '')}</b></div>
        ${!drawn.has(ORG) && !s.colony ? '<p>The monitor paints this organ onto the trunk surface (head eyes, mouths and covered gills are part of the body outline), so it has no separate 3D shape.</p>' : ''}</div>`;
    }
    const used = new Array(T.length).fill(0); for (const o of O) if (o.fb) o.fb.forEach((v, t) => used[t] += v + o.ft[t]);
    return `${card || `<p class="lede">${plural(O.length, 'organ')}, each grown from its own gene and built from a mix of twelve tissues. <b>Point at an organ on the model or in the list</b> to light it up; click to read what it is and does.</p>`}
      <div class="orgs">${O.map((o, i) => `<div class="org ${i === ORG ? 'on' : ''}" data-o="${i}"><span class="k">${String(i + 1).padStart(2, '0')}</span><span class="nm">${esc(organName(o))}${o.depth > 1 ? '<small>on organ ' + (o.parent + 1) + '</small>' : ''}</span>${o.fb ? tisBar(o.fb.map((v, t) => (v + o.ft[t]) / 2)) : '<span></span>'}<span class="l">${fmt(o.len, 1)} mm</span></div>`).join('')}</div>
      <h4>Tissues</h4><div class="tleg">${T.map((t, i) => used[i] > 0.01 ? `<span><i style="background:${TIS[t]}"></i><b>${t}</b>${TIS_NAME[t]}</span>` : '').join('')}</div>
      <p class="note">Bars run from the most common tissue to the least. Organ functions are not labels: they are read from geometry and tissue by the same physics the simulation uses. A flat muscular blade swims, mineral at a forward tip bites, light receptors in a cup see.</p>`;
  },
  senses(s) {
    const se = s.senses || { eyes: [], noses: [], lines: [] }, visR = se.visR, L = s.L / 1000;
    const eyeKind = e => e.blur >= 170 ? ['light-sensing patch', 'tells light from dark, but not where light comes from'] : e.blur > 25 ? ['cup eye', 'senses the direction of light and movement, a blurred picture'] : ['pinhole eye', 'forms a coarse image of its surroundings'];
    return `<p class="lede">${visR && se.eyes.length ? `It can spot an object of its own size about <b>${fmt(visR * 100, 0)} cm</b> away, ${fmt(visR / L, 0)} body lengths, in today's light and water.` : `It has no eyes. It notices neighbours within about <b>${fmt((visR || 0) * 100, 0)} cm</b> through touch, smell and the movement of water.`}</p>
      <canvas id="senseMap" style="height:190px"></canvas>
      <p class="note">Top view of the tank. The dot is this animal, the ring how far it notices others. Range depends on eye size, the light at that depth and how murky the water is, computed with the Aksnes and Giske visual-range model used in fisheries science.</p>
      <h4>Eyes · ${se.eyes.length}</h4>
      ${se.eyes.length ? `<div class="kv">${se.eyes.map((e, i) => { const [k, d] = eyeKind(e); return `<span>${e.side === -1 ? 'Left' : e.side === 1 ? 'Right' : 'Central'} ${k}</span><b>${fmt(e.D, 2)} mm aperture</b><span style="grid-column:1/-1;font-size:11.5px;color:var(--faint)">${d}; image blur ${fmt(e.blur, 0)}°</span>`; }).join('')}</div>` : '<p class="note">No organ carries enough light-receptor tissue at its tip to count as an eye.</p>'}
      <h4>Smell · ${se.noses.length} ${se.noses.length === 1 ? 'organ' : 'organs'}</h4>
      ${se.noses.length ? `<div class="kv">${se.noses.map(n => `<span>${n.side === -1 ? 'Left' : n.side === 1 ? 'Right' : 'Central'} receptor field</span><b>${fmt(n.S, 3)} mm²</b>`).join('')}</div><p class="note">Chemical receptors catch odour molecules. More receptor area means fainter smells are detected (the Berg and Purcell limit); a left and a right field let it tell which way a smell comes from.</p>` : '<p class="note">No chemical receptors.</p>'}
      <h4>Flow and touch · ${se.lines.length}</h4>
      ${se.lines.length ? `<div class="kv">${se.lines.map(n => `<span>${n.canal ? 'Canal' : 'Surface'} flow sensors</span><b>${fmt(n.uth, 3)} mm/s</b>`).join('')}</div><p class="note">Like a fish's lateral line: hair cells that feel water movement. The number is the weakest current it can feel; sensors inside a canal are shielded from noise and feel ten times weaker flows.</p>` : '<p class="note">No flow sensors.</p>'}`;
  },
  brain(s) {
    const b = s.brain; if (!b) return '<p class="note">No nervous system.</p>';
    const hid = b.N - b.nIn - b.nOut;
    return `<p class="lede">${b.nIn} inputs, <b>${hid} hidden neurons</b>${b.hCap != null ? ` (its nerve tissue can run ${b.hCap})` : ''}, ${b.nOut} outputs and ${b.src.length} synapses, all written in its genes and tuned by experience during its life.</p>
      <canvas id="ibrain" style="height:${Math.max(420, Math.max(b.nIn, b.nOut) * 13 + 40)}px"></canvas>
      <p class="note">Left: what it senses and feels. Right: what it decides (drives such as forage or flee, and motor commands to muscles, glands and colour cells). Warm lines excite, cool lines inhibit. Point at an input to see which organ feeds it. Neuron colour is activity at the last save.</p>`;
  },
  dna(s) {
    const g = s.genome, dev = g.dev || [], cnt = {}; for (const x of dev) cnt[x[1]] = (cnt[x[1]] || 0) + 1;
    return `<p class="lede">Two kinds of genes. <b>Quantitative genes</b> sit at fixed places on seven chromosomes and set things like colour, size and temperature tolerance. <b>Developmental genes</b> build the body and brain; they can be duplicated, changed and lost, which is how new organs and new behaviours appear.</p>
      <h4>Chromosomes · mother's copy above, father's below</h4><canvas id="chrom" style="height:${(SPEC.chroms.filter(c => c.len > 0 && SPEC.loci.some(l => l.c === c.id)).length) * 34 + 10}px"></canvas>
      <p class="note">Each band is one gene; its brightness is the value of that version (dark low, bright high). Where the two copies differ the animal is heterozygous. Point at a band to read it.</p>
      <h4>Developmental genome · ${dev.length} genes</h4><canvas id="genemap" style="height:${Math.ceil(dev.length / 48) * 16 + 4}px"></canvas>
      <div class="legend">${GTYPES.map(([n, c], i) => cnt[i] ? `<span><i style="background:${c}"></i>${n} ${cnt[i]}</span>` : '').join('')}</div>
      <p class="note">Genes in the order they were invented: every new gene gets the next number, so the left end holds the founders' genes and the right end the newest inventions of this lineage. Upper half: on the mother's copy; lower half: on the father's. Faded genes are switched off.</p>`;
  },
  abilities(s) {
    const all = SPEC.species.flatMap(x => x.specimens), mx = k => Math.max(1e-9, ...all.map(x => Math.abs(x.cap[k] || 0)));
    const rows = CAPS.filter(([k]) => s.cap[k] != null).map(([k, l, d, u]) => { const v = s.cap[k], f = Math.min(1, Math.abs(v) / mx(k)); return `<span>${l}</span><div class="tr"><i style="width:${f * 100}%;background:${f > 0.66 ? 'var(--warm)' : f > 0.33 ? 'var(--gold)' : 'var(--cool)'}"></i></div><b>${fmt(v, Math.abs(v) < 10 ? 2 : 0)}${u ? ' ' + u : ''}</b><div class="d">${d}</div>`; }).join('');
    const phys = SPEC.loci.filter(l => (l.c === 'physio' || l.c === 'life') && s.ph[l.n] != null);
    return `<p class="lede">What its body can do, computed from its organs by physics: muscle area and fin shape give thrust, mineral gives armour, gland tissue gives venom. Bars compare it with the strongest specimen in the tank.</p>
      <div class="abil">${rows}</div>
      <h4>Physiology genes</h4><div class="kv">${phys.map(l => `<span data-tip="${esc(l.n)}">${esc(l.l)}</span><b>${fmt(s.ph[l.n], 2)}${l.u ? ' ' + esc(l.u) : ''}</b>`).join('')}</div>`;
  },
  lineage(s) {
    const chain = []; let x = SP.get(s.sp); const guard = new Set();
    while (x && !guard.has(x.id)) { guard.add(x.id); chain.push(x); x = SP.get(x.p) || D.phylo.find(q => q.id === x.p); }
    const kids = D.phylo.filter(q => q.p === s.sp), sibs = SP.get(s.sp)?.p != null && SP.has(SP.get(s.sp).p) ? D.phylo.filter(q => q.p === SP.get(s.sp).p && q.id !== s.sp && q.x === null) : [];
    return `<p class="lede">${chain.length > 1 ? `<i>${esc(spName(s.sp))}</i> descends through ${chain.length - 1} ancestral ${chain.length - 1 === 1 ? 'species' : 'species'} from the founder <i>${esc(chain[chain.length - 1].name)}</i>.` : `<i>${esc(spName(s.sp))}</i> is one of the founder species released on day 0.`} This individual is generation ${s.gen}.</p>
      <h4>Ancestry, newest first</h4><div class="chain">${chain.map(q => `<div class="${q.x !== null ? 'x' : ''}" style="--c:${q.c}"><b>${esc(q.name)}</b><small>${q.f ? 'founder · ' : ''}appeared day ${fmt(q.b, 0)}${q.x !== null ? ` · extinct day ${fmt(q.x, 0)}` : ` · ${q.n} alive`}</small></div>`).join('')}</div>
      ${kids.length ? `<h4>Daughter species · ${kids.length}</h4><div class="chain">${kids.map(q => `<div class="${q.x !== null ? 'x' : ''}" style="--c:${q.c}"><b>${esc(q.name)}</b><small>day ${fmt(q.b, 0)}${q.x !== null ? ` · extinct day ${fmt(q.x, 0)}` : ` · ${q.n} alive`}</small></div>`).join('')}</div>` : ''}
      ${sibs.length ? `<h4>Living sister species</h4><p class="note">${sibs.map(q => sp$(q.id)).join(', ')}</p>` : ''}
      <p class="note">A new species is declared when a population's genomes drift far enough from its parent's that they would no longer interbreed well. Extinct ancestors live on only through their descendants.</p>`;
  },
};
const GTYPES = [['body axis', '#dfe8e6'], ['body module', '#c9b08a'], ['organ', '#e8ab84'], ['Hox regulator', '#e7d48c'], ['neuron', '#c8a2e0'], ['synapse', '#8fc1d8']];
const CAPS = [['swimBL', 'Swimming', 'cruising speed in body lengths per second', 'BL/s'], ['walkBL', 'Walking', 'speed on the bottom, body lengths per second', 'BL/s'], ['burrow', 'Burrowing', 'how well it digs into sand'],
  ['hold', 'Grip', 'how firmly it holds on to the reef'], ['bite', 'Bite', 'force of its jaws'], ['graze', 'Grazing', 'scraping algae off surfaces'], ['filter', 'Filter feeding', 'water it can strain for food'],
  ['sting', 'Sting', 'strength of stinging tentacles'], ['venom', 'Venom', 'toxin delivered by bites or spines'], ['toxic', 'Toxicity', 'how poisonous it is to eat'], ['armour', 'Armour', 'protection from mineral plates and shell'],
  ['vision', 'Vision', 'sharpness and sensitivity of its eyes'], ['chemo', 'Smell', 'sensitivity of its chemical receptors'], ['mechano', 'Flow sense', 'sensitivity to water movement and touch'],
  ['symb', 'Symbiosis', 'energy share from algae living in its tissues'], ['o2cap', 'Oxygen uptake', 'capacity of its gills and skin to take up oxygen'], ['pcrit', 'Critical oxygen', 'below this level (µM) it suffocates; lower is tougher', 'µM'],
  ['metab', 'Metabolic rate', 'energy burned at rest, relative to a typical fish'], ['gonad', 'Reproductive tissue', 'share of the body invested in eggs or sperm']];

const POST = {
  senses(s) {
    const cv = $('#senseMap'); if (!cv) return; const { g, w, h } = cvs(cv), { LX, LZ } = D.geo, sc = Math.min((w - 20) / LX, (h - 20) / (LZ || 0.5)), ox = (w - LX * sc) / 2, oy = (h - (LZ || 0.5) * sc) / 2;
    g.strokeStyle = 'rgba(223,232,230,.3)'; g.strokeRect(ox, oy, LX * sc, (LZ || 0.5) * sc);
    for (const a of D.animals) { g.fillStyle = rgba(spCol(a[3]), 0.35); g.fillRect(ox + a[0] * sc - 1, oy + a[2] * sc - 1, 2, 2); }
    const x = ox + s.pos[0] * sc, y = oy + s.pos[2] * sc, r = (s.senses?.visR || 0) * sc;
    if (r > 0) { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(231,212,140,.22)'); gr.addColorStop(1, 'rgba(231,212,140,.03)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.strokeStyle = 'rgba(231,212,140,.7)'; g.stroke(); }
    g.fillStyle = spCol(s.sp); g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); g.strokeStyle = BG; g.stroke();
    g.font = MONO; g.fillStyle = FAINT; g.fillText(`tank ${fmt(LX * 100, 0)} cm`, ox + 4, oy + LZ * sc - 6);
  },
  brain(s) {
    const cv = $('#ibrain'), b = s.brain; if (!cv || !b) return;
    const { g, w, h } = cvs(cv), nIn = b.nIn, nOut = b.nOut, nHid = b.N - nIn - nOut, pos = new Array(b.N), lw = 118;
    const colm = (n, i0, x, top, bot) => { for (let i = 0; i < n; i++) pos[i0 + i] = [x, top + (n === 1 ? 0.5 : i / (n - 1)) * (bot - top)]; };
    colm(nIn, 0, lw, 14, h - 14); colm(nOut, b.N - nOut, w - lw, 14, h - 14);
    const hc = [w / 2, h / 2], hr = Math.min(w * 0.17, h * 0.36);
    for (let i = 0; i < nHid; i++) { const a = i / Math.max(1, nHid) * Math.PI * 2 - Math.PI / 2; pos[nIn + i] = nHid === 1 ? hc : [hc[0] + Math.cos(a) * hr, hc[1] + Math.sin(a) * hr]; }
    const wmax = Math.max(...b.w.map(Math.abs), 1e-6);
    b.src.forEach((sx, k) => { const [x0, y0] = pos[sx], [x1, y1] = pos[b.dst[k]], v = b.w[k], a = Math.min(1, Math.abs(v) / wmax);
      g.strokeStyle = v >= 0 ? rgba('#e8ab84', 0.05 + 0.5 * a) : rgba('#8fc1d8', 0.05 + 0.5 * a); g.lineWidth = 0.4 + 2 * a; g.beginPath(); g.moveTo(x0, y0); g.bezierCurveTo((x0 + x1) / 2, y0, (x0 + x1) / 2, y1, x1, y1); g.stroke(); });
    const act = v => v >= 0 ? mix('#16252b', '#e8ab84', Math.min(1, v)) : mix('#16252b', '#8fc1d8', Math.min(1, -v));
    for (let j = 0; j < b.N; j++) {
      const [x, y] = pos[j], isIn = j < nIn, isOut = j >= b.N - nOut, silent = !isIn && !isOut && b.hCap != null && j - nIn >= b.hCap, r = isIn || isOut ? 4 : 6;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = silent ? BG : act(b.a[j]); g.fill(); g.strokeStyle = silent ? FAINT : 'rgba(223,232,230,.45)'; g.lineWidth = 1; if (silent) g.setLineDash([2, 2]); g.stroke(); g.setLineDash([]);
      const nm = isIn ? portName(b.inNames?.[j]) : isOut ? portName(b.outNames?.[j - (b.N - nOut)]) : null;
      if (nm) { g.font = SANS; g.fillStyle = MUTE; g.textAlign = isIn ? 'right' : 'left'; g.fillText(nm, isIn ? x - 8 : x + 8, y + 3.5); }
      const owner = isIn && b.inOwner ? b.inOwner[j] : 0, organs = owner ? s.organs.map((o, i) => o.gene === owner ? i : -1).filter(i => i >= 0) : [];
      cv._hits.push({ x, y, r: r + 3, html: `${isIn ? 'input' : isOut ? 'output' : 'hidden neuron'} ${nm ? '· ' + esc(nm) : '#' + j}<br>activity ${fmt(b.a[j], 3)}${b.tau && b.tau[j] > 0 ? `<br>memory time constant ${fmt(b.tau[j], 2)} s` : ''}${silent ? '<br>silent: not enough nerve tissue' : ''}${organs.length ? `<span class="t">fed by ${esc(organName(s.organs[organs[0]]))}${organs.length > 1 ? ` and ${organs.length - 1} more` : ''}, lit on the model</span>` : ''}`, organs });
    }
    g.textAlign = 'left';
    cv.onmousemove = e => { const hh = hitAt(e); const o = hh && hh.organs && hh.organs.length ? new Set(hh.organs) : -1; if (VIEWER && o !== cv._last) { VIEWER.highlight(o); cv._last = o; } };
    cv.onmouseleave = () => { if (VIEWER) VIEWER.highlight(ORG); cv._last = null; };
  },
  dna(s) {
    const q = s.genome.q, C = SPEC.chroms.filter(c => c.len > 0 && SPEC.loci.some(l => l.c === c.id)), cv = $('#chrom');
    if (cv) {
      const { g, w } = cvs(cv), x0 = 112, W = w - x0 - 6;
      C.forEach((c, ci) => {
        const y = 6 + ci * 34, len = W, col = CHROM_COL[ci % CHROM_COL.length], R = ramp(col);
        g.font = SANS; g.fillStyle = MUTE; g.textAlign = 'right'; g.fillText(c.name.replace(/^Chr \d+ · /, '').replace(' & mate choice', '').replace('neural network', 'nervous system'), x0 - 8, y + 17); g.textAlign = 'left';
        for (const [k, yy] of [['a', y + 2], ['b', y + 15]]) { g.fillStyle = 'rgba(223,232,230,.06)'; g.beginPath(); g.roundRect(x0, yy, len, 10, 5); g.fill(); }
        SPEC.loci.forEach((l, i) => {
          if (l.c !== c.id) return;
          const x = x0 + (l.p / c.len) * len, bw = Math.max(3, Math.min(9, len / 30)), nv = v => Math.max(0, Math.min(1, (v - l.lo) / ((l.hi - l.lo) || 1)));
          const va = q.a[i], vb = q.b[i];
          g.fillStyle = R(0.15 + 0.85 * nv(va)); g.fillRect(x - bw / 2, y + 2, bw, 10);
          g.fillStyle = R(0.15 + 0.85 * nv(vb)); g.fillRect(x - bw / 2, y + 15, bw, 10);
          cv._hits.push({ test: (mx, my) => Math.abs(mx - x) < bw / 2 + 1 && my > y && my < y + 27, html: `${esc(l.l)}${l.u ? ` (${esc(l.u)})` : ''}<br>mother ${fmt(va, 3)} · father ${fmt(vb, 3)}<br>${Math.abs(va - vb) > (l.hi - l.lo) * 0.02 ? 'heterozygous' : 'homozygous'} · range ${fmt(l.lo, 2)} – ${fmt(l.hi, 2)}${s.ph[l.n] != null ? `<br>expressed ${fmt(s.ph[l.n], 3)}` : ''}` });
        });
      });
    }
    const gm = $('#genemap'); if (!gm) return;
    const dev = s.genome.dev || [], { g, w } = cvs(gm), per = 48, bw = (w - 2) / per;
    dev.forEach((x, i) => {
      const [id, t, hp, on] = x, gx = 1 + (i % per) * bw, gy = 2 + Math.floor(i / per) * 16, col = GTYPES[t]?.[1] || '#a6b2b4';
      g.globalAlpha = on ? 1 : 0.25; g.fillStyle = col;
      if (hp & 1) g.fillRect(gx, gy, bw - 1, 6); if (hp & 2) g.fillRect(gx, gy + 7, bw - 1, 6); g.globalAlpha = 1;
      const extra = t === 3 ? `<br>activates module #${x[7]} around ${fmt(x[4] * 100, 0)} % along the body` : t === 5 ? `<br>synapse, weight ${fmt(x[6], 2)}` : t === 4 ? `<br>hidden neuron, bias ${fmt(x[5], 2)}` : '';
      gm._hits.push({ test: (mx, my) => mx >= gx && mx < gx + bw && my >= gy && my < gy + 14, html: `gene #${id} · ${GTYPES[t]?.[0] || 'gene'}${on ? '' : ' (off)'}<br>${hp === 3 ? 'on both copies' : hp === 1 ? "mother's copy only" : "father's copy only"}${extra}` });
    });
  },
};
const CHROM_COL = ['#c9b08a', '#e3b3c8', '#e8ab84', '#a9cc8d', '#7fcfc4', '#c8a2e0', '#a6b2b4'];
const PORT = { hunger: 'hunger', prey: 'prey nearby', threat: 'threat nearby', crowd: 'crowding', mate: 'mate nearby', hypoxia: 'low oxygen', thermal: 'temperature stress', light: 'light level', height: 'height above bed', size: 'own size',
  health: 'health', pain: 'pain', clock: 'time of day', bias: 'constant', forage: 'forage', flee: 'flee', school: 'school', explore: 'explore', rest: 'rest', vigour: 'vigour', thrust: 'swim thrust', yaw: 'turn', pitch: 'climb or dive',
  'PHO.lum': 'eye: brightness', 'PHO.loom': 'eye: looming object', 'PHO.near': 'eye: closeness', 'PHO.bear': 'eye: bearing', 'PHO.size': 'eye: object size', 'CHE.level': 'smell: odour', 'CHE.diff': 'smell: left vs right',
  'MEC.flow': 'flow sensor', 'MEC.touch': 'touch', 'LIN.o2': 'oxygen sensor', 'CIL.particles': 'food particles', 'MUS.act': 'muscle', 'GLA.secrete': 'gland: secrete', 'CHR.display': 'colour display' };
function portName(n) { if (!n) return ''; if (PORT[n]) return PORT[n]; const [a, b] = n.split('.'); return b ? `${a.toLowerCase()}: ${b}` : n; }

// ================================================================ field guide
const GUIDE = [['Species', 'A population whose members breed with each other. The simulation splits a species in two when the genomes of two groups have drifted far enough apart. Names are invented Latin-style labels.'],
  ['Super-individual', 'One simulated agent standing for several siblings born together. Used only when the tank nears its agent ceiling, so that offspring are not silently lost; every cost, gain and death is multiplied by the number of members.'],
  ['Larval drift (PLD)', 'Pelagic larval duration: how long a larva lives in the plankton before it can settle on the reef. Longer drift spreads offspring further but more of them die on the way.'],
  ['Emergence test', 'An experiment that asks whether a behaviour evolves on its own. The test tank has the ingredient (parasites, predators, stinging hosts...), the control does not; both start from the same tank and seed. Accepted only if at least 3 of 5 seeds pass.'],
  ['Lab notebook', 'The written record of every experiment and fix attempt, failures included, in docs/LAB-NOTEBOOK.md and in the Lab view.'],
  ['Founder', 'One of the species released into the tank on day 0. Everything else descends from them.'], ['Generation', 'Parent to offspring is one generation. The generation number counts them from the founders.'],
  ['Genome', 'The full set of an animal\'s genes. Here there are two parts: quantitative genes on fixed chromosomes, and developmental genes that can be duplicated, mutated or lost.'],
  ['Haplotype, maternal and paternal copy', 'Every animal carries two copies of each gene, one from each parent. When the two differ it is heterozygous at that gene.'],
  ['Hox gene', 'A regulator that switches on a particular segment type in a region of the body. Changing one changes a whole region at once, as in real animals.'],
  ['Tissue', 'One of twelve building materials organs are made of: muscle, mineral skeleton, skin, pigment cells, light receptors, smell receptors, touch and flow receptors, cilia, glands, symbiotic algae, gas-exchange lining and nerve.'],
  ['Organ', 'A body part grown from one gene: a shape (length, thickness, taper, joints, branches, cavity) and a tissue mix from base to tip. What it does follows from physics, not from a label.'],
  ['Trophic level', 'Position in the food chain. 1 eats plants or detritus, 2 eats level-1 animals, and so on. Fractional values mean a mixed diet.'],
  ['Diet', 'From 0, eats only plants and detritus, to 1, eats only other animals.'],
  ['Body length per second (BL/s)', 'Speed measured in the animal\'s own body lengths per second, the usual way to compare swimmers of different sizes.'],
  ['Heterozygosity (Ho, He)', 'How often an animal carries two different versions of a gene. Ho is observed, He what random mating would produce. High values mean a genetically diverse population.'],
  ['Inbreeding coefficient (F)', 'How much more alike an animal\'s two gene copies are than chance would make them. 0 is none; positive values mean relatives are mating.'],
  ['Selection gradient (β)', 'How strongly reproductive success changes with a trait. Positive: animals with more of the trait leave more offspring. Measured from every recorded life.'],
  ['Principal components (PC1, PC2)', 'The two directions in which the data vary most. Useful to draw ten traits on a flat page.'],
  ['Mutual information', 'How much knowing one thing (a colour display) tells you about another (the sender\'s situation). Measured in bits; zero means no information.'],
  ['Neural network', 'Each animal\'s brain: neurons connected by weighted synapses. Inputs come from senses, outputs drive behaviour and muscles. The wiring is inherited; synapse strengths also change with experience.'],
  ['Mass balance', 'Every gram of carbon, nitrogen and phosphorus is tracked: food eaten, waste excreted, bodies decaying, bacteria recycling. Nothing appears from nowhere.'],
  ['Aragonite saturation (Ω)', 'How easy it is for corals and shells to build their mineral skeletons. Above 1 the mineral can form; reefs grow best above 3.'],
  ['PAR', 'Photosynthetically active radiation: the light plants and symbiotic algae can use, in micromoles of photons per square metre per second.']];
$('#gbody').innerHTML = `<p class="note" style="font-size:13px">Terms used across the observatory, in plain words.</p><dl>${GUIDE.map(([t, d]) => `<dt>${t}</dt><dd>${d}</dd>`).join('')}</dl>`;
$('#guideBtn').onclick = () => { $('#guide').hidden = !$('#guide').hidden; };
$('#guideX').onclick = () => { $('#guide').hidden = true; };

// ---------------------------------------------------------------- life history (P8): heritable timing, larvae, territory, colonies
const LH = [['batch', 'Days between spawnings', 'heritable batch interval: short means many small clutches, long means rare big ones', 0, 15, 'd'],
  ['pld', 'Larval drift, days', 'how long larvae must drift in the plankton before they can settle', 0, 30, 'd'],
  ['settle', 'Settlement choosiness', 'how picky a larva is about where it settles: 0 lands anywhere, 1 searches hard for a good spot', 0, 1, ''],
  ['aggr', 'Aggression', 'how hard an animal defends a nest or grazing patch against rivals', 0, 1, ''],
  ['care', 'Egg guarding', 'how much a parent guards its eggs', 0, 1.5, ''],
  ['clonal', 'Clonal budding', 'for corals, anemones, sponges and other colonies: how readily they break off fragments that grow into clones', 0, 1, '']];
function sections() {
  const el = $('#secS'), P0 = $('#p-sec'), S = D.sections;
  if (!S) { P0.style.display = 'none'; return; }        // single-section tank: one water slice, nothing to compare
  P0.style.display = '';
  const row = (l, v) => `<div class="kv"><span>${l}</span><b>${v}</b></div>`;
  el.innerHTML = S.map(q => `<div class="etest"><div class="ehead"><b>${esc(q.name)}</b><small>z ${fmt(q.z0, 2)}-${fmt(q.z1, 2)} m · ${fmt(q.vol, 0)} L${q.equip ? ' · pumps, heater' : ''}</small></div>
    ${row('Flow', fmt(q.d.meanSpeed * 100, 2) + ' cm/s')}${row('Light at the bed', fmt(q.d.bedPAR, 0) + ' µmol m⁻² s⁻¹')}${row('Oxygen (bed)', fmt(q.d.O2, 0) + ' (' + fmt(q.d.bedO2, 0) + ') µM')}
    ${row('Nitrate · phosphate', fmt(q.d.NO3, 1) + ' · ' + fmt(q.d.PO4, 2) + ' µM')}${row('Animals (sessile)', q.n + ' (' + q.ses + ')')}${row('Species', q.nsp)}
    ${row('Plants', fmt(q.plants, 0) + ' mmol C')}${row('Turf · coralline', fmt(q.turf, 0) + ' mmol C m⁻² · ' + fmt(q.cca * 100, 0) + ' %')}
    <small>most common: ${q.top.map(t => esc(t.name) + ' ' + t.n).join(', ') || 'none'}</small></div>`).join('');
}
function lifehist() {
  const S = D.species.filter(s => s.lh), L = D.lh;
  if (!S.length) { $('#lhS').innerHTML = '<p class="note">Waiting for the engine to export life-history data (it starts with the next engine restart).</p>'; return; }
  const { g, w, h, cv } = cvs('#p-lh canvas'), pad = 168, rows = LH.length, rh = (h - 18) / rows, nm = Math.max(...S.map(s => s.n));
  g.font = SANS;
  LH.forEach(([k, l, t, lo, hi, u], i) => {
    const y = 10 + rh * i + rh / 2, X = v => pad + (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * (w - pad - 16);
    g.fillStyle = MUTE; g.font = SANS; g.fillText(l, 0, y + 4);
    g.strokeStyle = HAIR; g.beginPath(); g.moveTo(pad, y); g.lineTo(w - 16, y); g.stroke();
    g.font = MONO; g.fillStyle = FAINT; g.fillText(String(lo), pad - 4 - g.measureText(String(lo)).width, y + 14); g.fillText(hi + u, w - 16 - g.measureText(hi + u).width, y + 14);
    hit(cv, 60, y, 60, `<b>${l}</b><br>${t}`);
    for (const s of S) {
      const v = s.lh[k]; if (v == null || (k === 'clonal' && !s.sessile) || (k === 'aggr' && s.sessile)) continue;
      const x = X(v), r = 2.5 + 5 * Math.sqrt(s.n / nm);
      g.globalAlpha = spAlpha(s.id) * 0.85; g.fillStyle = spCol(s.id); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
      hit(cv, x, y, r + 2, `${em(spName(s.id))}<br>${l.toLowerCase()}: ${fmt(v, k === 'batch' || k === 'pld' ? 1 : 2)}${u ? ' ' + u : ''}<br>${s.n} agents`, s.id);
    }
  });
  if (!L) return;
  const pm = Math.max(1, ...L.pldHist);
  $('#lhS').innerHTML = `<h4>Crowds as super-individuals</h4>
    <div class="row"><span class="nm" data-tip="Living animals, counting every member of a super-individual">Animals</span><span class="num w">${L.members.toLocaleString()}</span></div>
    <div class="row"><span class="nm" data-tip="Simulated agents. Near the agent ceiling, siblings born together share one agent that stands for up to 8 of them, with all costs and gains multiplied">Agents</span><span class="num w">${L.agents.toLocaleString()}</span></div>
    <div class="row"><span class="nm" data-tip="Agents standing for more than one animal">Super-individuals</span><span class="num w">${L.si.toLocaleString()}</span></div>
    <div class="row"><span class="nm" data-tip="Hatchlings that joined a sibling's agent instead of being lost to the ceiling, since the engine started">Siblings merged</span><span class="num w">${L.siMerged.toLocaleString()}</span></div>
    <h4 style="margin-top:16px">Territory and colonies</h4>
    <div class="row"><span class="nm" data-tip="Animals with a home: a guarded nest or a grazed patch they return to">Animals with a home</span><span class="num w">${L.homes.toLocaleString()}</span></div>
    <div class="row"><span class="nm" data-tip="Chases that ended in contact, since the engine started. The larger animal usually wins; the resident has an edge">Territorial contests</span><span class="num w">${L.contests.toLocaleString()}</span></div>
    <div class="row"><span class="nm" data-tip="Colony fragments that broke off and settled as clones of their parent, since the engine started">Clonal fragments</span><span class="num w">${L.clones.toLocaleString()}</span></div>`;
  $('#lhP').innerHTML = `<h4>Larvae: realised drift time</h4><div class="hist">${L.pldHist.map((v, i) => `<i style="height:${v / pm * 100}%" data-tip="${i * 2}${i === 15 ? '+' : '–' + (i * 2 + 2)} days: ${v} larvae"></i>`).join('')}</div><div class="haxis"><span>0</span><span>10</span><span>20</span><span>30+ d</span></div>
    <p class="note">${L.pldN ? `Median ${fmt(L.pld[1], 1)} days in the plankton (10–90 %: ${fmt(L.pld[0], 1)}–${fmt(L.pld[2], 1)}), from the last ${L.pldN.toLocaleString()} larvae to settle. Real reef fish larvae drift about 9 to 100 days, invertebrate larvae from hours to weeks.` : 'No larva has settled since the engine started.'}</p>`;
  const k = (key) => S.filter(s => s.lh[key] != null && (key !== 'clonal' || s.sessile)).sort((a, b) => b.lh[key] - a.lh[key]);
  const pl = k('pld'), bt = k('batch'), ag = S.filter(s => !s.sessile).sort((a, b) => b.lh.aggr - a.lh.aggr);
  NOW.lh = `Longest-drifting larvae: ${sp$(pl[0].id)} (${fmt(pl[0].lh.pld, 1)} d); shortest: ${sp$(pl[pl.length - 1].id)} (${fmt(pl[pl.length - 1].lh.pld, 1)} d). ${sp$(bt[bt.length - 1].id)} spawns most often (every ${fmt(bt[bt.length - 1].lh.batch, 1)} d)${ag.length ? `; the most aggressive is ${sp$(ag[0].id)} (${fmt(ag[0].lh.aggr, 2)})` : ''}. ${L.si ? `${L.si.toLocaleString()} agents currently stand for more than one animal.` : 'No super-individuals: the tank is below the crowding threshold.'}`;
}

// ---------------------------------------------------------------- lab: emergence suite and lab notebook
let LAB = null, NBF = 'all', NBQ = '';
const VCOL = { ACCEPTED: '#a9cc8d', 'NOT SHOWN': '#e88a76', RUNNING: '#e7d48c', QUEUED: 'rgba(223,232,230,.46)', 'NOT RUN': 'rgba(223,232,230,.46)' };
const KCOL = { pass: '#a9cc8d', fail: '#e88a76', bug: '#e8ab84', partial: '#e7d48c', abandoned: '#a6b2b4', finding: '#8fc1d8', open: '#c8a2e0' };
const KNAME = { pass: 'pass', fail: 'fail', bug: 'bug found', partial: 'partial', abandoned: 'abandoned', finding: 'finding', open: 'open' };
async function loadLab() { try { const r = await fetch('data/lab.json', { cache: 'no-store' }); if (!r.ok) throw new Error(r.status); const l = await r.json(); if (!LAB || l.at !== LAB.at) { LAB = l; if (VIEW === 'lab') render(); } } catch (e) { console.warn('lab', e); } }
function emerge() {
  const el = $('#emerge'); if (!LAB) { el.innerHTML = '<p class="note">Loading the lab record…</p>'; return; }
  el.innerHTML = LAB.tests.map(t => `<div class="etest"><div class="ehead"><b>${t.T} · ${esc(t.name)}</b><span class="vb" style="color:${VCOL[t.verdict]};border-color:${VCOL[t.verdict]}">${t.verdict.toLowerCase()}</span></div>
    <p class="eq">${esc(t.q)}</p><canvas></canvas>
    <div class="seeds">${[1, 2, 3, 4, 5].map(sd => { const s = t.seeds.find(x => x.seed === sd); const c = !s ? 'sq' : !s.finished ? 'sr' : s.pass ? 'sp' : 'sf';
      return `<i class="${c}" data-tip="seed ${sd}: ${!s ? 'queued' : !s.finished ? 'running' : `${s.pass ? 'PASS' : 'fail'} · test ${fmt(s.a, 3)} vs control ${fmt(s.b, 3)}`}"></i>`; }).join('')}<span>${t.pass}/${t.done} pass · needs 3 of 5</span></div>
    <small>measures: ${esc(t.stat)}<br>control: ${esc(t.ctrl)}</small></div>`).join('');
  LAB.tests.forEach((t, i) => {
    const { g, w, h, cv } = cvs(el.children[i].querySelector('canvas')), all = t.seeds.flatMap(s => [...s.test, ...s.ctl]);
    if (!all.length) { g.font = MONO; g.fillStyle = FAINT; g.fillText('no runs yet', 6, h / 2); return; }
    const vs = all.map(p => p[1]).filter(Number.isFinite), lo = Math.min(0, ...vs), hi = Math.max(lo + 1e-6, ...vs);
    const d0 = Math.min(...all.map(p => p[0])), d1 = Math.max(d0 + 1e-6, ...all.map(p => p[0])), X = d => 4 + (d - d0) / (d1 - d0) * (w - 8), Y = v => h - 6 - (v - lo) / (hi - lo) * (h - 14);
    g.strokeStyle = HAIR; g.beginPath(); g.moveTo(4, Y(lo)); g.lineTo(w - 4, Y(lo)); g.stroke();
    for (const s of t.seeds) for (const [arr, col, dash] of [[s.ctl, 'rgba(223,232,230,.5)', [3, 3]], [s.test, s.finished ? (s.pass ? '#a9cc8d' : '#e88a76') : '#e7d48c', []]]) {
      if (arr.length < 2) continue; g.strokeStyle = col; g.setLineDash(dash); g.lineWidth = 1.4; g.beginPath(); arr.forEach(([d, v], j) => j ? g.lineTo(X(d), Y(v)) : g.moveTo(X(d), Y(v))); g.stroke(); g.setLineDash([]); g.lineWidth = 1;
      const [d, v] = arr[arr.length - 1]; hit(cv, X(d), Y(v), 6, `seed ${s.seed} ${dash.length ? 'control' : 'test'}<br>${esc(t.stat)}: ${fmt(v, 3)} at day ${fmt(d, 0)}`);
    }
    g.font = MONO; g.fillStyle = FAINT; g.fillText(fmt(hi, 2), 6, 10);
  });
  const acc = LAB.tests.filter(t => t.verdict === 'ACCEPTED'), run = LAB.tests.filter(t => t.verdict === 'RUNNING'), fin = sum(LAB.tests.map(t => t.done)), ps = sum(LAB.tests.map(t => t.pass));
  NOW.emerge = `${fin} of ${LAB.tests.length * 5} seed pairs finished, ${ps} passed. ${acc.length ? `Accepted: ${acc.map(t => t.name).join(', ')}.` : 'No test has reached its 5 seeds yet, so none is accepted or rejected.'} ${run.length ? `Under way: ${run.map(t => t.name).join(', ')}.` : ''}`;
}
function notebookView() {
  const el = $('#nb'); if (!LAB) { el.innerHTML = ''; return; }
  const N = LAB.notebook, cnt = {}; for (const e of N) cnt[e.kind] = (cnt[e.kind] || 0) + 1;
  $('#nbchips').innerHTML = [['all', `all ${N.length}`], ...Object.keys(KNAME).filter(k => cnt[k]).map(k => [k, `${KNAME[k]} ${cnt[k]}`])].map(([k, l]) => `<button class="${NBF === k ? 'on' : ''}" data-nb="${k}">${l}</button>`).join('') + `<input id="nbq" placeholder="search the notebook" value="${esc(NBQ)}">`;
  const q = NBQ.toLowerCase(), E = N.filter(e => (NBF === 'all' || e.kind === NBF) && (!q || (e.title + ' ' + e.text).toLowerCase().includes(q))).slice().reverse();
  let day = null;
  el.innerHTML = E.map(e => { const hd = e.date !== day ? `<h4>${e.date}</h4>` : ''; day = e.date;
    return `${hd}<details class="nbe"><summary><span class="nbn">${e.n}${e.upd ? '′' : ''}</span><span class="nbt">${esc(e.title)}</span><span class="vb" style="color:${KCOL[e.kind]};border-color:${KCOL[e.kind]}">${KNAME[e.kind]}</span></summary><p>${esc(e.text).replace(/\*\*/g, '')}</p></details>`; }).join('') || '<p class="note">No entry matches.</p>';
  const fails = (cnt.fail || 0) + (cnt.bug || 0) + (cnt.abandoned || 0) + (cnt.partial || 0);
  NOW.nb = `${N.length} entries. ${cnt.pass || 0} passed outright; ${fails} failed, were abandoned, partly worked or turned up a bug, and every one of those is kept here with its numbers.`;
}

// ================================================================ views, routing, events
const VIEWS = { overview: [story, vitals, cast, stream], specimens: [specimens], evolution: [tree, traits, lifehist, tissue, organs], ecosystem: [balance, sections, field, web, chem, deaths, lifespans, parasites],
  minds: [brain, brains, behav, info], genetics: [genetics, selection], ledger: [table], lab: [emerge, notebookView] };
let VIEW = 'overview';
function route() {
  const [v, a] = location.hash.replace(/^#\/?/, '').split('/');
  VIEW = VIEWS[v] ? v : 'overview';
  if (VIEW === 'specimens' && a !== undefined && a !== '' && +a !== SPID) { SPID = +a; CUR = null; }
  document.querySelectorAll('.view').forEach(e => e.classList.toggle('on', e.id === 'v-' + VIEW));
  document.querySelectorAll('#nav a').forEach(e => e.classList.toggle('on', e.dataset.v === VIEW));
  if (VIEW === 'overview') { if (!streamOn) connect(); } else disconnect();
  if (VIEW === 'specimens' && !SPEC) loadSpec();
  if (VIEW === 'lab' && !LAB) loadLab();
  render();
}
function openSpecies(id) { SPID = id; CUR = null; ROLE = 'typical'; ORG = -1; if (location.hash === `#/specimens/${id}`) route(); else location.hash = `#/specimens/${id}`; scrollTo({ top: 0 }); }
document.querySelectorAll('#nav a').forEach(a => a.onclick = () => { location.hash = '#/' + a.dataset.v + (a.dataset.v === 'specimens' && SPID != null ? '/' + SPID : ''); });
addEventListener('hashchange', route);
$('#mode').onclick = e => { const m = e.target.dataset.m; if (!m) return; document.body.className = m; document.querySelectorAll('#mode button').forEach(b => b.classList.toggle('on', b.dataset.m === m)); localStorage.setItem('obsMode', m); render(); };
{ const m = localStorage.getItem('obsMode'); if (m) { document.body.className = m; document.querySelectorAll('#mode button').forEach(b => b.classList.toggle('on', b.dataset.m === m)); } }
document.addEventListener('click', e => {
  const t = e.target.closest('[data-sp],[data-pick],[data-role],[data-t],[data-o],[data-c],[data-bw],[data-nb]'); if (!t) return;
  if (t.dataset.nb) { NBF = t.dataset.nb; notebookView(); readings(); return; }
  if (t.dataset.pick) { SPID = +t.dataset.pick; CUR = null; ROLE = 'typical'; history.replaceState(null, '', `#/specimens/${SPID}`); specimens(); return; }
  if (t.dataset.sp && !t.closest('#spc')) { openSpecies(+t.dataset.sp); return; }
  if (t.dataset.role) { ROLE = t.dataset.role; specimens(); return; }
  if (t.dataset.t) { TAB = t.dataset.t; inspector(); return; }
  if (t.dataset.bw) { BWIN = +t.dataset.bw; balance(); return; }
  if (t.dataset.o !== undefined) { const i = +t.dataset.o; ORG = ORG === i ? -1 : i; VIEWER && VIEWER.highlight(ORG); inspector(); return; }
  if (t.dataset.c && VIEWER) {
    const c = t.dataset.c;
    if (c === 'spin') VIEWER.spin = !VIEWER.spin; else if (c === 'xray') VIEWER.xray = !VIEWER.xray; else if (c === 'light') { VIEWER.light = VIEWER.light === 'studio' ? 'reef' : 'studio'; t.textContent = VIEWER.light === 'studio' ? 'Studio light' : 'Reef light'; }
    else if (c === 'reset') { VIEWER.zoom = 1; VIEWER.yaw = -0.6; VIEWER.pitch = 0.32; VIEWER.spin = true; }
    document.querySelector('[data-c="spin"]').classList.toggle('on', VIEWER.spin); document.querySelector('[data-c="xray"]').classList.toggle('on', VIEWER.xray);
  }
});
document.addEventListener('mouseover', e => { const r = e.target.closest && e.target.closest('.org'); if (r && VIEWER && ORG === -1) VIEWER.highlight(+r.dataset.o); });
document.addEventListener('mouseout', e => { const r = e.target.closest && e.target.closest('.org'); if (r && VIEWER && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.org'))) VIEWER.highlight(ORG); });
// scale bar: world size of 100 CSS px at the model's distance
setInterval(() => {
  if (VIEW !== 'specimens' || !VIEWER || !VIEWER.cam || !CUR) return;
  const d = VIEWER.radius * 2.6 * VIEWER.zoom, perPx = 2 * d * Math.tan(0.3) / VIEWER.cv.clientHeight * 1000;   // mm per CSS px
  const nice = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200], mm = nice.find(v => v / perPx >= 60) || 200;
  $('#sbar').style.width = (mm / perPx) + 'px'; $('#sbarT').textContent = mm >= 10 ? `${mm / 10} cm` : `${mm} mm`;
}, 250);

function header() {
  const extinct = D.phylo.filter(s => s.x !== null).length, alive = D.phylo.filter(s => s.n > 0).length;
  const k = [['Day', Math.floor(D.day), 'Days since the founders were released.'], ['Tank time', `${String(Math.floor(D.hour)).padStart(2, '0')}:${String(Math.floor(D.hour % 1 * 60)).padStart(2, '0')}`, 'The tank has its own day and night, with lights following a reef day.'],
    ['Animals', (D.lh?.members ?? D.animals.length).toLocaleString(), D.lh && D.lh.si ? `Living animals of every species, as ${D.lh.agents.toLocaleString()} simulated agents (${D.lh.si} of them stand for several siblings).` : 'Living animals of every species.'], ['Species alive', alive, ''], ['Lineages extinct', extinct, 'Species that existed and died out.'], ['Generation', D.gen ?? '–', 'The deepest generation alive.'],
    ['Speed', fmt(D.daysPerHour, 1) + ' d/h', 'Simulated days per real hour.']];
  $('#kpis').innerHTML = k.map(([a, b, t]) => `<div class="kpi"${t ? ` data-tip="${esc(t)}"` : ''}><b>${b}</b><small>${a}</small></div>`).join('');
}
// alarm strip: the tank is in trouble (crash, waterborne epidemic, lineages replaced by restocks)
function alarms() {
  const el = $('#alarm'), out = [], P = D.pop, tot = p => p ? sum(Object.values(p.c)) : 0;
  const now = P[P.length - 1]; let then = P[0]; for (const p of P) if (p.t <= D.day - 10) then = p;
  const a = tot(now), b = tot(then); if (b > 50 && a < 0.75 * b) out.push(`Population down ${fmt((1 - a / b) * 100, 0)} % in 10 days (${b.toLocaleString()} to ${a.toLocaleString()}).`);
  const path = D.diag.PATH; if (path != null && path > 0.5) out.push(`Waterborne pathogen at ${fmt(path, path > 10 ? 0 : 1)} units (warning above 0.5): it infects every species and kills eggs.`);
  const g0 = D.species.filter(s => s.gen === 0 && !/restock/i.test(SP.get(s.id)?.name || '')).length; if (D.species.length && g0 >= D.species.length / 2) out.push(`${g0} of ${D.species.length} species are founder restocks (generation 0): their evolved lineages died out.`);
  const H = D.diag.H2S; if (H != null && H > 100) out.push(`Sediment sulfide high (${fmt(H, 0)} mmol/m²): carcasses rotting faster than the sand can oxidise them.`);
  el.hidden = !out.length; el.innerHTML = out.length ? `<b>Tank in trouble</b> ${out.map(t => `<span>${t}</span>`).join('')}` : '';
}
function render() {
  if (!D) return;
  try { header(); } catch (e) { console.error(e); }
  try { alarms(); } catch (e) { console.error(e); }
  for (const p of VIEWS[VIEW]) { try { p(); } catch (e) { console.error(p.name, e); } }
  readings();
  if (!render.again) requestAnimationFrame(() => {
    const dpr = Math.min(2, devicePixelRatio || 1), off = [...document.querySelectorAll('.view.on .p canvas')].some(c => c.width && Math.abs(c.width - Math.round(c.clientWidth * dpr)) + Math.abs(c.height - Math.round(c.clientHeight * dpr)) > 2);
    if (off) { render.again = true; render(); render.again = false; }
  });
}
async function load() {
  try {
    const r = await fetch('data/dash.json', { cache: 'no-store' }); if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    if (!D || d.at !== D.at) { D = d; SP = new Map(D.phylo.map(s => [s.id, s])); render(); }
  } catch (e) { $('#ago').textContent = 'no data: ' + e.message; }
}
async function loadSpec() {
  try { const r = await fetch('data/specimens.json', { cache: 'no-store' }); if (!r.ok) throw new Error(r.status); const s = await r.json(); if (!SPEC || s.at !== SPEC.at) { SPEC = s; if (CUR) { const n = specimensOf(SPID).find(x => x.id === CUR.id); if (n) { CUR = n; VIEWER && (VIEWER.s = Object.assign(VIEWER.s, { brain: n.brain })); } } if (D && (VIEW === 'specimens' || VIEW === 'overview')) render(); } }
  catch (e) { console.warn('specimens', e); }
}
setInterval(() => { if (!D) return; const s = (Date.now() - D.at) / 1000; $('#ago').textContent = `updated ${s < 90 ? Math.round(s) + ' s' : Math.round(s / 60) + ' min'} ago`; $('#live').classList.toggle('ok', s < 180); }, 1000);
let rt = 0, lastW = 0; new ResizeObserver(() => { if (innerWidth === lastW) return; lastW = innerWidth; clearTimeout(rt); rt = setTimeout(render, 150); }).observe(document.body);
(async () => { await load(); await loadSpec(); route(); })();
setInterval(load, 20000); setInterval(() => { if (VIEW === 'lab') loadLab(); }, 30000);
document.addEventListener('input', e => { if (e.target.id !== 'nbq') return; NBQ = e.target.value; const pos = e.target.selectionStart; notebookView(); const q = $('#nbq'); q.focus(); q.setSelectionRange(pos, pos); }); setInterval(() => { if (VIEW === 'specimens' || VIEW === 'overview') loadSpec(); }, 60000);
