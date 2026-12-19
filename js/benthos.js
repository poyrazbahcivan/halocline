// Benthos: the living skin of every rock and sand surface (ROADMAP M3).
// Each surface patch (a water cell touching rock or sand in the section) carries three primary-producer guilds:
//   TURF  filamentous algal turf (mmol C m⁻²): fast-growing, the main food of grazers (Carpenter 1986)
//   CCA   crustose coralline algae (cover 0..1): slow, calcifying, grazing-tolerant, needs grazers to keep turf off
//   MAT   benthic cyanobacterial mat (mmol C m⁻²): N-fixing, unpalatable, wins when nutrients are high and grazing fails
// They compete for space and light, draw DIC/NH4/NO3/PO4 from the adjacent water cell and release O2 (Redfield,
// mass-balanced like the plankton), and lose biomass to grazing, respiration and sloughing into detritus.
//
// Evolution (trait-based adaptive dynamics; Norberg et al. 2001, Merico et al. 2009): turf in every patch has a mean
// chemical-defence trait d (0..1) and heritable variance V. Defence lowers grazing losses but costs growth, so
// d_t = V · ∂r/∂d climbs where grazers are many and falls where they are rare; dispersal mixes neighbouring patches.
import { NX, NY, N, DX, LZ, VC } from './terrain.js';
import { P } from './params.js';
import { hypot2, hypot3 } from './fmath.js';

const NC = 16 / 106, PC = 1 / 106;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export class Benthos {
  constructor(sim) {
    this.sim = sim;
    // M9: patches on every water section's surfaces; psec[k] is the section of patch k (absent on single-section tanks)
    const envs = sim.envs || [sim.env], cells = [], sub = [], area = [], secs = [];
    for (const env of envs) { const sol = env.solid, S1 = envs.length === 1;
    for (let c = 0; c < N; c++) {
      if (sol[c]) continue;
      const i = c % NX, j = (c - i) / NX;
      const below = j > 0 ? sol[c - NX] : 1, left = i > 0 ? sol[c - 1] : 0, right = i < NX - 1 ? sol[c + 1] : 0, above = j < NY - 1 ? sol[c + NX] : 0;
      if (!below && !left && !right && !above) continue;
      const rock = below === 2 || left === 2 || right === 2 || above === 2;
      cells.push(c); sub.push(rock ? 2 : 1); secs.push(env.sec || 0);
      // patch area: sand floor spans the section depth; rock faces span the rockwork depth (~60 % of the tank; a whole section when S > 1)
      area.push(DX * (S1 ? LZ : env.LZs) * (rock && S1 ? 0.6 : 1) * ((below ? 1 : 0) + 0.5 * ((left ? 1 : 0) + (right ? 1 : 0) + (above ? 1 : 0))));
    }
    }
    const n = cells.length;
    this.n = n; this.cell = Int32Array.from(cells); if (envs.length > 1) this.psec = Uint8Array.from(secs); this.sub = Uint8Array.from(sub); this.area = Float32Array.from(area);
    this.turf = new Float32Array(n); this.cca = new Float32Array(n); this.mat = new Float32Array(n);
    this.def = new Float32Array(n); this.grazed = new Float32Array(n);     // J d⁻¹ (EMA) taken by grazers per patch
    const rng = sim.rng;
    for (let k = 0; k < n; k++) {
      const rock = this.sub[k] === 2;
      this.turf[k] = (rock ? 60 : 25) * (0.5 + rng.f());
      this.cca[k] = rock ? 0.15 + 0.2 * rng.f() : 0.02;
      this.mat[k] = 2 + 3 * rng.f();
      this.def[k] = 0.15 + 0.1 * rng.f();
    }
    // index: section column -> patches (for grazers' spatial lookups)
    this.byCol = Array.from({ length: NX * envs.length }, () => []);
    for (let k = 0; k < n; k++) this.byCol[this.cell[k] % NX + (this.psec ? this.psec[k] * NX : 0)].push(k);
    this.flux = { gpp: 0, graze: 0, slough: 0 };
  }

  /** Slow step: dt seconds of biological time. */
  step(dts) {
    const envs = this.sim.envs || [this.sim.env], ps = this.psec, dtd = dts / 86400;
    const T = this.sim.env.diag.T || 25, th = T - 20;
    const muT = P.turfMu * Math.pow(1.066, th), muM = P.matMu * Math.pow(1.07, th), muC = P.ccaMu * Math.pow(1.05, th);
    let gpp = 0, slough = 0;
    for (let k = 0; k < this.n; k++) {
      const env = ps ? envs[ps[k]] : envs[0], F = env.f, c = this.cell[k], A = this.area[k], V = env.VC;
      const I = env.light[c] || 0;
      const DIN = F.NH4[c] + F.NO3[c], PO4 = F.PO4[c];
      const fN = DIN / (P.turfKsN + DIN), fP = PO4 / (P.turfKsP + PO4), fI = I / (I + P.turfIk);
      // space: total cover (turf and mat as fraction of a saturating standing crop) cannot exceed 1
      const tc = this.turf[k] / P.turfMax, mc = this.mat[k] / P.turfMax, free = Math.max(0, 1 - tc - mc - this.cca[k]);
      const d = this.def[k];
      // turf: logistic in space, defence costs growth
      let gT, gM;
      if (P.prodModel) {
        // areal-saturating gross production (notebook 72): the canopy B = turf + mat photosynthesises as one layer whose areal
        // rate saturates with standing crop; space limits losses (sloughing), not gross fixation. CCA occupies rock only.
        const B = this.turf[k] + this.mat[k], sat = B > 0 ? P.turfBk * (1 - Math.exp(-B / P.turfBk)) / B : 1, sp = 1 - this.cca[k];
        gT = muT * fI * Math.min(fN, fP) * this.turf[k] * sat * (1 - 0.45 * d) * sp * dtd;
        gM = muM * fI * fP * this.mat[k] * sat * sp * dtd;
      } else {
        gT = muT * fI * Math.min(fN, fP) * this.turf[k] * (1 - 0.45 * d) * Math.min(1, free + tc) * (1 - tc) * dtd;
        // mat: N-fixing (no DIN limitation), P-limited, smothers turf when it has space and nutrients
        gM = muM * fI * fP * this.mat[k] * Math.min(1, free + mc) * (1 - mc) * dtd;
      }
      // CCA: slow lateral growth into free space, needs light, calcifies
      let gC = muC * fI * this.cca[k] * free * dtd;
      // resource caps (mmol in the adjacent cell)
      const capN = 0.6 * DIN * V / NC, capP = 0.6 * PO4 * V / PC, capC = 0.3 * F.DIC[c] * V;
      const reqT = gT * A, reqM = gM * A;
      const sP = Math.min(1, capP / (reqT + reqM + 1e-12)), sC = Math.min(1, capC / (reqT + reqM + 1e-12));
      gT *= Math.min(sP, sC, capN / (reqT + 1e-12)); gM *= Math.min(sP, sC);
      const fixT = gT * A, fixM = gM * A;                      // mmol C
      F.DIC[c] -= (fixT + fixM) / V; F.O2[c] += (fixT + fixM) * 1.3 / V;
      // prodModel: part of the gross fixation is respired at once (growth respiration); only the rest becomes biomass
      const gk = P.prodModel ? 1 - P.turfGrowthResp : 1;
      if (P.prodModel) { const rg = (fixT + fixM) * (1 - gk); F.DIC[c] += rg / V; F.O2[c] = Math.max(0, F.O2[c] - rg / V); }
      const nUp = fixT * gk * NC, fNH = F.NH4[c] / (DIN + 1e-12);
      F.NH4[c] = Math.max(0, F.NH4[c] - nUp * fNH / V); F.NO3[c] = Math.max(0, F.NO3[c] - nUp * (1 - fNH) / V);
      F.PO4[c] = Math.max(0, F.PO4[c] - (fixT + fixM) * gk * PC / V);
      F.TA[c] += (nUp * (1 - fNH) - nUp * fNH) / V;
      this.turf[k] += gT * gk; this.mat[k] += gM * gk; gpp += fixT + fixM;
      env.flux.nfix = (env.flux.nfix || 0) + fixM * gk * NC;          // mat N comes from dissolved N2 (system boundary)
      // CCA: lateral growth into free space, and calcification (CaCO3 uses 2 TA and 1 DIC; Smith & Key 1975)
      this.cca[k] = Math.min(1, this.cca[k] + gC);
      const calc = P.ccaCalc * this.cca[k] * fI * dtd * A;     // mmol CaCO3
      if (calc > 0 && F.TA[c] * V > 4 * calc) { F.TA[c] -= 2 * calc / V; F.DIC[c] -= calc / V; this.calc = (this.calc || 0) + calc; }
      // CCA carbon fixation (prodModel only): a crust has no carbon pool here, so what it fixes beyond its growth respiration
      // goes straight to detritus as turnover (booked as slough), with Redfield N and P taken from the water.
      if (P.prodModel) {
        let fx = P.ccaGpp * this.cca[k] * fI * dtd * A;
        fx = Math.min(fx, 0.3 * F.DIC[c] * V, 0.6 * DIN * V / NC / (1 - P.turfGrowthResp + 1e-9), 0.6 * F.PO4[c] * V / PC / (1 - P.turfGrowthResp + 1e-9));
        if (fx > 0) {
          const net = fx * (1 - P.turfGrowthResp), nu = net * NC, fNH2 = F.NH4[c] / (DIN + 1e-12);
          F.DIC[c] -= net / V; F.O2[c] += (fx * 1.3 - fx * P.turfGrowthResp) / V; F.DET[c] += net / V;
          F.NH4[c] = Math.max(0, F.NH4[c] - nu * fNH2 / V); F.NO3[c] = Math.max(0, F.NO3[c] - nu * (1 - fNH2) / V);
          F.PO4[c] = Math.max(0, F.PO4[c] - net * PC / V); F.TA[c] += (nu * (1 - fNH2) - nu * fNH2) / V;
          gpp += fx; slough += net;
        }
      }
      // respiration + sloughing (to detritus)
      // (losses stop at a residual cover of holdfasts and filaments, from which a patch regrows)
      let rT = P.turfResp * Math.pow(1.07, th) * this.turf[k] * dtd, rM = P.turfResp * Math.pow(1.07, th) * this.mat[k] * dtd;
      let sT = P.turfSlough * this.turf[k] * dtd, sM = P.turfSlough * this.mat[k] * dtd;
      if (P.prodModel) { const cr = 1 + (this.turf[k] + this.mat[k]) / P.turfMax; sT = P.turfSlough * this.turf[k] * cr * dtd; sM = P.turfSlough * this.mat[k] * cr * dtd; }  // crowding raises turnover: the ceiling
      const qT = Math.min(1, Math.max(0, this.turf[k] - 0.5) / (rT + sT + 1e-12)), qM = Math.min(1, Math.max(0, this.mat[k] - 0.2) / (rM + sM + 1e-12));
      rT *= qT; sT *= qT; rM *= qM; sM *= qM;
      this.turf[k] -= rT + sT; this.mat[k] -= rM + sM;
      const resp = (rT + rM) * A;
      F.DIC[c] += resp / V; F.O2[c] = Math.max(0, F.O2[c] - resp / V); F.NH4[c] += rT * A * NC / V; F.PO4[c] += (rT + rM) * A * PC / V;
      F.DET[c] += (sT + sM) * A / V; slough += (sT + sM) * A;
      // mats release fixed N as they decay (N2 fixation, Trichodesmium-like)
      F.NH4[c] += rM * A * NC / V;
      // CCA: overgrown by dense turf when grazing fails (Steneck 1986), slow background mortality
      this.cca[k] = Math.max(0.002, this.cca[k] - (0.004 + 0.08 * Math.max(0, tc - 0.6)) * this.cca[k] * dtd);
      // adaptive dynamics of turf defence: selection gradient = −growth cost + grazing relief
      const gRate = this.grazed[k] / Math.max(1e-6, this.turf[k] * A * 467);          // d⁻¹ grazing mortality
      const grad = -0.45 * muT * fI * Math.min(fN, fP) + 0.8 * gRate;
      this.def[k] = clamp(d + P.turfVd * grad * dtd, 0.01, 0.95);
      this.grazed[k] *= Math.exp(-dtd / 3);
    }
    // dispersal of the trait between neighbouring patches (spores, fragments)
    if (dtd > 0) for (let k = 1; k < this.n; k++) { const m = 0.02 * dtd; const a = this.def[k - 1], b = this.def[k]; this.def[k - 1] = a + m * (b - a); this.def[k] = b + m * (a - b); }
    this.flux.gpp = gpp; this.flux.slough = slough;
  }

  /** Nearest patch to (x, y) within reach, or -1. */
  near(x, y, reach, z) {
    const off = this.psec && z != null ? Math.min(this.sim.envs.length - 1, Math.max(0, Math.floor(z / LZ * this.sim.envs.length))) * NX : 0;
    const i0 = Math.max(0, Math.floor((x - reach) / DX)), i1 = Math.min(NX - 1, Math.floor((x + reach) / DX));
    let best = -1, bd = reach;
    for (let i = i0; i <= i1; i++) for (const k of this.byCol[i + off]) {
      const c = this.cell[k], cx = (c % NX + 0.5) * DX, cy = (Math.floor(c / NX) + 0.5) * DX;
      const d = hypot2(cx - x, cy - y);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }

  /** A grazer bites patch k: returns J removed (turf preferred, mat only by tolerant grazers). */
  graze(k, J, tolerance = 0) {
    const A = this.area[k];
    const avT = this.turf[k] * A * 467 * 0.5 * (1 - 0.8 * this.def[k]);
    const avM = this.mat[k] * A * 467 * 0.5 * tolerance;
    const tT = Math.min(avT, J), tM = Math.min(avM, J - tT);
    this.turf[k] -= tT / (A * 467); this.mat[k] -= tM / (A * 467);
    this.grazed[k] += tT + tM;
    return tT + tM;
  }

  /** Energy (J) a grazer could find on patch k right now. */
  food(k) { return this.turf[k] * this.area[k] * 467 * (1 - 0.8 * this.def[k]); }

  /** Totals (mmol C, mean defence) for analytics. */
  totals() {
    let t = 0, m = 0, cc = 0, d = 0, a = 0;
    for (let k = 0; k < this.n; k++) { const A = this.area[k]; t += this.turf[k] * A; m += this.mat[k] * A; cc += this.cca[k] * A; d += this.def[k] * A; a += A; }
    return { turf: t, mat: m, ccaCover: cc / a, def: d / a, area: a };
  }
}
