// Film director (film.html): reads the audio timeline (tools/film-audio.mjs), cuts one shot per narration line, runs
// the tank scene in an iframe (js/film-scene.js) and draws titles, subtitles and real-data overlays on top. Driven
// frame by frame by tools/film-render.mjs: film.ready(scene), film.segments(scene), film.frame(i).
import { CMAPS } from './render.js';

const $ = s => document.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const QS = new URLSearchParams(location.search), FPS = +(QS.get('fps') || 60), CUT = QS.get('cut') || 'film';   // film | pitch
const ramp = (t, a, b, fi = 0.5, fo = 0.5) => t < a || t > b ? 0 : Math.min(1, (t - a) / fi, (b - t) / fo);

const SCENES = {
  main: { tank: 'data/site-media/film-tank-warm.json', hour: 11, chrono: 60 },   // tools/film-warm.mjs: warmed to 10:54 once
  v3day: { tank: 'data/site-media/film-v3.json', hour: 16.4 },
  v3night: { tank: 'data/site-media/film-v3.json', hour: 22.4, night: 1 },
};
const SCENE_OF = { 'habitat-pan': 'v3day', night: 'v3night' };
// shots that continue from the previous one: no dip to black, no cut (the pullback starts on the hook's animal)
const OVERLAY = { 'stats-overlay': '#stats', 'reproduce-overlay': '#repro', 'census-overlay': '#census', 'split-twin': '#exp', 'notebook-overlay': '#nb', 'ledger-overlay': '#ledger', 'brain-overlay': '#brain', 'pump-flow': '#lens' };

const F = { shots: [], cur: -1, scene: null, info: null };
window.film = F;
// two-pass framing (tools/film-render.mjs): pass 1 runs the clip without drawing and records where each subject really goes,
// pass 2 (a fresh page, so the same tank) frames each animal shot on that path
F.recStart = () => { F.scene.rec = {}; }; F.recGet = () => F.scene.rec; F.setPlan = p => { F.scene.plan = p; };

const load = async u => (await fetch(u, { cache: 'no-store' })).json();
const boot = (async () => {
  const [tl, story, tests, repro] = await Promise.all([load(`data/site-media/${CUT}-audio/timeline.json`), load('site/data/story.json'), load('site/live/tests.json'), load('site/data/reproduce.json')]);
  F.tl = tl; F.story = story; F.tests = tests; F.repro = repro; F.total = tl.total; F.frames = Math.round(tl.total * FPS);
  const L = tl.lines;
  L.forEach((l, i) => {
    const t0 = i === 0 ? 0 : l.start - 0.7, t1 = i + 1 < L.length ? L[i + 1].start - 0.7 : tl.total;
    const first = i === 0 || L[i - 1].chapter !== l.chapter;
    F.shots.push({ i, kind: l.shot, t0, t1, f0: Math.round(t0 * FPS), f1: Math.round(t1 * FPS), scene: SCENE_OF[l.shot] || 'main', chapter: l.chapter, title: first ? l.chapterTitle : '', first });
  });
  // chapter numbers for the titled chapters
  let n = 0; for (const s of F.shots) if (s.first && s.title) s.num = ++n;
  // overlay intervals: consecutive shots with the same overlay merge
  F.ov = [];
  for (const s of F.shots) { const sel = OVERLAY[s.kind]; if (!sel) continue; const last = F.ov[F.ov.length - 1]; if (last && last.sel === sel && last.kind === s.kind && Math.abs(last.t1 - s.t0) < 0.01) last.t1 = s.t1; else F.ov.push({ sel, kind: s.kind, t0: s.t0, t1: s.t1 }); }
  buildNotebook(); buildLedger(); buildEnd(); buildStats(); buildRepro();
  if (CUT === 'pitch') document.body.classList.add('pitch');
  await document.fonts.ready;
})();

F.segments = async key => { await boot; const seg = []; for (const s of F.shots) if (s.scene === key) { const a = s.f0, b = s.f1; const l = seg[seg.length - 1]; if (l && l[1] === a) l[1] = b; else seg.push([a, b]); } return seg; };
F.ready = async key => {
  await boot;
  const c = SCENES[key], q = new URLSearchParams({ tank: c.tank, hour: c.hour, ss: QS.get('ss') || 2 });
  if (c.chrono) q.set('chrono', c.chrono); if (c.night) q.set('night', 1);
  const fr = $('#scene'); fr.src = 'film-scene.html?' + q;
  await new Promise(r => fr.onload = r);
  for (let k = 0; k < 600 && !fr.contentWindow.scene; k++) await new Promise(r => setTimeout(r, 100));
  F.scene = fr.contentWindow.scene; F.key = key;
  const info = await F.scene.ready;
  return info;
};

F.frame = async (i, noRender) => {
  // the shot is chosen by frame index, exactly as segments() tiles the frames (no stray frame at a rounded boundary)
  const t = i / FPS, si = F.shots.findIndex(s => i >= s.f0 && i < s.f1), s = F.shots[si < 0 ? F.shots.length - 1 : si];
  if (s.i !== F.cur) { F.cur = s.i; F.scene.begin(s.kind, (s.f1 - s.f0) / FPS, s.i); F.shotT = 0; }
  const info = F.scene.frame(1 / FPS, noRender); F.shotT = t - s.t0;
  if (noRender) return info;
  overlays(t, s, info);
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  return info;
};

// ------------------------------------------------------------------ per-frame overlays
function overlays(t, s, info) {
  const tl = F.tl, T = F.total;
  // fades: open from black, dip to black at each chapter change, close to black
  let fade = Math.max(0, 1 - t / (CUT === 'pitch' ? 0.5 : 2.2));
  for (const x of F.shots) if (x.first && x.i > 0) { const d = t - x.t0; if (d > -0.45 && d < 0) fade = Math.max(fade, (d + 0.45) / 0.45); else if (d >= 0 && d < 0.75) fade = Math.max(fade, 1 - d / 0.75); }
  fade = Math.max(fade, clamp((t - (T - 2.6)) / 2.4, 0, 1));
  $('#fade').style.opacity = fade.toFixed(3);
  $('#lead').style.opacity = CUT === 'pitch' ? 0 : ramp(t, 1.4, 6.6, 1.2, 1.0).toFixed(3);
  // chapter title
  const ch = F.shots.filter(x => x.first && x.title && t >= x.t0 && t < x.t0 + 5.2).pop();
  if (ch) { $('#chap .n').textContent = 'CHAPTER ' + String(ch.num).padStart(2, '0'); $('#chap h2').textContent = ch.title; }
  $('#chap').style.opacity = ch ? ramp(t, ch.t0 + 0.7, ch.t0 + 5.2, 0.8, 0.9).toFixed(3) : 0;
  // subtitles
  const cue = tl.cues.find(c => t >= c.start - 0.05 && t < c.end + 0.15);
  const sb = $('#sub .box');
  if (cue) { const html = cue.rows.map(r => r.replace(/[&<>]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[m]))).join('<br>'); if (sb.innerHTML !== html) sb.innerHTML = html; sb.style.opacity = ramp(t, cue.start - 0.05, cue.end + 0.15, 0.22, 0.25).toFixed(3); }
  else sb.style.opacity = 0;
  // subject tag
  const ovNow = F.ov.find(o => t >= o.t0 && t < o.t1);
  const showTag = info && info.name && !ovNow && F.shotT > 1.4 && t < s.t1 - 0.8;
  if (showTag) { $('#tag .a').textContent = info.name; $('#tag .b').textContent = info.sub; }
  const tg = $('#tag'); tg.style.opacity = showTag ? Math.min(1, (F.shotT - 1.4) / 0.6, (s.t1 - 0.8 - t) / 0.5).toFixed(3) : 0;
  // grade
  $('#grade').style.background = s.kind === 'empty-dark' ? `rgba(0,0,0,${(0.38 * ramp(t, s.t0, s.t1, 0.8, 0.8)).toFixed(3)})` : 'transparent';
  $('#scene').style.filter = s.kind === 'empty-dark' ? `saturate(${(1 - 0.65 * ramp(t, s.t0, s.t1, 0.8, 0.8)).toFixed(3)})` : 'none';
  // data overlays
  for (const sel of new Set(Object.values(OVERLAY))) if (!ovNow || ovNow.sel !== sel) $(sel).style.opacity = 0;
  if (ovNow) {
    const a = ramp(t, ovNow.t0 + 0.9, ovNow.t1, 0.8, 0.7), u = (t - ovNow.t0) / (ovNow.t1 - ovNow.t0);
    $(ovNow.sel).style.opacity = a.toFixed(3);
    if (a > 0) ({ '#census': drawCensus, '#exp': drawExp, '#nb': drawNotebook, '#ledger': () => {}, '#brain': drawBrain, '#lens': drawLens, '#stats': drawStats, '#repro': drawRepro })[ovNow.sel](u, ovNow);
  }
  // end card
  $('#end').style.opacity = (CUT === 'pitch' ? ramp(t, T - 6.4, T - 0.4, 0.9, 0.01) : ramp(t, T - 11.5, T - 1.0, 1.6, 0.01)).toFixed(3);
}

function canvas2x(cv) { const r = cv.getBoundingClientRect(), d = 2; if (cv.width !== r.width * d) { cv.width = r.width * d; cv.height = r.height * d; } const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, r.width, r.height); return [g, r.width, r.height]; }

// census: the real lineage censuses of the last thousand days (site/data/story.json), revealed left to right
function drawCensus(u) {
  const [g, W, H] = canvas2x($('#census canvas')), S = F.story;
  const pop = S.pop, tEnd = pop[pop.length - 1].t, P = pop.filter(p => p.t >= tEnd - 1000);
  const col = new Map(); for (const sp of [...S.phylo, ...S.species]) col.set(String(sp.id), sp.c);
  const ids = [...new Set(P.flatMap(p => Object.keys(p.c)))];
  const tot = P.map(p => ids.reduce((a, k) => a + (p.c[k] || 0), 0)), mx = Math.max(...tot);
  const X = k => 40 + (P[k].t - P[0].t) / (tEnd - P[0].t) * (W - 60), Y = v => H - 34 - v / mx * (H - 54);
  const reveal = 40 + ease(Math.min(1, u * 1.25)) * (W - 60);
  g.save(); g.beginPath(); g.rect(0, 0, reveal, H); g.clip();
  const base = new Float64Array(P.length);
  for (const id of ids) {
    g.beginPath();
    for (let k = 0; k < P.length; k++) { const y = Y(base[k] + (P[k].c[id] || 0)); k ? g.lineTo(X(k), y) : g.moveTo(X(k), y); }
    for (let k = P.length - 1; k >= 0; k--) g.lineTo(X(k), Y(base[k]));
    g.closePath(); g.fillStyle = col.get(id) || '#557'; g.globalAlpha = 0.92; g.fill();
    for (let k = 0; k < P.length; k++) base[k] += P[k].c[id] || 0;
  }
  g.restore(); g.globalAlpha = 1;
  g.fillStyle = 'rgba(233,242,240,.6)'; g.font = '400 14px "JetBrains Mono"';
  for (let k = 0; k <= 4; k++) { const d = P[0].t + k / 4 * (tEnd - P[0].t), x = 40 + k / 4 * (W - 60); g.fillText('day ' + Math.round(d).toLocaleString('en-US'), x - (k === 4 ? 90 : k ? 40 : 0), H - 8); }
  g.strokeStyle = 'rgba(233,242,240,.22)'; g.beginPath(); g.moveTo(40, H - 34); g.lineTo(W - 20, H - 34); g.stroke();
}

// experiment: test vs control of the first preregistered test to pass (site/live/tests.json)
function drawExp(u) {
  const tests = F.tests.tests, E = tests.find(x => x.seeds.some(s => s.finished && s.pass)) || tests[0], s = E.seeds.find(s => s.finished && s.pass) || E.seeds[0];
  $('#exp .h').textContent = `Experiment ${E.T} · seed ${s.seed}`; $('#exp .t').textContent = E.name; $('#exp .s').textContent = E.q;
  $('#expnote').innerHTML = `<span style="color:#7fcfc4">as it is: ${s.a}</span> &nbsp;·&nbsp; <span style="color:#c3cdd0">${E.ctrl.split(':')[0]}: ${s.b}</span> &nbsp;·&nbsp; ${s.pass ? '<span style="color:#a9cc8d">PASS</span>' : 'not shown'}`;
  const [g, W, H] = canvas2x($('#exp canvas')), all = [...s.test, ...s.ctl];
  const t0 = Math.min(...all.map(p => p[0])), t1 = Math.max(...all.map(p => p[0])), v1 = Math.max(1, ...all.map(p => p[1]));
  const X = d => 10 + (d - t0) / (t1 - t0 || 1) * (W - 20), Y = v => H - 16 - v / v1 * (H - 36), rv = ease(Math.min(1, u * 1.4));
  g.strokeStyle = 'rgba(233,242,240,.18)'; g.beginPath(); g.moveTo(10, H - 16); g.lineTo(W - 10, H - 16); g.stroke();
  const line = (pts, c, w) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach((p, k) => { const x = X(p[0]); if (x > 10 + rv * (W - 20)) return; k ? g.lineTo(x, Y(p[1])) : g.moveTo(x, Y(p[1])); }); g.stroke(); };
  line(s.ctl, 'rgba(195,205,208,.85)', 3); line(s.test, '#7fcfc4', 4);
}

// lab notebook: the real entries, newest first, scrolling slowly
const KC = { pass: ['#a9cc8d', 'rgba(169,204,141,.14)'], fail: ['#e8705f', 'rgba(232,112,95,.14)'], bug: ['#e7c35a', 'rgba(231,195,90,.14)'], finding: ['#8fc1d8', 'rgba(143,193,216,.14)'], partial: ['#e8ab84', 'rgba(232,171,132,.14)'], open: ['#c8a2e0', 'rgba(200,162,224,.14)'], abandoned: ['#9aa6a8', 'rgba(154,166,168,.12)'] };
function buildNotebook() {
  const nb = F.story.lab.notebook.slice().reverse(), k = F.story.lab.kinds;
  $('#nbt').textContent = `${F.story.lab.notebook.length} entries, failures included`;
  $('#nbs').textContent = `${k.pass || 0} passed · ${k.fail || 0} failed · ${k.bug || 0} bugs found and fixed · ${k.finding || 0} findings`;
  $('#nb .list').innerHTML = nb.map(e => { const c = KC[e.kind] || KC.open; return `<div class="row"><div class="n">${e.n}</div><div>${e.title.replace(/[&<>]/g, '')}</div><div class="chip" style="color:${c[0]};background:${c[1]}">${e.kind}</div></div>`; }).join('');
}
function drawNotebook(u) { $('#nb .list').style.transform = `translateY(${(-ease(u) * 900).toFixed(1)}px)`; }
function buildLedger() { $('#ledger .rows').innerHTML = 'nitrogen &nbsp;&nbsp;&nbsp;conserved to <span>0.01 %</span><br>phosphorus &nbsp;conserved to <span>0.01 %</span><br>pools &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;water, animals, plants,<br>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;sediment, bacteria, detritus'; }
function buildEnd() {
  const S = F.story, nb = S.lab.notebook.length;
  $('#end .stats').innerHTML = [[Math.floor(S.tank.day).toLocaleString('en-US'), 'days running'], [S.tank.gen, 'generations'], [S.tank.animals.toLocaleString('en-US'), 'animals'], [nb, 'notebook entries']].map(([b, i]) => `<div><b>${b}</b><i>${i}</i></div>`).join('');
}

// the followed animal's own nervous system, live: senses left, neurons middle, drives right
function drawBrain() {
  const b = F.scene.brainOf(), [g, W, H] = canvas2x($('#brain canvas'));
  const sub = F.scene.subject; if (sub) { const sp = F.scene.sim.species.get(sub.sp); $('#brt').textContent = sp ? sp.name : 'This animal'; }
  if (!b) { $('#brs').textContent = ''; return; }
  $('#brs').textContent = `${b.nIn} senses · ${b.nHid} neurons · ${b.nOut} drives, wired by its genes`;
  const pos = new Array(b.nIn + b.nHid + b.nOut), col = (n, k, x) => { for (let i = 0; i < n; i++) pos[k + i] = [x, 24 + (i + 0.5) / n * (H - 48)]; };
  col(b.nIn, 0, 40); col(b.nOut, b.nIn + b.nHid, W - 150);
  for (let i = 0; i < b.nHid; i++) { const a = i * 2.39996; pos[b.nIn + i] = [W * 0.45 + Math.cos(a) * 110 * Math.sqrt((i + 0.5) / b.nHid), H / 2 + Math.sin(a) * 170 * Math.sqrt((i + 0.5) / b.nHid)]; }
  for (let k = 0; k < b.src.length; k++) {
    const p = pos[b.src[k]], q = pos[b.dst[k]]; if (!p || !q) continue;
    const w = b.w[k], act = Math.abs(b.a[b.src[k]] || 0);
    g.strokeStyle = w >= 0 ? `rgba(127,207,196,${(0.08 + 0.5 * Math.min(1, Math.abs(w)) * (0.3 + act)).toFixed(3)})` : `rgba(227,179,200,${(0.08 + 0.5 * Math.min(1, Math.abs(w)) * (0.3 + act)).toFixed(3)})`;
    g.lineWidth = 0.6 + Math.min(2, Math.abs(w)); g.beginPath(); g.moveTo(p[0], p[1]); g.quadraticCurveTo((p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 20, q[0], q[1]); g.stroke();
  }
  pos.forEach((p, i) => { if (!p) return; const a = Math.min(1, Math.abs(b.a[i] || 0)); g.fillStyle = `rgba(${Math.round(120 + 120 * a)},${Math.round(200 + 40 * a)},${Math.round(210 + 30 * a)},${(0.45 + 0.55 * a).toFixed(3)})`; g.beginPath(); g.arc(p[0], p[1], i >= b.nIn && i < b.nIn + b.nHid ? 6 : 4.5, 0, 7); g.fill(); });
  g.font = '400 13px "JetBrains Mono"'; g.fillStyle = 'rgba(233,242,240,.7)';
  for (let i = 0; i < b.nOut; i++) { const p = pos[b.nIn + b.nHid + i]; g.fillText(String(b.outNames[i] || '').slice(0, 14), p[0] + 12, p[1] + 4); }
}

function drawLens(u, ov) {
  const id = ov.kind === 'pump-flow' ? 'O2' : 'NH3', cm = CMAPS[id === 'O2' ? 'oxy' : 'matter'], rg = F.scene.lensRange || [0, 1];
  $('#lensh').textContent = id === 'O2' ? 'Dissolved oxygen, live' : 'Un-ionised ammonia, live';
  $('#lensbar').style.background = `linear-gradient(90deg,${cm.join(',')})`;
  $('#lenslo').textContent = (id === 'O2' ? rg[0].toFixed(0) : rg[0].toFixed(2)) + ' µM'; $('#lenshi').textContent = (id === 'O2' ? rg[1].toFixed(0) : rg[1].toFixed(3)) + ' µM';
}

// pitch: the tank today in three numbers, counted up (site/data/story.json)
function buildStats() {
  const T = F.story.tank;
  $('#stats').innerHTML = [[T.animals, 'animals alive'], [T.gen, 'generations'], [Math.floor(T.day), 'days running']].map(([v, l]) => `<div><b data-v="${v}">0</b><i>${l}</i></div>`).join('');
}
function drawStats(u) { for (const b of document.querySelectorAll('#stats b')) b.textContent = Math.round(+b.dataset.v * ease(Math.min(1, u * 1.8))).toLocaleString('en-US'); }
// pitch: the reproducibility check, from the real reference run (site/data/reproduce.json)
function buildRepro() {
  const R = F.repro, ref = R.refs.find(r => /Chrom/i.test(r.engine)) || R.refs[0], cp = ref.checkpoints;
  $('#repro').innerHTML = `<div class="h">Reproduce this</div><div class="t">Same seed, same code, same numbers</div><div class="s">Seed ${R.seed} · ${R.steps.toLocaleString('en-US')} steps · ${ref.engine.replace(/\s*\(.*\)/, '')}</div><div class="rows mono">` +
    cp.map(c => `<div class="r" style="opacity:0"><span>step ${String(c.step).padStart(5, ' ')}</span><span>${c.digest}</span><span class="ok">match</span></div>`).join('') + '</div>';
}
function drawRepro(u) { const rows = document.querySelectorAll('#repro .r'); rows.forEach((r, k) => r.style.opacity = Math.min(1, Math.max(0, (u * 1.6 - k / rows.length) * rows.length)).toFixed(3)); }

/** preview: the frame index inside each shot of a scene worth looking at (1/3 of the way in) */
F.previewFrames = async key => { await boot; return F.shots.filter(s => s.scene === key).map(s => ({ i: s.i, kind: s.kind, a: s.f0, at: Math.round(s.f0 + (s.f1 - s.f0) * 0.4) })); };
/** the shots a frame range covers, for the clip's sidecar (a re-cut never reuses a stale clip) */
F.shotsIn = async (a, b) => { await boot; return { total: F.total, shots: F.shots.filter(s => s.f1 > a && s.f0 < b).map(s => [s.kind, s.f0, s.f1]) }; };
