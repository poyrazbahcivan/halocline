// Halocline Observatory: renders data/dash.json (written by the engine, js/dash-export.js) into science panels.
// Plain canvas, no libraries. Design language of the showcase rail: deep water, bone ink, one hue per variable.
const $ = s => document.querySelector(s);
const INK = '#dfe8e6', MUTE = 'rgba(223,232,230,.72)', FAINT = 'rgba(223,232,230,.46)', HAIR = 'rgba(223,232,230,.11)', BG = '#05090b';
const MONO = '500 11px "IBM Plex Mono", monospace', SANS = '11px "IBM Plex Sans", sans-serif', SERIF = 'italic 12px "IBM Plex Serif", serif';
const VAR = { T: '#e8ab84', pH: '#a3b8ef', O2: '#7fcfc4', O2sat: '#7fcfc4', NH4: '#c8a2e0', NH3: '#c8a2e0', NO2: '#b7a6d9', NO3: '#a9cc8d', PO4: '#e3b3c8', PAR: '#e7d48c', light: '#e7d48c',
  ZOO: '#8fc1d8', PHY: '#93d1a0', chl: '#93d1a0', BAC: '#d6c48a', DOC: '#c9b08a', DET: '#c9b08a', pCO2: '#a3b8ef', omega: '#8fc1d8', TA: '#a6b2b4', DIC: '#a6b2b4', S: '#a6b2b4', speed: '#8fc1d8',
  fishN: '#dfe8e6', fishB: '#dfe8e6', eggs: '#e7d48c', plantC: '#93d1a0' };
const TIS = { MUS: '#e88a76', MIN: '#dfe8e6', EPI: '#c9b08a', CHR: '#e3b3c8', PHO: '#e7d48c', CHE: '#a9cc8d', MEC: '#8fc1d8', CIL: '#7fcfc4', GLA: '#c8a2e0', SYM: '#93d1a0', LIN: '#a3b8ef', NRV: '#f2d59b' };
const SRC = { zoo: '#8fc1d8', plant: '#93d1a0', turf: '#a9cc8d', det: '#c9b08a', pellet: '#e7d48c', corpse: '#a6b2b4', parasite: '#c8a2e0' };
const SRC_TL = { plant: 1, turf: 1, det: 1, pellet: 1.4, zoo: 2.3, corpse: 2.6, parasite: 3 };
const CAUSE = { predation: '#e88a76', starvation: '#d6c48a', senescence: '#a6b2b4', background: '#8fc1d8', hypoxia: '#7fcfc4', disease: '#c8a2e0', poisoned: '#a9cc8d', stung: '#e7d48c', ammonia: '#e3b3c8', thermal: '#e8ab84' };
const CLU = ['#e8ab84', '#7fcfc4', '#a3b8ef', '#e7d48c', '#c8a2e0', '#a9cc8d', '#e3b3c8', '#8fc1d8'];
const BEH_F = ['speed', 'turning', 'climb', 'height', 'neighbours', 'near object', 'looming', 'feeding', 'light', 'touch'];
let D = null, SP = new Map();

// ---------------------------------------------------------------- helpers
function cvs(sel) {
  const cv = typeof sel === 'string' ? $(sel) : sel, dpr = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  cv._hits = []; return { g, w, h, cv };
}
const hit = (cv, x, y, r, html) => cv._hits.push({ x, y, r, html });
const tip = $('#tip');
document.addEventListener('mousemove', e => {
  const cv = e.target.closest && e.target.tagName === 'CANVAS' ? e.target : null;
  if (!cv || !cv._hits) { tip.style.opacity = 0; return; }
  const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
  let best = null, bd = 1e9;
  for (const h of cv._hits) { const d = h.test ? (h.test(x, y) ? 0 : 1e9) : Math.hypot(h.x - x, h.y - y) - h.r; if (d < bd && d < 6) { bd = d; best = h; } }
  if (!best) { tip.style.opacity = 0; return; }
  tip.innerHTML = best.html; tip.style.opacity = 1;
  tip.style.left = Math.min(innerWidth - tip.offsetWidth - 12, e.clientX + 14) + 'px'; tip.style.top = Math.min(innerHeight - tip.offsetHeight - 12, e.clientY + 14) + 'px';
});
const fmt = (v, d = 2) => v == null || !Number.isFinite(+v) ? '–' : Math.abs(v) >= 1e4 ? (+v).toExponential(2) : (+v).toFixed(d);
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
const mix = (h1, h2, t) => { const a = parseInt(h1.slice(1), 16), b = parseInt(h2.slice(1), 16), c = (s) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t); return `rgb(${c(16)},${c(8)},${c(0)})`; };
const spName = id => SP.get(id)?.name || `species ${id}`;
const spCol = id => SP.get(id)?.c || '#a6b2b4';
const em = s => `<i>${s}</i>`;
function legend(el, items) { let L = el.querySelector('.legend'); if (!L) { L = document.createElement('div'); L.className = 'legend'; el.appendChild(L); } L.innerHTML = items.map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join(''); }
function ramp(hex) { return t => t < 0.5 ? mix('#071218', hex, t * 2) : mix(hex, '#f4f1e8', (t - 0.5) * 2 * 0.75); }

// ---------------------------------------------------------------- header
function header() {
  const extinct = D.phylo.filter(s => s.x !== null).length, alive = D.phylo.filter(s => s.n > 0).length, animals = D.animals.length;
  const k = [['Day', Math.floor(D.day)], ['Hour', `${String(Math.floor(D.hour)).padStart(2, '0')}:${String(Math.floor(D.hour % 1 * 60)).padStart(2, '0')}`], ['Generation', D.gen ?? '–'],
    ['Animals', animals], ['Species alive', alive], ['Lineages extinct', extinct], ['Engine', fmt(D.daysPerHour, 1) + ' d/h'], ['Parasite larvae', fmt(D.parasites?.pool, 0)]];
  $('#kpis').innerHTML = k.map(([a, b]) => `<div class="kpi"><b>${b}</b><small>${a}</small></div>`).join('');
}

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
    hit(cv, ex, ey, 7, `${em(s.name)}<br>born day ${fmt(s.b, 1)}${s.f ? ' · founder' : ''}<br>${alive ? `${s.n} alive · trophic level ${fmt(s.tl, 2)}` : `extinct day ${fmt(s.x, 1)}`}${par ? `<br>from ${em(par.name)}` : ''}`);
  };
  P.forEach(s => draw(s, false)); P.forEach(s => draw(s, true));
  g.font = MONO; g.fillStyle = FAINT; g.textAlign = 'center'; g.fillText('day 0', cx, cy + 4);
  g.textAlign = 'left'; g.fillText(`${P.length} lineages · ${P.filter(s => s.x === null).length} living · ${P.filter(s => s.x !== null).length} extinct`, 10, h - 10);
}

// ---------------------------------------------------------------- population streamgraph
let RANGE = 30;
function stream() {
  const el = $('#schips'); el.innerHTML = [[30, 'last 30 days'], [300, 'last 300 days'], [0, 'all time']].map(([v, l]) => `<button class="${v === RANGE ? 'on' : ''}" data-v="${v}">${l}</button>`).join('');
  el.onclick = e => { const v = e.target.dataset.v; if (v !== undefined) { RANGE = +v; stream(); } };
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
    const hh = cv._hits[cv._hits.length - 1]; Object.defineProperty(hh, 'html', { get: () => `${em(spName(ids[k]))}<br>${ids[k] in pts[pts.length - 1].c ? pts[pts.length - 1].c[ids[k]] + ' now' : 'gone'} · peak ${Math.max(...pts.map(p => p.c[ids[k]] || 0))}` });
  });
  g.font = MONO; g.fillStyle = FAINT; g.textAlign = 'center';
  for (let i = 0; i <= 5; i++) { const t = t0 + (t1 - t0) * i / 5; g.textAlign = i === 0 ? 'left' : i === 5 ? 'right' : 'center'; g.fillText('day ' + (t1 - t0 < 50 ? t.toFixed(1) : Math.round(t)), X(t), h - 6); }
  g.textAlign = 'left'; g.fillText(`max ${mx} animals`, 4, 12);
}

// ---------------------------------------------------------------- water-column section
let FIELD = 'O2';
function field() {
  const el = $('#p-field'), keys = Object.keys(D.fields).filter(k => k !== 'solid');
  if (!keys.includes(FIELD)) FIELD = keys[0];
  $('#fchips').innerHTML = keys.map(k => `<button class="${k === FIELD ? 'on' : ''}" data-k="${k}">${k}</button>`).join('');
  $('#fchips').onclick = e => { const k = e.target.dataset.k; if (k) { FIELD = k; field(); } };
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
    hit(cv, n.x, n.y, r + 2, `${isSp ? em(spName(n.k)) : n.k}<br>${isSp ? `trophic level ${fmt(tl(n.k), 2)}<br>intake ${fmt(n.in, 0)} J/d` : 'resource'}${n.out ? `<br>supplies ${fmt(n.out, 0)} J/d` : ''}`);
  }
}

// ---------------------------------------------------------------- chemistry small multiples
function chem() {
  const want = ['T', 'O2', 'O2sat', 'pH', 'pCO2', 'omega', 'TA', 'DIC', 'NH4', 'NO2', 'NO3', 'PO4', 'ZOO', 'BAC', 'DOC', 'fishN'];
  const S = D.series, keys = S.keys.filter(k => want.includes(k.k) && S.s[k.k]?.some(v => v !== null)).slice(0, 16), el = $('#chem');
  if (el.children.length !== keys.length) el.innerHTML = keys.map(k => `<div class="mult" data-k="${k.k}"><div class="h"><span>${k.l}</span><b></b></div><canvas></canvas></div>`).join('');
  for (const k of keys) {
    const box = el.querySelector(`[data-k="${k.k}"]`), v = S.s[k.k], cur = D.diag[k.k] ?? v[v.length - 1];
    box.querySelector('b').innerHTML = `${fmt(cur, Math.abs(cur) < 10 ? 2 : 1)}<small>${k.u}</small>`;
    const { g, w, h, cv } = cvs(box.querySelector('canvas')), ok = v.filter(Number.isFinite), lo = Math.min(...ok), hi = Math.max(...ok), col = VAR[k.k] || '#a6b2b4';
    const X = i => i / (v.length - 1) * w, Y = y => h - 3 - (y - lo) / Math.max(1e-12, hi - lo) * (h - 6);
    g.beginPath(); v.forEach((y, i) => Number.isFinite(y) && (i ? g.lineTo(X(i), Y(y)) : g.moveTo(X(i), Y(y)))); g.lineTo(w, h); g.lineTo(0, h); g.closePath();
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, rgba(col, 0.35)); gr.addColorStop(1, rgba(col, 0)); g.fillStyle = gr; g.fill();
    g.beginPath(); v.forEach((y, i) => Number.isFinite(y) && (i ? g.lineTo(X(i), Y(y)) : g.moveTo(X(i), Y(y)))); g.strokeStyle = col; g.lineWidth = 1.2; g.stroke();
    cv._hits.push({ test: () => true, html: `${k.l}<br>range ${fmt(lo, 3)} – ${fmt(hi, 3)} ${k.u}<br>days ${fmt(S.t[0], 0)} – ${fmt(S.t[S.t.length - 1], 0)}` });
  }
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
    const col = spCol(id);
    for (let i = 1; i < q.length; i++) { g.strokeStyle = rgba(col, 0.1 + 0.8 * i / q.length); g.lineWidth = 0.6 + 2 * i / q.length; g.beginPath(); g.moveTo(X(q[i - 1][0]), Y(q[i - 1][1])); g.lineTo(X(q[i][0]), Y(q[i][1])); g.stroke(); }
    const e = q[q.length - 1], last = a[a.length - 1], r = 3 + Math.sqrt(last.n || 1) / 3;
    g.fillStyle = col; g.beginPath(); g.arc(X(e[0]), Y(e[1]), r, 0, Math.PI * 2); g.fill(); g.strokeStyle = BG; g.stroke();
    g.font = SERIF; g.fillStyle = INK; g.fillText(spName(id).split(' ')[0], X(e[0]) + r + 4, Y(e[1]) + 4);
    hit(cv, X(e[0]), Y(e[1]), r + 3, `${em(spName(id))}<br>${a.length} samples, day ${fmt(a[0].t, 0)} → ${fmt(last.t, 0)}<br>${K.map(k => `${k} ${fmt(last[k], 2)}`).join(' · ')}`);
  }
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
    hit(cv, x, Y(s.hid[1]), r + 3, `${em(s.name)}<br>nervous system ${fmt(s.cns * 100, 3)} % of mass<br>hidden neurons ${s.hid.join(' / ')} (10/50/90 %)<br>capacity ${s.hCap ?? '–'} · synapses ${fmt(s.syn, 0)}<br>metabolic ×${fmt(s.bMult, 3)} · gate g ${fmt(s.gate, 2)}`);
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
    cv._hits.push({ test: () => true, html: `${em(s.name)} · ${s.organs} organs<br>` + s.tis.map((v, t) => [T[t], v]).filter(([, v]) => v > 0.005).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${fmt(v * 100, 1)} %`).join('<br>') });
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
    g.font = SERIF; g.fillStyle = MUTE; g.textAlign = 'center'; g.fillText(spName(sp).split(' ')[0], cx, h - 18); g.font = MONO; g.fillStyle = FAINT; g.fillText(`n ${a.length}`, cx, h - 5);
    cv._hits.push({ test: (x) => Math.abs(x - cx) < cw / 2, html: `${em(spName(sp))}<br>median ${fmt(med, 1)} d · max ${fmt(s[s.length - 1], 1)} d<br>${a.length} recorded deaths` });
  });
  g.textAlign = 'left';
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
  $('#table').innerHTML = `<table><tr>${cols.map(([k, l]) => `<th data-k="${k}">${l}${SORT[0] === k ? (SORT[1] > 0 ? ' ↑' : ' ↓') : ''}</th>`).join('')}</tr>${S.map(s => `<tr>${cols.map(([k]) => cell(s, k)).join('')}</tr>`).join('')}</table>`;
  $('#table').onclick = e => { const k = e.target.dataset.k; if (!k) return; SORT = [k, SORT[0] === k ? -SORT[1] : -1]; table(); };
}

// ---------------------------------------------------------------- live stream, loop
const scr = $('#screen'), note = $('#scrnote');
function connect() { scr.src = 'stream.mjpg?' + Date.now(); }
scr.onload = () => { note.textContent = 'live · ~6 frames per second'; };
scr.onerror = () => { note.textContent = 'monitor stream unavailable, retrying…'; setTimeout(connect, 5000); };
connect();
document.addEventListener('visibilitychange', () => { if (document.hidden) scr.removeAttribute('src'); else connect(); });   // never stream to a hidden tab

function info() {
  const { g, w, h, cv } = cvs('#p-info canvas'), I = D.info, pad = 90;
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
const PANELS = [header, info, tree, stream, field, web, chem, traits, brain, brains, behav, tissue, deaths, lifespans, parasites, genetics, selection, organs, table];
function render() { if (!D) return; for (const p of PANELS) { try { p(); } catch (e) { console.error(p.name, e); } } }
async function load() {
  try {
    const r = await fetch('data/dash.json', { cache: 'no-store' }); if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    if (!D || d.at !== D.at) { D = d; SP = new Map(D.phylo.map(s => [s.id, s])); render(); }
  } catch (e) { $('#ago').textContent = 'no data: ' + e.message; }
}
setInterval(() => { if (!D) return; const s = (Date.now() - D.at) / 1000; $('#ago').textContent = `updated ${s < 90 ? Math.round(s) + ' s' : Math.round(s / 60) + ' min'} ago`; $('#live').classList.toggle('ok', s < 180); }, 1000);
let rt = 0, lastSz = ''; new ResizeObserver(() => { const m = document.querySelector('main'), sz = m.clientWidth + 'x' + m.clientHeight; if (sz === lastSz) return; lastSz = sz; clearTimeout(rt); rt = setTimeout(render, 150); }).observe(document.querySelector('main'));
addEventListener('load', () => setTimeout(render, 300));
load(); setInterval(load, 20000);
