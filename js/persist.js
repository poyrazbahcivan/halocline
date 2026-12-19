// Save and restore a whole running tank (IndexedDB), so the showcase survives reloads and reboots.
// The object graph is flattened with ids, keeping shared references, cycles, typed arrays,
// Maps, Sets and class prototypes; functions are dropped and re-attached by the caller.
import { Simulation } from './sim.js';
import { Environment } from './env.js';
import { Biota, ANIMAL_EXTRA, isAnimalKeys } from './biota.js';
import { SpeciesRegistry } from './species.js';
import { Analytics } from './analytics.js';
import { RNG } from './rng.js';
import { P, PARAMS } from './params.js';
import { ensureRadiation } from './evo/radiation.js';
import { FOUNDERS } from './genome.js';
import { buildTerrain } from './terrain.js';
import { Innovation } from './evo/genome.js';
import { Benthos } from './benthos.js';

const CLASSES = { Simulation, Environment, Biota, SpeciesRegistry, Analytics, RNG, Innovation, Benthos };
const DB = 'halocline', STORE = 'tank', KEY = 'showcase', VERSION = 1;

export function encode(root, special = new Map()) {
  const ids = new Map(), out = [];
  const stack = [];
  const ref = v => {
    if (v === null || typeof v !== 'object') return typeof v === 'function' ? undefined : v;
    if (special.has(v)) return { $s: special.get(v) };
    if (ids.has(v)) return { $r: ids.get(v) };
    const id = out.length; ids.set(v, id); out.push(null); stack.push(v);
    return { $r: id };
  };
  ref(root);
  while (stack.length) {
    const v = stack.pop(), id = ids.get(v);
    let rec;
    if (ArrayBuffer.isView(v)) rec = { t: 'ta', v: v.slice() };
    else if (Array.isArray(v)) rec = { t: 'a', v: v.map(ref) };
    else if (v instanceof Map) rec = { t: 'm', v: [...v].map(([k, x]) => [ref(k), ref(x)]) };
    else if (v instanceof Set) rec = { t: 's', v: [...v].map(ref) };
    else {
      const c = v.constructor && v.constructor !== Object ? v.constructor.name : null;
      if (c && !CLASSES[c]) throw new Error('Cannot save an instance of ' + c);
      const o = {}; for (const k of Object.keys(v)) { const x = ref(v[k]); if (x !== undefined) o[k] = x; }
      rec = { t: 'o', c, v: o };
    }
    out[id] = rec;
  }
  return out;
}

export function decode(recs, resolve = () => undefined) {
  // Plain and class objects are created whole with Object.fromEntries (placeholder values), then their values are
  // resolved in place. Adding the properties one keyed store at a time instead leaves every animal, phenotype and
  // module in V8's slow dictionary mode, which made a reloaded tank run markedly slower than a fresh one.
  const shells = recs.map(r => {
    if (r.t === 'ta') return r.v;
    if (r.t === 'a') return [];
    if (r.t === 'm') return new Map();
    if (r.t === 's') return new Set();
    let ks = Object.keys(r.v);
    if (!r.c && isAnimalKeys(ks)) {                  // animals: canonical key set and order (one hidden class)
      ks = [...new Set([...ks, ...Object.keys(ANIMAL_EXTRA)])].sort();
      for (const k in ANIMAL_EXTRA) if (!(k in r.v)) r.v[k] = ANIMAL_EXTRA[k];
    }
    const o = Object.fromEntries(ks.map(k => [k, 0]));
    if (r.c) Object.setPrototypeOf(o, CLASSES[r.c].prototype);
    return o;
  });
  const val = x => (x && typeof x === 'object') ? ('$r' in x ? shells[x.$r] : '$s' in x ? resolve(x.$s) : x) : x;
  recs.forEach((r, i) => {
    const s = shells[i];
    if (r.t === 'a') for (const x of r.v) s.push(val(x));
    else if (r.t === 'm') for (const [k, x] of r.v) s.set(val(k), val(x));
    else if (r.t === 's') for (const x of r.v) s.add(val(x));
    else if (r.t === 'o') for (const k in r.v) s[k] = val(r.v[k]);
  });
  return shells[0];
}

function db() {
  return new Promise((res, rej) => {
    const q = indexedDB.open(DB, VERSION);
    q.onupgradeneeded = () => q.result.createObjectStore(STORE);
    q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
  });
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => { const t = d.transaction(STORE, mode), s = t.objectStore(STORE); const r = fn(s); t.oncomplete = () => { d.close(); res(r && r.result); }; t.onerror = () => { d.close(); rej(t.error); }; });
}

export async function saveTank(sim, extra = {}) {
  const snap = {
    v: 1, savedAt: Date.now(), day: sim.day, fish: sim.biota.fish.length,
    params: changedParams(), pv: 2, founders: FOUNDERS.map(f => f.spId), seed: sim.seed, graph: encode(sim, terTags(sim)), ...extra,
  };
  await tx('readwrite', s => s.put(snap, KEY));
  return snap;
}

export async function loadTank() {
  const snap = await tx('readonly', s => s.get(KEY));
  if (!snap || snap.v !== 1) return null;
  applyParams(snap);
  ensureRadiation();                                   // a radiation tank rebuilds its generated founders before ids map
  snap.founders.forEach((id, k) => { if (FOUNDERS[k]) FOUNDERS[k].spId = id; });
  const ter = buildTerrain(snap.seed);
  const sim = decode(snap.graph, terOf(ter));
  if (!(sim instanceof Simulation)) return null;
  return { sim, snap };
}

export async function clearTank() { await tx('readwrite', s => s.delete(KEY)); }

// ------------------------------------------------------------------ portable snapshots (engine <-> showcase)
// JSON text that both Node and the browser can read: typed arrays become base64, non-finite numbers are tagged.
const TA = { Float32Array, Float64Array, Int32Array, Uint32Array, Int16Array, Uint16Array, Int8Array, Uint8Array, Uint8ClampedArray };
function b64(u8) {
  if (typeof Buffer !== 'undefined') return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString('base64');
  let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s);
}
function unb64(s) {
  if (typeof Buffer !== 'undefined') { const b = Buffer.from(s, 'base64'); return new Uint8Array(b.buffer, b.byteOffset, b.byteLength).slice(); }
  const bin = atob(s), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8;
}
const num = v => typeof v === 'number' && !Number.isFinite(v) ? { $n: String(v) } : v;
const unnum = v => (v && typeof v === 'object' && '$n' in v) ? Number(v.$n) : v;

// M9: the terrain (and each water section's terrain view) is rebuilt from the seed, never stored
const terTags = sim => new Map([[sim.ter, 'terrain'], ...(sim.envs || []).filter(e => e.ter !== sim.ter).map(e => [e.ter, 'terrain:' + e.sec + '/' + e.S])]);
const terOf = ter => tag => tag === 'terrain' ? ter : tag.startsWith('terrain:') ? ter.sectionTer(...tag.slice(8).split('/').map(Number)) : undefined;

export function exportSnapshot(sim, extra = {}) {
  const graph = encode(sim, terTags(sim)).map(r => {
    if (r.t === 'ta') return { t: 'ta', k: r.v.constructor.name, b: b64(new Uint8Array(r.v.buffer, r.v.byteOffset, r.v.byteLength)) };
    if (r.t === 'a' || r.t === 's') return { t: r.t, v: r.v.map(num) };
    if (r.t === 'm') return { t: 'm', v: r.v.map(([k, x]) => [num(k), num(x)]) };
    const o = {}; for (const k in r.v) o[k] = num(r.v[k]); return { t: 'o', c: r.c, v: o };
  });
  const gen = sim.biota.fish.reduce((m, f) => Math.max(m, f.gen), 0);
  return JSON.stringify({ v: 1, savedAt: Date.now(), day: sim.day, fish: sim.biota.fish.length, gen, seed: sim.seed, params: changedParams(), pv: 2, founders: FOUNDERS.map(f => f.spId), graph, ...extra });
}

export function importSnapshot(text) {
  const snap = typeof text === 'string' ? JSON.parse(text) : text;
  if (!snap || snap.v !== 1) return null;
  const recs = snap.graph.map(r => {
    if (r.t === 'ta') { const u8 = unb64(r.b), C = TA[r.k]; return { t: 'ta', v: new C(u8.buffer, 0, u8.byteLength / C.BYTES_PER_ELEMENT) }; }
    if (r.t === 'a' || r.t === 's') return { t: r.t, v: r.v.map(unnum) };
    if (r.t === 'm') return { t: 'm', v: r.v.map(([k, x]) => [unnum(k), unnum(x)]) };
    const o = {}; for (const k in r.v) o[k] = unnum(r.v[k]); return { t: 'o', c: r.c, v: o };
  });
  applyParams(snap);
  ensureRadiation();                                   // a radiation tank rebuilds its generated founders before ids map
  snap.founders.forEach((id, k) => { if (FOUNDERS[k]) FOUNDERS[k].spId = id; });
  const ter = buildTerrain(snap.seed);
  const sim = decode(recs, terOf(ter));
  return sim instanceof Simulation ? { sim, snap } : null;
}

// Saves keep only parameters that differ from the model defaults, so improved defaults reach running tanks.
// Older saves (pv < 2) stored every value, so a deliberate change cannot be told from an old default: they get defaults.
function changedParams() { const o = {}; for (const p of PARAMS) if (P[p.key] !== p.def) o[p.key] = P[p.key]; return o; }
function applyParams(snap) {
  for (const p of PARAMS) P[p.key] = p.def;
  if ((snap.pv || 1) >= 2) for (const [k, v] of Object.entries(snap.params || {})) if (k in P) P[k] = v;   // retired keys ignored
  Object.assign(P, globalThis.HALOCLINE_PINS || {});   // regression tools pin physics that postdates their baseline
}
