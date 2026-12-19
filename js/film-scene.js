// Film scene (film-scene.html, inside film.html): one tank, simulated frame by frame at exactly 1/60 s of behaviour
// per video frame, filmed by scripted cameras and rendered at 2x resolution for supersampling. No wall clock anywhere:
// the same calls give the same frames. Driven by js/film.js through window.scene.
import { importSnapshot } from './persist.js';
import { Renderer } from './render.js';
import { P } from './params.js';
import { DT_B } from './sim.js';
import { LX, LY, LZ, ROCK_Z, EQUIP } from './terrain.js';
import { rock3d } from './rock3d.js';
import { observatory } from './novelty.js';
import { Rail } from './showcase-rail.js';
import { nh3Fraction } from './chem.js';
import { NX, NY } from './terrain.js';

const QS = new URLSearchParams(location.search);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const smooth = (cur, goal, dt, tau) => cur + (goal - cur) * (1 - Math.exp(-dt / tau));
let seed = 1; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const hourOf = day => ((day % 1) + 1) % 1 * 24;

const S = { sim: null, r: null, shot: null, cam: null, subject: null, info: null, acc: 0 };
window.scene = S;

S.ready = (async () => {
  const tank = QS.get('tank');
  const text = await (await fetch(tank, { cache: 'no-store' })).text();
  const got = importSnapshot(text); S.sim = got.sim;
  P.solidBodies = 1;                                        // notebook 69: bodies are solid (the film's own request)
  const sim = S.sim;
  // warm-up at the tank's own time ratio to the requested clock hour, so the first frame is in the right light
  const H = +(QS.get('hour') || -1), cap = +(QS.get('warmCap') || 6000);
  let n = 0;
  // advance until the clock is in [H, H + 0.5 h)
  if (H >= 0) while ((((hourOf(sim.day) - H) % 24) + 24) % 24 > 0.5 && n < cap) { sim.advance(16); n += 16; if (n % 256 === 0) await new Promise(r => setTimeout(r, 0)); }
  sim.advance(120); n += 120;                                // bodies settle into solid contact
  // filming time ratio: 1 s of film = chrono s of tank time (the model's own time-scale separation knob)
  if (QS.get('chrono')) P.chrono = +QS.get('chrono');
  const cv = document.getElementById('gl');
  S.r = new Renderer(cv, sim);
  S.r.scale = +(QS.get('ss') || 2) / Math.min(window.devicePixelRatio || 1, 1.5);   // supersampling: backing store ss x CSS size
  S.r.resize();
  S.r.view = QS.get('night') ? { floor: 0.0, gain: 1.25, amb: 1.6, sat: 1.0, vivid: 0.6 } : { floor: 0.68, gain: 1.32, amb: 2.2, sat: 1.14, vivid: 0.75 };
  sim.biota.viewLOD = f => S.r.onScreen(f);
  S.cam = S.r.cam;
  S.warmSteps = n; S.startHour = hourOf(sim.day);
  return { day: sim.day, hour: S.startHour, animals: sim.biota.fish.length, warm: n };
})();

// ------------------------------------------------------------------ geometry helpers
const sandAt = (x, z) => S.sim.ter.sandAt(x, z);
function inWater(e) {
  const R = rock3d(S.sim.ter);
  if (!(e[0] > 0.05 && e[0] < LX - 0.05 && e[2] > 0.045 && e[2] < LZ - 0.045 && e[1] < LY - 0.07 && e[1] > sandAt(e[0], e[2]) + 0.035 && R.depth(e[0], e[1], e[2], 0.04) < 0)) return false;
  for (const p of S.sim.biota.plants) if (Math.abs(p.x - e[0]) < 0.09 && Math.abs(p.z - e[2]) < 0.09 && e[1] < p.yb + (p.top || 0.2) + 0.06) return false;   // no blade against the lens (blades sway: generous box)
  return true;
}
const eyeOf = (T, yaw, pitch, dist) => [T[0] + Math.sin(yaw) * Math.cos(pitch) * dist, T[1] + Math.sin(pitch) * dist, T[2] - Math.cos(yaw) * Math.cos(pitch) * dist];
/** fraction of the sight line from eye to target that passes through rock or seagrass (0 = clear) */
function occlusion(e, T) {
  const R = rock3d(S.sim.ter), pl = S.sim.biota.plants; let occ = 0;
  for (let k = 1; k < 14; k++) {
    const u = k / 14 * 0.9, x = lerp(e[0], T[0], u), y = lerp(e[1], T[1], u), z = lerp(e[2], T[2], u);
    if (R.depth(x, y, z, 0.01) >= 0) occ += 3;
    for (const p of pl) if (Math.abs(p.x - x) < 0.04 && Math.abs(p.z - z) < 0.04 && y < p.yb + (p.top || 0.12)) { occ += 0.5; break; }
  }
  return occ;
}
/** diver camera: the widest clear view of T near the wanted direction, inside the water, not through stone */
function solveView(T, yaw0, pitch0, dist0, spread = 1.2) {
  let best = null, bs = 1e9; const R = rock3d(S.sim.ter);
  for (let a = -6; a <= 6; a++) for (const dp of [0, 0.15, -0.1, 0.3]) for (const df of [1, 0.8, 0.62, 0.48]) {
    const yaw = yaw0 + a / 6 * spread, pitch = clamp(pitch0 + dp, -0.6, 0.85), dist = dist0 * df;
    const e = eyeOf(T, yaw, pitch, dist); if (!inWater(e) || R.depth(e[0], e[1], e[2], 0.08) >= 0) continue;
    // backdrop: rock just behind the subject fills a close-up with magnified stone; prefer open water behind it
    const dx = T[0] - e[0], dy = T[1] - e[1], dz = T[2] - e[2], dl = Math.hypot(dx, dy, dz) || 1;
    let back = 0; for (const k of [0.12, 0.25, 0.4]) if (R.depth(T[0] + dx / dl * k, T[1] + dy / dl * k, T[2] + dz / dl * k, 0) >= 0) back += 0.4 / k;
    // ... and the tank wall close behind it: past the glass the frame turns into the dark room
    for (const k of [0.25, 0.5, 0.8]) { const q = [T[0] + dx / dl * k, T[1] + dy / dl * k, T[2] + dz / dl * k]; if (q[0] < 0 || q[0] > LX || q[2] < 0 || q[2] > LZ) back += 0.3 / k; }
    const sc = occlusion(e, T) * 4 + Math.abs(yaw - yaw0) * 0.8 + Math.abs(dp) + (1 - df) * 2 + back * 1.5;
    if (sc < bs) { bs = sc; best = { yaw, pitch, dist, sc }; }
  }
  return best;
}
/** keep a diver camera legal frame by frame: shorten the distance until the eye is in open water */
function legal(c) {
  if (c.dist == null) return;
  const T = [c.tx, c.ty, c.tz];
  // a camera outside the glass is legal, but only above the sand line (below it the eye sees the slab's edge)
  const outside = e => (e[2] < 0 || e[0] < 0 || e[0] > LX || e[2] > LZ || e[1] > LY + 0.02) && e[1] > sandAt(clamp(e[0], 0.05, LX - 0.05), clamp(e[2], 0.05, LZ - 0.05)) + 0.04;
  const ok = e => outside(e) || inWater(e);
  if (ok(eyeOf(T, c.yaw, c.pitch, c.dist))) return;
  // first look down on the subject from higher up (a subject on the sand puts a low eye under the sand plane) ...
  for (let k = 1; k <= 8; k++) { const p = Math.min(0.85, c.pitch + 0.08 * k); if (ok(eyeOf(T, c.yaw, p, c.dist))) { c.pitch = p; return; } }
  // ... then come closer
  for (let k = 0; k < 24; k++) { const e = eyeOf(T, c.yaw, c.pitch, c.dist); if (ok(e)) return; c.dist *= 0.9; }
}

// ------------------------------------------------------------------ subjects
const alive = () => S.sim.biota.fish.filter(f => !f.dead);
const swimmers = () => alive().filter(f => !f.sessile && !f.benthic && f.L > 0.018 && f.x > 0.35 && f.x < LX - 0.35 && f.y > 0.25 && f.y < LY - 0.22 && f.z < 0.5);
const best = (list, score) => { let b = null, bs = -1e9; for (const f of list) { const s = score(f); if (s > bs) { bs = s; b = f; } } return b; };
const nameOf = f => { const sp = S.sim.species.get(f.sp); return sp ? sp.name : ''; };
const groupOf = f => { try { return Rail.prototype.group.call(null, f); } catch (e) { return ''; } };
const MODE = { foraging: 'foraging', fleeing: 'fleeing', schooling: 'schooling', guarding: 'guarding its nest', resting: 'resting', exploring: 'exploring', courting: 'courting' };
function describe(f) {
  if (!f) return null;
  const parts = [`${(f.L * 1000).toFixed(0)} mm`, f.gen ? `generation ${f.gen}` : 'founder'];
  const act = f.tgt && f.tgt.type === 'fish' ? 'hunting' : MODE[f.mode]; if (act && !f.sessile) parts.push(act);
  return { name: nameOf(f), sub: parts.join(' · '), group: groupOf(f) };
}
function pick(kind) {
  observatory.update(S.sim);
  const nov = f => observatory.novelty(f);
  const sw = swimmers();
  switch (kind) {
    case 'follow-fish': case 'brain-overlay': case 'yours-follow': return best(sw, f => f.L * 20 + nov(f) + (f.z < 0.4 ? 0.5 : 0) + rnd() * 0.6);
    case 'follow-fast': return best(sw, f => (f.cap ? f.cap.swimBL || 0 : 0) * f.L * 30 + f.U * 4 + rnd() * 0.3);
    case 'follow-forager': return best(sw, f => (f.tgt && f.tgt.type !== 'fish' ? 2 : 0) + (f.mode === 'foraging' ? 1 : 0) + f.L * 10 + rnd() * 0.5);
    case 'predator': return best(sw, f => (f.tgt && f.tgt.type === 'fish' ? 3 : 0) + Math.min(3, (f.kills || 0) * 0.2) + f.L * 10 + rnd() * 0.3);
    case 'closeup-novel': return best(alive().filter(f => f.L > 0.015 && f.x > 0.3 && f.x < LX - 0.3 && f.z < 0.55 && f.y < LY - 0.2), f => nov(f) * 3 + f.L * 8 + rnd() * 0.8);
    case 'corals': return best(alive().filter(f => f.sessile && f.cap && f.cap.symb > 0.5 && f.x > 0.3 && f.x < LX - 0.3), f => f.L * 10 + rnd());
    case 'sediment': return best(alive().filter(f => f.benthic && !f.sessile && f.x > 0.3 && f.x < LX - 0.3 && f.z < 0.42 && f.y < sandAt(f.x, f.z) + 0.06), f => f.L * 10 + nov(f) + rnd() * 0.5);
    case 'school': {
      const cand = sw.filter(f => f.L > 0.012);
      return best(cand, f => { let n = 0; for (const o of cand) if (o.sp === f.sp && Math.abs(o.x - f.x) < 0.25 && Math.abs(o.y - f.y) < 0.25) n++; return n + rnd() * 0.5; });
    }
    default: return null;
  }
}
function organTrio() {
  // three animals of different body groups, in good view, for "eyes, gills, fins, stinging tentacles, armour plates"
  const by = new Map();
  for (const f of alive()) { if (f.L < 0.015 || f.x < 0.3 || f.x > LX - 0.3 || f.z > 0.55 || f.y > LY - 0.2) continue; const g = groupOf(f); if (!g) continue; if (!by.has(g)) by.set(g, []); by.get(g).push(f); }
  const groups = [...by.keys()].sort((a, b) => by.get(b).length - by.get(a).length);
  const out = [];
  // the best of each group that a camera can actually frame: off the front glass, with a legal close view above the sand
  const viewable = f => f.z > 0.12 && f.y > sandAt(f.x, f.z) + 0.05 && !!solveView([f.x, f.y, f.z], -0.15, 0.22, clamp(f.L * 4.2, 0.09, 0.32));
  for (const g of groups) {
    const ranked = by.get(g).map(f => [f.L * 10 + observatory.novelty(f) + rnd() * 0.4, f]).sort((a, b) => b[0] - a[0]);
    const pick = ranked.slice(0, 12).find(([, f]) => viewable(f)); if (pick) out.push(pick[1]); if (out.length === 3) break;
  }
  return out;
}

// ------------------------------------------------------------------ shots
// begin(kind, dur, k): set up a shot; update(t, dt): move the camera. Outside shots leave c.dist = null (fit by zoom).
function outside(o) { return Object.assign({ tx: LX / 2, ty: LY * 0.47, tz: LZ * 0.45, dist: null }, o); }
const SHOTS = {
  establish: { begin: s => {}, cam: (s, u) => outside({ zoom: lerp(0.98, 1.2, ease(u)), yaw: lerp(-0.2, 0.04, ease(u)), pitch: lerp(0.11, 0.05, ease(u)) }) },
  'tank-orbit': { cam: (s, u) => outside({ zoom: 1.06, yaw: lerp(-0.72, 0.62, ease(u)), pitch: lerp(0.2, 0.12, ease(u)) }) },
  'wide-side': { cam: (s, u) => outside({ zoom: lerp(1.0, 1.08, u), yaw: lerp(0.62, 0.46, ease(u)), pitch: 0.09 }) },
  'final-pullback': { cam: (s, u) => ({ tx: lerp(LX * 0.48, LX / 2, ease(u)), ty: lerp(0.5, LY * 0.47, ease(u)), tz: lerp(0.4, LZ * 0.45, ease(u)), yaw: lerp(0.3, 0, ease(u)), pitch: lerp(0.12, 0.06, ease(u)), dist: lerp(0.35, 4.2, ease(Math.min(1, u * 1.3)) ** 1.6), zoom: 1 }) },
  // from the animal just shown, out through the glass to the whole tank (one continuous move)
  pullback: {
    begin: s => { const c = S.cam, P0 = S.lastPos || { x: LX * 0.55, y: 0.48, z: 0.4 }; s.p0 = [P0.x, P0.y, P0.z]; s.y0 = c.yaw || 0; s.pi0 = c.pitch || 0.1; s.d0 = c.dist || 0.3; s.keep = true; },
    cam: (s, u) => { const e = ease(u), m = ease(Math.min(1, u * 1.15)); return { tx: lerp(s.p0[0], LX / 2, m), ty: lerp(s.p0[1], LY * 0.47, m), tz: lerp(s.p0[2], LZ * 0.45, m), yaw: lerp(s.y0, 0.02, e), pitch: lerp(s.pi0, 0.07, e), dist: lerp(s.d0, 4.3, e ** 1.6), zoom: 1 }; },
  },
  'glide-reef': {
    // a slow glide through open water in front of the reef: the rock stays at 0.6 m or more, never filling the frame
    begin: s => { s.dir = rnd() < 0.5 ? 1 : -1; s.y = 0.56 + rnd() * 0.1; },
    cam: (s, u) => ({ tx: LX / 2 + s.dir * lerp(-0.55, 0.55, ease(u)), ty: s.y, tz: 0.26, yaw: s.dir * 0.35, pitch: 0.05, dist: 0.85, zoom: 1 }),
  },
  'surface-down': { cam: (s, u) => ({ tx: LX * 0.42, ty: lerp(LY - 0.14, 0.5, ease(u)), tz: 0.32, yaw: lerp(0.15, -0.1, ease(u)), pitch: lerp(-0.55, 0.16, ease(u)), dist: 0.55, zoom: 1 }) },
  'low-sand': { begin: s => { s.side = rnd() < 0.5 ? 1 : -1; }, cam: (s, u) => ({ tx: LX / 2, ty: sandAt(LX / 2, 0.3) + lerp(0.1, 0.16, u), tz: 0.3, yaw: s.side * lerp(1.38, 1.2, ease(u)), pitch: 0.03, dist: 1.05, zoom: 1 }) },
  // cards sit over the whole tank (outside the glass), each with its own slow move
  'stats-overlay': { cam: (s, u) => outside({ zoom: lerp(1.02, 1.12, ease(u)), yaw: lerp(-0.22, -0.1, ease(u)), pitch: lerp(0.1, 0.07, u) }) },
  'reproduce-overlay': { cam: (s, u) => outside({ zoom: lerp(1.1, 1.02, ease(u)), yaw: lerp(0.3, 0.18, ease(u)), pitch: 0.08 }) },
  'pump-flow': { lens: 'O2', cam: (s, u) => outside({ zoom: lerp(1.04, 1.16, ease(u)), yaw: lerp(-0.16, 0.08, ease(u)), pitch: lerp(0.09, 0.05, u) }) },
  // ammonia sits in a few hot spots over a flat background, so a colour lens only floods the tank: a clean wide shot instead
  'lens-nh4': { cam: (s, u) => outside({ zoom: lerp(1.08, 1.18, u), yaw: lerp(-0.12, 0.1, ease(u)), pitch: 0.06 }) },
  'habitat-pan': { cam: (s, u) => outside({ zoom: lerp(1.0, 1.12, u), yaw: lerp(-0.5, 0.5, ease(u)), pitch: lerp(0.3, 0.16, ease(u)) }) },
  night: { cam: (s, u) => outside({ zoom: lerp(1.0, 1.25, ease(u)), yaw: lerp(0.15, -0.05, ease(u)), pitch: 0.07 }) },
  'empty-dark': { grade: 'dark', cam: (s, u) => ({ tx: lerp(0.5, 0.75, u), ty: 0.3, tz: 0.35, yaw: -0.5, pitch: 0.2, dist: 0.6, zoom: 1 }) },
  'census-overlay': { cam: (s, u) => outside({ zoom: lerp(1.05, 1.15, u), yaw: lerp(0.1, -0.1, u), pitch: 0.05 }) },
  'ledger-overlay': { cam: (s, u) => ({ tx: LX / 2 + lerp(0.5, -0.5, ease(u)), ty: 0.45, tz: 0.42, yaw: -0.5, pitch: 0.14, dist: 0.6, zoom: 1 }) },
  'notebook-overlay': { cam: (s, u) => outside({ zoom: lerp(1.1, 1.22, u), yaw: lerp(-0.25, -0.1, u), pitch: 0.08 }) },
  'split-twin': { cam: (s, u) => outside({ zoom: lerp(1.0, 1.1, u), yaw: lerp(0.25, 0.05, u), pitch: 0.07 }) },
  'organ-tour': { begin: s => { s.trio = organTrio(); }, sub: (s, u) => s.trio[Math.min(s.trio.length - 1, Math.floor(u * s.trio.length))] },
};
for (const k of ['follow-fish', 'follow-fast', 'follow-forager', 'predator', 'brain-overlay', 'closeup-novel', 'corals', 'sediment', 'school', 'yours-follow'])
  SHOTS[k] = { begin: s => { s.f = pick(k); }, sub: s => s.f };

S.begin = (kind, dur, k = 0) => {
  seed = 1 + k * 7919;
  const def = SHOTS[kind] || SHOTS['glide-reef'];
  const s = { kind, dur, def, t: 0, view: null, subNow: null };
  if (def.begin) def.begin(s);
  S.shot = s; S.cutPending = true;
  S.setLens(def.lens || 'none');
  return { kind, subject: s.f ? describe(s.f) : null };
};
function trackCam(s, f, u, dt) {
  const close = s.kind === 'closeup-novel' || s.kind === 'corals' || s.kind === 'organ-tour';
  const T = [f.x, f.y + (f.sessile ? f.L * 0.4 : 0), f.z];
  const dist0 = close ? clamp(f.L * 4.2, 0.09, 0.32) : s.kind === 'school' ? 0.62 : s.kind === 'brain-overlay' ? clamp(f.L * 9, 0.25, 0.55) : clamp(f.L * 6.5, 0.16, 0.45);
  if (!s.view || s.viewOf !== f) { s.view = solveView(T, -0.15 + (rnd() - 0.5) * 0.6, close ? 0.22 : 0.12, dist0) || { yaw: 0, pitch: 0.12, dist: dist0 }; s.viewOf = f; s.snap = true; s.pAdj = null; s.orbit = (rnd() < 0.5 ? -1 : 1) * (close ? 0.5 : 0.3) * (s.dur < 4 ? 0 : 1); }
  const g = { tx: T[0], ty: T[1], tz: T[2], yaw: s.view.yaw + s.orbit * (u - 0.5), pitch: s.view.pitch, dist: s.view.dist, zoom: 1 };
  return g;
}
S.frame = (dt, noRender) => {
  const s = S.shot, c = S.cam, sim = S.sim;
  // biology: exactly dt of behaviour (1/60 s steps)
  S.acc += dt / DT_B; const n = Math.floor(S.acc + 1e-9); S.acc -= n; if (n > 0) sim.advance(n);
  s.t += dt; const u = clamp(s.t / s.dur, 0, 1);
  let g = null;
  if (s.def.sub) {
    let f = s.def.sub(s, u);
    if (f && f.dead) f = null;
    if (f) { s.last = { x: f.x, y: f.y, z: f.z, L: f.L, sessile: f.sessile }; S.lastPos = s.last; g = trackCam(s, f, u, dt); S.subject = f; }
    else if (s.last) { g = trackCam(s, s.last, u, dt); S.subject = null; }
    else g = SHOTS['glide-reef'].cam(Object.assign(s, { dir: s.dir || 1, y: s.y || 0.45 }), u);
  } else { g = s.def.cam(s, u); S.subject = null; }
  if ((S.cutPending && !s.keep) || s.snap) { Object.assign(c, g); S.cutPending = false; s.snap = false; }
  else if (S.cutPending) { S.cutPending = false; Object.assign(c, g); }
  else {
    // a tracking shot makes the GOAL legal (eye in water, clear of rock and sand) and keeps each correction for the rest
    // of the shot (pitch only rises, distance only shrinks): corrected every frame, the camera flipped between the
    // free and the corrected view as the animal moved, which read as a camera losing its mind
    if (s.def.sub && g.dist != null) {
      if (s.pAdj == null) { s.pAdj = 0; s.dAdj = 1; }
      const q = { ...g, pitch: g.pitch + s.pAdj, dist: g.dist * s.dAdj }; legal(q);
      s.pAdj = Math.max(s.pAdj, q.pitch - g.pitch); s.dAdj = Math.min(s.dAdj, q.dist / g.dist);
      g.pitch += s.pAdj; g.dist *= s.dAdj;
    }
    const tp = s.def.sub ? (s.dur < 4 ? 0.35 : 0.8) : 0.0001, tr = s.def.sub ? 1.1 : 0.0001;   // calm: the camera eases after the animal
    for (const k of ['tx', 'ty', 'tz']) c[k] = smooth(c[k], g[k], dt, tp);
    for (const k of ['yaw', 'pitch']) c[k] = smooth(c[k], g[k], dt, tr);
    c.zoom = g.zoom ?? 1;
    c.dist = g.dist == null ? null : (c.dist == null ? g.dist : smooth(c.dist, g.dist, dt, tr));
  }
  c.follow = null; legal(c);
  if (S.lensOn) S.updateLens();
  if (!noRender) S.r.render(dt); else S.r.camera();
  return S.subject ? describe(S.subject) : null;
};

// ------------------------------------------------------------------ data lenses (same maths as the dashboard's)
const LENS = {
  // oxygen varies by tens of uM across a mixed tank: the colour range spans the water's own spread (2nd-98th percentile), and the legend says so
  O2: { cmap: 'oxy', f: (e, c) => e.f.O2[c], pct: [0.02, 0.98], span: 8 },
  NH3: { cmap: 'matter', f: (e, c) => e.f.NH4[c] * nh3Fraction(e.f.T[c], e.pH[c]), pct: [0.02, 0.995], span: 0.002 },
};
S.setLens = id => { S.lensOn = LENS[id] ? id : null; S.lensT = 0; S.lensFix = null; if (!S.lensOn) S.r.setLens('none'); else { S.r.lensCmap = LENS[id].cmap; S.updateLens(true); } };
S.updateLens = force => {
  if (!force && (S.lensT = (S.lensT || 0) + 1) % 8) return;
  const l = LENS[S.lensOn], env = S.sim.viewEnv || S.sim.env, data = S.r.lensData, vals = new Float32Array(NX * NY);
  let mn = Infinity, mx = -Infinity;
  for (let c = 0; c < NX * NY; c++) { if (env.solid[c]) continue; const v = l.f(env, c); vals[c] = v; if (v < mn) mn = v; if (v > mx) mx = v; }
  let lo = l.lo ?? mn, hi = l.hi ?? Math.max(lo + (l.auto || 0.1), mx);
  if (l.pct) {
    const w = []; for (let c = 0; c < NX * NY; c++) if (!env.solid[c]) w.push(vals[c]);
    w.sort((a, b) => a - b); lo = w[Math.floor(l.pct[0] * (w.length - 1))]; hi = w[Math.floor(l.pct[1] * (w.length - 1))];
    if (hi - lo < l.span) { const m = (lo + hi) / 2; lo = m - l.span / 2; hi = m + l.span / 2; }
    S.lensFix = S.lensFix && S.lensOn === S.lensFix.id ? S.lensFix : { id: S.lensOn, lo, hi };   // one range per shot: colours do not pulse
    lo = S.lensFix.lo; hi = S.lensFix.hi;
  }
  S.lensRange = [lo, hi];
  for (let c = 0; c < NX * NY; c++) { data[c * 2] = env.solid[c] ? 0 : Math.min(1, Math.max(0, (vals[c] - lo) / (hi - lo))); data[c * 2 + 1] = env.solid[c] ? 0 : 1; }
  S.r.setLens(S.lensOn, data); S.r.lensContours = 8;
};
S.brainOf = () => { const f = S.subject; return f && f.brain ? { nIn: f.brain.nIn, nHid: f.brain.nHid, nOut: f.brain.nOut, inNames: f.brain.inNames, outNames: f.brain.outNames, src: Array.from(f.brain.src), dst: Array.from(f.brain.dst), w: Array.from(f.brain.w), a: Array.from(f.brain.a) } : null; };
S.stats = () => ({ day: S.sim.day, hour: hourOf(S.sim.day), animals: S.sim.biota.fish.length, species: S.sim.species.alive().filter(s => s.count > 0).length });
