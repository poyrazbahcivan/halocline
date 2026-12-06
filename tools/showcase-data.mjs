// Extract real data from a snapshot for the showcase deck: fields, species, phylogeny, one focal brain/genome/organs,
// and a 1-day diel run (hourly). Read-only on the snapshot (works on an in-memory copy).
// usage: node tools/showcase-data.mjs <snapshot> <out.json> [hours=24]
import { readFileSync, writeFileSync } from 'node:fs';
const [SNAP, OUT, HOURS = '24'] = process.argv.slice(2);
const { importSnapshot } = await import('../js/persist.js');
const { express } = await import('../js/evo/genome.js');
const { develop, CORE_IN, ORG_IN } = await import('../js/evo/develop.js');
const { organDescriptors } = await import('../js/evo/biomech2.js');
const { TISSUES, NT } = await import('../js/evo/organ.js');
const { NX, NY } = await import('../js/terrain.js');
const sim = importSnapshot(readFileSync(SNAP, 'utf8')).sim, B = sim.biota, E = sim.env;
const r3 = x => Math.round(x * 1000) / 1000;
const out = { day: sim.day, NX, NY, tissues: TISSUES };

// fields
out.solid = Array.from(E.solid.slice(0, NX * NY));
out.fields = {};
for (const k of ['T', 'O2', 'NO3', 'PO4', 'DOC', 'ZOO', 'BAC', 'NH4']) if (E.f[k]) out.fields[k] = Array.from(E.f[k].slice(0, NX * NY), r3);
out.fields.pH = Array.from(E.pH.slice(0, NX * NY), r3);
out.fields.speed = Array.from({ length: NX * NY }, (_, c) => r3(Math.hypot(E.u[c], E.v[c]) * 100));

// species + phylogeny
const live = B.fish.filter(f => !f.dead);
out.phylo = sim.species.list.map(s => ({ id: s.id, parent: s.parent, born: r3(s.born), extinct: s.extinct === null ? null : r3(s.extinct), name: s.name, count: s.count, founder: s.founder, color: s.color }));
const bySp = new Map();
for (const f of live) { if (!bySp.has(f.sp)) bySp.set(f.sp, []); bySp.get(f.sp).push(f); }
out.species = [];
for (const [sp, fs] of bySp) {
  const s = sim.species.byId.get(sp), tis = new Float64Array(NT); let org = 0, nb = 0, hid = 0, syn = 0, gate = 0, ng = 0;
  const sample = fs.slice(0, 12);
  for (const f of sample) {
    if (f.g?.dev) { const d = organDescriptors(develop(express(f.g.dev))); org += d.length; nb++; for (const o of d) for (let t = 0; t < NT; t++) tis[t] += o.Vt[t] * Math.pow(f.L, 3); }
  }
  for (const f of fs) { if (f.brain) { hid += f.brain.N - f.brain.nIn - 7; syn += f.brain.src.length; } if (f.gateG != null) { gate += f.gateG; ng++; } }
  const tsum = tis.reduce((a, b) => a + b, 0) || 1;
  out.species.push({ sp, name: s?.name, n: fs.length, M: r3(fs.reduce((a, f) => a + f.M, 0) / fs.length), L: r3(fs.reduce((a, f) => a + f.L, 0) / fs.length * 1000), diet: r3(fs.reduce((a, f) => a + (f.ph?.diet ?? 0), 0) / fs.length), organs: nb ? r3(org / nb) : null, tissue: Array.from(tis, v => r3(v / tsum)), syn: r3(syn / fs.length), color: s?.color, gen: Math.max(...fs.map(f => f.gen ?? 0)) });
}
out.species.sort((a, b) => b.n - a.n);

// focal animal: the most connected brain among organ-genome animals of an abundant mobile species
const cand = live.filter(f => f.brain && f.g?.dev).sort((a, b) => b.brain.src.length - a.brain.src.length);
const F = cand[0];
if (F) {
  const b = F.brain;
  out.focal = { id: F.id, sp: F.sp, name: sim.species.byId.get(F.sp)?.name, M: r3(F.M), L: r3(F.L * 1000), sex: F.sex, age: r3(F.age ?? 0), gate: F.gateG ?? null,
    brain: { nIn: b.nIn, N: b.N, src: Array.from(b.src), dst: Array.from(b.dst), w: Array.from(b.w, r3), w0: Array.from(b.w0 ?? b.w, r3), eta: Array.from(b.eta ?? [], r3), act: Array.from(b.act), tau: b.tauS ? Array.from(b.tauS, r3) : null,
      inOwner: b.inOwner ? Array.from(b.inOwner) : null, inSlot: b.inSlot ? Array.from(b.inSlot) : null, a: Array.from(b.a, r3) },
    coreIn: CORE_IN, orgIn: ORG_IN,
    genome: ['a', 'b'].map(k => F.g.dev[k].map(g => ({ id: g.id, t: g.t, on: g.on !== false }))),
    organs: organDescriptors(develop(express(F.g.dev))).map(o => ({ Vt: Array.from(o.Vt, r3), side: o.side, A: r3(o.A ?? 0) })) };
}

// diel run
out.diel = [];
const d0 = sim.day, H = +HOURS;
let next = 0;
while (sim.day - d0 < H / 24) {
  sim.advance(64);
  const h = (sim.day - d0) * 24;
  if (h >= next) {
    const d = E.diag, fs = B.fish.filter(f => !f.dead && f.dr);
    const dr = [0, 0, 0, 0, 0, 0, 0]; for (const f of fs) for (let o = 0; o < 7; o++) dr[o] += f.dr[o] / fs.length;
    out.diel.push({ h: r3(h), hour: r3(sim.hour ?? ((sim.day % 1) * 24)), T: r3(d.T), O2: r3(d.O2), pH: r3(d.pH), PAR: r3(d.PAR ?? d.par ?? 0), NO3: r3(d.NO3), pCO2: r3(d.pCO2 ?? 0), omega: r3(d.omega ?? 0), dr: dr.map(r3) });
    next += 0.5;
  }
}
writeFileSync(OUT, JSON.stringify(out));
console.log('ok', Object.keys(out), 'species', out.species.length, 'phylo', out.phylo.length, 'diel', out.diel.length, 'focal', out.focal?.name, out.focal?.brain.src.length);
