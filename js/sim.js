// Orchestrates the coupled system: behaviour (real time) -> hydrodynamics -> chemistry,
// physiology and population processes (biological clock), plus scheduling and events.
import { P, PRESETS, resetParams } from './params.js';
import { RNG } from './rng.js';
import { Innovation } from './evo/genome.js';
import { Benthos } from './benthos.js';
import { buildTerrain, LX, LY, LZ, DX } from './terrain.js';
import { Environment } from './env.js';
import { secCount, buildSections, exchangeScalars, exchangeMomentum, aggregateDiag } from './sections.js';
import { Biota } from './biota.js';
import { SpeciesRegistry } from './species.js';
import { Analytics } from './analytics.js';
import { FOUNDERS, founderPools } from './genome.js';
import { ensureRadiation, radStocked, radFounding } from './evo/radiation.js';
import { hypot2, hypot3 } from './fmath.js';

export const DT_B = 1 / 60;

export class Simulation {
  constructor(seed = 4127, startHour = 11) {
    this.seed = seed;
    this.rng = new RNG(seed);
    this.ter = buildTerrain(seed);
    const S = secCount();                                 // M9: 1 = one water slice (all tanks before 2026-12-07)
    if (S > 1) { this.envs = buildSections(this, S); this.env = this.envs[S - 1]; }
    else { this.env = new Environment(this.ter); this.env.init(this.rng); }
    this.events = [];
    this.species = new SpeciesRegistry(this.rng);
    this.byId = new Map();
    this.innov = new Innovation(1000);       // gene innovation numbers for the developmental genome
    this.biota = new Biota(this);
    this.benthos = new Benthos(this);
    this.analytics = new Analytics(this);
    this.day = startHour / 24;
    this.steps = 0;
    this.spawns = 0; this.hybridSpawns = 0;
    ensureRadiation();                                   // M8: about 200 founding lineages when P.radiation is set
    this.pools = FOUNDERS.map(() => founderPools(this.rng));
    this.biota.seedPlants();
    this.biota.seedFounders(this.day, this.pools);
    for (const f of this.biota.fish) this.byId.set(f.id, f);
    this.nextCensus = this.day + 0.05;
    this.nextSample = this.day;
    this.nextFlow = this.day;
    this.lastWC = 0;
    this.fedKeys = new Set();
    this.flags ??= {};   // (founding may already have set one: M8 waves)
    this.selected = null;
    this.frame = 0;
    // spin up circulation and chemistry
    for (const e of this.allEnvs) e.computeLight(this.hour);
    for (let k = 0; k < 240; k++) { for (const e of this.allEnvs) e.stepFluid(1 / 30, 25.3, 35); exchangeMomentum(this.allEnvs, 1 / 30); }
    this.computeDiag();
    this.species.census(this.biota.fish, this.biota.eggs, this.day);
    this.analytics.sample(this.day);
    this.log('system', `Mesocosm filled: ${(this.env.volume * 1000).toFixed(0)} L display tank + ${(P.filterVol * 1000).toFixed(0)} L sump, ${this.biota.plants.length} macrophyte shoots, ${this.biota.fish.length} founders of ${FOUNDERS.length} species.`);
  }

  get allEnvs() { return this.envs || [this.env]; }
  get viewEnv() { return this.envs ? this.envs[this.envs.length >> 1] : this.env; }   // the crest: shown by field overlays
  computeDiag() { for (const e of this.allEnvs) e.computeDiag(); if (this.envs) aggregateDiag(this.envs); return this.env.diag; }

  get hour() { return ((this.day % 1) + 1) % 1 * 24; }
  roomT() { return P.roomT + P.roomSwing * Math.cos(2 * Math.PI * (this.hour - 15) / 24) + (this.heat ? this.heat.amp : 0); }

  // Marine heatwaves (ROADMAP M4): every ~P.heatEvery days the room heats and the chiller set-point drifts up by
  // P.heatAmp °C for P.heatDur days (exponential waiting times). They drive bleaching and thermal selection.
  forcing() {
    this.weather();
    if (!(P.heatEvery > 0)) { this.heat = null; return; }
    if (this.nextHeat == null) this.nextHeat = this.day + P.heatEvery * (0.5 + this.rng.f());
    if (this.heat && this.day > this.heat.until) { this.heat = null; for (const e of this.allEnvs) e.heatOffset = 0; this.log('system', 'The heatwave has passed.'); }
    if (!this.heat && this.day >= this.nextHeat) {
      const amp = P.heatAmp * (0.7 + 0.6 * this.rng.f()), dur = P.heatDur * (0.6 + 0.8 * this.rng.f());
      this.heat = { amp, until: this.day + dur };
      for (const e of this.allEnvs) e.heatOffset = amp;
      this.nextHeat = this.day + dur - Math.log(1 - this.rng.f() * 0.999) * P.heatEvery;
      this.log('alarm', `Marine heatwave: +${amp.toFixed(1)} °C for ${dur.toFixed(0)} days.`);
    }
  }

  // M9 forcing cycles: lunar moonlight and storms (surge, sediment resuspension, colony breakage). Off by default.
  weather() {
    const envs = this.allEnvs;
    if (P.lunarLight) { const ph = ((this.day % 29.53) + 29.53) % 29.53, mf = (1 - Math.cos(2 * Math.PI * ph / 29.53)) / 2; for (const e of envs) e.moonF = mf; }
    else if (envs[0].moonF != null) for (const e of envs) delete e.moonF;
    { const so = P.seasonAmp > 0 ? P.seasonAmp * Math.cos(2 * Math.PI * (this.day - 200) / 365) : 0;   // seasons: set-point cycle
      if (so || envs[0].seasonOff) for (const e of envs) e.seasonOff = so; }
    if (P.pulseEvery > 0) {                               // nutrient pulses: a boundary input (booked in env.flux.pulseN / pulseP)
      if (this.nextPulse == null) this.nextPulse = this.day + P.pulseEvery * (0.5 + this.rng.f());
      if (this.day >= this.nextPulse) {
        this.nextPulse = this.day - Math.log(1 - this.rng.f() * 0.999) * P.pulseEvery;
        const n = P.pulseN, p = n / 16, eq = this.env;
        for (const e of envs) for (const c of e.water) { e.f.NO3[c] += n; e.f.PO4[c] += p; eq.flux.pulseN = (eq.flux.pulseN || 0) + n * e.VC; eq.flux.pulseP = (eq.flux.pulseP || 0) + p * e.VC; }
        this.log('system', `Nutrient pulse: +${n.toFixed(1)} µM nitrate, +${p.toFixed(2)} µM phosphate.`);
      }
    }
    if (!(P.stormEvery > 0)) { if (this.storm) { this.storm = null; for (const e of envs) e.surge = 1; } return; }
    if (this.nextStorm == null) this.nextStorm = this.day + P.stormEvery * (0.5 + this.rng.f());
    if (this.storm && this.day > this.storm.until) { this.storm = null; for (const e of envs) e.surge = 1; this.log('system', 'The storm has passed.'); }
    if (!this.storm && this.day >= this.nextStorm) {
      const dur = P.stormDur * (0.6 + 0.8 * this.rng.f());
      this.storm = { until: this.day + dur, last: this.day };
      for (const e of envs) e.surge = P.stormSurge;
      this.nextStorm = this.day + dur - Math.log(1 - this.rng.f() * 0.999) * P.stormEvery;
      this.log('alarm', `Storm: surge x${P.stormSurge.toFixed(1)} for ${(dur * 24).toFixed(0)} h; sediment lifts and branching colonies break.`);
    }
    if (this.storm) {                                     // resuspension: fresh (labile) sediment back to the bed water as detritus
      const dtd = this.day - this.storm.last; this.storm.last = this.day;
      const fr = 1 - Math.exp(-P.stormResusp * dtd);
      if (fr > 0) for (const e of envs) {
        const L = e.labile();
        for (let i = 0; i < L.length; i++) {
          const c = e.ter.bedCell[i]; if (c < 0) continue;
          const m = Math.min(L[i], e.SOC[i]) * fr;           // mmol C m⁻² of bed
          if (!(m > 0)) continue;
          L[i] -= m; e.SOC[i] -= m; e.dep.DET[c] += m * DX * e.LZs;   // deposits are mmol: bed area DX x section depth
        }
      }
    }
  }

  log(type, text) {
    this.events.push({ day: this.day, type, text });
    if (this.events.length > 500) this.events.shift();
    if (this.onEvent) this.onEvent(this.events[this.events.length - 1]);
  }

  // Advance n behavioural steps of 1/60 s and the coupled slow processes.
  advance(n) {
    if (n <= 0) return;
    const b = this.biota, env = this.env;
    for (let k = 0; k < n; k++) {
      b.step(DT_B, this.day, this.hour, this.steps);
      b.movePellets(DT_B);
      b.moveCorpses(DT_B);
      this.day += DT_B * P.chrono / 86400;
      this.steps++;
      this.schedule();
    }
    const realDt = n * DT_B;
    const nf = Math.min(3, Math.max(1, Math.ceil(realDt / (1 / 20))));
    const d = env.diag;
    for (let k = 0; k < nf; k++) { for (const e of this.allEnvs) e.stepFluid(realDt / nf, d.T || 25, d.S || 35); if (this.envs) exchangeMomentum(this.envs, realDt / nf); }
    // chemistry & slow biology integrate accumulated biological time (≥ 60 s, ≤ 600 s per call)
    this.chemAcc = (this.chemAcc || 0) + realDt;
    let ran = 0;
    if (this.chemAcc * P.chrono >= 60) {
      const bio = this.chemAcc * P.chrono;
      const nc = Math.max(1, Math.ceil(bio / 600));
      for (let k = 0; k < nc; k++) {
        for (const e of this.allEnvs) e.stepChem(this.chemAcc / nc, bio / nc, this.hour, this.roomT());
        if (this.envs) exchangeScalars(this.envs, bio / nc);
        b.bioStep(bio / nc, this.day);
        (this.benthos || (this.benthos = new Benthos(this))).step(bio / nc);
      }
      this.chemAcc = 0; ran = nc;
    }
    this.frame++;
    if (ran && (this.frame % 4 === 0 || ran > 1 || n > 8)) this.computeDiag();
    this.forcing();
    this.periodic();
  }

  schedule() {
    // feeding at 10:00 and evenly spaced through the photoperiod
    if (P.feedOn && P.feedGrams > 0) {
      const h = this.hour, dayN = Math.floor(this.day);
      const span = Math.max(1, P.photoperiod - 3);
      for (let k = 0; k < P.feedTimes; k++) {
        const fh = P.lightsOn + 1 + k * span / Math.max(1, P.feedTimes - 1 || 1) * (P.feedTimes > 1 ? 1 : 0);
        const key = dayN * 10 + k;
        if (h >= fh % 24 && h < fh % 24 + 0.5 && !this.fedKeys.has(key)) {
          this.fedKeys.add(key);
          if (this.fedKeys.size > 50) this.fedKeys.delete(this.fedKeys.values().next().value);
          this.biota.dropFood(P.feedGrams / P.feedTimes);
        }
      }
    }
  }

  periodic() {
    const day = this.day, d = this.env.diag;
    if (day >= this.nextFlow) {
      this.biota.rollFlows(0.05);
      this.nextFlow = day + 0.05;
    }
    if (day >= this.nextCensus) {
      const ev = this.species.census(this.biota.fish, this.biota.eggs, day);
      for (const e of ev) this.log(e.type, e.text);
      this.biota.updateMHC();
      this.analytics.trophic();
      this.nextCensus = day + 0.25;
      // stocking / immigration
      if (P.immigration > 0) {
        const expect = P.immigration * 0.25;
        const k = this.rng.poisson(expect);
        for (let i = 0; i < k; i++) this.stock(this.rng.int(FOUNDERS.length), 1, true);
      }
      // environmental alarms (hysteresis)
      this.alarm('hypoxia', d.minO2 < 60, d.minO2 > 90, () => `Hypoxia: minimum dissolved O₂ fell to ${d.minO2.toFixed(0)} µM (${(d.minO2 * 0.032).toFixed(2)} mg/L).`, 'Oxygen recovered above 90 µM.');
      this.alarm('bloom', d.chl > 6, d.chl < 3, () => `Phytoplankton bloom: Chl-a ${d.chl.toFixed(1)} mg/m³, Kd ${d.kd.toFixed(2)} m⁻¹.`, 'Bloom collapsed.');
      this.alarm('ammonia', d.NH3 > 1.2, d.NH3 < 0.6, () => `Ammonia stress: un-ionised NH₃ ${d.NH3.toFixed(2)} µM.`, 'NH₃ back below 0.6 µM.');
      this.alarm('heat', d.T > 29.5, d.T < 28.5, () => `Thermal stress: tank at ${d.T.toFixed(1)} °C.`, 'Temperature back below 28.5 °C.');
      this.alarm('acid', d.pH < 7.75, d.pH > 7.9, () => `Acidification: pH ${d.pH.toFixed(2)}, Ω_arag ${d.omega.toFixed(2)}.`, 'pH recovered.');
      this.alarm('anoxic', d.H2S > 60, d.H2S < 30, () => `Sediment turning sulfidic (${d.H2S.toFixed(0)} mmol S m⁻²); redox layer at ${(d.RPD * 1000).toFixed(0)} mm.`, 'Sediment re-oxidised.');
      const e = this.analytics.t.length;
      if (e && this.biota.fish.length === 0 && !this.flags.dead) { this.flags.dead = true; this.log('extinction', 'All fish are dead. The microbial and plant loops continue.'); }
    }
    if (day >= this.nextSample) { this.analytics.sample(day); this.nextSample = day + 0.1; }
    // seaweed forms added to the model after a tank was founded are planted once by the keeper (an aquarist adding
    // new macroalgae); after that they live or die on their own
    if (this.flags.radWave != null && day >= this.flags.radWave) {   // M8 second founding wave (P.radWaves)
      this.flags.radWave = null; let n = 0;
      for (let k = 17; k < FOUNDERS.length; k++) { const fd = FOUNDERS[k]; if (fd.spId === undefined && fd.t.diet >= 0.6 && radStocked(k)) { const rf = radFounding(fd); this.stock(k, rf ? rf.n : fd.count, true, rf ? rf.adult : !P.radJuv); n++; } }
      this.log('keeper', `Second founding wave: ${n} predator lineages settled.`);
    }
    if (!this.flags.flora2) {
      this.flags.flora2 = true;
      const sites = [[0.8, 0.3, 2], [2.25, 0.25, 2], [1.0, 0.2, 3], [2.05, 0.15, 3], [0.6, 0.45, 4], [2.4, 0.42, 4]];
      for (const [mx, mz, type] of sites) {
        if (this.biota.plants.some(p => p.type === type && hypot2(p.x - mx, p.z - mz) < 0.3)) continue;
        for (let k = 0; k < 4; k++) this.biota.addPlant(type, mx + (this.rng.f() - 0.5) * 0.3, mz + (this.rng.f() - 0.5) * 0.2, 0.6);
      }
      this.log('keeper', 'Keeper planted Caulerpella, Halimedella and Gracilariella.');
    }
    if (P.wcAuto && day - this.lastWC >= P.wcInterval) { this.waterChange(P.wcPct / 100, true); }
    // a reef keeper tests the water and answers a nutrient spike (die-off, overfeeding) with larger, more frequent
    // changes: 20 % every 2 days while NO3 or PO4 stays above the alarm levels
    else if (P.wcAuto && day - this.lastWC >= 2 && this.env.diag.NO3 > P.wcNO3 || P.wcAuto && day - this.lastWC >= 2 && this.env.diag.PO4 > P.wcPO4) {
      this.waterChange(0.2, true); this.log('keeper', `Nutrients high (NO₃ ${this.env.diag.NO3.toFixed(0)} µM, PO₄ ${this.env.diag.PO4.toFixed(1)} µM): extra 20 % change.`);
    }
  }

  alarm(key, on, off, msgOn, msgOff) {
    if (!this.flags[key] && on) { this.flags[key] = true; this.log('alarm', msgOn()); }
    else if (this.flags[key] && off) { this.flags[key] = false; this.log('recover', msgOff); }
  }

  // ------------------------------------------------------------------ hooks
  register(f) { this.byId.set(f.id, f); }
  onBirth(f, egg) {
    this.byId.set(f.id, f);
    const m = this.byId.get(egg.mom), d = this.byId.get(egg.dad);
    if (m) m.offspring++;
    if (d) d.offspring++;
    this.analytics.recordBirth(f, egg);
  }
  onDeath(f) {
    this.byId.delete(f.id);
    this.analytics.recordDeath(f);
    if (this.selected === f) { this.selectedDeath = { id: f.id, cause: f.cause, day: f.deathDay }; }
  }
  onSpawn(fem, male, n, dist) {
    this.spawns++;
    if (fem.sp !== male.sp) {
      this.hybridSpawns++;
      const a = this.species.get(fem.sp), b = this.species.get(male.sp);
      if (this.rng.f() < 0.3) this.log('hybrid', `Hybrid spawning: ${a.name} ♀ × ${b.name} ♂ (D = ${dist.toFixed(3)}, ${n} eggs).`);
    }
  }

  // ------------------------------------------------------------------ interventions
  feedNow() { this.biota.dropFood(Math.max(0.5, P.feedGrams / P.feedTimes)); this.log('keeper', 'Keeper added a feeding.'); }
  waterChange(frac, auto = false) {
    for (const e of this.allEnvs) e.waterChange(frac, this.rng);
    this.lastWC = this.day;
    this.log('keeper', `${auto ? 'Scheduled' : 'Manual'} water change: ${(frac * 100).toFixed(0)} % of system volume replaced.`);
  }
  outbreak() { this.biota.outbreak(5); this.log('alarm', 'Pathogen introduced: 5 hosts infected, water inoculated.'); }
  stock(k, n, quiet = false, adult = true) {
    const fd = FOUNDERS[k];
    let sp = this.species.list.find(s => s.id === fd.spId && s.extinct === null);
    if (!sp) {
      sp = this.species.create({ genus: fd.genus, epithet: fd.epithet + (this.species.used.has(fd.genus + ' ' + fd.epithet) ? ' (restocked)' : ''), founder: true, day: this.day });
      fd.spId = sp.id;
    }
    if (!this.pools[k]) this.pools[k] = founderPools(this.rng);        // saves from before a founder existed
    for (let i = 0; i < n; i++) { const f = this.biota.spawnFounder(fd, sp.id, this.pools[k], this.day, adult); this.byId.set(f.id, f); }
    if (!quiet) this.log('keeper', `Stocked ${n} × ${sp.name}.`);
  }
  applyPreset(id) {
    const pr = PRESETS.find(p => p.id === id);
    if (!pr) return;
    resetParams();
    Object.assign(P, pr.set);
    this.log('keeper', `Scenario: ${pr.name}. ${pr.desc}`);
  }

  // ------------------------------------------------------------------ queries
  pick(x, y, z) {
    let best = null, bd = 1e9;
    for (const f of this.biota.fish) {
      const d = hypot2(f.x - x, f.y - y);
      if (d < bd) { bd = d; best = f; }
    }
    return bd < 0.12 ? best : null;
  }
}

export { LX, LY, LZ };
