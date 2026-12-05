// Save and restore a whole running tank (IndexedDB), so the showcase survives reloads and reboots.
// The object graph is flattened with ids, keeping shared references, cycles, typed arrays,
// Maps, Sets and class prototypes; functions are dropped and re-attached by the caller.
import { Simulation } from './sim.js';
import { Environment } from './env.js';
import { Biota } from './biota.js';
import { SpeciesRegistry } from './species.js';
import { Analytics } from './analytics.js';
import { RNG } from './rng.js';
import { P } from './params.js';
import { FOUNDERS } from './genome.js';
import { buildTerrain } from './terrain.js';

const CLASSES = { Simulation, Environment, Biota, SpeciesRegistry, Analytics, RNG };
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
  const shells = recs.map(r => r.t === 'ta' ? r.v : r.t === 'a' ? [] : r.t === 'm' ? new Map() : r.t === 's' ? new Set() : Object.create(r.c ? CLASSES[r.c].prototype : Object.prototype));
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
    params: { ...P }, founders: FOUNDERS.map(f => f.spId), seed: sim.seed, graph: encode(sim, new Map([[sim.ter, 'terrain']])), ...extra,
  };
  await tx('readwrite', s => s.put(snap, KEY));
  return snap;
}

export async function loadTank() {
  const snap = await tx('readonly', s => s.get(KEY));
  if (!snap || snap.v !== 1) return null;
  Object.assign(P, snap.params);
  snap.founders.forEach((id, k) => { if (FOUNDERS[k]) FOUNDERS[k].spId = id; });
  const ter = buildTerrain(snap.seed);
  const sim = decode(snap.graph, tag => tag === 'terrain' ? ter : undefined);
  if (!(sim instanceof Simulation)) return null;
  return { sim, snap };
}

export async function clearTank() { await tx('readwrite', s => s.delete(KEY)); }
