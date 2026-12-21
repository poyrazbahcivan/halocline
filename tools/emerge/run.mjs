// Emergence tests E2-E7, E9, E10 (master plan K): one run = one test x condition x seed from a tank snapshot.
// usage: node tools/emerge/run.mjs <E2|E3|E4|E5|E6|E7|E8|E9|E10|E11> <test|ctrl> <seed> <days> <snapshot> <out.json>
// Controls: E11 feeds the ampullae another animal's reading (P.eleShuffle); E3 removes all mobile predators; E4 turns off learned aversion; E5 removes ectoparasites; E6 removes stings;
// E7 scatters hatchlings (no kin neighbourhoods); E10's TEST is tinted water (CDOM x 8), its ctrl clear water; E9 removes egg predation and the clutch's oxygen boundary layer (nothing for a guarding father to protect).
// Every 5 days it records the test's statistic; the verdict compares test and control runs (tools/emerge/score.mjs).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
globalThis.HALOCLINE_PINS = { solidBodies: 0, prodModel: 0, finPhys: 0, rockSupport: 0 };   // baseline physics (notebook 77)
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const [TEST, COND, SEED, DAYS, SNAP, OUT] = process.argv.slice(2);
{ // two queues may share the run list (notebook 80): skip a run that is finished or held by a live process
  const { existsSync, readFileSync: rd, writeFileSync: wr, unlinkSync } = await import('node:fs');
  if (existsSync(OUT) && rd(OUT, 'utf8').includes('wallMin')) { console.log('skip: finished'); process.exit(0); }
  const LOCK = OUT + '.lock';
  if (existsSync(LOCK)) { const pid = +rd(LOCK, 'utf8'); try { process.kill(pid, 0); console.log('skip: held by ' + pid); process.exit(0); } catch {} }
  wr(LOCK, String(process.pid)); process.on('exit', () => { try { if (+rd(LOCK, 'utf8') === process.pid) unlinkSync(LOCK); } catch {} });
}
const { P } = await import(join(ROOT, 'js/params.js'));
const { importSnapshot } = await import(join(ROOT, 'js/persist.js'));
const { RNG } = await import(join(ROOT, 'js/rng.js'));
const { FOUNDERS } = await import(join(ROOT, 'js/genome.js'));
const { addCNSTank, repairFounderIds, completeFishSenses, addGates, placeFinsTank } = await import(join(ROOT, 'js/evo/organism.js'));
const { toxicOf } = await import(join(ROOT, 'js/evo/biomech2.js'));
const { infoSummary } = await import(join(ROOT, 'js/observe/info.js'));
const { express: devExpress } = await import(join(ROOT, 'js/evo/genome.js'));
const { develop: devDevelop } = await import(join(ROOT, 'js/evo/develop.js'));
const DEVM = await import(join(ROOT, 'js/evo/develop.js')), ORG = await import(join(ROOT, 'js/evo/organism.js')), ORGAN = await import(join(ROOT, 'js/evo/organ.js')), GEN = await import(join(ROOT, 'js/evo/genome.js'));
const sim = importSnapshot(readFileSync(SNAP, 'utf8')).sim;
// the same load-time migrations as the engine (kiosk/engine.mjs), so old snapshots carry every current gene
repairFounderIds(sim); if (P.organGenomes) { completeFishSenses(sim); addGates(sim); placeFinsTank(sim); addCNSTank(sim, FOUNDERS); }
Object.assign(sim.rng, new RNG(+SEED));
P.maxFish = 600;   // the base tank's size: keeps every run fast and comparable
P.solidBodies = 0; // the queue began before solid bodies (notebook 69): every pair runs the physics it started with
P.prodModel = 0; P.finPhys = 0;   // notebook 77: pinned off (predates honest fins)   // the areal production model (notebook 72) is off for every queued pair, like solid bodies
const ctrl = COND === 'ctrl', B = sim.biota, nm = id => sim.species.byId.get(id)?.name;
if (ctrl && TEST === 'E3') for (const f of B.fish) if (!f.sessile && f.ph.diet >= 0.6) f.dead = true;
if (ctrl && TEST === 'E3') if ('immig' in P) P.immig = 0;
if (ctrl && TEST === 'E4') P.aversionOn = 0;
if (ctrl && TEST === 'E5') { P.parOn = 0; for (const f of B.fish) f.par = 0; }
if (ctrl && TEST === 'E6') P.stingOn = 0;
if (ctrl && TEST === 'E9') { P.eggPredOn = 0; P.eggBL = 0; }
if (ctrl && TEST === 'E7') P.birthScatter = 1;
if (ctrl && TEST === 'E2') P.dispShuffle = 1;
if (TEST === 'E8') P.terrOn = ctrl ? 0 : 1;        // E8: defence on vs off; aggression only matters (costs and pays) when on   // receivers see scrambled displays: same cost, no information
if (!ctrl && TEST === 'E10') P.kCDOM = 0.01;   // tea-coloured water: dissolved organics absorb the blue end (sensory drive)
if (TEST === 'E11') { P.electroOn = 1; P.eleShuffle = ctrl ? 1 : 0; DEVM.SENSE_OPT.electro = true; seedAmpullae(); }   // E11: electroreception that informs vs the same sense fed another animal's reading
// E11 standing variation (design fixed 2026-12-19 about 02:05, before any E11 result): the gain mutation is ~1e-4 per gamete,
// too rare to appear and spread within 150 days, so both arms start from the same seeded minority. 15 % of mobile
// animals that carry a lateral-line organ (MEC) get jelly-canal tissue (GLA) on that organ, as the tisGain mutation
// would (logit max - 2.5), in both haplotypes, plus one connection from the new ELE.field port to a random core
// output (same gene id in every carrier, weight N(0, 0.5)). Genes are interned (shared), so carriers get copies.
// Same picks in both arms (sim rng seeded identically); only the information in the reading differs.
function seedAmpullae() {
  const { grow } = ORG, { T } = ORGAN, { portRef, connGene } = GEN;
  const frac = (l, k) => { let m = -Infinity, s = 0; for (const v of l) m = Math.max(m, v); for (const v of l) s += Math.exp(v - m); return Math.exp(l[k] - m) / s; };
  let maxId = 0; for (const f of sim.biota.fish) for (const h of [f.g?.dev?.a, f.g?.dev?.b]) if (h) for (const g of h) maxId = Math.max(maxId, g.id);
  const CID = maxId + 1; let n = 0, cand = 0;
  for (const f of sim.biota.fish) {
    if (f.dead || f.sessile || !f.g?.dev) continue;
    const org = devExpress(f.g.dev).find(g => g.t === 'org' && g.on && Math.max(frac(g.tb, T.MEC), frac(g.tt, T.MEC)) >= 0.02);
    if (!org) continue; cand++;
    if (sim.rng.f() >= 0.15) continue;
    const to = portRef(0, 32 + Math.floor(sim.rng.f() * 7)), w = sim.rng.gauss() * 0.5;
    for (const side of ['a', 'b']) {
      const h = f.g.dev[side], i = h.findIndex(g => g.id === org.id); if (i < 0) continue;
      const o = { ...h[i], tb: Float32Array.from(h[i].tb), tt: Float32Array.from(h[i].tt) };
      for (const arr of [o.tb, o.tt]) { let mx = -Infinity; for (const v of arr) mx = Math.max(mx, v); if (arr[T.GLA] < mx - 2.5) arr[T.GLA] = mx - 2.5; }
      const nh = h.slice(); nh[i] = o; nh.push(connGene(CID, portRef(org.id, 11), to, w)); nh.sort((x, y) => x.id - y.id); f.g.dev[side] = nh;
    }
    grow(f); n++;
  }
  console.log(`E11 seeding: ${n} of ${cand} mobile animals with a lateral-line organ now carry an ampulla`);
}
const tox = f => !f.cap ? 0 : f.cap.toxic ?? (f.cap.toxic = f.g?.dev ? toxicOf(devDevelop(devExpress(f.g.dev))) : 0);
const corr = (a, b) => { const n = a.length; if (n < 3) return null; const ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n; let c = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { c += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return va && vb ? c / Math.sqrt(va * vb) : null; };
function stat() {
  const live = B.fish.filter(f => !f.dead), mob = live.filter(f => !f.sessile);
  const o = { day: +sim.day.toFixed(2), n: live.length };
  if (TEST === 'E3') {   // schooling: conspecific neighbours within the schooling radius (f.sch[0]) and the heritable tendency
    const prey = mob.filter(f => f.ph.diet < 0.6 && f.sch);
    o.nbr = prey.length ? prey.reduce((s, f) => s + f.sch[0], 0) / prey.length : 0;
    o.grouped = prey.length ? prey.filter(f => f.sch[0] >= 3).length / prey.length : 0;
    o.schoolGene = prey.length ? prey.reduce((s, f) => s + f.ph.school, 0) / prey.length : 0;
    o.predators = mob.length - prey.length;
  } else if (TEST === 'E4') {   // aposematism: across species, conspicuousness tracks toxicity
    const by = new Map(); for (const f of mob) { if (!by.has(f.sp)) by.set(f.sp, []); by.get(f.sp).push(f); }
    const xs = [], ys = []; for (const [, a] of by) if (a.length >= 5) { xs.push(a.reduce((s, f) => s + tox(f), 0) / a.length); ys.push(a.reduce((s, f) => s + f.conspic, 0) / a.length); }
    o.rSpecies = corr(xs, ys); o.rAnimals = corr(mob.map(f => f.cap?.toxic || 0), mob.map(f => f.conspic)); o.toxicFrac = mob.filter(f => tox(f) > 0.05).length / Math.max(1, mob.length);
  } else if (TEST === 'E5') {   // cleaning: parasites removed by others, and the cleaners' share of diet
    o.cleaned = live.reduce((s, f) => s + (f.cleaned || 0), 0); o.load = mob.length ? mob.reduce((s, f) => s + (f.par || 0), 0) / mob.length : 0;
    o.cleaners = live.filter(f => (f.cleaned || 0) > 1).length; o.pool = sim.parasites?.pool ?? 0;
  } else if (TEST === 'E6') {   // shelter: guests of other species tolerated by stinging hosts; mucus distance to the nearest host signature
    const hosts = live.filter(f => f.sessile && f.cap && f.cap.sting > 0.15).map(f => B.mucOf(f)).filter(v => v !== null);
    const d = mob.map(f => { const m = B.mucOf(f); return m === null || !hosts.length ? null : Math.min(...hosts.map(h => Math.abs(h - m))); }).filter(v => v !== null);
    o.sheltered = mob.filter(f => f.shelterDay != null && sim.day - f.shelterDay < 1).length; o.stung = mob.filter(f => f.stungDay != null && sim.day - f.stungDay < 1).length;
    o.mucDist = d.length ? d.reduce((s, v) => s + v, 0) / d.length : null; o.tolerantFrac = d.length ? d.filter(v => v < P.stingTol).length / d.length : 0;
  } else if (TEST === 'E2') {   // communication: a display tells about the sender (best context) and changes the receiver
    const I = infoSummary(sim), best = I?.snd?.filter(x => x.I != null).sort((a, b) => (b.I - b.I0) - (a.I - a.I0))[0];
    o.sndEx = best ? best.I - best.I0 : null; o.sndCtx = best?.k ?? null;
    o.rcvEx = I?.rcv?.I != null ? I.rcv.I - I.rcv.I0 : null; o.established = I?.established ? 1 : 0;
    o.displaying = mob.filter(f => (f.disp || 0) > 0.05).length;
  } else if (TEST === 'E8') {   // territoriality: is aggression selected when defending a patch or nest can pay?
    o.aggr = mob.length ? mob.reduce((s, f) => s + (f.ph.aggr ?? 0), 0) / mob.length : null;
    o.residents = mob.filter(f => (f.nest && sim.day <= f.nest.until) || (f.homeD != null && sim.day - f.homeD < 1)).length;
    o.contests = B.terrN || 0;
  } else if (TEST === 'E11') {   // electroreception: share of animals with an ampulla port, and with that port wired to a neuron
    const ele = b => { const r = []; if (b?.inOwner) for (let i = 0; i < b.nIn; i++) if (b.inSlot[i] === 11 && b.inOwner[i]) r.push(i); return r; };
    const wired = f => { const e = ele(f.brain); if (!e.length) return false; const b = f.brain; for (let k = 0; k < b.src.length; k++) if (e.includes(b.src[k]) && b.w[k] !== 0) return true; return false; };
    o.ampFrac = mob.length ? mob.filter(f => ele(f.brain).length > 0).length / mob.length : 0;
    o.wiredFrac = mob.length ? mob.filter(wired).length / mob.length : 0;
  } else if (TEST === 'E7') {   // alarm signalling: information a display carries about a threat, above the shuffled 95th percentile
    const I = infoSummary(sim), t = I?.snd?.find(x => x.k === 'threat');
    o.alarm = t && t.I != null ? t.I - t.I0 : null; o.displaying = mob.filter(f => (f.disp || 0) > 0.05).length;
    o.kin = I?.snd?.find(x => x.k === 'kin')?.I ?? null;
  } else if (TEST === 'E10') {  // sensory drive: body and pattern hue of mobile animals (genotypic means), circular mean
    const cm = k => { let x = 0, y = 0; for (const f of mob) { const a = 2 * Math.PI * f.ph[k]; x += Math.cos(a); y += Math.sin(a); } return mob.length ? ((Math.atan2(y, x) / (2 * Math.PI)) + 1) % 1 : null; };
    o.hue = cm('hue'); o.hue2 = cm('hue2'); o.lum = mob.length ? mob.reduce((s, f) => s + f.ph.lum, 0) / mob.length : null;
  } else if (TEST === 'E9') {   // parental care: the heritable pull to the clutch, and how many fathers actually stay
    const males = mob.filter(f => f.male && f.ph.care != null);
    o.care = males.length ? males.reduce((s, f) => s + f.ph.care, 0) / males.length : null;
    const nesting = mob.filter(f => f.nest); o.nesting = nesting.length;
    o.guarding = nesting.length ? nesting.filter(f => Math.hypot(f.x - f.nest.x, f.y - f.nest.y, f.z - f.nest.z) < 0.08).length / nesting.length : null;
  }
  return o;
}
const d0 = sim.day, rows = [stat()]; let next = d0 + 5;
const t0 = Date.now();
while (sim.day < d0 + +DAYS) {
  sim.advance(64);
  if (sim.day >= next) { next += 5; rows.push(stat()); writeFileSync(OUT, JSON.stringify({ TEST, COND, SEED: +SEED, snap: SNAP, rows }, null, 0)); }
  if (!B.fish.some(f => !f.dead)) break;
}
rows.push(stat());
writeFileSync(OUT, JSON.stringify({ TEST, COND, SEED: +SEED, snap: SNAP, wallMin: (Date.now() - t0) / 60000, rows }));
console.log(TEST, COND, SEED, 'done', JSON.stringify(rows[rows.length - 1]));
