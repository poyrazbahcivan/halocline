// Emergence tests E3-E6 (master plan K): one run = one test x condition x seed from a tank snapshot.
// usage: node tools/emerge/run.mjs <E3|E4|E5|E6> <test|ctrl> <seed> <days> <snapshot> <out.json>
// Controls: E3 removes all mobile predators; E4 turns off learned aversion; E5 removes ectoparasites; E6 removes stings.
// Every 5 days it records the test's statistic; the verdict compares test and control runs (tools/emerge/score.mjs).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const [TEST, COND, SEED, DAYS, SNAP, OUT] = process.argv.slice(2);
const { P } = await import(join(ROOT, 'js/params.js'));
const { importSnapshot } = await import(join(ROOT, 'js/persist.js'));
const { RNG } = await import(join(ROOT, 'js/rng.js'));
const { FOUNDERS } = await import(join(ROOT, 'js/genome.js'));
const { addCNSTank, repairFounderIds, completeFishSenses, addGates, placeFinsTank } = await import(join(ROOT, 'js/evo/organism.js'));
const { toxicOf } = await import(join(ROOT, 'js/evo/biomech2.js'));
const { express: devExpress } = await import(join(ROOT, 'js/evo/genome.js'));
const { develop: devDevelop } = await import(join(ROOT, 'js/evo/develop.js'));
const sim = importSnapshot(readFileSync(SNAP, 'utf8')).sim;
// the same load-time migrations as the engine (kiosk/engine.mjs), so old snapshots carry every current gene
repairFounderIds(sim); if (P.organGenomes) { completeFishSenses(sim); addGates(sim); placeFinsTank(sim); addCNSTank(sim, FOUNDERS); }
Object.assign(sim.rng, new RNG(+SEED));
P.maxFish = 600;   // the base tank's size: keeps every run fast and comparable
const ctrl = COND === 'ctrl', B = sim.biota, nm = id => sim.species.byId.get(id)?.name;
if (ctrl && TEST === 'E3') for (const f of B.fish) if (!f.sessile && f.ph.diet >= 0.6) f.dead = true;
if (ctrl && TEST === 'E3') if ('immig' in P) P.immig = 0;
if (ctrl && TEST === 'E4') P.aversionOn = 0;
if (ctrl && TEST === 'E5') { P.parOn = 0; for (const f of B.fish) f.par = 0; }
if (ctrl && TEST === 'E6') P.stingOn = 0;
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
