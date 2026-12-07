// Specimen export for the Observatory (dashboard.html, Specimens view): for every living species a few real individuals
// (the most typical adult, the largest, the youngest), each with its body exactly as the monitor draws it (the trunk
// instance of the fish shader and the organ instances of render-parts.js, posed at the origin), its organs with tissue
// composition and function, its senses, its nervous system with live activations, and its genome (quantitative loci
// on chromosomes and the developmental genes of both haplotypes).
// Read-only on the simulation: never mutates state, never draws random numbers.
import { packParts, packColony, colonyKind, PART_W } from './render-parts.js';
import { O, ROLE } from './evo/morph.js';
import { organDescriptors } from './evo/biomech2.js';
import { express as devExpress } from './evo/genome.js';
import { develop as devDevelop } from './evo/develop.js';
import { organVector, TISSUES, NT } from './evo/organ.js';
import { labelOf } from './organ-types.js';
import { eyesOf, nosesOf, linesOf } from './evo/sense.js';
import { LOCI, CHROMS } from './genome.js';

const r = (x, d = 4) => (Number.isFinite(x) ? +(+x).toFixed(d) : null);
const W = PART_W * 4, MAXI = 1600;
const ROLE_NAMES = Object.entries(ROLE);
const TYPE = { axis: 0, mod: 1, org: 2, hox: 3, node: 4, conn: 5 };
const cache = new Map();   // animal id -> { key, parts, partOf }

/** Organ instances of animal f at the origin, and for each instance the index of the body part it belongs to. */
function geometry(f, colony) {
  const key = `${f.id}:${r(f.L, 4)}:${colony}:${f.body.parts.length}`, c = cache.get(f.id);
  if (c && c.key === key) return c;
  const I = new Float32Array(W * MAXI), pitch = f.body.radial ? Math.PI / 2 : 0;
  let n = 0; const partOf = [];
  const g = { ...f, phase: 0, U: 0, turn: 0, dead: false };
  if (colony) { n = packColony(I, 0, g, colony, 0); for (let k = 0; k < n; k++) partOf.push(-1); }
  else {
    // instances per part: pack growing prefixes of the part list (children read their parent's tip, so prefixes are exact)
    for (let i = 0; i < f.body.parts.length && n < MAXI; i++) {
      const m = packParts(I, 0, { ...g, body: { ...f.body, parts: f.body.parts.slice(0, i + 1) } }, [0, 0, 0], 0, pitch, 0, 0, 0, 0);
      for (let k = n; k < m; k++) partOf.push(i);
      n = Math.max(n, m);
    }
    n = packParts(I, 0, g, [0, 0, 0], 0, pitch, 0, 0, 0, 0);
  }
  const out = { key, parts: Array.from(I.subarray(0, n * W), v => r(v, 5)), partOf: partOf.slice(0, n) };
  cache.set(f.id, out);
  return out;
}

/** The fish-shader trunk instance (render.js fishInstances.put), posed at the origin. */
function trunk(f) {
  const p = f.ph, I = new Array(72).fill(0), juv = f.mature === false ? 1 : 0, fins = f.finN ?? 1;
  const swimmer = !f.body || (f.cap && f.cap.swimBL >= 1);
  I[3] = Math.max(0.006, f.L); I[5] = f.body && f.body.radial ? Math.PI / 2 : 0;
  I[10] = f.male ? 4 : 0; I[11] = f.health ?? 1;
  I[12] = p.depthR; I[13] = p.widthR; I[14] = p.head; I[15] = p.depthPos;
  I[16] = p.peduncle; I[17] = p.fork; I[18] = fins ? p.caudal : 0; I[19] = fins > 1 ? p.dorsalH : 0;
  I[20] = p.dorsalL; I[21] = fins > 2 ? p.analS : 0; I[22] = p.pectS; I[23] = p.eye * (1 + 0.5 * juv);
  I[24] = p.hue; I[25] = p.sat * (1 - 0.5 * juv); I[26] = juv ? Math.min(0.85, p.lum + 0.15) : p.lum; I[27] = p.hue2;
  I[28] = p.bars; I[29] = p.stripes; I[30] = p.spots; I[31] = p.patFreq;
  I[32] = p.contrast * (juv ? 0.5 : 1) * (swimmer ? 1 : 0.35); I[33] = p.counter; I[34] = swimmer ? p.irid : 0; I[35] = p.finHue;
  I[36] = f.male && f.mature ? p.ornament : 0; I[37] = Math.min(1, f.infected || 0);
  const prof = f.body && f.body.prof;
  if (prof) { I[39] = 1; for (let k = 0; k < 32; k++) I[40 + k] = prof[k]; I[18] = 0; I[19] = 0; I[21] = 0; I[22] = 0; }
  return I.map(v => r(v, 5));
}

function organs(f) {
  if (!f.g?.dev) return { list: [], senses: null };
  const body = devDevelop(devExpress(f.g.dev)), org = organDescriptors(body), L = f.L;
  const list = body.parts.map((q, i) => {
    const d = org[i]; if (!q.org || !d) return { i, parent: q.parent, kind: 'module' };
    const roles = f.body.parts[i]?.o ? f.body.parts[i].o[O.ROLES] : 0;
    const gp = d.gp, gla = Math.max(d.fb[8], d.ft[8]);
    return {
      i, parent: q.parent, depth: q.depth, seg: q.seg, side: q.side, gene: q.gene, x: r(q.x, 3),
      roles: ROLE_NAMES.filter(([, b]) => roles & b).map(([k]) => k.toLowerCase()), label: labelOf(organVector(d)),
      len: r(d.r.len * L * 1000, 2), r0: r(d.r.r0 * L * 1000, 3), rT: r(d.r.rT * L * 1000, 3), joints: d.r.joints, branch: d.r.branch,
      flat: r(d.r.flat, 2), hollow: r(d.r.hollow, 2), open: d.r.open, curv: r(d.r.curv, 2),
      az: r(d.a[1], 2), elev: r(d.a[2], 2), fwd: r(d.a[3], 2),
      fb: Array.from(d.fb, v => r(v, 3)), ft: Array.from(d.ft, v => r(v, 3)),
      gp: gla >= 0.02 ? Array.from(gp, v => r(v, 3)) : null,
      mass: r(d.mass * L ** 3 * 1e6 * 1000, 3), maint: r(d.maint, 6),   // mg (body-length units scaled to cm³ × g/cm³)
    };
  });
  const eyes = eyesOf(org, L).map(e => ({ D: r(e.D * 1000, 3), depth: r(e.depth * 1000, 3), blur: r(e.blur * 180 / Math.PI, 1), pho: r(e.pho, 2), side: e.side, gene: e.gene }));
  const noses = nosesOf(org, L).map(e => ({ S: r(e.S * 1e6, 4), mu: r(e.mu, 2), side: e.side, gene: e.gene }));
  const lines = linesOf(org, L).map(e => ({ S: r(e.S * 1e6, 4), canal: e.canal, uth: r(e.uth * 1000, 4), side: e.side, gene: e.gene }));
  return { list, senses: { eyes, noses, lines, visR: r(f.visR, 3) } };
}

function genome(f) {
  const q = { a: Array.from(f.g.a || [], v => r(v, 3)), b: Array.from(f.g.b || [], v => r(v, 3)) };
  if (!f.g.dev) return { q, dev: null };
  const ids = new Map();
  for (const [h, bit] of [[f.g.dev.a, 1], [f.g.dev.b, 2]]) for (const g of h || []) {
    const e = ids.get(g.id) || { id: g.id, t: TYPE[g.t] ?? 9, h: 0, on: false, g };
    e.h |= bit; e.on = e.on || !!g.on; ids.set(g.id, e);
  }
  const dev = [...ids.values()].sort((a, b) => a.id - b.id).map(({ id, t, h, on, g }) => {
    const x = g.t === 'hox' ? [r(g.pos, 2), r(g.w, 2), r(g.s, 2), g.tgt] : g.t === 'conn' ? [g.from, g.to, r(g.w, 2)] : g.t === 'node' ? [g.act, r(g.bias, 2)]
      : g.t === 'org' ? [g.ch?.length || 0, g.rep ?? 1] : g.t === 'mod' ? [g.k, g.rep ?? 1] : [];
    return [id, t, h, on ? 1 : 0, ...x];
  });
  return { q, dev };
}

function brainOf(f) {
  const b = f.brain; if (!b) return null;
  return { nIn: b.nIn, nOut: b.nOut, N: b.N, hCap: b.hCap ?? null, inNames: b.inNames || null, outNames: b.outNames || null,
    inOwner: b.inOwner ? Array.from(b.inOwner) : null, src: Array.from(b.src), dst: Array.from(b.dst), w: Array.from(b.w, v => r(v, 3)),
    a: Array.from(b.a, v => r(v, 3)), tau: b.tauS ? Array.from(b.tauS, v => r(v, 3)) : null, act: b.act ? Array.from(b.act) : null };
}

function specimen(sim, f, role) {
  const colony = f.body ? colonyKind(f) : 0;
  const geo = f.body ? geometry(f, colony) : { parts: [], partOf: [] };
  const num = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, r(v, 4)]));
  const o = organs(f);
  return {
    role, id: f.id, sp: f.sp, male: !!f.male, mature: !!f.mature, age: r(f.age, 2), gen: f.gen || 0, L: r(f.L * 1000, 2), M: r(f.M, 4), E: r(f.E, 1),
    health: r(f.health, 3), par: r(f.par || 0, 2), mode: f.mode || null, sessile: !!f.sessile, benthic: !!f.benthic, pos: [r(f.x, 3), r(f.y, 3), r(f.z, 3)],
    ph: num(f.ph), cap: num(f.cap), plan: f.bodyPlan || null, colony, radial: !!f.body?.radial,
    trunk: colony ? null : trunk(f), parts: geo.parts, partOf: geo.partOf,
    organs: o.list, senses: o.senses, brain: brainOf(f), genome: genome(f), mother: f.mother ?? null, father: f.father ?? null,
  };
}

export function specimenExport(sim, maxSpecies = 30) {
  const live = sim.biota.fish.filter(f => !f.dead && f.body), bySp = new Map();
  for (const f of live) { if (!bySp.has(f.sp)) bySp.set(f.sp, []); bySp.get(f.sp).push(f); }
  const out = { v: 1, at: Date.now(), day: r(sim.day, 3), tissues: TISSUES, nt: NT,
    loci: LOCI.map(l => ({ n: l.name, c: l.chr, l: l.label, u: l.unit, lo: l.min, hi: l.max, p: r(l.pos, 3), k: l.kind })), chroms: CHROMS, species: [] };
  const seen = new Set();
  for (const [sp, fs] of [...bySp].sort((a, b) => b[1].length - a[1].length).slice(0, maxSpecies)) {
    const adults = fs.filter(f => f.mature), pool = adults.length ? adults : fs;
    // most typical adult: closest to the medians of log length, health and age (z-scored)
    const med = k => { const v = pool.map(k).sort((a, b) => a - b); return v[v.length >> 1]; };
    const sd = k => { const v = pool.map(k), m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) || 1; };
    const ks = [f => Math.log(f.L), f => f.health ?? 1, f => f.age || 0], mu = ks.map(med), s = ks.map(sd);
    const typical = pool.reduce((best, f) => { const d = ks.reduce((a, k, i) => a + ((k(f) - mu[i]) / s[i]) ** 2, 0); return d < best[1] ? [f, d] : best; }, [pool[0], Infinity])[0];
    const largest = fs.reduce((a, f) => f.L > a.L ? f : a, fs[0]), youngest = fs.reduce((a, f) => (f.age || 0) < (a.age || 0) ? f : a, fs[0]);
    const picks = [[typical, 'typical'], [largest, 'largest'], [youngest, 'youngest']].filter(([f]) => f && !seen.has(f.id) && (seen.add(f.id), true));
    out.species.push({ id: sp, n: fs.length, specimens: picks.map(([f, role]) => specimen(sim, f, role)) });
  }
  for (const id of cache.keys()) if (!seen.has(id)) cache.delete(id);
  return out;
}
