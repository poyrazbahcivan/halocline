// Halocline engine: runs the tank headless at full speed, forever, and writes the master copy to data/.
// The showcase on the monitor plays real-time samples of this tank.
//   data/tank.json     latest full snapshot (atomic rename, every 60 s and on exit)
//   data/status.json   tiny summary for the monitor to poll
//   data/archive/      one snapshot per 10 simulated days (last 30 kept)
//   data/FRESH         if present at start, the tank is discarded and a new one founded
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync, unlinkSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { Simulation } = await import(join(ROOT, 'js/sim.js'));
const { exportSnapshot, importSnapshot } = await import(join(ROOT, 'js/persist.js'));
const { keeper } = await import(join(ROOT, 'js/keeper.js'));
const { migrateTank, repairFounderIds, completeFishSenses, addGates, internGenes, placeFinsTank, addCNSTank } = await import(join(ROOT, 'js/evo/organism.js'));
const { FOUNDERS } = await import(join(ROOT, 'js/genome.js'));
const { dashExport } = await import(join(ROOT, 'js/dash-export.js'));
const { labExport } = await import(join(ROOT, 'js/lab-export.js'));
const { specimenExport } = await import(join(ROOT, 'js/specimen-export.js'));
const { updateOrganTypes } = await import(join(ROOT, 'js/organ-types.js'));
const { P } = await import(join(ROOT, 'js/params.js'));

// HALO_DATA: data folder (default data/; the v3 tank runs as a second engine with HALO_DATA=data-v3).
// HALO_FOUND="name=value,...": parameters applied only when founding a NEW tank (a resumed tank restores its own).
const DATA = process.env.HALO_DATA ? join(ROOT, process.env.HALO_DATA) : join(ROOT, 'data'), ARCH = join(DATA, 'archive'), TANK = join(DATA, 'tank.json');
mkdirSync(ARCH, { recursive: true });
const atomic = (file, text) => { writeFileSync(file + '.tmp', text); renameSync(file + '.tmp', file); };
const log = m => console.log(new Date().toISOString().slice(0, 19), m);

let sim = null;
if (existsSync(join(DATA, 'FRESH'))) { unlinkSync(join(DATA, 'FRESH')); log('fresh start requested'); }
else if (existsSync(TANK)) {
  try { sim = importSnapshot(readFileSync(TANK, 'utf8'))?.sim || null; if (sim) log(`resumed day ${sim.day.toFixed(2)}`); }
  catch (e) { log('could not read tank.json: ' + e.message); }
}
if (sim) { const r = repairFounderIds(sim); if (r.genomes) log(`founder-id repair: ${JSON.stringify(r)}`); }
if (sim && P.organGenomes) { const r = completeFishSenses(sim); if (r.genomes) log(`fish senses added: ${JSON.stringify(r)}`); const g = addGates(sim); if (g) log(`gate/tau genes completed in ${g} genomes`); }
if (sim && P.organGenomes) { const r = placeFinsTank(sim); if (r.genomes) log(`fin placement (P1 S2): ${JSON.stringify(r)}`); }
if (sim && P.organGenomes) { const n = addCNSTank(sim, FOUNDERS); if (n) log(`CNS size gene (P5): ${n} genomes`); }
if (sim && P.organGenomes) { const t = Date.now(), r = internGenes(sim); log(`genes interned: ${r.genes} copies -> ${r.distinct} alleles (${Date.now() - t} ms)`); }
// Master plan P2 stage C: one-time switch of the whole tank to organ genomes, requested by data/ORGAN_SWITCH (created
// by hand after the trial, tools/organ-switch-trial.mjs). The pre-switch tank is kept in data/archive/.
if (sim && existsSync(join(DATA, 'ORGAN_SWITCH'))) {
  writeFileSync(join(ARCH, `pre-organ-switch-day-${Math.floor(sim.day)}.json`), readFileSync(TANK));
  const r = migrateTank(sim); unlinkSync(join(DATA, 'ORGAN_SWITCH'));
  sim.log('system', `Organ switch-over: ${r.fish} animals and ${r.eggs} eggs now grow organs from tissues.`); log(`organ switch-over: ${JSON.stringify(r)}`);
}
if (!sim && process.env.HALO_FOUND) for (const kv of process.env.HALO_FOUND.split(',').filter(Boolean)) {
  const [k, v] = kv.split('='); if (!(k in P)) throw new Error('HALO_FOUND: unknown parameter ' + k); P[k] = +v; log(`founding parameter ${k} = ${+v}`);
}
if (!sim) { sim = new Simulation((Date.now() % 100000) | 0, 0); while (sim.day < 9.5 / 24) sim.advance(64); sim.log('system', 'Engine founded a new tank.'); log(`new tank, seed ${sim.seed}`); }

// M1c: parallel perception by lockstep replicas (kiosk/perceive-pool.mjs). HALO_WORKERS = total replicas incl. this
// thread; 1 or unset = single-threaded. Every replica must start from the same snapshot text, so this thread
// re-imports it too.
const W = Math.max(1, +(process.env.HALO_WORKERS || 1));
let pool = null;
if (W > 1) {
  const text = exportSnapshot(sim);
  sim = importSnapshot(text).sim;
  const { startPool } = await import('./perceive-pool.mjs');
  pool = startPool(sim, text, W, sim.day, log);
  log(`perception on ${W} replicas`);
}
let rate = 0, lastSave = Date.now(), lastDay = sim.day, lastArch = Math.floor(sim.day / 10), keepDay = sim.day;
const gen = () => sim.biota.fish.reduce((m, f) => Math.max(m, f.gen), 0);
function save() {
  const t0 = Date.now(), now = Date.now();
  rate = (sim.day - lastDay) / Math.max(1, (now - lastSave) / 1000) * 3600; lastDay = sim.day; lastSave = now;
  atomic(TANK, exportSnapshot(sim, { engine: { daysPerHour: rate } }));
  const st = { savedAt: now, day: sim.day, gen: gen(), fish: sim.biota.fish.length, species: sim.species.alive().length, daysPerHour: rate };
  atomic(join(DATA, 'status.json'), JSON.stringify(st));
  const a = Math.floor(sim.day / 10);
  if (a > lastArch) {
    lastArch = a; writeFileSync(join(ARCH, `day-${String(a * 10).padStart(5, '0')}.json`), readFileSync(TANK));
    const old = readdirSync(ARCH).filter(f => f.startsWith('day-') && f.endsWith('.json')).sort(); while (old.length > 30) unlinkSync(join(ARCH, old.shift()));
  }
  const OT = updateOrganTypes(sim, true);
  if (OT) { st.organTypes = OT.types.length; st.newOrganTypes = OT.types.filter(t => !t.founder && t.carriers > 0).length; st.establishedOrganTypes = OT.types.filter(t => t.est !== null).length; atomic(join(DATA, 'status.json'), JSON.stringify(st)); }
  try { atomic(join(DATA, 'dash.json'), JSON.stringify(dashExport(sim, { gen: st.gen, daysPerHour: rate }))); } catch (e) { log('dash export failed ' + e.message); }
  try { atomic(join(DATA, 'specimens.json'), JSON.stringify(specimenExport(sim))); } catch (e) { log('specimen export failed ' + e.message); }
  try { atomic(join(DATA, 'lab.json'), JSON.stringify(labExport(ROOT))); } catch (e) { log('lab export failed ' + e.message); }
  log(`day ${sim.day.toFixed(2)} gen ${st.gen} fish ${st.fish} species ${st.species} · ${rate.toFixed(0)} d/h · save ${Date.now() - t0} ms`);
}
let stopping = false;
const stop = () => { if (stopping) return; stopping = true; try { save(); } catch (e) { log('final save failed ' + e.message); } process.exit(0); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
save();
const step = () => {
  if (stopping) return;
  const t0 = Date.now();
  while (Date.now() - t0 < 200) { sim.advance(64); if (sim.day - keepDay > 0.02) { keepDay = sim.day; keeper(sim); } }
  if (Date.now() - lastSave > 60000) save();
  setImmediate(step);
};
step();
