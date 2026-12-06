// Life table on a COPY of a snapshot: per species over D sim days: spawns (clutches), eggs laid, eggs that died
// (and how: hazard, eaten, never viable), hatchlings, deaths by cause and age class. Never writes the snapshot.
// usage: node tools/life-table.mjs <snap> [days=4]   (env P_<key>=v overrides parameters)
import { readFileSync } from 'node:fs';
const [SNAP, DAYS = '4'] = process.argv.slice(2);
const { importSnapshot } = await import('../js/persist.js');
const { keeper } = await import('../js/keeper.js');
const { P } = await import('../js/params.js');
const sim = importSnapshot(readFileSync(SNAP, 'utf8')).sim, B = sim.biota;
for (const [k, v] of Object.entries(process.env)) if (k.startsWith('P_') && k.slice(2) in P) P[k.slice(2)] = +v;
const T = new Map(), row = sp => { let r = T.get(sp); if (!r) T.set(sp, r = { n0: 0, clutches: 0, eggs: 0, eggDied: 0, eggEaten: 0, hatched: 0, deaths: {}, juvDeaths: 0, adultDeaths: 0, mature: 0 }); return r; };
for (const f of B.fish) if (!f.dead) { row(f.sp).n0++; if (f.mature) row(f.sp).mature++; }
const seen = new Set(B.eggs.map(e => e.id));
const spawn = B.spawn; B.spawn = function (fem, male, day, bc) { const n0 = this.eggs.length; const r = spawn.call(this, fem, male, day, bc); const k = this.eggs.length - n0; if (k > 0) { row(fem.sp).clutches++; row(fem.sp).eggs += k; } return r; };
const onBirth = sim.onBirth.bind(sim); sim.onBirth = (f, e) => { row(f.sp).hatched++; onBirth(f, e); };
const onDeath = sim.onDeath.bind(sim); sim.onDeath = f => { const r = row(f.sp); r.deaths[f.cause] = (r.deaths[f.cause] || 0) + 1; if (f.mature) r.adultDeaths++; else r.juvDeaths++; onDeath(f); };
let prevEggs = new Map(B.eggs.map(e => [e.id, e]));
const d0 = sim.day; let kd = d0;
while (sim.day - d0 < +DAYS) {
  sim.advance(64);
  if (sim.day - kd > 0.02) { kd = sim.day; keeper(sim); }
  const now = new Set(B.eggs.map(e => e.id));
  for (const [id, e] of prevEggs) if (!now.has(id)) { if (e.dd < P.eggDD) { const r = row(e.sp); r.eggDied++; if (e.dead) r.eggEaten++; } }
  prevEggs = new Map(B.eggs.map(e => [e.id, e]));
}
const n1 = new Map(); for (const f of B.fish) if (!f.dead) n1.set(f.sp, (n1.get(f.sp) || 0) + 1);
console.log('species              n0 (mature) -> n1 | clutches eggs | eggs lost (eaten) hatched | deaths juv/adult: causes');
for (const [sp, r] of [...T].sort((a, b) => b[1].n0 - a[1].n0)) {
  const nm = (sim.species.byId.get(sp)?.name || sp).toString().padEnd(22).slice(0, 22);
  console.log(`${nm} ${String(r.n0).padStart(4)} (${String(r.mature).padStart(3)}) -> ${String(n1.get(sp) || 0).padStart(4)} | ${String(r.clutches).padStart(5)} ${String(r.eggs).padStart(6)} | ${String(r.eggDied).padStart(6)} (${String(r.eggEaten).padStart(5)}) ${String(r.hatched).padStart(5)} | ${r.juvDeaths}/${r.adultDeaths}: ${Object.entries(r.deaths).sort((a, b) => b[1] - a[1]).map(([c, n]) => c + ' ' + n).join(', ')}`);
}
process.exit(0);
