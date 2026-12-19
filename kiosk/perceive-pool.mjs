// M1c stage 1: parallel perception by LOCKSTEP REPLICAS (Node engine only).
//
// Every worker holds an identical copy of the tank, built from the same snapshot text as the main thread, and runs
// the same driver loop (advance(64) + keeper every 0.02 d). Inside each behaviour step, biota.perceiveAll() is the
// only synchronisation point: replica r perceives its contiguous share of the due animals, writes the results as
// float64 into a shared buffer, waits at a barrier, then copies everyone else's results into its own objects.
// Perception is pure (biota.perceive: reads the world, writes only the perceiving animal), and all random draws are
// made before it, so every replica stays bit-identical. A per-step checksum detects divergence; on any mismatch the
// main thread recomputes the step serially, stops the workers and carries on alone (never wrong, at worst slower).
import { Worker } from 'node:worker_threads';

const STRIDE = 41, MAXS = 8192, CTRL = 8;            // doubles per slot, slots per step, control ints
const T_NONE = 0, TYPES = ['pellet', 'egg', 'fish', 'plant', 'turf', 'det', 'corpse', 'par'];

/** Encode perception of slot sl into buf at offset o (refs as indices into the replica-identical arrays). */
function encode(b, sl, buf, o, idx) {
  const f = sl.f, best = sl.best;
  buf[o] = f.id; buf[o + 1] = f.visR;
  buf[o + 2] = idx.fish.get(f.threat) ?? -1; buf[o + 3] = idx.fish.get(f.mate) ?? -1; buf[o + 4] = idx.fish.get(f.prey) ?? -1;
  for (let k = 0; k < 7; k++) buf[o + 5 + k] = f.sch[k];
  buf[o + 12] = f.sepx; buf[o + 13] = f.sepy; buf[o + 14] = f.sepz;
  buf[o + 15] = f.foodDir[0]; buf[o + 16] = f.foodDir[1]; buf[o + 17] = f.habx; buf[o + 18] = f.haby;
  buf[o + 19] = sl.thrD; buf[o + 20] = sl.mateS; buf[o + 21] = sl.myReady ? 1 : 0;
  buf[o + 27] = sl.vS; buf[o + 28] = sl.vD; buf[o + 29] = sl.vBear; buf[o + 30] = sl.vLoom; buf[o + 31] = sl.mecL; buf[o + 32] = sl.mecR; buf[o + 33] = sl.touch; buf[o + 39] = sl.vC; buf[o + 40] = sl.ele;
  // giving-up state (biota.perceive): progress distance and time, ignored item (type + index), ignore expiry
  if (f.tgD === undefined) buf[o + 34] = NaN;
  else {
    buf[o + 34] = f.tgD; buf[o + 35] = f.tgT; buf[o + 38] = f.ignT;
    const ig = f.ign; let t = 0, i = -1;
    if (ig !== null && ig !== undefined) {
      if (typeof ig === 'number') { t = 5; i = ig; }
      else for (const ty of ['pellet', 'egg', 'fish', 'plant', 'corpse']) { const j = idx[ty].get(ig); if (j !== undefined) { t = TYPES.indexOf(ty) + 1; i = j; break; } }
    }
    buf[o + 36] = t; buf[o + 37] = i;
  }
  if (best) {
    const t = TYPES.indexOf(best.type) + 1;
    buf[o + 22] = t;
    buf[o + 23] = t === 5 ? best.ref : t === 6 ? -1 : (idx[best.type === 'par' ? 'fish' : best.type].get(best.ref) ?? -2);
    buf[o + 24] = best.x; buf[o + 25] = best.y; buf[o + 26] = best.z;
  } else buf[o + 22] = T_NONE;
}

/** Apply slot results from buf to this replica's own objects. Returns false if a reference cannot be resolved. */
function decode(b, sl, buf, o) {
  const f = sl.f; if (buf[o] !== f.id) return false;
  const fish = b.fish, at = i => i >= 0 ? fish[i] : null;
  f.visR = buf[o + 1]; f.threat = at(buf[o + 2]); f.mate = at(buf[o + 3]); f.prey = at(buf[o + 4]);
  for (let k = 0; k < 7; k++) f.sch[k] = buf[o + 5 + k];
  f.sepx = buf[o + 12]; f.sepy = buf[o + 13]; f.sepz = buf[o + 14];
  f.foodDir[0] = buf[o + 15]; f.foodDir[1] = buf[o + 16]; f.habx = buf[o + 17]; f.haby = buf[o + 18];
  sl.thrD = buf[o + 19]; sl.mateS = buf[o + 20]; sl.myReady = buf[o + 21] === 1;
  sl.R = f.visR; sl.thr = f.threat; sl.mate = f.mate;
  sl.vS = buf[o + 27]; sl.vD = buf[o + 28]; sl.vBear = buf[o + 29]; sl.vLoom = buf[o + 30]; sl.mecL = buf[o + 31]; sl.mecR = buf[o + 32]; sl.touch = buf[o + 33]; sl.vC = buf[o + 39]; sl.ele = buf[o + 40];
  if (buf[o + 34] === buf[o + 34]) {
    if (f.tgD === undefined) for (const k of ['tgD', 'tgT', 'ign', 'ignT']) Object.defineProperty(f, k, { value: null, writable: true, enumerable: false, configurable: true });
    f.tgD = buf[o + 34]; f.tgT = buf[o + 35]; f.ignT = buf[o + 38];
    const it = buf[o + 36], ii = buf[o + 37];
    if (it === 0) f.ign = null;
    else if (it === 5) f.ign = ii;
    else { const l = { pellet: b.pellets, egg: b.eggs, fish: b.fish, plant: b.plants, corpse: b.corpses }[TYPES[it - 1]]; f.ign = ii >= 0 ? l[ii] ?? null : null; }
  }
  const t = buf[o + 22];
  if (t === T_NONE) { sl.best = null; f.tgt = null; return true; }
  const type = TYPES[t - 1], ri = buf[o + 23];
  const list = { pellet: b.pellets, egg: b.eggs, fish: b.fish, par: b.fish, plant: b.plants, corpse: b.corpses }[type];
  let ref = null;
  if (type === 'turf') ref = ri; else if (type !== 'det') { if (ri < 0) return false; ref = list[ri]; }
  sl.best = { type, ref, x: buf[o + 24], y: buf[o + 25], z: buf[o + 26] };
  f.tgt = sl.best;
  return true;
}

function indexes(b) {
  const m = a => { const x = new Map(); for (let i = 0; i < a.length; i++) x.set(a[i], i); return x; };
  return { fish: m(b.fish), pellet: m(b.pellets), egg: m(b.eggs), plant: m(b.plants), corpse: m(b.corpses) };
}

/** Install the replica protocol on sim (role r of W). sab is shared by all replicas. onDiverge(): main only. */
export function installReplica(sim, sab, r, W, onDiverge) {
  const b = sim.biota, serial = Object.getPrototypeOf(b).perceiveAll;
  const ctrl = new Int32Array(sab, 0, CTRL), chk = new Float64Array(sab, CTRL * 4, 64);
  const bufs = [new Float64Array(sab, CTRL * 4 + 512, MAXS * STRIDE), new Float64Array(sab, CTRL * 4 + 512 + MAXS * STRIDE * 8, MAXS * STRIDE)];
  let gen = Atomics.load(ctrl, 1), alive = true;
  const st = { perceive: 0, encode: 0, wait: 0, decode: 0, steps: 0 }, now = () => performance.now();
  const fn = function (slots, nd, day, hour) {
    if (!alive || nd > MAXS) return serial.call(this, slots, nd, day, hour);
    const lo = Math.floor(r * nd / W), hi = Math.floor((r + 1) * nd / W), buf = bufs[(gen + 1) & 1];
    let t = now();
    for (let k = lo; k < hi; k++) { const sl = slots[k]; this.perceive(sl.f, day, hour, sl.u1, sl.u2, sl); }
    st.perceive += now() - t; t = now();
    const idx = indexes(this);
    for (let k = lo; k < hi; k++) encode(this, slots[k], buf, k * STRIDE, idx);
    // checksum of the step's inputs: identical replicas see the same animals, due list and draws
    let cs = this.fish.length * 1e6 + nd; for (let k = 0; k < nd; k++) cs += slots[k].f.id * (k + 1) + slots[k].u1;
    const cb = ((gen + 1) & 1) * 32;                 // checksums alternate like the result buffers
    chk[cb + r] = cs;
    st.encode += now() - t; t = now();
    const g = gen + 1;
    if (Atomics.add(ctrl, 0, 1) === W - 1) { Atomics.store(ctrl, 0, 0); Atomics.store(ctrl, 1, g); Atomics.notify(ctrl, 1); }
    else {
      // watchdog (main): a replica that died or hangs must not block the tank; workers wait as long as the main
      // thread needs (it saves for ~1.5 s at a time)
      const tw = Date.now();
      while (Atomics.load(ctrl, 1) < g) {
        if (Atomics.load(ctrl, 2)) break;
        Atomics.wait(ctrl, 1, g - 1, 2000);
        if (r === 0 && Date.now() - tw > 30000) { Atomics.store(ctrl, 2, 1); Atomics.notify(ctrl, 1); onDiverge && onDiverge('a replica stopped responding'); break; }
      }
    }
    gen = g; st.wait += now() - t; t = now(); st.steps++;
    if (Atomics.load(ctrl, 2)) { alive = false; return serial.call(this, slots, nd, day, hour); }   // pool stopped
    let ok = true;
    for (let q = 0; q < W && ok; q++) if (chk[cb + q] !== cs) ok = false;
    if (ok) for (let k = 0; k < nd && ok; k++) if (k < lo || k >= hi) ok = decode(this, slots[k], buf, k * STRIDE);
    st.decode += now() - t;
    if (!ok) {
      alive = false;
      if (r === 0) { Atomics.store(ctrl, 2, 1); Atomics.notify(ctrl, 1); serial.call(this, slots, nd, day, hour); onDiverge && onDiverge(); }
      return;
    }
  };
  Object.defineProperty(b, 'perceiveAll', { value: fn, writable: true, enumerable: false, configurable: true });
  return { stats: st, stop() { alive = false; Atomics.store(ctrl, 2, 1); Atomics.notify(ctrl, 1); } };
}

/** Main thread: start W-1 worker replicas from snapshot text; returns the main replica handle. */
export function startPool(sim, text, W, keepDay, log) {
  const sab = new SharedArrayBuffer(CTRL * 4 + 512 + 2 * MAXS * STRIDE * 8);
  const workers = [];
  let stopped = false;
  const stopAll = () => { if (stopped) return; stopped = true; main.stop(); for (const w of workers) w.terminate(); };
  const main = installReplica(sim, sab, 0, W, why => { log('perception replicas stopped (' + (why || 'diverged') + '): continuing single-threaded'); setImmediate(stopAll); });
  for (let r = 1; r < W; r++) {
    const w = new Worker(new URL('./perceive-worker.mjs', import.meta.url), { workerData: { sab, r, W, text, keepDay } });
    w.on('error', e => { log('perception worker failed: ' + e.message + ' (continuing single-threaded)'); stopAll(); });
    workers.push(w);
  }
  return { stop: stopAll, stats: main.stats };
}
