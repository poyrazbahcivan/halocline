// Halocline public site: a narrated, scroll-driven story built from the real tank's data (data/story.json).
import { Ambient } from './audio.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (html) e.innerHTML = html; return e; };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (v, d = 0) => v == null ? '–' : (+v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DPR = Math.min(2, devicePixelRatio || 1);
const KIND = { pass: ['passed', '#a9cc8d'], fail: ['failed', '#e8ab84'], bug: ['bug fixed', '#e3b3c8'], finding: ['finding', '#8fc1d8'], partial: ['partial', '#e7d48c'], open: ['open', '#c8a2e0'], abandoned: ['abandoned', 'rgba(223,232,230,.5)'] };
const CH = [['intro', 'Halocline', '#hero'], ['box', 'The box'], ['bodies', 'Bodies'], ['minds', 'Minds'], ['chemistry', 'Chemistry'], ['history', 'History'], ['lab', 'The lab'], ['habitats', 'Habitats'], ['machine', 'Machine'], ['yours', 'Yours']];

const [S, N] = await Promise.all([fetch('data/story.json').then(r => r.json()), fetch('data/narration.json').then(r => r.json())]);
const narr = Object.fromEntries(N.chapters.map(c => [c.id, c.text]));
const spById = Object.fromEntries(S.species.map(s => [String(s.id), s]));
const phyById = Object.fromEntries((S.phylo || []).map(p => [String(p.id), p]));
const colorOf = id => spById[id]?.c || phyById[id]?.c || '#6d8790';
const nameOf = id => spById[id]?.name || phyById[id]?.name || `lineage ${id}`;

// ------------------------------------------------------------------ narration text, split into words for karaoke highlight
for (const p of $$('.narr')) {
  const t = narr[p.dataset.narr] || '';
  p.innerHTML = t.split(/(\s+)/).map(w => /\s/.test(w) ? w : `<span class="w">${esc(w)}</span>`).join('');
  if (p.dataset.narr !== 'intro') {
    const b = el('button', { class: 'listen', 'aria-label': 'Play the narration for this chapter' }, '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 1l9 5-9 5z"/></svg>Listen');
    b.addEventListener('click', () => voice.toggle(p.dataset.narr));
    p.before(b);
  }
}

// ------------------------------------------------------------------ header, chapter navigation, reveal
const toc = $('#toc');
for (const [id, label, href] of CH) toc.append(el('a', { href: href || `#ch-${id}`, 'data-ch': id }, label));
const header = $('header');
addEventListener('scroll', () => header.classList.toggle('solid', scrollY > innerHeight * 0.6), { passive: true });
let current = 'intro';
const chObs = new IntersectionObserver(es => {
  for (const e of es) if (e.isIntersecting) {
    current = e.target.dataset.ch;
    $$('#toc a').forEach(a => a.classList.toggle('on', a.dataset.ch === current));
    if (tour.on && !voice.busy && voice.id !== current) voice.play(current);
  }
}, { rootMargin: '-45% 0px -45% 0px' });
$$('[data-ch]').forEach(s => s.tagName !== 'A' && chObs.observe(s));
const revObs = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); revObs.unobserve(e.target); } }), { rootMargin: '0px 0px -10% 0px' });
$$('.copy, .vis').forEach(e => { e.classList.add('reveal'); revObs.observe(e); });
// visuals draw once they come near the screen
const lazy = (sel, fn) => { const o = new IntersectionObserver(es => { if (es[0].isIntersecting) { o.disconnect(); fn(); } }, { rootMargin: '300px' }); o.observe($(sel)); };

// ------------------------------------------------------------------ voice + ambient + guided tour
const ambient = new Ambient();
const voice = {
  a: $('#voice'), id: null, busy: false, raf: 0,
  play(id) {
    this.stopHi(); this.id = id; this.busy = true;
    this.a.src = `media/narration/${id}.m4a`; this.a.currentTime = 0;
    ambient.duck(true); document.body.classList.add('speaking');
    $$('.listen').forEach(b => b.classList.toggle('on', b.nextElementSibling?.dataset.narr === id));
    this.a.play().catch(() => { this.busy = false; ambient.duck(false); });
    const words = $$(`.narr[data-narr="${id}"] .w`), lens = words.map(w => w.textContent.length + 1.5), tot = lens.reduce((a, b) => a + b, 0);
    const step = () => {
      const d = this.a.duration || 1, f = Math.min(1, (this.a.currentTime + 0.15) / Math.max(0.1, d - 0.4)) * tot;
      let acc = 0; words.forEach((w, i) => { acc += lens[i]; w.classList.toggle('said', acc - lens[i] < f); });
      if (!this.a.paused) this.raf = requestAnimationFrame(step);
    };
    this.a.onplaying = () => { cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(step); };
    this.a.onended = () => { this.busy = false; ambient.duck(false); document.body.classList.remove('speaking'); $$('.listen').forEach(b => b.classList.remove('on')); tour.next(id); };
  },
  toggle(id) { if (this.id === id && !this.a.paused) { this.a.pause(); this.busy = false; ambient.duck(false); document.body.classList.remove('speaking'); $$('.listen').forEach(b => b.classList.remove('on')); } else { sound.set(true); this.play(id); } },
  stop() { this.a.pause(); this.busy = false; this.stopHi(); document.body.classList.remove('speaking'); },
  stopHi() { cancelAnimationFrame(this.raf); $$('.w.said').forEach(w => w.classList.remove('said')); },
};
const sound = {
  on: false, btn: $('#sound'),
  set(v) { this.on = v; this.btn.setAttribute('aria-pressed', v); $('span', this.btn).textContent = v ? 'Sound on' : 'Sound off'; if (v) ambient.start(); else { ambient.stop(); voice.stop(); tour.on = false; } },
};
sound.btn.addEventListener('click', () => sound.set(!sound.on));
// the guided tour: narration plays chapter by chapter and the page glides on when each one ends; any manual scroll keeps it in step
const tour = {
  on: false,
  start() { this.on = true; sound.set(true); this.on = true; voice.play('intro'); },
  next(id) {
    if (!this.on) return;
    const i = CH.findIndex(c => c[0] === id); if (i < 0 || i === CH.length - 1) { this.on = false; return; }
    const nid = CH[i + 1][0], target = $(`[data-ch="${nid}"]:not(a)`);
    setTimeout(() => { if (!this.on) return; target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }); setTimeout(() => this.on && voice.id !== nid && voice.play(nid), 1400); }, 900);
  },
};
$('#begin').addEventListener('click', () => tour.start());

// ------------------------------------------------------------------ hero
const T = S.tank, C = S.code;
$('#herofacts').innerHTML = [[fmt(T.day), 'days running'], [fmt(T.gen), 'generations'], [fmt(T.animals), 'animals'], [fmt(S.species.length), 'living lineages']].map(([b, s]) => `<div><b>${b}</b><small>${s}</small></div>`).join('');
// the hero: the visitor's own tank, simulated live in their browser; phones, low-power machines and data savers get the recorded reel first
const tankF = $('#tank'), reel = $('#reel'), label = $('#tanklabel');
const gl2 = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();
const weak = !gl2 || navigator.connection?.saveData || (navigator.hardwareConcurrency || 8) < 4 || matchMedia('(max-width: 760px), (pointer: coarse)').matches;
const startLive = () => {
  reel.pause(); $('#golive').hidden = true; tankF.hidden = false; tankF.src = 'tank/showcase.html?embed';
  label.textContent = 'Your tank · simulated live in this browser';
  addEventListener('message', function once(e) { if (e.data?.halocline) { tankF.classList.add('ready'); setTimeout(() => { reel.hidden = true; }, 1700); removeEventListener('message', once); } });
  setTimeout(() => tankF.classList.add('ready'), 9000);   // the tank reports after ~10 s; reveal anyway once it has had time to render
};
const playReel = () => { reel.src = matchMedia('(max-width: 760px)').matches ? 'media/reel-540.mp4' : 'media/reel-720.mp4'; reel.play().catch(() => {}); label.textContent = 'Recorded footage of the real tank'; };
if (!gl2) { playReel(); label.textContent = 'Recorded footage of the real tank · live tank needs WebGL2'; }
else if (weak) { playReel(); $('#golive').hidden = false; }
else startLive();
$('#golive').addEventListener('click', startLive);
// pause the tank while the hero is off screen (it shares the page's main thread), resume when it returns
new IntersectionObserver(es => { const vis = es[0].isIntersecting; tankF.contentWindow?.postMessage({ haloclineCmd: vis ? 'play' : 'pause' }, '*'); vis ? reel.src && !reel.hidden && reel.play().catch(() => {}) : reel.pause(); }, { threshold: 0.02 }).observe($('#hero'));
// the tank in the hero is the visitor's own; it reports its numbers to the page
const mine = {};
addEventListener('message', e => {
  const d = e.data; if (!d || !d.halocline) return;
  Object.assign(mine, d);
  $('#m-day').textContent = fmt(d.day, 1); $('#m-fish').textContent = fmt(d.fish); $('#m-sp').textContent = fmt(d.species); $('#m-gen').textContent = fmt(d.gen);
});
const watch = () => { document.body.classList.add('watching'); scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }); };
$('#gotank').addEventListener('click', () => { if (tankF.hidden) startLive(); watch(); });
$('#fulltank').addEventListener('click', () => $('#tank').requestFullscreen?.());
addEventListener('scroll', () => { if (scrollY > 80) document.body.classList.remove('watching'); }, { passive: true });
$('.tankveil').addEventListener('click', () => document.body.classList.toggle('watching'));

// ------------------------------------------------------------------ live status of the real tank (a public read-only feed, when the owner turns it on)
(async () => {
  const L = $('#live');
  try {
    const r = await fetch('live/status.json', { cache: 'no-store' }); if (!r.ok) throw 0;
    const st = await r.json(), age = (Date.now() - st.at) / 60000;
    if (age < 30) { L.classList.add('on'); $('span', L).textContent = `Real tank live · day ${fmt(st.day)}`; L.title = `The real tank, updated ${Math.max(1, Math.round(age))} min ago`; return; }
    throw 0;
  } catch {
    L.classList.add('off'); $('span', L).textContent = `Real tank · day ${fmt(T.day)}`; L.title = `Figures from the real tank's save of ${S.built}`;
  }
})();

// ------------------------------------------------------------------ I. the box: layers of the physical model, each with a small live trace
lazy('#vis-box', () => {
  const L = [
    ['Light', '#e7d48c', 'Sun and moon, attenuated by depth, plankton and dissolved matter. Corals and algae photosynthesise on a P-I curve.', 'light'],
    ['Water', '#8fc1d8', 'A 3D current field from pumps and convection; heat, salt and every solute advected cell by cell.', 'flow'],
    ['Chemistry', '#a9cc8d', 'Carbonate system, oxygen, nitrogen cycle, phosphate. pH and saturation computed, not set.', 'chem'],
    ['Sediment', '#e8ab84', 'A living sand bed with oxygen, sulfide and a redox layer; detritus is buried, digested and released.', 'sed'],
    ['Life', '#e3b3c8', 'Bacteria, plankton, plants, corals, and animals with genomes, bodies and nervous systems.', 'life'],
  ];
  const box = el('div', { class: 'layers' });
  for (const [b, c, s, k] of L) { const d = el('div', { class: 'layer', style: `--c:${c}` }, `<b>${b}</b><span>${s}</span><canvas data-k="${k}"></canvas>`); box.append(d); }
  $('#vis-box').append(box);
  const cv = $$('canvas', box);
  const loop = t => {
    for (const c of cv) {
      const w = c.clientWidth * DPR, h = c.clientHeight * DPR; if (c.width !== w) { c.width = w; c.height = h; }
      const g = c.getContext('2d'), k = c.dataset.k, col = getComputedStyle(c.parentNode).getPropertyValue('--c');
      g.clearRect(0, 0, w, h); g.strokeStyle = col; g.fillStyle = col; g.lineWidth = DPR;
      const s = t / 1000;
      if (k === 'light') for (let i = 0; i < 9; i++) { const x = w * (0.1 + i * 0.1) + Math.sin(s * 0.6 + i) * 8 * DPR; g.globalAlpha = 0.25 + 0.2 * Math.sin(s + i * 1.3); g.beginPath(); g.moveTo(x, 0); g.lineTo(x - 18 * DPR, h); g.stroke(); }
      else if (k === 'flow') for (let j = 0; j < 4; j++) { g.globalAlpha = 0.5; g.beginPath(); for (let x = 0; x <= w; x += 4) { const y = h * (0.2 + j * 0.2) + Math.sin(x / (30 * DPR) + s * 1.4 + j) * 5 * DPR; x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
      else if (k === 'chem') for (let i = 0; i < 26; i++) { const x = (i * 37.7 + s * 14 * (1 + i % 3)) % w, y = h * ((i * 0.618) % 1); g.globalAlpha = 0.6; g.beginPath(); g.arc(x, y, (1 + i % 3) * DPR, 0, 7); g.fill(); }
      else if (k === 'sed') { const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, 'rgba(232,171,132,.05)'); grd.addColorStop(0.45 + 0.08 * Math.sin(s * 0.5), col); grd.addColorStop(1, 'rgba(20,20,20,.6)'); g.globalAlpha = 0.45; g.fillStyle = grd; g.fillRect(0, 0, w, h); }
      else if (k === 'life') for (let i = 0; i < 7; i++) { const x = (w * ((i * 0.31 + s * 0.03 * (1 + i % 2)) % 1)), y = h * (0.25 + 0.5 * ((i * 0.43) % 1)) + Math.sin(s * 2 + i) * 4 * DPR; g.globalAlpha = 0.7; g.beginPath(); g.ellipse(x, y, 6 * DPR, 2.4 * DPR, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(x - 6 * DPR, y); g.lineTo(x - 10 * DPR, y - 3 * DPR); g.lineTo(x - 10 * DPR, y + 3 * DPR); g.fill(); }
      g.globalAlpha = 1;
    }
    if (!reduced) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  $('#boxfacts').innerHTML = [[fmt(C.params), 'physical and biological parameters, each with a source'], ['N, P, C, O', 'elements tracked through every process'], [`${fmt(T.T, 1)} °C`, 'water temperature in the tank now'], [`pH ${fmt(T.pH, 2)}`, 'computed from carbonate chemistry']].map(([b, s]) => `<li><b>${b}</b><small>${s}</small></li>`).join('');
});

// ------------------------------------------------------------------ II. bodies: one card per living lineage, with a body sketch from its traits
const PLAN = { fish: 'fish', shrimp: 'cleaner shrimp', crab: 'crab', snail: 'sea snail', worm: 'bristle worm', urchin: 'sea urchin', anemone: 'anemone', acropora: 'branching coral', platygyra: 'brain coral', sponge: 'sponge', fanworm: 'fan worm', softcoral: 'soft coral', zoanthid: 'zoanthid colony', tunicate: 'sea squirt', bivalve: 'pearl oyster' };
const TIS = ['muscle', 'skeleton', 'gut', 'nerve', 'gill', 'eye', 'gland', 'shell', 'sting', 'filter', 'fat', 'gonad'];
const TISC = ['#e8ab84', '#dfe8e6', '#a9cc8d', '#c8a2e0', '#8fc1d8', '#e7d48c', '#e3b3c8', '#b9a58a', '#ef8f8f', '#7fcfc4', '#f2d6a0', '#d9a0c0'];
function sketch(cv, s) {
  const w = cv.width = cv.clientWidth * DPR, h = cv.height = cv.clientHeight * DPR, g = cv.getContext('2d'), c = s.c, u = Math.min(w, h) / 100;
  g.translate(w / 2, h / 2); g.strokeStyle = c; g.fillStyle = c; g.lineCap = 'round'; g.lineJoin = 'round';
  const line = (pts, lw = 2) => { g.lineWidth = lw * DPR; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x * u, y * u) : g.moveTo(x * u, y * u)); g.stroke(); };
  const disc = (x, y, rx, ry = rx, a = 0.9) => { g.globalAlpha = a; g.beginPath(); g.ellipse(x * u, y * u, rx * u, ry * u, 0, 0, 7); g.fill(); g.globalAlpha = 1; };
  const branch = (x, y, a, l, d, max, spread) => { if (d > max) return; const x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l; g.globalAlpha = 0.55 + d * 0.1; line([[x, y], [x2, y2]], 2.4 - d * 0.35); branch(x2, y2, a - spread, l * 0.72, d + 1, max, spread); branch(x2, y2, a + spread * 0.9, l * 0.7, d + 1, max, spread); };
  switch (s.plan) {
    case 'acropora': branch(0, 46, -Math.PI / 2, 26, 0, 4, 0.42); break;
    case 'softcoral': branch(0, 46, -Math.PI / 2, 22, 0, 3, 0.6); for (let i = 0; i < 14; i++) disc(-30 + i * 4.6, -18 + Math.sin(i) * 8, 2.2, 2.2, 0.6); break;
    case 'platygyra': disc(0, 18, 34, 24, 0.85); g.strokeStyle = '#05090b'; for (let i = -3; i <= 3; i++) line([[-28, 18 + i * 5], [-14, 14 + i * 5], [0, 20 + i * 5], [14, 14 + i * 5], [28, 18 + i * 5]], 1.1); break;
    case 'sponge': for (let i = -2; i <= 2; i++) { g.globalAlpha = 0.85; g.beginPath(); g.roundRect((i * 13 - 5) * u, (-10 - Math.abs(2 - Math.abs(i)) * 9) * u, 10 * u, (56 - Math.abs(i) * 6) * u, 5 * u); g.fill(); g.fillStyle = '#05090b'; disc(i * 13, -6 - Math.abs(2 - Math.abs(i)) * 9, 2.5, 2.5, 1); g.fillStyle = c; } break;
    case 'anemone': disc(0, 34, 12, 10); for (let i = 0; i < 13; i++) { const a = -Math.PI + (i + 0.5) * Math.PI / 13; g.globalAlpha = 0.8; line([[0, 26], [Math.cos(a) * 18, 26 + Math.sin(a) * 26], [Math.cos(a) * 30, 26 + Math.sin(a) * 40 + 6]], 1.6); } break;
    case 'zoanthid': for (let i = 0; i < 9; i++) { const x = -32 + (i % 5) * 16 + (i > 4 ? 8 : 0), y = i > 4 ? 22 : 8; disc(x, y, 7, 7, 0.85); g.fillStyle = '#05090b'; disc(x, y, 2.4, 2.4, 1); g.fillStyle = c; } break;
    case 'fanworm': line([[0, 46], [0, 4]], 3); for (let i = 0; i < 15; i++) { const a = -Math.PI * 0.95 + i * Math.PI * 0.9 / 14; g.globalAlpha = 0.75; line([[0, 4], [Math.cos(a) * 30, 4 + Math.sin(a) * 30]], 1.2); } break;
    case 'tunicate': disc(0, 14, 16, 30, 0.8); g.fillStyle = '#05090b'; disc(-5, -12, 4, 3, 1); disc(7, -4, 3.4, 2.6, 1); break;
    case 'bivalve': g.globalAlpha = 0.85; g.beginPath(); g.moveTo(-34 * u, 10 * u); g.quadraticCurveTo(0, -38 * u, 34 * u, 10 * u); g.quadraticCurveTo(0, 26 * u, -34 * u, 10 * u); g.fill(); g.strokeStyle = '#05090b'; for (let i = -3; i <= 3; i++) line([[0, 16], [i * 9, -10 + Math.abs(i) * 4]], 0.8); break;
    case 'urchin': for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; g.globalAlpha = 0.7; line([[Math.cos(a) * 12, 8 + Math.sin(a) * 10], [Math.cos(a) * 40, 8 + Math.sin(a) * 32]], 1); } disc(0, 8, 15, 12, 1); break;
    case 'snail': disc(4, 30, 30, 6, 0.6); g.globalAlpha = 0.9; g.beginPath(); for (let t = 0; t < 14; t += 0.1) { const r = 2 + t * 1.9; g.lineTo((-4 + Math.cos(t) * r) * u, (8 - t * 1.6 + Math.sin(t) * r * 0.55) * u); } g.lineWidth = 6 * DPR; g.stroke(); line([[26, 26], [34, 14]], 1.4); line([[22, 26], [26, 12]], 1.4); break;
    case 'crab': disc(0, 10, 26, 16); for (const sx of [-1, 1]) { for (let k = 0; k < 4; k++) line([[sx * 16, 14 + k * 3], [sx * (32 + k * 2), 22 + k * 5], [sx * (38 + k * 2), 36 + k * 3]], 1.6); line([[sx * 18, 2], [sx * 34, -14]], 2.4); disc(sx * 38, -20, 8, 6); } g.fillStyle = '#05090b'; disc(-6, 0, 2, 2, 1); disc(6, 0, 2, 2, 1); break;
    case 'shrimp': g.globalAlpha = 0.9; g.lineWidth = 9 * DPR; g.beginPath(); g.moveTo(30 * u, -4 * u); g.bezierCurveTo(10 * u, -16 * u, -26 * u, -12 * u, -30 * u, 14 * u); g.stroke(); line([[-30, 14], [-38, 8]], 3); line([[-30, 14], [-36, 22]], 3); g.globalAlpha = 0.6; line([[30, -4], [44, -26]], 0.8); line([[30, -4], [46, -14]], 0.8); for (let k = 0; k < 5; k++) line([[16 - k * 9, -6], [14 - k * 9, 12]], 1); break;
    case 'worm': g.globalAlpha = 0.9; g.lineWidth = 7 * DPR; g.beginPath(); for (let x = -40; x <= 40; x += 2) g.lineTo(x * u, Math.sin(x / 9) * 10 * u); g.stroke(); g.globalAlpha = 0.5; for (let x = -38; x <= 38; x += 5) line([[x, Math.sin(x / 9) * 10 - 6], [x, Math.sin(x / 9) * 10 + 6]], 0.8); break;
    default: { // fish: proportions from size, armour and swimming
      const L = Math.min(44, 26 + Math.log1p(s.L || 5) * 5), H = L * (0.26 + 0.3 * (s.armour || 0) + 0.12 * (1 - Math.min(1, (s.swim || 0) / 20)));
      const grd = g.createLinearGradient(-L * u, 0, L * u, 0); grd.addColorStop(0, c); grd.addColorStop(1, '#0b1418');
      g.fillStyle = grd; g.beginPath(); g.moveTo(L * u, 0); g.bezierCurveTo(L * 0.6 * u, -H * 1.1 * u, -L * 0.6 * u, -H * u, -L * 0.75 * u, 0); g.bezierCurveTo(-L * 0.6 * u, H * u, L * 0.6 * u, H * 1.1 * u, L * u, 0); g.fill();
      g.beginPath(); g.moveTo(-L * 0.7 * u, 0); g.lineTo(-L * 1.05 * u, -H * 0.9 * u); g.lineTo(-L * 0.95 * u, 0); g.lineTo(-L * 1.05 * u, H * 0.9 * u); g.closePath(); g.fill();
      g.fillStyle = '#05090b'; disc(L * 0.62, -H * 0.18, Math.max(1.6, H * 0.14 * (0.5 + (s.vision || 0))), undefined, 1);
    }
  }
  if (s.toxic > 0.05) { g.setTransform(1, 0, 0, 1, w / 2, h / 2); g.strokeStyle = '#ef8f8f'; g.globalAlpha = 0.6; g.setLineDash([2 * DPR, 3 * DPR]); g.lineWidth = DPR; g.beginPath(); g.ellipse(0, 0, 46 * u, 40 * u, 0, 0, 7); g.stroke(); }
}
lazy('#vis-bodies', () => {
  const box = el('div', { class: 'cards' });
  for (const s of S.species) {
    const tis = (s.tis || []).map((v, i) => [v, i]).filter(x => x[0] > 0.01);
    const b = el('button', { class: 'card', style: `--c:${s.c}`, 'aria-label': `${s.name}, field notes` },
      `<canvas class="glyph"></canvas><i>${esc(s.name)}</i><small>${fmt(s.members)} alive · gen ${fmt(s.gen)}</small><small>${PLAN[s.plan] || s.plan}${s.sessile ? '' : ` · ${fmt(s.L, 1)} cm`}</small><div class="bars" title="tissue make-up">${tis.map(([v, i]) => `<span style="flex:${v};background:${TISC[i]}" title="${TIS[i]} ${(v * 100).toFixed(0)}%"></span>`).join('')}</div>`);
    b.addEventListener('click', () => notes(s));
    box.append(b);
  }
  $('#vis-bodies').append(box);
  requestAnimationFrame(() => $$('.card', box).forEach((c, i) => sketch($('canvas', c), S.species[i])));
});
function notes(s) {
  const modes = Object.entries(s.modes || {}).sort((a, b) => b[1] - a[1]), tot = modes.reduce((a, m) => a + m[1], 0) || 1;
  const tis = (s.tis || []).map((v, i) => [v, i]).filter(x => x[0] > 0.01).sort((a, b) => b[0] - a[0]);
  $('#notes-b').innerHTML = `<p class="num">Field notes · lineage ${s.id}</p><h3 id="notes-t" style="color:${s.c}">${esc(s.name)}</h3>
    <p>${s.sessile ? `A ${PLAN[s.plan] || 'sessile animal'}: fixed in place, it feeds, grows and spreads where it settled.` : `A ${PLAN[s.plan] || 'mobile animal'} of ${fmt(s.L, 1)} cm, moving at up to ${fmt(s.swim, 0)} cm/s.`} ${fmt(s.members)} alive in the real tank after ${fmt(s.gen)} generations.</p>
    <div class="kv"><div><b>${fmt(s.diet, 2)}</b><small>diet (0 plants, 1 animals)</small></div><div><b>${fmt(s.armour, 2)}</b><small>armour</small></div><div><b>${fmt(s.toxic, 2)}</b><small>toxicity</small></div><div><b>${fmt(s.vision, 2)}</b><small>visual acuity</small></div><div><b>${fmt(s.organs, 1)}</b><small>organs per body</small></div><div><b>${fmt(s.syn)}</b><small>synapses per brain</small></div>
    ${s.lh ? `<div><b>${fmt(s.lh.batch, 1)}</b><small>eggs per batch (log)</small></div><div><b>${fmt(s.lh.pld, 1)}</b><small>larval days</small></div><div><b>${fmt(s.lh.care, 2)}</b><small>parental care</small></div>` : ''}</div>
    ${tis.length ? `<p><b>Built of:</b> ${tis.map(([v, i]) => `${TIS[i]} ${(v * 100).toFixed(0)}%`).join(', ')}.</p>` : ''}
    ${modes.length ? `<p><b>Right now:</b> ${modes.slice(0, 5).map(([m, n]) => `${(n / tot * 100).toFixed(0)}% ${m}`).join(', ')}.</p>` : ''}`;
  const sh = $('#notes'); sh.hidden = false; $('.x', sh).focus();
}
$('#notes').addEventListener('click', e => { if (e.target.id === 'notes' || e.target.classList.contains('x')) $('#notes').hidden = true; });
addEventListener('keydown', e => { if (e.key === 'Escape') $('#notes').hidden = true; });

// ------------------------------------------------------------------ III. minds: the real evolved network of one animal, firing
lazy('#vis-minds', () => {
  const B = S.brain; if (!B) return;
  const cv = $('#vis-minds canvas'), g = cv.getContext('2d');
  $('#braincap').textContent = `${B.name} · ${B.N} neurons · ${B.src.length} synapses · evolved, not designed`;
  $('#brainnote').textContent = `This is the actual wiring of one ${B.name} in the real tank: ${B.nIn} sensory inputs on the left, ${B.N - B.nIn - B.nOut} hidden neurons, and ${B.nOut} outputs on the right (drives like forage, flee and mate, plus muscle and colour commands). Pulses travel along synapses with real weights.`;
  const nIn = B.nIn, nOut = B.nOut, nH = B.N - nIn - nOut;
  let pos = [];
  const layout = () => {
    const w = cv.width = cv.clientWidth * DPR, h = cv.height = cv.clientHeight * DPR; pos = [];
    for (let i = 0; i < B.N; i++) {
      if (i < nIn) pos.push([w * 0.08, h * (0.06 + 0.88 * i / Math.max(1, nIn - 1))]);
      else if (i < nIn + nH) { const k = i - nIn, a = k * 2.399, r = Math.sqrt((k + 0.5) / nH) * Math.min(w, h) * 0.3; pos.push([w * 0.5 + Math.cos(a) * r, h * 0.5 + Math.sin(a) * r]); }
      else pos.push([w * 0.92, h * (0.06 + 0.88 * (i - nIn - nH) / Math.max(1, nOut - 1))]);
    }
  };
  // outputs are indexed after inputs+hidden in the exported net; map exported ids into that order
  layout(); new ResizeObserver(layout).observe(cv);
  const act = B.a.map(v => +v || 0), pulses = [];
  const loop = t => {
    const w = cv.width, h = cv.height; g.clearRect(0, 0, w, h);
    for (let k = 0; k < B.src.length; k++) {
      const a = pos[B.src[k]], b = pos[B.dst[k]]; if (!a || !b) continue; const wt = B.w[k];
      g.strokeStyle = wt > 0 ? 'rgba(143,193,216,' : 'rgba(232,171,132,'; g.strokeStyle += Math.min(0.5, 0.05 + Math.abs(wt) * 0.06) + ')';
      g.lineWidth = Math.min(2.2, 0.4 + Math.abs(wt) * 0.25) * DPR; g.beginPath(); g.moveTo(a[0], a[1]);
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.08; g.quadraticCurveTo(mx, my, b[0], b[1]); g.stroke();
    }
    if (!reduced && Math.random() < 0.5) { const k = Math.random() * B.src.length | 0; pulses.push({ k, t: 0, s: 0.008 + Math.random() * 0.012 }); act[B.src[k]] = 1; }
    for (let i = pulses.length - 1; i >= 0; i--) {
      const p = pulses[i]; p.t += p.s * 2; if (p.t >= 1) { act[B.dst[p.k]] = Math.min(1, act[B.dst[p.k]] + 0.5); pulses.splice(i, 1); continue; }
      const a = pos[B.src[p.k]], b = pos[B.dst[p.k]]; if (!a || !b) continue;
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.08, u = p.t, x = (1 - u) ** 2 * a[0] + 2 * (1 - u) * u * mx + u * u * b[0], y = (1 - u) ** 2 * a[1] + 2 * (1 - u) * u * my + u * u * b[1];
      g.fillStyle = B.w[p.k] > 0 ? '#cfe9ef' : '#f3c9ad'; g.beginPath(); g.arc(x, y, 2 * DPR, 0, 7); g.fill();
    }
    for (let i = 0; i < B.N; i++) {
      const [x, y] = pos[i]; act[i] *= 0.97; const type = i < nIn ? 0 : i < nIn + nH ? 1 : 2;
      g.fillStyle = ['#e7d48c', '#c8a2e0', '#a9cc8d'][type]; g.globalAlpha = 0.35 + 0.65 * act[i];
      g.beginPath(); g.arc(x, y, (type === 1 ? 3.2 : 2.6) * DPR * (1 + act[i] * 0.6), 0, 7); g.fill(); g.globalAlpha = 1;
    }
    g.font = `${10 * DPR}px "IBM Plex Mono"`; g.fillStyle = 'rgba(223,232,230,.5)'; g.textAlign = 'right';
    const seen = new Set();
    B.outNames.forEach((n, i) => { if (seen.has(n) && n.includes('.')) return; seen.add(n); const p = pos[nIn + nH + i]; if (p) g.fillText(n.replace('MUS.act', 'muscle').replace('CHR.display', 'colour'), p[0] - 8 * DPR, p[1] + 3 * DPR); });
    g.textAlign = 'left'; g.fillText('senses', pos[0][0] - 4 * DPR, pos[0][1] - 10 * DPR);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
});

// ------------------------------------------------------------------ IV. chemistry: the nitrogen loop, with the tank's current values
lazy('#vis-chem', () => {
  const last = k => { const a = S.chem.s[k]; return a ? a[a.length - 1] : null; };
  const nodes = [
    ['Animals', 'excrete', 300, 70, '#e3b3c8', `${fmt(T.animals)} alive`],
    ['Ammonium', 'NH₄⁺', 520, 170, '#e7d48c', `${fmt(last('NH4'), 2)} µM`],
    ['Nitrite → nitrate', 'nitrifying bacteria', 470, 330, '#a9cc8d', `NO₃ ${fmt(last('NO3'), 0)} µM`],
    ['Plants, corals', 'uptake by photosynthesis', 230, 360, '#7fcfc4', `PO₄ ${fmt(last('PO4'), 1)} µM left`],
    ['Detritus', 'sinks', 70, 260, '#e8ab84', 'buried, digested'],
    ['Sediment', 'remineralises', 90, 120, '#b9a58a', 'releases NH₄⁺, PO₄'],
  ];
  const W = 600, H = 440, arcs = [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [0, 4], [4, 5], [5, 1]];
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Nitrogen cycle of the tank"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0L10,5L0,10z" fill="rgba(143,193,216,.6)"/></marker></defs>`;
  for (const [a, b] of arcs) { const A = nodes[a], B = nodes[b], dx = B[2] - A[2], dy = B[3] - A[3], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, mx = (A[2] + B[2]) / 2 - uy * 30, my = (A[3] + B[3]) / 2 + ux * 30;
    svg += `<path class="flow" d="M${A[2] + ux * 48},${A[3] + uy * 26} Q${mx},${my} ${B[2] - ux * 52},${B[3] - uy * 28}" marker-end="url(#ah)"/>`; }
  for (const [n, s, x, y, c, v] of nodes) svg += `<g class="node"><rect x="${x - 70}" y="${y - 28}" width="140" height="56" rx="12" style="stroke:${c}55"/><circle cx="${x - 56}" cy="${y - 13}" r="4" fill="${c}"/><text x="${x - 46}" y="${y - 9}">${n}</text><text class="s" x="${x - 58}" y="${y + 9}">${s}</text><text class="s" x="${x - 58}" y="${y + 21}" style="fill:${c}">${v}</text></g>`;
  $('#vis-chem').innerHTML = svg + '</svg>';
});

// ------------------------------------------------------------------ V. history: stacked populations of every lineage through all the days
lazy('#vis-history', () => {
  const cv = $('#vis-history canvas'), g = cv.getContext('2d'), P = S.pop.length > 2 && S.pop[1].t - S.pop[0].t > 300 ? S.pop.slice(1) : S.pop;   // drop the lone day-0 census before a gap
  const ids = [...new Set(P.flatMap(p => Object.keys(p.c)))].sort((a, b) => (+a) - (+b));
  const tot = P.map(p => Object.values(p.c).reduce((a, b) => a + b, 0)), maxT = Math.max(...tot), t0 = P[0].t, t1 = P[P.length - 1].t;
  let hover = -1, prog = reduced ? 1 : 0;
  const draw = () => {
    const w = cv.width = cv.clientWidth * DPR, h = cv.height = cv.clientHeight * DPR, pad = 26 * DPR, H = h - pad;
    const X = t => (t - t0) / (t1 - t0) * w, Y = v => H - Math.sqrt(v / maxT) * (H - 8 * DPR);
    const nShow = Math.max(2, Math.ceil(P.length * prog)), base = new Float64Array(P.length);
    for (const id of ids) {
      g.beginPath(); let started = false;
      for (let i = 0; i < nShow; i++) { const v = base[i] + (P[i].c[id] || 0), x = X(P[i].t), y = Y(v); started ? g.lineTo(x, y) : (g.moveTo(x, y), started = true); }
      for (let i = nShow - 1; i >= 0; i--) g.lineTo(X(P[i].t), Y(base[i]));
      g.closePath(); g.fillStyle = colorOf(id); g.globalAlpha = 0.82; g.fill();
      for (let i = 0; i < nShow; i++) base[i] += P[i].c[id] || 0;
    }
    g.globalAlpha = 1; g.fillStyle = 'rgba(223,232,230,.45)'; g.font = `${10.5 * DPR}px "IBM Plex Mono"`;
    for (let d = Math.ceil(t0 / 100) * 100; d <= t1; d += 100) { const x = X(d); g.fillRect(x, H, DPR, (d % 500 ? 2 : 5) * DPR); if (d % 200 === 0 && x > 30 * DPR && x < w - 30 * DPR) { g.textAlign = 'center'; g.fillText(`day ${fmt(d)}`, x, h - 6 * DPR); } }
    if (hover >= 0) { const x = X(P[hover].t); g.fillStyle = 'rgba(223,232,230,.7)'; g.fillRect(x, 0, DPR, H); }
  };
  const read = i => {
    const p = P[i], top = Object.entries(p.c).sort((a, b) => b[1] - a[1]).slice(0, 4), n = tot[i];
    $('#histread').innerHTML = `<b>Day ${fmt(p.t)}</b> · ${fmt(n)} animals · ${Object.keys(p.c).length} lineages${top.map(([id, v]) => `<i style="background:${colorOf(id)}"></i>${esc(nameOf(id))} ${fmt(v)}`).join('')}`;
  };
  cv.addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(), t = t0 + (e.clientX - r.left) / r.width * (t1 - t0); hover = P.findIndex(p => p.t >= t); if (hover < 0) hover = P.length - 1; read(hover); draw(); });
  cv.addEventListener('pointerleave', () => { hover = -1; read(P.length - 1); draw(); });
  read(P.length - 1);
  $('#ch-history .copy').append(el('p', { class: 'aside' }, `The detailed census begins at day ${fmt(t0)}; the tank's earlier days survive as lab-notebook entries and archived saves. Move across the chart to read any day.`));
  const grow = () => { prog = Math.min(1, prog + 0.012); draw(); if (prog < 1) requestAnimationFrame(grow); };
  grow(); new ResizeObserver(draw).observe(cv);
  // sparklines: water quality through history
  const sp = [['T', 'temperature', '°C', 1, '#e8ab84'], ['O2', 'oxygen', 'µM', 0, '#8fc1d8'], ['pH', 'pH', '', 2, '#a9cc8d'], ['NO3', 'nitrate', 'µM', 0, '#e7d48c']];
  $('#sparks').innerHTML = sp.map(([k, n]) => `<div><small>${n}</small><b data-k="${k}"></b><canvas data-k="${k}"></canvas></div>`).join('');
  for (const [k, , u, d, c] of sp) {
    const a = S.chem.s[k]; if (!a) continue; const cvs = $(`#sparks canvas[data-k="${k}"]`), gg = cvs.getContext('2d');
    const w = cvs.width = cvs.clientWidth * DPR, h = cvs.height = cvs.clientHeight * DPR, v = a.filter(Number.isFinite), lo = Math.min(...v), hi = Math.max(...v);
    gg.strokeStyle = c; gg.lineWidth = 1.2 * DPR; gg.beginPath(); a.forEach((y, i) => { const X = i / (a.length - 1) * w, Y = h - 2 - (y - lo) / (hi - lo || 1) * (h - 4); i ? gg.lineTo(X, Y) : gg.moveTo(X, Y); }); gg.stroke();
    $(`#sparks b[data-k="${k}"]`).textContent = `${fmt(a[a.length - 1], d)} ${u}`;
  }
});

// ------------------------------------------------------------------ VI. the lab: preregistered tests and the full notebook
lazy('#vis-lab', () => {
  $('#kinds').innerHTML = Object.entries(S.lab.kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<span style="border-color:${KIND[k]?.[1] || 'var(--hair)'}55"><b>${n}</b>${KIND[k]?.[0] || k}</span>`).join('');
  $('#tests').innerHTML = S.lab.tests.map(t => {
    const seeds = t.seeds || [], v = (t.verdict || '').toLowerCase(), col = /pass/.test(v) ? '#a9cc8d' : /fail/.test(v) ? '#e8ab84' : '#8fc1d8';
    return `<div class="test"><header><b>${esc(t.T)} · ${esc(t.name)}</b><span class="vb" style="color:${col};border-color:${col}66">${esc(t.verdict || 'running')}</span></header><p>${esc(t.q)}</p><div class="seeds" title="seeds: passed, failed, running">${seeds.map(s => `<i class="${s === 'pass' || s === true ? 'p' : s === 'fail' || s === false ? 'f' : 'r'}"></i>`).join('')}</div></div>`;
  }).join('');
  const chips = $('#nbchips'), list = $('#nb'), q = $('#nbq');
  let filt = 'all';
  const kinds = ['all', ...Object.keys(S.lab.kinds)];
  chips.innerHTML = kinds.map(k => `<button role="tab" data-k="${k}" class="${k === 'all' ? 'on' : ''}">${k === 'all' ? 'all' : KIND[k]?.[0] || k}</button>`).join('');
  const render = () => {
    const s = q.value.trim().toLowerCase();
    list.innerHTML = [...S.lab.notebook].reverse().filter(e => (filt === 'all' || e.kind === filt) && (!s || (e.title + e.text + e.verdict).toLowerCase().includes(s))).map(e => {
      const [lab, col] = KIND[e.kind] || [e.kind, 'var(--faint)'];
      return `<li><details><summary><span class="n">${e.n}</span><span class="t">${esc(e.title)}</span><span class="k" style="color:${col};border-color:${col}66">${lab}</span></summary><p>${esc(e.text)}<em>${esc(e.verdict)} · ${esc(e.date)}</em></p></details></li>`;
    }).join('') || '<li style="padding:14px;color:var(--faint)">No entries match.</li>';
  };
  chips.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; filt = b.dataset.k; $$('button', chips).forEach(x => x.classList.toggle('on', x === b)); render(); });
  q.addEventListener('input', render); render();
});

// ------------------------------------------------------------------ VII. habitats: three coupled sections, front to back
lazy('#vis-hab', () => {
  const W = 600, H = 400, secs = [['Lagoon', 'open sand · 0 rock cells', '#e7d48c', 0.18], ['Crest', 'rock reef · 495 rock cells', '#7fcfc4', 0.62], ['Back reef', 'pumps, skimmer, sump · 284 rock cells', '#8fc1d8', 0.38]];
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Three habitats coupled by water exchange">`;
  secs.forEach(([n, s, c, rock], i) => {
    const x0 = 40 + i * 60, y0 = 40 + i * 70, w = 380, h = 130, sk = 60;
    svg += `<g opacity="${1 - i * 0.12}"><path d="M${x0},${y0} l${w},0 l${sk},${-30} l${-w},0z" fill="${c}10" stroke="${c}55"/><rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="rgba(5,9,11,.75)" stroke="${c}66" rx="2"/>`;
    // sand + rock profile from the section's rock share
    let d = `M${x0},${y0 + h} `; for (let k = 0; k <= 40; k++) { const x = x0 + k / 40 * w, hump = rock * h * 0.75 * Math.exp(-(((k / 40) - 0.55) ** 2) / 0.05) + 8 + 4 * Math.sin(k * 1.7 + i); d += `L${x},${y0 + h - hump} `; } d += `L${x0 + w},${y0 + h}z`;
    svg += `<path d="${d}" fill="${c}33" stroke="${c}88"/><text class="hablab" x="${x0 + 14}" y="${y0 + 26}">${n}</text><text class="habnum" x="${x0 + 14}" y="${y0 + 44}">${s}</text></g>`;
    if (i < 2) svg += `<path class="flow" d="M${x0 + w + 20},${y0 + 60} q 40,10 ${30},${70}"/>`;
  });
  svg += `<text class="habnum" x="${W - 10}" y="${H - 8}" text-anchor="end">eddy exchange between sections · Kh 3×10⁻⁴</text></svg>`;
  $('#vis-hab').innerHTML = svg;
  $('#habnote').textContent = 'Each habitat has its own water, chemistry, light and community; water and plankton leak between them by eddy diffusion, and animals can swim across. In a 60-day test the lagoon and crest communities diverged from a shared founding.';
});

// ------------------------------------------------------------------ VIII. the machine
lazy('#vis-machine', () => {
  $('#stack').innerHTML = [[fmt(C.loc), 'lines of code'], [fmt(C.commits), 'commits'], [fmt(S.lab.total), 'lab notebook entries'], [fmt(C.params), 'model parameters'], [fmt(T.day), 'reef days simulated'], ['0', 'libraries in the simulation']].map(([b, s]) => `<div><b>${b}</b><small>${s}</small></div>`).join('');
  const N2 = [['Engine', 'headless Node, around the clock', 20, 40], ['Simulation core', 'physics · chemistry · genes · brains', 300, 40], ['Snapshots', 'checksummed saves, golden digests', 20, 180], ['Observatory', 'dashboards, lab view, live data', 300, 180], ['Renderer', 'WebGL2, 3D bodies from genes', 20, 320], ['Lab', 'preregistered tests, 5 seeds each', 300, 320]];
  let svg = `<svg viewBox="0 0 560 420" role="img" aria-label="System architecture">`;
  for (const [a, b] of [[0, 1], [1, 2], [1, 3], [2, 4], [3, 5], [1, 5], [2, 3]]) { const A = N2[a], B = N2[b]; svg += `<path class="flow" d="M${A[2] + 120},${A[3] + 28} L${B[2] + 120},${B[3] + 28}"/>`; }
  for (const [n, s, x, y] of N2) svg += `<g class="node"><rect x="${x}" y="${y}" width="240" height="56" rx="12"/><text x="${x + 14}" y="${y + 24}">${n}</text><text class="s" x="${x + 14}" y="${y + 42}">${s}</text></g>`;
  $('#vis-machine').innerHTML = svg + '</svg>';
  $('#footstack').textContent = `${fmt(C.loc)} lines of JavaScript, no frameworks or physics libraries. WebGL2 renderer, headless Node engine, ${fmt(C.commits)} commits from ${C.first} to ${C.last}.`;
});
$('#built').textContent = `Figures from the real tank's save of ${S.built}: day ${fmt(T.day, 1)}, generation ${T.gen}.`;
