// Science dashboard export (dashboard.html): one compact JSON of the live tank, written by the engine at each save.
// Read-only on the simulation (computes summaries; never mutates state, never draws random numbers).
import { CHEM_SERIES, SEL_TRAITS } from './analytics.js';
import { NX, NY, LX, LY, LZ } from './terrain.js';
import { organDescriptors } from './evo/biomech2.js';
import { TISSUES, NT } from './evo/organ.js';
import { express as devExpress } from './evo/genome.js';
import { develop as devDevelop } from './evo/develop.js';
import { nameClusters } from './behaviour.js';
import { infoSummary } from './observe/info.js';
import { PLANT_FORMS, plantVarieties } from './flora.js';

const r = (x, d = 3) => (Number.isFinite(x) ? +x.toFixed(d) : null);
const hex = c => Array.isArray(c) ? '#' + c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('') : c;
const thin = (a, n) => { if (a.length <= n) return a; const s = a.length / n, o = []; for (let i = 0; i < n; i++) o.push(a[Math.floor(i * s)]); o.push(a[a.length - 1]); return o; };
const qs = (a, ps) => { const b = a.filter(Number.isFinite).sort((x, y) => x - y); return ps.map(p => b.length ? b[Math.min(b.length - 1, Math.floor(p * (b.length - 1)))] : null); };

export function dashExport(sim, extra = {}) {
  const B = sim.biota, E = sim.env, A = sim.analytics, live = B.fish.filter(f => !f.dead);
  const out = { v: 1, at: Date.now(), day: r(sim.day, 3), hour: r((sim.day % 1) * 24, 2), ...extra };
  out.geo = { NX, NY, LX, LY, LZ };
  // ---- water chemistry: current diagnostics and the analytics history (thinned)
  out.diag = Object.fromEntries(Object.entries(E.diag).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, r(v, 4)]));
  const idx = thin(A.t.map((_, i) => i), 480);
  out.series = { t: idx.map(i => r(A.t[i], 3)), keys: CHEM_SERIES.map(([k, l, u]) => ({ k, l, u })), s: Object.fromEntries(CHEM_SERIES.map(([k]) => [k, idx.map(i => A.s[k] && Number.isFinite(A.s[k][i]) ? r(A.s[k][i], 4) : null)])) };
  // ---- species, phylogeny, populations over time
  const bySp = new Map(); for (const f of live) { if (!bySp.has(f.sp)) bySp.set(f.sp, []); bySp.get(f.sp).push(f); }
  out.phylo = sim.species.list.map(s => ({ id: s.id, p: s.parent, b: r(s.born, 2), x: s.extinct === null ? null : r(s.extinct, 2), name: s.name, n: bySp.get(s.id)?.length || 0, c: hex(s.color), f: !!s.founder, tl: r(s.tl, 2) }));
  const pi = thin(A.pop.map((_, i) => i), 360);
  out.pop = pi.map(i => ({ t: r(A.pop[i].t, 3), c: A.pop[i].c }));
  out.species = [];
  for (const [sp, fs] of bySp) {
    const s = sim.species.byId.get(sp), n = fs.length, m = k => fs.reduce((a, f) => a + (f[k] || 0), 0) / n;
    const tis = new Array(NT).fill(0); let nb = 0, orgs = 0;
    for (const f of fs.slice(0, 4)) if (f.g?.dev) { const d = organDescriptors(devDevelop(devExpress(f.g.dev))); orgs += d.length; nb++; for (const o of d) for (let t = 0; t < NT; t++) tis[t] += o.Vt[t]; }
    const ts = tis.reduce((a, b) => a + b, 0) || 1;
    const br = fs.filter(f => f.brain), hid = br.map(f => f.brain.N - f.brain.nIn - f.brain.nOut);
    const cap = f => f.cap || {};
    const kinds = {}; for (const f of fs) kinds[f.mode] = (kinds[f.mode] || 0) + 1;
    out.species.push({
      id: sp, name: s?.name, c: hex(s?.color), n, sessile: fs.filter(f => f.sessile).length, mature: fs.filter(f => f.mature).length,
      L: r(m('L') * 1000, 1), M: r(m('M'), 3), age: r(m('age'), 1), gen: Math.max(...fs.map(f => f.gen || 0)), E: r(m('E'), 0), health: r(m('health'), 3),
      diet: r(fs.reduce((a, f) => a + f.ph.diet, 0) / n, 3), hue: r(fs.reduce((a, f) => a + f.ph.hue, 0) / n, 3), con: r(m('conspic'), 3),
      swim: r(fs.reduce((a, f) => a + (cap(f).swimBL || 0), 0) / n, 2), armour: r(fs.reduce((a, f) => a + (cap(f).armour || 0), 0) / n, 3),
      toxic: r(fs.reduce((a, f) => a + (cap(f).toxic || 0), 0) / n, 3), vision: r(fs.reduce((a, f) => a + (cap(f).vision || 0), 0) / n, 3),
      gate: r(fs.reduce((a, f) => a + (f.gateG ?? 0), 0) / n, 3), cns: r(fs.reduce((a, f) => a + (f.cnsF || 0), 0) / n, 5), bMult: r(fs.reduce((a, f) => a + (f.brainMult ?? 1), 0) / n, 4),
      hid: qs(hid, [0.1, 0.5, 0.9]), hCap: qs(br.map(f => f.brain.hCap ?? NaN), [0.5])[0], syn: r(br.reduce((a, f) => a + f.brain.src.length, 0) / Math.max(1, br.length), 1),
      par: r(m('par'), 3), parMax: r(Math.max(0, ...fs.map(f => f.par || 0)), 1), cleaned: r(m('cleaned'), 2), avers: r(fs.reduce((a, f) => a + (f.avers ? Math.max(...f.avers) : 0), 0) / n, 3),
      lh: { batch: r(fs.reduce((a, f) => a + (f.ph.batch ?? 2.5), 0) / n, 2), pld: r(fs.reduce((a, f) => a + (f.ph.pld ?? 4), 0) / n, 2), settle: r(fs.reduce((a, f) => a + (f.ph.settle ?? 0.4), 0) / n, 3),
        clonal: r(fs.reduce((a, f) => a + (f.ph.clonal ?? 0), 0) / n, 3), aggr: r(fs.reduce((a, f) => a + (f.ph.aggr ?? 0), 0) / n, 3), care: r(fs.reduce((a, f) => a + (f.ph.care ?? 1), 0) / n, 3),
        members: fs.reduce((a, f) => a + (f.nInd || 1), 0), si: fs.filter(f => (f.nInd || 1) > 1).length, homes: fs.filter(f => f.homeX != null).length, genets: new Set(fs.map(f => f.genet).filter(g => g != null)).size },
      tis: tis.map(v => r(v / ts, 4)), organs: nb ? r(orgs / nb, 1) : null, modes: kinds, tl: r(s?.tl, 2),
      mean: s?.mean ? Object.fromEntries(Object.entries(s.mean).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, r(v, 3)])) : {},
    });
  }
  out.species.sort((a, b) => b.n - a.n);
  out.tissues = TISSUES;
  // ---- life history (P8): super-individuals, territory, clonal fragments, realised larval durations
  { const pl = B._pldLog || [], mem = live.reduce((a, f) => a + (f.nInd || 1), 0);
    out.lh = { agents: live.length, members: mem, si: live.filter(f => (f.nInd || 1) > 1).length, siMerged: B.siMerged || 0, contests: B.terrN || 0, clones: B.clones || 0,
      homes: live.filter(f => f.homeX != null).length, pld: qs(pl, [0.1, 0.5, 0.9]).map(v => r(v, 2)), pldN: pl.length,
      pldHist: (() => { const h = new Array(16).fill(0); for (const v of pl) h[Math.min(15, Math.floor(v / 2))]++; return h; })() }; }
  // trait trajectories (evolution through trait space), thinned, per living species
  out.traits = {}; for (const [id, v] of A.traits) if (bySp.has(id)) out.traits[id] = thin(v, 70).map(o => ({ t: r(o.t, 2), n: o.n, ...Object.fromEntries(SEL_TRAITS.map(k => [k, r(o[k], 3)])) }));
  out.selTraits = SEL_TRAITS;
  // ---- food web (J/d), trophic levels, deaths
  out.flows = [...B.flows].filter(([, v]) => v > 1).map(([k, v]) => { const [src, sp] = k.split('>'); return [src, +sp, r(v, 1)]; });
  const dr = A.deathsRec.filter(d => d.day > sim.day - 3), causes = {};
  for (const d of dr) { const c = causes[d.cause] || (causes[d.cause] = {}); c[d.sp] = (c[d.sp] || 0) + 1; }
  out.deaths = { since: r(sim.day - 3, 2), causes };
  out.lifespan = {}; for (const d of A.deathsRec.slice(-1500)) (out.lifespan[d.sp] ||= []).push(r(d.age, 1));
  // ---- genetics and selection (largest species)
  out.genetics = [];
  for (const s of out.species.slice(0, 8)) {
    const g = A.popgen(s.id), sel = A.selection(s.id);
    out.genetics.push({ id: s.id, g: g && { Ne: r(g.Ne, 1), Ho: r(g.Ho), He: r(g.He), Fis: r(g.Fis), Gst: r(g.Gst, 4), alleles: r(g.alleles, 2), mhcHet: r(g.mhcHet) }, sel: sel.rows.map(o => ({ k: o.trait, b: r(o.beta, 4), se: r(o.se, 4) })), selN: sel.n });
  }
  // ---- behaviour observer, parasites, organ types
  if (sim.behav) { nameClusters(sim); const S = sim.behav; out.behav = { c: S.c.map(c => c.map(v => r(v, 3))), n: S.n, mean: S.mean.map(v => r(v, 3)), sd: S.m2.map(v => r(Math.sqrt(v), 3)), names: S.names, N: S.N }; }
  const stg = {}, shl = {}; for (const f of live) { if (f.stungDay != null && sim.day - f.stungDay < 0.25) stg[f.sp] = (stg[f.sp] || 0) + 1; if (f.shelterDay != null && sim.day - f.shelterDay < 0.25) shl[f.sp] = (shl[f.sp] || 0) + 1; }
  out.sting = { stung: stg, shelter: shl };
  out.info = infoSummary(sim); out.displaying = live.filter(f => f.disp > 0.05).length;
  out.parasites = { pool: r(sim.parasites?.pool, 1), loads: live.filter(f => !f.sessile && f.par > 0.05).slice(0, 600).map(f => [f.sp, r(f.par, 2), r(f.L * 1000, 0)]) };
  // ---- balance: diversity, dominance, host-specific epidemics, plant forms and varieties, detritus food (2026-12-07)
  {
    const B = sim.biota, env = sim.env, Hs = cs => { const n = cs.reduce((a, b) => a + b, 0); let h = 0; for (const v of cs) if (v > 0) h -= v / n * Math.log(v / n); return h; };
    const hist = [], pop = sim.analytics.pop || [], step = Math.max(1, Math.floor(pop.length / 400));
    for (let i = 0; i < pop.length; i += step) { const cs = Object.values(pop[i].c), n = cs.reduce((a, b) => a + b, 0); hist.push([r(pop[i].t, 2), r(Math.exp(Hs(cs)), 2), n ? r(Math.max(...cs) / n, 3) : 0, cs.length]); }
    const SL = env.labile ? env.labile() : null; let soc = 0, socl = 0; for (let i = 0; i < env.SOC.length; i++) { soc += env.SOC[i]; socl += SL ? SL[i] : 0; }
    const vars = plantVarieties(B.plants);
    out.balance = {
      hist, plantHist: (B.plantLog || []).slice(-400),
      strains: (B.strains || []).filter(s => s.n > 0).sort((a, b) => b.n - a.n).slice(0, 120).map(s => ({ id: s.id, root: s.root, parent: s.parent, how: s.how, key: s.key, sp: s.sp, n: s.n, peak: s.peak, inf: s.inf, rec: s.rec, killed: s.killed, vir: r(s.vir, 3), born: r(s.born, 1) })),
      ended: (B.strainHist || []).slice(-120).map(s => ({ id: s.id, root: s.root, how: s.how, key: s.key, vir: r(s.vir, 3), sp: s.sp, born: r(s.born, 1), end: r(s.end, 1), peak: s.peak, inf: s.inf, killed: s.killed })),
      plantSp: (B.plantSp?.list || []).filter(s => s.extinct == null || sim.day - s.extinct < 60).map(s => ({ id: s.id, type: s.type, name: s.name, n: s.n, peak: s.peak, born: r(s.born, 1), parent: s.parent, extinct: s.extinct == null ? null : r(s.extinct, 1), census: !!s.census || !!s.founder })),
      nStrains: (B.strains || []).length, pool: r(sim.parasites?.pool, 0),
      plants: PLANT_FORMS.map((F, t) => { const ps = B.plants.filter(p => p.type === t); return { name: F.name, what: F.what, n: ps.length, C: r(ps.reduce((a, p) => a + p.C, 0), 0), vars: vars.filter(v => v.type === t).length }; }),
      varieties: vars.length, soc: r(soc / env.SOC.length, 0), labile: SL ? r(socl / SL.length, 1) : null,
    };
  }
  if (sim.orgTypes) out.organTypes = sim.orgTypes.types.slice(0, 80).map(t => ({ id: t.id, label: t.label, founder: t.founder, first: r(t.first, 1), carriers: t.carriers, peak: t.peak, est: t.est === null ? null : r(t.est, 1), v: t.v.map(x => r(x, 3)) }));
  // ---- spatial: water fields (x-y section) and animal positions
  const solid = E.solid ? Array.from(E.solid.slice(0, NX * NY)) : [];
  out.fields = { solid };
  for (const k of ['T', 'O2', 'NO3', 'PO4', 'NH4', 'ZOO', 'BAC', 'DOC', 'PHY', 'DET']) if (E.f[k]) out.fields[k] = Array.from(E.f[k].slice(0, NX * NY), v => r(v, 3));
  if (E.pH) out.fields.pH = Array.from(E.pH.slice(0, NX * NY), v => r(v, 4));
  if (E.light) out.fields.light = Array.from(E.light.slice(0, NX * NY), v => r(v, 2));
  if (E.u) out.fields.speed = Array.from({ length: NX * NY }, (_, c) => r(Math.hypot(E.u[c], E.v[c]) * 100, 3));
  out.animals = live.map(f => [r(f.x, 3), r(f.y, 3), r(f.z, 3), f.sp, r(f.L * 1000, 0), f.sessile ? 1 : 0]);
  // ---- focal brain: the most connected organ-genome brain
  const F = live.filter(f => f.brain && f.g?.dev).sort((a, b) => b.brain.src.length - a.brain.src.length)[0];
  if (F) {
    const b = F.brain;
    out.brain = { id: F.id, sp: F.sp, name: sim.species.byId.get(F.sp)?.name, nIn: b.nIn, nOut: b.nOut, N: b.N, hCap: b.hCap ?? null, outNames: b.outNames || null,
      src: Array.from(b.src), dst: Array.from(b.dst), w: Array.from(b.w, v => r(v, 3)), a: Array.from(b.a, v => r(v, 3)), tau: b.tauS ? Array.from(b.tauS, v => r(v, 3)) : null,
      inOwner: b.inOwner ? Array.from(b.inOwner) : null };
  }
  // ---- M9 water sections (lagoon, crest, back reef): chemistry, flow, habitat and who lives where
  if (sim.envs) {
    const S = sim.envs.length, names = S === 3 ? ['Lagoon', 'Crest', 'Back reef'] : sim.envs.map((_, s) => 'Section ' + (s + 1));
    const sec = sim.envs.map((e, s) => ({ name: names[s], z0: r(e.ter.z0, 2), z1: r(e.ter.z1, 2), vol: r(e.volume * 1000, 0), equip: !!e.equip, n: 0, ses: 0, sp: {}, plants: 0, turf: 0, cca: 0, area: 0,
      d: Object.fromEntries(['T', 'O2', 'bedO2', 'NO3', 'PO4', 'PHY', 'pH', 'bedPAR', 'meanSpeed', 'H2S'].map(k => [k, r((e.secDiag || e.diag)[k] ?? 0, 4)])) }));
    for (const f of live) { const q = sec[B.envOf(f).sec || 0], k = f.nInd || 1; q.n += k; if (f.sessile) q.ses += k; q.sp[f.sp] = (q.sp[f.sp] || 0) + k; }
    for (const p of B.plants) sec[B.envOf(p).sec || 0].plants += p.C;
    const bn = sim.benthos; if (bn && bn.psec) for (let k = 0; k < bn.n; k++) { const q = sec[bn.psec[k]]; q.turf += bn.turf[k] * bn.area[k]; q.cca += bn.cca[k] * bn.area[k]; q.area += bn.area[k]; }
    for (const q of sec) { q.turf = r(q.turf / Math.max(1e-9, q.area), 1); q.cca = r(q.cca / Math.max(1e-9, q.area), 3); q.plants = r(q.plants, 0); q.nsp = Object.keys(q.sp).length; q.top = Object.entries(q.sp).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, n]) => ({ name: sim.species.byId.get(+id)?.name || id, n })); delete q.sp; delete q.area; }
    out.sections = sec;
  }
  return out;
}
