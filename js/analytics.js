// Time series, quantitative genetics and population-genetic statistics.
import { MS_START, N_MS, LOCI, L } from './genome.js';

export const SEL_TRAITS = ['logMmax', 'depthR', 'diet', 'Topt', 'pcrit', 'eggE', 'ageMat', 'sat', 'school', 'gape'];
export const H2_TRAITS = ['logMmax', 'Topt', 'diet', 'depthR', 'hue', 'eggE', 'pcrit'];
export const TRAIT_LABEL = Object.fromEntries(LOCI.filter(l => l.kind === 'q').map(l => [l.name, l.label + (l.unit ? ` (${l.unit})` : '')]));

export const CHEM_SERIES = [
  ['T', 'Temperature', '°C'], ['S', 'Salinity', 'psu'], ['O2', 'Dissolved O₂', 'µM'], ['O2sat', 'O₂ saturation', '%'], ['pH', 'pH (total scale)', ''],
  ['TA', 'Total alkalinity', 'µeq/kg'], ['DIC', 'DIC', 'µmol/kg'], ['pCO2', 'pCO₂', 'µatm'], ['omega', 'Ω aragonite', ''],
  ['NH4', 'Total ammonia', 'µM'], ['NH3', 'Un-ionised NH₃', 'µM'], ['NO2', 'Nitrite', 'µM'], ['NO3', 'Nitrate', 'µM'], ['PO4', 'Phosphate', 'µM'],
  ['chl', 'Chlorophyll-a', 'mg/m³'], ['DOC', 'DOC', 'µM'], ['DET', 'Detritus POC', 'µM'], ['ZOO', 'Zooplankton', 'µM C'], ['BAC', 'Bacterioplankton', 'µM C'],
  ['PATH', 'Pathogen load', 'units'], ['bedO2', 'O₂ at the bed', 'µM'], ['minO2', 'Minimum O₂', 'µM'], ['bedPAR', 'PAR at the bed', 'µmol/m²/s'],
  ['RPD', 'Redox discontinuity', 'm'], ['SOC', 'Sediment org. C', 'mmol/m²'], ['H2S', 'Sediment sulfide', 'mmol/m²'], ['kd', 'Mean Kd(PAR)', '1/m'],
  ['plantC', 'Macrophyte biomass', 'mol C'], ['fishN', 'Fish abundance', 'ind.'], ['fishB', 'Fish biomass', 'g'], ['eggs', 'Eggs in tank', ''],
  ['sumpAOB', 'Sump AOB biomass', 'µM C'], ['TN', 'System total N', 'µM'], ['TP', 'System total P', 'µM'],
  ['phyESD', 'Phytoplankton cell size (evolving)', 'µm'],
];

export class Analytics {
  constructor(sim) {
    this.sim = sim;
    this.t = [];
    this.s = Object.fromEntries(CHEM_SERIES.map(([k]) => [k, []]));
    this.pop = [];           // [{t, c: {sp: n}}]
    this.traits = new Map(); // sp -> [{t, ...mean}]
    this.births = [];        // {sp, mid, off, day}
    this.deathsRec = [];     // {sp, z: {trait}, lrs, day}
    this.max = 2400;
    this.lastHet = null;
  }

  sample(day) {
    const sim = this.sim, d = sim.env.diag;
    this.t.push(day);
    let plantC = 0; for (const p of sim.biota.plants) plantC += p.C;
    let fb = 0; for (const f of sim.biota.fish) fb += f.M;
    const extra = { plantC: plantC / 1000, fishN: sim.biota.fish.length, fishB: fb, eggs: sim.biota.eggs.length };
    for (const [k] of CHEM_SERIES) { if (!this.s[k]) this.s[k] = this.t.slice(0, -1).map(() => null); this.s[k].push(extra[k] ?? d[k] ?? 0); }   // series added later start empty
    const c = {};
    for (const sp of sim.species.list) if (sp.extinct === null && sp.count > 0) c[sp.id] = sp.count;
    this.pop.push({ t: day, c });
    for (const sp of sim.species.list) {
      if (sp.extinct !== null || !sp.count) continue;
      if (!this.traits.has(sp.id)) this.traits.set(sp.id, []);
      this.traits.get(sp.id).push({ t: day, ...sp.mean, n: sp.count });
    }
    if (this.t.length > this.max) this.decimate();
  }

  decimate() {
    const keep = (_, i) => i % 2 === 0 || i === this.t.length - 1;
    this.t = this.t.filter(keep);
    for (const k in this.s) this.s[k] = this.s[k].filter(keep);
    this.pop = this.pop.filter(keep);
    for (const [k, v] of this.traits) if (v.length > this.max / 2) this.traits.set(k, v.filter((_, i) => i % 2 === 0));
  }

  recordBirth(f, egg) {
    this.births.push({ sp: f.sp, mid: egg.midP, off: { logMmax: f.ph.logMmax, Topt: f.ph.Topt, diet: f.ph.diet, depthR: f.ph.depthR, hue: f.ph.hue, eggE: f.ph.eggE, pcrit: f.ph.pcrit }, day: f.born });
    if (this.births.length > 1500) this.births.splice(0, 300);
  }

  recordDeath(f) {
    const z = {};
    for (const k of SEL_TRAITS) z[k] = f.ph[k];
    this.deathsRec.push({ sp: f.sp, z, lrs: f.offspring, day: f.deathDay, age: f.age, cause: f.cause, gen: f.gen });
    if (this.deathsRec.length > 3000) this.deathsRec.splice(0, 500);
  }

  // Lande–Arnold (1983) multiple regression of relative fitness on standardised traits.
  selection(sp, minN = 40) {
    const rec = this.deathsRec.filter(r => r.sp === sp && r.gen > 0).slice(-600);
    const n = rec.length;
    if (n < minN) return { n, rows: [] };
    const k = SEL_TRAITS.length;
    const mw = rec.reduce((s, r) => s + r.lrs, 0) / n;
    if (mw <= 0) return { n, rows: [], note: 'No recorded reproduction yet' };
    const Z = [], w = [];
    const mu = [], sd = [];
    for (let j = 0; j < k; j++) {
      const v = rec.map(r => r.z[SEL_TRAITS[j]]);
      const m = v.reduce((a, b) => a + b, 0) / n;
      const s = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1)) || 1e-9;
      mu.push(m); sd.push(s);
    }
    for (const r of rec) { Z.push(SEL_TRAITS.map((t, j) => (r.z[t] - mu[j]) / sd[j])); w.push(r.lrs / mw - 1); }
    // keep only traits with variance
    const use = SEL_TRAITS.map((_, j) => sd[j] > 1e-6);
    const idx = use.map((u, j) => u ? j : -1).filter(j => j >= 0);
    const p = idx.length;
    const XtX = Array.from({ length: p }, () => new Float64Array(p)), Xtw = new Float64Array(p);
    for (let i = 0; i < n; i++) for (let a = 0; a < p; a++) {
      Xtw[a] += Z[i][idx[a]] * w[i];
      for (let b = 0; b < p; b++) XtX[a][b] += Z[i][idx[a]] * Z[i][idx[b]];
    }
    const inv = invert(XtX.map(r => Array.from(r)));
    if (!inv) return { n, rows: [] };
    const beta = inv.map(r => r.reduce((s, v, j) => s + v * Xtw[j], 0));
    let rss = 0;
    for (let i = 0; i < n; i++) { let yh = 0; for (let a = 0; a < p; a++) yh += beta[a] * Z[i][idx[a]]; rss += (w[i] - yh) ** 2; }
    const s2 = rss / Math.max(1, n - p - 1);
    const rows = idx.map((j, a) => {
      const S = Z.reduce((s, z, i) => s + z[j] * w[i], 0) / (n - 1);
      const se = Math.sqrt(Math.max(0, s2 * inv[a][a]));
      return { trait: SEL_TRAITS[j], beta: beta[a], se, S, t: beta[a] / (se || 1e-9) };
    });
    return { n, rows, meanLRS: mw };
  }

  // Narrow-sense heritability from midparent–offspring regression (slope = h²).
  heritability(sp) {
    const rec = this.births.filter(b => sp == null || b.sp === sp).slice(-500);
    const out = [];
    for (const t of H2_TRAITS) {
      const n = rec.length;
      if (n < 25) { out.push({ trait: t, h2: null, se: null, n }); continue; }
      let mx = 0, my = 0; for (const r of rec) { mx += r.mid[t]; my += r.off[t]; } mx /= n; my /= n;
      let sxx = 0, sxy = 0, syy = 0;
      for (const r of rec) { const dx = r.mid[t] - mx, dy = r.off[t] - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
      if (sxx < 1e-12) { out.push({ trait: t, h2: null, se: null, n }); continue; }
      const b = sxy / sxx;
      const res = Math.max(0, (syy - b * sxy) / (n - 2));
      out.push({ trait: t, h2: b, se: Math.sqrt(res / sxx), n });
    }
    return out;
  }

  // Microsatellite heterozygosity, MHC diversity, sex ratio, Ne, G_ST (left vs right half).
  popgen(sp) {
    const fish = this.sim.biota.fish.filter(f => f.sp === sp);
    const n = fish.length;
    if (n < 2) return null;
    let Ho = 0, He = 0;
    const halves = [fish.filter(f => f.x < 1.5), fish.filter(f => f.x >= 1.5)];
    let Hs = 0, Ht = 0, nloc = 0;
    const alleleCounts = [];
    for (let k = 0; k < N_MS; k++) {
      const li = MS_START + k;
      const freq = new Map();
      let het = 0;
      for (const f of fish) {
        const a = f.g.a[li], b = f.g.b[li];
        freq.set(a, (freq.get(a) || 0) + 1); freq.set(b, (freq.get(b) || 0) + 1);
        if (a !== b) het++;
      }
      let sum = 0; for (const v of freq.values()) sum += (v / (2 * n)) ** 2;
      const he = (2 * n / (2 * n - 1)) * (1 - sum);
      He += he; Ho += het / n; alleleCounts.push(freq.size);
      // G_ST
      if (halves[0].length > 2 && halves[1].length > 2) {
        let hs = 0;
        for (const h of halves) {
          const fr = new Map();
          for (const f of h) { fr.set(f.g.a[li], (fr.get(f.g.a[li]) || 0) + 1); fr.set(f.g.b[li], (fr.get(f.g.b[li]) || 0) + 1); }
          let s = 0; for (const v of fr.values()) s += (v / (2 * h.length)) ** 2;
          hs += 1 - s;
        }
        Hs += hs / 2; Ht += 1 - sum; nloc++;
      }
    }
    He /= N_MS; Ho /= N_MS;
    const Fis = He > 0 ? 1 - Ho / He : 0;
    const Gst = nloc && Ht > 0 ? (Ht - Hs) / Ht : null;
    const nm = fish.filter(f => f.male).length, nf = n - nm;
    const Ne = nm && nf ? 4 * nm * nf / (nm + nf) : 0;
    // MHC
    const mhc = new Map();
    let mhcHet = 0;
    for (const f of fish) {
      for (const a of [f.ph.mhcA, f.ph.mhcB]) mhc.set('α' + a, (mhc.get('α' + a) || 0) + 1);
      for (const a of [f.ph.mhcC, f.ph.mhcD]) mhc.set('β' + a, (mhc.get('β' + a) || 0) + 1);
      mhcHet += f.ph.mhcHet;
    }
    // Hardy–Weinberg on MHC-α: observed vs expected heterozygotes (χ², 1 d.f. pooled)
    let sumA = 0, hetA = 0;
    const fa = new Map();
    for (const f of fish) { fa.set(f.ph.mhcA, (fa.get(f.ph.mhcA) || 0) + 1); fa.set(f.ph.mhcB, (fa.get(f.ph.mhcB) || 0) + 1); if (f.ph.mhcA !== f.ph.mhcB) hetA++; }
    for (const v of fa.values()) sumA += (v / (2 * n)) ** 2;
    const expHet = n * (1 - sumA), expHom = n - expHet;
    const chi = expHet > 0 && expHom > 0 ? (hetA - expHet) ** 2 / expHet + ((n - hetA) - expHom) ** 2 / expHom : 0;
    // Mean pairwise genetic distance (sampled)
    return {
      n, nm, nf, Ne, Ho, He, Fis, Gst, alleles: alleleCounts.reduce((a, b) => a + b, 0) / N_MS,
      mhc: [...mhc.entries()].sort((a, b) => b[1] - a[1]), mhcHet: mhcHet / n, hwChi: chi, hwHetObs: hetA, hwHetExp: expHet,
      halves: halves.map(h => h.length),
    };
  }

  // Trophic levels from diet fluxes (TL = 1 + Σ pᵢ TLᵢ), iterated to convergence.
  trophic() {
    const sim = this.sim, flows = sim.biota.flows;
    const base = { zoo: 2.3, plant: 1, det: 1, pellet: 2.2, corpse: 3 };
    const tl = new Map();
    for (const sp of sim.species.list) tl.set(sp.id, 2.5);
    const diet = new Map();
    for (const [k, v] of flows) {
      const [src, sp] = k.split('>');
      const id = +sp;
      if (!diet.has(id)) diet.set(id, []);
      diet.get(id).push([src, v]);
    }
    for (let it = 0; it < 20; it++) {
      for (const [id, d] of diet) {
        const tot = d.reduce((s, [, v]) => s + v, 0);
        if (tot <= 0) continue;
        let s = 0;
        for (const [src, v] of d) {
          let t = base[src];
          if (t === undefined) { const ref = +src.split(':')[1]; t = tl.get(ref) ?? 3; }
          s += v / tot * t;
        }
        tl.set(id, 1 + s);
      }
    }
    for (const sp of sim.species.list) sp.tl = tl.get(sp.id);
    return { tl, diet };
  }
}

function invert(A) {
  const n = A.length;
  const M = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-10) return null;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c];
    for (let j = 0; j < 2 * n; j++) M[c][j] /= d;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c];
      if (f) for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[c][j];
    }
  }
  return M.map(r => r.slice(n));
}
