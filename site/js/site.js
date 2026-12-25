// Halocline public site: a narrated, scroll-driven story built from the real tank's data (data/story.json).
import { Ambient } from './audio.js?v=bc17ff71';
import { PLAN, TIS, TISC, sketch } from './bodies.js?v=a5fccebe';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (html) e.innerHTML = html; return e; };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (v, d = 0) => v == null ? '–' : (+v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DPR = Math.min(2, devicePixelRatio || 1);
const KIND = { pass: ['passed', '#a9cc8d'], fail: ['failed', '#e8ab84'], bug: ['bug fixed', '#e3b3c8'], finding: ['finding', '#8fc1d8'], partial: ['partial', '#e7d48c'], open: ['open', '#c8a2e0'], abandoned: ['abandoned', 'rgba(223,232,230,.62)'] };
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
const lazy = (sel, fn) => { const o = new IntersectionObserver(es => { if (es[0].isIntersecting) { o.disconnect(); fn(); } }, { rootMargin: '100% 0px' }); o.observe($(sel)); };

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
// the film: a 5-minute narrated cut of the same story; pauses the tour and the ambient bed while it plays
const filmS = $('#filmsheet'), filmV = $('#filmv');
const closeFilm = () => { filmV.pause(); filmS.hidden = true; };
$('#film').addEventListener('click', () => {
  if (sound.on) sound.set(false);
  if (!filmV.src) filmV.src = matchMedia('(max-width: 760px)').matches ? 'media/film-720.mp4?v=7b490866' : 'media/film-1080.mp4?v=bd153814';
  filmS.hidden = false; filmV.play().catch(() => {}); $('.x', filmS).focus();
});
filmS.addEventListener('click', e => { if (e.target === filmS || e.target.classList.contains('x')) closeFilm(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !filmS.hidden) closeFilm(); });

// ------------------------------------------------------------------ hero
const T = S.tank, C = S.code;
$('#herofacts').innerHTML = `<p class="heronote"><i aria-hidden="true"></i>The real tank ran for ${fmt(T.day)} days and ${fmt(T.gen)} generations, ending with ${fmt(T.animals)} animals in ${fmt(S.species.length)} lineages, every gram of nitrogen accounted for. Nothing here was animated or designed.</p>`;
// the hero: the visitor's own tank, simulated live in their browser; phones, low-power machines and data savers get the recorded reel first
const tankF = $('#tank'), reel = $('#reel'), label = $('#tanklabel');
const gl2 = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();
const weak = !gl2 || navigator.connection?.saveData || (navigator.hardwareConcurrency || 8) < 4 || matchMedia('(max-width: 760px), (pointer: coarse)').matches;
const startLive = () => {
  reel.pause(); $('#golive').hidden = true; tankF.hidden = false; tankF.src = 'tank/showcase.html?embed' + (weak ? '&lite' : '');
  label.textContent = 'Your tank · simulated live in this browser';
  addEventListener('message', function once(e) { if (e.data?.halocline) { tankF.classList.add('ready'); setTimeout(() => { reel.hidden = true; }, 1700); removeEventListener('message', once); } });
  setTimeout(() => tankF.classList.add('ready'), 9000);   // the tank reports after ~10 s; reveal anyway once it has had time to render
};
const playReel = () => { reel.src = matchMedia('(max-width: 760px)').matches ? 'media/reel-540.mp4?v=549be180' : 'media/reel-720.mp4?v=de4cfeec'; reel.play().catch(() => {}); label.textContent = 'Recorded footage of the real tank'; };
// reduced motion: nothing moves until the visitor asks (the poster stays; "Play motion" or "Run a live tank" starts it)
if (reduced) { $('#golive').hidden = !gl2; label.textContent = 'A still of the real tank'; }
else if (!gl2) { playReel(); label.textContent = 'Recorded footage of the real tank · live tank needs WebGL2'; }
else if (weak) { playReel(); $('#golive').hidden = false; }
else startLive();
$('#golive').addEventListener('click', startLive);
// pause the tank while the hero is off screen (it shares the page's main thread), resume when it returns
// the hero's motion can be paused by the visitor (WCAG 2.2.2); reduced-motion visitors start paused
const motion = $('#motion'); let still = reduced;
const setMotion = v => {
  still = v; motion.setAttribute('aria-pressed', v); motion.textContent = v ? 'Play motion' : 'Pause motion';
  if (!v && tankF.hidden && !reel.src) { if (gl2 && !weak) startLive(); else playReel(); }
  tankF.contentWindow?.postMessage({ haloclineCmd: v ? 'pause' : 'play' }, '*'); v ? reel.pause() : reel.src && !reel.hidden && reel.play().catch(() => {});
};
setMotion(still);
motion.addEventListener('click', () => setMotion(!still));
$('#golive').addEventListener('click', () => setMotion(false));
new IntersectionObserver(es => { if (document.fullscreenElement) return; const vis = es[0].isIntersecting && !still; tankF.contentWindow?.postMessage({ haloclineCmd: vis ? 'play' : 'pause' }, '*'); vis ? reel.src && !reel.hidden && reel.play().catch(() => {}) : reel.pause(); }, { threshold: 0.02 }).observe($('#hero'));
// the tank in the hero is the visitor's own; it reports its numbers to the page
const mine = {};
addEventListener('message', e => {
  const d = e.data; if (!d || !d.halocline) return;
  Object.assign(mine, d); if (still) tankF.contentWindow?.postMessage({ haloclineCmd: 'pause' }, '*');
  $('#mine').hidden = false; $('#m-day').textContent = fmt(d.day, 1); $('#m-fish').textContent = fmt(d.fish); $('#m-sp').textContent = fmt(d.species); $('#m-gen').textContent = fmt(d.gen);
});
const watch = () => { document.body.classList.add('watching'); scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }); };
$('#gotank').addEventListener('click', () => { if (tankF.hidden) startLive(); setMotion(false); watch(); });
// fullscreen whatever the hero is showing: the live tank, or the recorded footage on phones (the hidden tank frame was a black screen)
$('#fulltank').addEventListener('click', () => {
  if (tankF.hidden && !reel.src) playReel();
  const el = tankF.hidden ? reel : tankF;
  if (el.requestFullscreen) el.requestFullscreen().catch(() => {}); else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen(); else if (el.webkitEnterFullscreen) el.webkitEnterFullscreen();
  if (el === reel) reel.play().catch(() => {});
});
// in fullscreen the tank must keep drawing: reveal it and resume it (a pause sent while it resized left the canvas black)
document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement === tankF) { tankF.classList.add('ready'); tankF.contentWindow?.postMessage({ haloclineCmd: 'play' }, '*'); } });
addEventListener('scroll', () => { if (scrollY > 80) document.body.classList.remove('watching'); }, { passive: true });
addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('watching')) document.body.classList.remove('watching'); });   // watch mode: Esc brings the text back

// ------------------------------------------------------------------ live status of the real tank (a public read-only feed, when the owner turns it on)
(async () => {
  const L = $('#live');
  try {
    const r = await fetch('live/status.json', { cache: 'no-store' }); if (!r.ok) throw 0;
    const st = await r.json(), age = (Date.now() - st.at) / 60000;
    if (age < 30) { L.classList.add('on'); $('span', L).textContent = `Real tank live · day ${fmt(st.day)}`; L.title = `The real tank, updated ${Math.max(1, Math.round(age))} min ago`; return; }
    throw 0;
  } catch {
    L.classList.add('off'); $('span', L).textContent = `Real tank · archived at day ${fmt(T.day)}`; L.title = `The real tank ran to day ${fmt(T.day)} and was archived on 21 December 2026; the tank above runs live in your browser`;
  }
})();

// ------------------------------------------------------------------ the young reef: the v3 tank's live feed (badge + chapter VII panel)
(async () => {
  try {
    const r = await fetch('live/v3.json', { cache: 'no-store' }); if (!r.ok) return;
    const v = await r.json(), live = (Date.now() - v.at) / 60000 <= 30;   // a stale feed is the archived tank: show its last figures, marked as such
    const B = $('#live2'); $('span', B).textContent = `Young reef · day ${v.day < 10 ? v.day.toFixed(1) : fmt(v.day)}`; B.hidden = !live;
    $('#young .tbar span').textContent = live ? 'the young reef · live' : 'the young reef · archived';
    const waiting = live && v.day < v.predatorsDay;
    $('#ytext').innerHTML = `${live ? 'Day' : 'Archived at day'} <b>${v.day < 10 ? v.day.toFixed(1) : fmt(v.day)}</b> · <b>${v.lineages}</b> of ${v.founders} founding lineages ${live ? 'alive' : 'survived'} · <b>${fmt(v.animals)}</b> animals`;
    $('#ynote').textContent = `A second tank, founded on ${new Date(v.founded + 'T12:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric' })} with ${v.founders} lineages across these three habitats, each species given the same founding biomass. ` +
      (waiting ? `Predators are held back until day ${v.predatorsDay}, so ${v.founders - v.lineages > 0 ? 'some founders are still waiting' : 'all are present'}. ` : '') +
      (live ? 'Test tanks lost about two thirds of their lineages in two months; which ones survive here is being decided now.' : `It ran until both tanks were archived on 21 December 2026; the line shows how many founding lineages were still alive, day by day.`);
    const h = v.hist, d1 = Math.max(10, h.at(-1)[0]), y1 = v.founders;
    const X = d => 2 + 296 * d / d1, Y = n => 66 - 60 * n / y1, pts = h.map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ');
    $('#ychart').innerHTML = `<line x1="2" x2="298" y1="${Y(v.founders)}" y2="${Y(v.founders)}" stroke="#ffffff" stroke-opacity=".12" stroke-dasharray="3 4"/>
      <text x="298" y="${Y(v.founders) + 9}" text-anchor="end" fill="#8a908f" font-size="8" font-family="JetBrains Mono">${v.founders} founders</text>
      ${h.length > 1 ? `<polyline fill="none" stroke="#8fc1d8" stroke-width="1.8" points="${pts}"/>` : ''}<circle cx="${X(h.at(-1)[0])}" cy="${Y(h.at(-1)[1])}" r="2.6" fill="#dfe8e6"/>
      <text x="2" y="69" fill="#8a908f" font-size="8" font-family="JetBrains Mono">day 0</text><text x="298" y="69" text-anchor="end" fill="#8a908f" font-size="8" font-family="JetBrains Mono">day ${Math.round(d1)}</text>`;
    $('#young').hidden = false;
  } catch {}
})();

// ------------------------------------------------------------------ I. the box: layers of the physical model, each with a small live trace
lazy('#vis-box', () => {
  const L = [
    ['Light', '#e7d48c', 'Sun and moon, attenuated by depth, plankton and dissolved matter. Corals and algae photosynthesise on a P-I curve.', 'light'],
    ['Water', '#8fc1d8', 'A current field driven by pumps and convection; heat, salt and every solute carried cell by cell.', 'flow'],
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
    ${modes.length ? `<p><b>At the last save:</b> ${modes.slice(0, 5).map(([m, n]) => `${(n / tot * 100).toFixed(0)}% ${m}`).join(', ')}.</p>` : ''}`;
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
    g.font = `${10 * DPR}px "JetBrains Mono"`; g.fillStyle = 'rgba(223,232,230,.5)'; g.textAlign = 'right';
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
  let svg = `<svg viewBox="-24 -6 ${W + 48} ${H + 12}" role="img" aria-label="Nitrogen cycle of the tank"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0L10,5L0,10z" fill="rgba(143,193,216,.6)"/></marker></defs>`;
  for (const [a, b] of arcs) { const A = nodes[a], B = nodes[b], dx = B[2] - A[2], dy = B[3] - A[3], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, mx = (A[2] + B[2]) / 2 - uy * 30, my = (A[3] + B[3]) / 2 + ux * 30;
    svg += `<path class="flow" d="M${A[2] + ux * 48},${A[3] + uy * 26} Q${mx},${my} ${B[2] - ux * 52},${B[3] - uy * 28}" marker-end="url(#ah)"/>`; }
  for (const [n, s, x, y, c, v] of nodes) svg += `<g class="node"><rect x="${x - 86}" y="${y - 30}" width="172" height="62" rx="12" style="stroke:${c}55"/><circle cx="${x - 70}" cy="${y - 13}" r="4" fill="${c}"/><text x="${x - 60}" y="${y - 9}">${n}</text><text class="s" x="${x - 72}" y="${y + 9}">${s}</text><text class="s v" x="${x - 72}" y="${y + 24}" style="fill:${c}">${v}</text></g>`;
  $('#vis-chem').innerHTML = svg + '</svg>' + `<ul class="mlist">${nodes.map(([n, s, x, y, c, v]) => `<li><i style="background:${c}"></i><b>${n}</b><span>${s}</span><code style="color:${c}">${v}</code></li>`).join('')}</ul>`;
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
    g.globalAlpha = 1; g.fillStyle = 'rgba(223,232,230,.45)'; g.font = `${10.5 * DPR}px "JetBrains Mono"`;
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
    const seeds = t.seeds || [], v = (t.verdict || '').toLowerCase(), col = /accepted|pass/.test(v) ? '#a9cc8d' : /not shown|fail/.test(v) ? '#e8ab84' : /not run/.test(v) ? '#8a908f' : '#8fc1d8';
    return `<div class="test"><header><b>${esc(t.T)} · ${esc(t.name)}</b><span class="vb" style="color:${col};border-color:${col}66">${esc(t.verdict || 'running')}</span></header><p>${esc(t.q)}</p><div class="seeds" title="seeds: passed, failed, running">${seeds.map(s => { const st = s && typeof s === 'object' ? (s.finished ? (s.pass ? 'p' : 'f') : 'r') : s === 'pass' || s === true ? 'p' : s === 'fail' || s === false ? 'f' : 'r'; return `<i class="${st}"></i>`; }).join('')}</div></div>`;
  }).join('');
  // M11: whole-tank rates against reef field measurements, fails shown as fails
  const R = S.lab.real;
  if (R) {
    const unit = u => ({ 'kg CaCO3 m-2 yr-1': 'kg CaCO₃ per m² per year', 'g C m-2 d-1': 'g carbon per m² per day', '-': '' })[u] ?? u;
    const pr = R.rows.find(r => r.q === 'Production : respiration');
    $('#real').classList.add('term');
    $('#real').innerHTML = `<div class="tbar"><span>reality check · M11</span></div><h3>How close to a real reef?</h3><p class="rnote">The tank's whole-system rates against field measurements on coral reefs, per square metre of floor (${R.days} simulated days).</p>
<table><thead><tr><th>Rate</th><th>Halocline</th><th>Real reefs</th><th></th></tr></thead><tbody>${R.rows.map(r => { const c = r.status === 'PASS' ? '#a9cc8d' : r.status === 'FAIL' ? '#e8ab84' : '#8fc1d8';
      return `<tr><td>${esc(r.q)}<small>${esc(unit(r.unit))}</small></td><td class="m">${esc(r.model)}</td><td class="m">${esc(r.range.replace(' - ', ' to '))}</td><td><span class="vb" style="color:${c};border-color:${c}66">${r.status === 'PASS' ? 'in range' : r.status === 'FAIL' ? 'outside' : 'info'}</span></td></tr>`; }).join('')}</tbody></table>
${pr && +pr.model < 0.7 ? '<p class="rnote">It photosynthesises like a sandy reef flat but breathes like a well-fed aquarium: the animals burn more carbon than everything green fixes, and the keeper\'s food makes up the difference. The fix is on the list; the result stays on the page.</p>' : ''}`;
    $('#real').hidden = false;
  }
  const chips = $('#nbchips'), list = $('#nb'), q = $('#nbq');
  let filt = 'all';
  const kinds = ['all', ...Object.keys(S.lab.kinds)];
  chips.innerHTML = kinds.map(k => `<button type="button" aria-pressed="${k === 'all'}" data-k="${k}" class="${k === 'all' ? 'on' : ''}">${k === 'all' ? 'all' : KIND[k]?.[0] || k}</button>`).join('');
  const render = () => {
    const s = q.value.trim().toLowerCase();
    list.innerHTML = [...S.lab.notebook].reverse().filter(e => (filt === 'all' || e.kind === filt) && (!s || (e.title + e.text + e.verdict).toLowerCase().includes(s))).map(e => {
      const [lab, col] = KIND[e.kind] || [e.kind, 'var(--faint)'];
      return `<li><details><summary><span class="n">${e.n}</span><span class="t">${esc(e.title)}</span><span class="k" style="color:${col};border-color:${col}66">${lab}</span></summary><p>${esc(e.text)}<em>${esc(e.verdict)} · ${esc(e.date)}</em></p></details></li>`;
    }).join('') || '<li style="padding:14px;color:var(--faint)">No entries match.</li>';
  };
  chips.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; filt = b.dataset.k; $$('button', chips).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); render(); });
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
  $('#habnote').textContent = 'Each habitat has its own water, chemistry, light and community; water and plankton leak between them by eddy diffusion, and animals can swim across. In a 60-day test the lagoon and crest communities diverged from a shared founding (Bray-Curtis dissimilarity 0.49; coral biomass 337 g against 894 g), with the whole-tank mass ledger still balanced to 0.001 %.';
});

// ------------------------------------------------------------------ VIII. the machine
lazy('#vis-machine', () => {
  $('#stack').innerHTML = [[fmt(C.loc), 'lines of code'], [fmt(C.commits), 'commits'], [fmt(S.lab.total), 'lab notebook entries'], [fmt(C.params), 'model parameters'], [fmt(T.day), 'reef days simulated'], ['0', 'libraries in the simulation']].map(([b, s]) => `<div><b>${b}</b><small>${s}</small></div>`).join('');
  const N2 = [['Engine', 'headless Node, ran around the clock', 20, 40], ['Simulation core', 'physics · chemistry · genes · brains', 310, 40], ['Snapshots', 'checksummed saves, golden digests', 20, 180], ['Observatory', 'dashboards, lab view, live data', 310, 180], ['Renderer', 'WebGL2, 3D bodies from genes', 20, 320], ['Lab', 'preregistered tests, 5 seeds each', 310, 320]];
  let svg = `<svg viewBox="0 0 590 420" role="img" aria-label="System architecture">`;
  for (const [a, b] of [[0, 1], [1, 2], [1, 3], [2, 4], [3, 5], [1, 5], [2, 3]]) { const A = N2[a], B = N2[b]; svg += `<path class="flow" d="M${A[2] + 130},${A[3] + 28} L${B[2] + 130},${B[3] + 28}"/>`; }
  for (const [n, s, x, y] of N2) svg += `<g class="node"><rect x="${x}" y="${y}" width="260" height="56" rx="12"/><text x="${x + 14}" y="${y + 24}">${n}</text><text class="s" x="${x + 14}" y="${y + 42}">${s}</text></g>`;
  $('#vis-machine').innerHTML = svg + '</svg>' + `<ul class="mlist">${N2.map(([n, s]) => `<li><b>${n}</b><span>${s}</span></li>`).join('')}</ul>`;
  $('#footstack').textContent = `${fmt(C.loc)} lines of JavaScript, no frameworks or physics libraries. WebGL2 renderer, headless Node engine, ${fmt(C.commits)} commits from ${C.first} to ${C.last}.`;
});
$('#built').textContent = `Figures from the real tank's save of ${S.built}: day ${fmt(T.day, 1)}, generation ${T.gen}.`;

// keep keyboard focus inside an open dialog (field notes, film)
addEventListener('keydown', e => {
  if (e.key !== 'Tab') return;
  const d = [$('#notes'), $('#filmsheet')].find(x => x && !x.hidden); if (!d) return;
  const f = $$('button, [href], video, input, [tabindex]:not([tabindex="-1"])', d).filter(x => !x.disabled && x.offsetParent !== null);
  if (!f.length) return; const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  else if (!d.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
});
// dialogs hand keyboard focus back to whatever opened them when they close
for (const d of [$('#notes'), $('#filmsheet')]) {
  let opener = null;
  d.addEventListener('focusin', e => { if (!opener && e.relatedTarget && !d.contains(e.relatedTarget)) opener = e.relatedTarget; });
  new MutationObserver(() => { if (d.hidden && opener) { opener.focus({ preventScroll: true }); opener = null; } }).observe(d, { attributes: true, attributeFilter: ['hidden'] });
}
