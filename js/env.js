// Physical–biogeochemical environment on an Eulerian grid.
// Resolved flow: 2-D incompressible Navier–Stokes (Stam 1999 stable fluids, Boussinesq buoyancy,
// vorticity confinement). Scalars: advection–diffusion–reaction for 17 state variables, plus
// a well-mixed sump reactor (index N) and a 1-D sediment model under every column.
import { spectralLight, odourStep } from './env-signal.js';
import { P } from './params.js';
import { o2sat, solveCarb, solveWith, carbConsts, nh3Fraction, omegaAragonite } from './chem.js';
import { NX, NY, N, LX, LY, LZ, DX, VC, EQUIP } from './terrain.js';
import { hypot2, hypot3 } from './fmath.js';

export const FIELDS = ['T', 'S', 'O2', 'DIC', 'TA', 'NH4', 'NO2', 'NO3', 'PO4', 'DOC', 'DET', 'PHY', 'ZOO', 'BAC', 'AOB', 'NOB', 'PATH', 'PHX'];
const ADVECTED = ['T', 'S', 'O2', 'DIC', 'TA', 'NH4', 'NO2', 'NO3', 'PO4', 'DOC', 'DET', 'PHY', 'ZOO', 'BAC', 'PATH', 'PHX'];
const CONSERVATIVE = ['S', 'DIC', 'TA', 'NH4', 'NO2', 'NO3', 'PO4', 'DOC', 'DET', 'PHY', 'ZOO', 'BAC', 'PATH', 'PHX'];

// P8 trait-based phytoplankton (M7; Norberg et al. 2001, Merico et al. 2009): every cell carries the community's mean
// log cell diameter x = ln(ESD / µm), stored as the extensive field PHX = PHY · x so that transport and mixing weight it
// by biomass. Allometric trade-offs, each 1 at the starting size X0 (5 µm) so the bulk model is unchanged there:
//   max growth peaks near 7 µm (Marañón et al. 2013); nutrient half-saturation ∝ ESD (Edwards et al. 2012);
//   light-harvesting slope falls with the package effect (Finkel et al. 2010); sinking ∝ ESD² (Stokes; Smayda 1970);
//   copepods clear 10-20 µm prey best (Hansen et al. 1994).
// The mean evolves along the fitness gradient, dx̄/dt = V ∂r/∂x (adaptive dynamics with fixed variance V).
export const PHY_X0 = Math.log(5);
export function phyTrait(x, o = {}) {
  const d = x - PHY_X0, xm = Math.log(7), xg = Math.log(15);
  o.mu = Math.exp(-((x - xm) ** 2 - (PHY_X0 - xm) ** 2) / (2 * 1.5 * 1.5));
  o.ks = Math.exp(d); o.al = Math.exp(-0.15 * d); o.sk = Math.exp(2 * d);
  o.gz = Math.exp(-((x - xg) ** 2 - (PHY_X0 - xg) ** 2) / (2 * 1.0 * 1.0));
  return o;
}
const _pt = {};
export const DEPOSITS = ['O2', 'DIC', 'TA', 'NH4', 'PO4', 'DET', 'DOC', 'PATH', 'NO3'];

const RHO_CP = 1025 * 3990;     // J m⁻³ K⁻¹
const BIOFILM_CAP = 30;          // mmol C m⁻² per nitrifier guild
const KB_EV = 8.617e-5;
const smooth01 = t => (t <= 0 ? 0 : t >= 1 ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * t));

export class Environment {
  constructor(terrain, opt = {}) {
    // M9: one water section of S along z (S = 1: the whole tank). Volumes and surface areas are per section; the sump,
    // pumps, heater, refugium and skimmer belong to the equipment section only (they exist once per tank).
    this.S = opt.S || 1; this.sec = opt.s || 0; this.equip = opt.equip ?? true;
    this.VC = VC / this.S; this.LZs = LZ / this.S;
    this.ter = terrain;
    this.solid = terrain.solid;
    this.f = {};
    for (const k of FIELDS) this.f[k] = new Float32Array(N + 1);
    this.tmp = new Float32Array(N + 1);
    this.tmp2 = new Float32Array(N + 1);
    this.u = new Float32Array(N); this.v = new Float32Array(N);
    this.u0 = new Float32Array(N); this.v0 = new Float32Array(N);
    this.p = new Float32Array(N); this.div = new Float32Array(N); this.curl = new Float32Array(N);
    this.light = new Float32Array(N);
    this.kd = new Float32Array(N);
    this.pH = new Float32Array(N + 1).fill(8.15);
    this.canopy = new Float32Array(N);
    this.dep = {};
    for (const k of DEPOSITS) this.dep[k] = new Float32Array(N + 1);
    this.heatDep = new Float32Array(N);
    // sediment per column
    this.SOC = new Float32Array(NX); this.SEDP = new Float32Array(NX); this.H2S = new Float32Array(NX);
    this.OPD = new Float32Array(NX); this.RPD = new Float32Array(NX); this.MAT = new Float32Array(NX);
    this.sedResp = new Float32Array(NX);
    // geometry derived
    this.water = [];
    for (let c = 0; c < N; c++) if (!this.solid[c]) this.water.push(c);
    this.water = Int32Array.from(this.water);
    const nw = this.water.length, sol = this.solid;
    this.wi = new Int32Array(nw); this.wj = new Int32Array(nw);
    this.nL = new Int32Array(nw); this.nR = new Int32Array(nw); this.nD = new Int32Array(nw); this.nU = new Int32Array(nw);
    this.nInv = new Float32Array(nw);
    for (let k = 0; k < nw; k++) {
      const c = this.water[k], i = c % NX, j = (c / NX) | 0;
      this.wi[k] = i; this.wj[k] = j;
      this.nL[k] = i > 0 && !sol[c - 1] ? c - 1 : -1;
      this.nR[k] = i < NX - 1 && !sol[c + 1] ? c + 1 : -1;
      this.nD[k] = j > 0 && !sol[c - NX] ? c - NX : -1;
      this.nU[k] = j < NY - 1 && !sol[c + NX] ? c + NX : -1;
      const n = (this.nL[k] >= 0) + (this.nR[k] >= 0) + (this.nD[k] >= 0) + (this.nU[k] >= 0);
      this.nInv[k] = n ? 1 / n : 0;
    }
    // solid cells touching water: their water neighbours (for extrapolation before advection)
    this.solidFill = [];
    for (let c = 0; c < N; c++) {
      if (!sol[c]) continue;
      const i = c % NX, j = (c / NX) | 0, nb = [];
      if (i > 0 && !sol[c - 1]) nb.push(c - 1);
      if (i < NX - 1 && !sol[c + 1]) nb.push(c + 1);
      if (j > 0 && !sol[c - NX]) nb.push(c - NX);
      if (j < NY - 1 && !sol[c + NX]) nb.push(c + NX);
      if (nb.length) this.solidFill.push([c, ...nb]);
    }
    // cached carbonate constants per cell (recomputed when T or S drift)
    this.cK = Array.from({ length: N + 1 }, () => ({ K1: 0, K2: 0, KB: 0, Kw: 0, BT: 0, K0: 0, T: -99, S: -99 }));
    this.surf = new Float32Array(N + 1);     // colonisable area per cell (m²)
    this.rockFace = new Float32Array(N);     // rock-contact area (m²) for calcification
    for (const c of this.water) {
      const i = c % NX, j = (c / NX) | 0;
      let a = 2 * DX * DX, rf = 0;
      const nb = [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]];
      for (const [a1, b1] of nb) {
        if (a1 < 0 || a1 >= NX || b1 < 0) { a += DX * this.LZs; continue; }
        if (b1 >= NY) continue;
        const s = this.solid[a1 + b1 * NX];
        if (s) { a += DX * this.LZs; if (s === 2) rf += DX * this.LZs; }
      }
      this.surf[c] = a; this.rockFace[c] = rf;
    }
    this.topCell = new Int32Array(NX).fill(-1);
    for (let i = 0; i < NX; i++) { const c = i + (NY - 1) * NX; if (!this.solid[c]) this.topCell[i] = c; }
    this.volume = this.water.length * this.VC;
    // equipment kernels
    this.heaterW = this.kernel(EQUIP.heater.x + 0.12, (EQUIP.heater.y0 + EQUIP.heater.y1) / 2 + 0.15, 0.4);
    this.returnW = this.kernel(EQUIP.nozzle.x + 0.12, EQUIP.nozzle.y, 0.12);
    this.intakeCells = [];
    for (const c of this.water) {
      const x = (c % NX + 0.5) * DX, y = ((c / NX | 0) + 0.5) * DX;
      if (x > EQUIP.intake.x - 0.08 && y > EQUIP.intake.y0 && y < EQUIP.intake.y1) this.intakeCells.push(c);
    }
    this.plumeCells = [];
    for (const c of this.water) {
      const x = (c % NX + 0.5) * DX;
      if (Math.abs(x - EQUIP.air.x) < DX * 1.6) this.plumeCells.push(c);
    }
    this.sensorCell = this.cellAt(EQUIP.sensor.x, EQUIP.sensor.y);
    this.heaterState = false; this.chillerState = false;
    this.lightLevel = 0; this.surfacePAR = 0;
    this.diag = {};
    this.flux = { feed: 0, skim: 0, denit: 0, burial: 0, wc: 0, airO2: 0, airCO2: 0, gpp: 0, resp: 0 };
    this.waterDeficit = 0;
    this.refZ = 120;
  }

  kernel(cx, cy, r) {
    const w = new Float32Array(N); let s = 0;
    for (const c of this.water) {
      const x = (c % NX + 0.5) * DX, y = ((c / NX | 0) + 0.5) * DX;
      const q = Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (r * r));
      if (q > 0.01) { w[c] = q; s += q; }
    }
    for (let c = 0; c < N; c++) w[c] /= s;
    return w;
  }

  // grid cell containing (x, y); if that cell is sediment or rock (sub-grid geometry differs
  // across depth), the nearest water cell above it is returned.
  cellAt(x, y) {
    const i = Math.min(NX - 1, Math.max(0, Math.floor(x / DX)));
    const j = Math.min(NY - 1, Math.max(0, Math.floor(y / DX)));
    const c = i + j * NX;
    if (!this.solid[c]) return c;
    if (!this.nearWater) this.buildNearWater();
    return this.nearWater[c];
  }

  // Nearest water cell for every solid cell (multi-source BFS over the section). Organisms live in 3D but the
  // water model is a 2D section, so a fish beside a rock can project onto a rock cell; its excretion, respiration
  // and detritus must go to the water, not into the rock, or mass leaks out of the system (fixed 2026-12-05:
  // the old 8-cell upward search failed inside tall rocks and let POC reach 1e5 µM there).
  buildNearWater() {
    const near = new Int32Array(N).fill(-1), q = new Int32Array(N); let h = 0, t = 0;
    for (let c = 0; c < N; c++) if (!this.solid[c]) { near[c] = c; q[t++] = c; }
    while (h < t) {
      const c = q[h++], i = c % NX, j = (c / NX) | 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj; if (a < 0 || a >= NX || b < 0 || b >= NY) continue;
        const d = a + b * NX; if (near[d] < 0) { near[d] = near[c]; q[t++] = d; }
      }
    }
    this.nearWater = near;
    // repair: interior rock cells that accumulated matter take their water neighbour's state (display + diagnostics)
    const edge = new Set((this.solidFill || []).map(r => r[0]));
    for (let c = 0; c < N; c++) if (this.solid[c] && !edge.has(c) && near[c] >= 0) for (const k in this.f) { const F = this.f[k]; if (F && F.length > c) F[c] = F[near[c]]; }
  }

  init(rng) {
    const F = this.f;
    for (let c = 0; c <= N; c++) {
      F.T[c] = 25.3; F.S[c] = P.salSet;
      F.O2[c] = o2sat(25.3, P.salSet) * 0.96;
      F.DIC[c] = 2045; F.TA[c] = 2370;
      F.NH4[c] = 0.4; F.NO2[c] = 0.08; F.NO3[c] = 3.5; F.PO4[c] = 0.12;
      F.DOC[c] = 65; F.DET[c] = 3; F.PHY[c] = c === N ? 4 : 1.0; F.ZOO[c] = c === N ? 8 : 3.0; F.BAC[c] = 1.6;
      F.PATH[c] = 0; F.PHX[c] = F.PHY[c] * PHY_X0;
      const cap = this.biofilmCap(c);
      F.AOB[c] = cap * 0.08; F.NOB[c] = cap * 0.05;
    }
    for (let i = 0; i < NX; i++) { this.SOC[i] = 120 + 60 * rng.f(); this.SEDP[i] = 18; this.H2S[i] = 0; this.OPD[i] = 0.003; this.RPD[i] = 0.02; }
    this.updateCarb(true);
  }

  biofilmCap(c) {
    if (c === N) return P.mediaArea * 0.25 * BIOFILM_CAP;
    return this.surf[c] * P.wallBiofilm * BIOFILM_CAP / this.VC;
  }

  // ------------------------------------------------------------------ sampling
  sample(arr, x, y) {
    const fx = Math.min(NX - 1.001, Math.max(0, x / DX - 0.5));
    const fy = Math.min(NY - 1.001, Math.max(0, y / DX - 0.5));
    const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, c = i + j * NX;
    return (arr[c] * (1 - tx) + arr[c + 1] * tx) * (1 - ty) + (arr[c + NX] * (1 - tx) + arr[c + NX + 1] * tx) * ty;
  }
  sampleIdx(arr, fx, fy) {
    fx = Math.min(NX - 1.001, Math.max(0, fx)); fy = Math.min(NY - 1.001, Math.max(0, fy));
    const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, c = i + j * NX;
    return (arr[c] * (1 - tx) + arr[c + 1] * tx) * (1 - ty) + (arr[c + NX] * (1 - tx) + arr[c + NX + 1] * tx) * ty;
  }

  // ------------------------------------------------------------------ hydrodynamics
  stepFluid(dt, meanT, meanS) {
    const { u, v, solid } = this;
    // momentum sources
    const js = this.jetScale ?? 1;                       // M9: the return jet spreads across the depth, weaker away from the back
    if (js > 0 && P.pumpOn && P.pumpVel > 0) {
      const a = P.pumpAngle * Math.PI / 180, ju = Math.cos(a) * P.pumpVel * js * (this.surge || 1), jv = Math.sin(a) * P.pumpVel * js * (this.surge || 1);
      const nx = EQUIP.nozzle.x, ny = EQUIP.nozzle.y;
      for (let j = 0; j < NY; j++) for (let i = 0; i < 8; i++) {
        const c = i + j * NX; if (solid[c]) continue;
        const x = (i + 0.5) * DX, y = (j + 0.5) * DX;
        const w = Math.exp(-(((x - nx - 0.05) / 0.07) ** 2 + ((y - ny) / 0.035) ** 2));
        if (w < 0.02) continue;
        u[c] += (ju - u[c]) * w * 0.6; v[c] += (jv - v[c]) * w * 0.6;
      }
    }
    if (this.equip && P.airRate > 0) {
      const vp = 0.13 * Math.sqrt(P.airRate);
      for (const c of this.plumeCells) {
        const x = (c % NX + 0.5) * DX;
        const w = Math.exp(-(((x - EQUIP.air.x) / (DX * 1.2)) ** 2));
        v[c] += (vp - v[c]) * 0.12 * w;
      }
    }
    // buoyancy (Boussinesq): b = g[α(T−T̄) − β(S−S̄)]
    const T = this.f.T, S = this.f.S, g = 9.81;
    for (const c of this.water) v[c] += g * (P.alphaT * (T[c] - meanT) - P.betaS * (S[c] - meanS)) * dt;
    // eddy viscosity (explicit; stable for ν dt/h² < 0.25)
    const al = Math.min(0.2, P.nuEddy * dt / (DX * DX));
    if (al > 0) { this.diffuseExplicit(u, al); this.diffuseExplicit(v, al); }
    if (P.vortConf > 0) this.vorticity(dt);
    this.project();
    this.u0.set(u); this.v0.set(v);
    this.advectVel(dt);
    this.project();
    // light damping keeps the closed basin from accumulating energy
    const damp = Math.exp(-dt * 0.05);
    for (const c of this.water) { u[c] *= damp; v[c] *= damp; }
  }

  diffuseExplicit(a, al) {
    const t = this.tmp, { water, nL, nR, nD, nU, wj } = this;
    t.set(a);
    for (let k = 0; k < water.length; k++) {
      const c = water[k], tc = t[c];
      const l = nL[k] >= 0 ? t[nL[k]] : 0, r = nR[k] >= 0 ? t[nR[k]] : 0, d = nD[k] >= 0 ? t[nD[k]] : 0;
      const up = nU[k] >= 0 ? t[nU[k]] : (wj[k] === NY - 1 ? tc : 0);   // free-slip lid, no-slip rock
      a[c] = tc + al * (l + r + d + up - 4 * tc);
    }
  }

  vorticity(dt) {
    const { u, v, curl, solid } = this;
    for (const c of this.water) {
      const i = c % NX, j = (c / NX) | 0;
      if (i < 1 || i >= NX - 1 || j < 1 || j >= NY - 1) { curl[c] = 0; continue; }
      curl[c] = ((v[c + 1] - v[c - 1]) - (u[c + NX] - u[c - NX])) / (2 * DX);
    }
    const eps = P.vortConf * DX;
    for (const c of this.water) {
      const i = c % NX, j = (c / NX) | 0;
      if (i < 2 || i >= NX - 2 || j < 2 || j >= NY - 2) continue;
      if (solid[c - 1] || solid[c + 1] || solid[c - NX] || solid[c + NX]) continue;
      const gx = (Math.abs(curl[c + 1]) - Math.abs(curl[c - 1])) / (2 * DX);
      const gy = (Math.abs(curl[c + NX]) - Math.abs(curl[c - NX])) / (2 * DX);
      const m = hypot2(gx, gy) + 1e-6;
      const nx = gx / m, ny = gy / m;
      u[c] += eps * (ny * curl[c]) * dt;
      v[c] += eps * (-nx * curl[c]) * dt;
    }
  }

  project() {
    const { u, v, p, div, water, nL, nR, nD, nU, nInv } = this;
    const nw = water.length;
    for (let k = 0; k < nw; k++) {
      const c = water[k];
      const ur = nR[k] >= 0 ? u[nR[k]] : 0, ul = nL[k] >= 0 ? u[nL[k]] : 0;
      const vu = nU[k] >= 0 ? v[nU[k]] : 0, vd = nD[k] >= 0 ? v[nD[k]] : 0;
      div[c] = -0.5 * DX * (ur - ul + vu - vd);
      p[c] = 0;
    }
    for (let it = 0; it < 18; it++) {
      for (let k = 0; k < nw; k++) {
        const c = water[k];
        let s = div[c];
        if (nL[k] >= 0) s += p[nL[k]];
        if (nR[k] >= 0) s += p[nR[k]];
        if (nD[k] >= 0) s += p[nD[k]];
        if (nU[k] >= 0) s += p[nU[k]];
        p[c] = s * nInv[k];
      }
    }
    const h = 0.5 / DX;
    for (let k = 0; k < nw; k++) {
      const c = water[k], pc = p[c];
      const pr = nR[k] >= 0 ? p[nR[k]] : pc, pl = nL[k] >= 0 ? p[nL[k]] : pc;
      const pu = nU[k] >= 0 ? p[nU[k]] : pc, pd = nD[k] >= 0 ? p[nD[k]] : pc;
      u[c] -= (pr - pl) * h;
      v[c] -= (pu - pd) * h;
      if (nL[k] < 0 && u[c] < 0) u[c] = 0;
      if (nR[k] < 0 && u[c] > 0) u[c] = 0;
      if (nD[k] < 0 && v[c] < 0) v[c] = 0;
      if (nU[k] < 0 && v[c] > 0) v[c] = 0;
    }
  }

  advectVel(dt) {
    const { u, v, u0, v0, water, wi, wj } = this;
    const s = dt / DX;
    for (let k = 0; k < water.length; k++) {
      const c = water[k];
      const x = wi[k] - u0[c] * s, y = wj[k] - v0[c] * s;
      u[c] = this.sampleIdx(u0, x, y);
      v[c] = this.sampleIdx(v0, x, y);
    }
  }

  // ------------------------------------------------------------------ scalar transport
  advectScalars(dtReal) {
    const s = dtReal / DX, { u, v } = this;
    // fill solid cells with neighbour means so bilinear samples near walls stay physical
    for (const k of ADVECTED) this.fillSolids(this.f[k]);
    for (const k of ADVECTED) {
      const a = this.f[k], t = this.tmp;
      let before = 0;
      for (const c of this.water) before += a[c];
      t.set(a);
      const { water, wi, wj } = this;
      for (let q = 0; q < water.length; q++) {
        const c = water[q];
        a[c] = this.sampleIdx(t, wi[q] - u[c] * s, wj[q] - v[c] * s);
      }
      this.conserve(a, before, k === 'T');
    }
  }

  fillSolids(a) {
    for (const r of this.solidFill) {
      let s = 0; for (let k = 1; k < r.length; k++) s += a[r[k]];
      a[r[0]] = s / (r.length - 1);
    }
  }

  conserve(a, before, additive) {
    let after = 0;
    for (const c of this.water) after += a[c];
    if (additive) {
      const d = (before - after) / this.water.length;
      for (const c of this.water) a[c] += d;
    } else if (after > 1e-12) {
      const r = before / after;
      for (const c of this.water) a[c] = Math.max(0, a[c] * r);
    }
  }

  // Implicit diffusion by alternating-direction (Lie-split) tridiagonal solves on every
  // contiguous water segment of each row and column (Thomas algorithm). Neumann (no-flux)
  // at rock, sand and glass; exactly conservative and unconditionally stable.
  buildSegments() {
    const s = this.solid;
    this.rowSegs = []; this.colSegs = [];
    for (let j = 0; j < NY; j++) {
      let i = 0;
      while (i < NX) {
        while (i < NX && s[i + j * NX]) i++;
        const st = i;
        while (i < NX && !s[i + j * NX]) i++;
        if (i - st >= 2) this.rowSegs.push(st + j * NX, i - st);
      }
    }
    for (let i = 0; i < NX; i++) {
      let j = 0;
      while (j < NY) {
        while (j < NY && s[i + j * NX]) j++;
        const st = j;
        while (j < NY && !s[i + j * NX]) j++;
        if (j - st >= 2) this.colSegs.push(i + st * NX, j - st);
      }
    }
    this.cp = new Float64Array(Math.max(NX, NY)); this.dp = new Float64Array(Math.max(NX, NY));
  }
  solveSegs(f, segs, stride, a) {
    const cp = this.cp, dp = this.dp;
    for (let q = 0; q < segs.length; q += 2) {
      const s0 = segs[q], L = segs[q + 1];
      let b = 1 + a;
      cp[0] = -a / b; dp[0] = f[s0] / b;
      for (let k = 1; k < L; k++) {
        b = (k === L - 1 ? 1 + a : 1 + 2 * a) + a * cp[k - 1];
        cp[k] = -a / b;
        dp[k] = (f[s0 + k * stride] + a * dp[k - 1]) / b;
      }
      let x = dp[L - 1];
      f[s0 + (L - 1) * stride] = x;
      for (let k = L - 2; k >= 0; k--) { x = dp[k] - cp[k] * x; f[s0 + k * stride] = x; }
    }
  }
  diffuseScalars(dtBio) {
    const a = P.kTurb * dtBio / (DX * DX);
    if (a <= 0) return;
    if (!this.rowSegs) this.buildSegments();
    for (const k of ADVECTED) {
      const f = this.f[k];
      this.solveSegs(f, this.rowSegs, 1, a);
      this.solveSegs(f, this.colSegs, NX, a);
    }
  }

  // Exchange along z (2026-12-07). The water grid is x-y, but the rock is a slab around ROCK_Z with open water in
  // front of and behind it, so caves, overhangs and notches that are sealed in the x-y plane are flushed along z by
  // the current in the real tank. Without this they went anoxic (9-67 µM O2 inside the cave at 0.9 m) and trapped
  // animals died there. Each rock-bound water cell (>= 4 of 8 neighbours solid, or rock within 6 cells overhead)
  // swaps water with the nearest open cell of its row (<= 2 solid neighbours, not covered) at 1/zVentTau.
  // Equal-volume pairwise exchange: exactly conservative.
  zVent(dtBio) {
    if (!(P.zVentTau > 0)) return;
    if (!this.ventRows) {
      const sol = this.solid, isS = (i, j) => i < 0 || i >= NX || j < 0 || j >= NY || sol[i + j * NX];
      const n8 = (i, j) => { let n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if ((a || b) && isS(i + a, j + b)) n++; return n; };
      const covered = (i, j) => { for (let b = 1; b <= 6 && j + b < NY; b++) if (sol[i + (j + b) * NX]) return true; return false; };
      const rows = [];
      for (let j = 0; j < NY; j++) {
        const pk = [], op = [];
        for (let i = 0; i < NX; i++) {
          const c = i + j * NX; if (sol[c]) continue;
          const n = n8(i, j), cov = covered(i, j);
          if (n >= 4 || cov) pk.push(c); else if (n <= 2) op.push(c);
        }
        if (pk.length && op.length) rows.push(Int32Array.from(pk), Int32Array.from(op));
      }
      this.ventRows = rows;
    }
    // each pocket relaxes toward the mean of its row's open water (the water in front of and behind the slab); the
    // total it gains is taken evenly from that open water, so the exchange is exactly conservative
    const fr = 1 - Math.exp(-dtBio / P.zVentTau), Rw = this.ventRows;
    for (const k of ADVECTED) {
      const f = this.f[k];
      for (let q = 0; q < Rw.length; q += 2) {
        const pk = Rw[q], op = Rw[q + 1];
        let mean = 0; for (let t = 0; t < op.length; t++) mean += f[op[t]]; mean /= op.length;
        let gain = 0; for (let t = 0; t < pk.length; t++) { const a = pk[t], m = fr * (mean - f[a]); f[a] += m; gain += m; }
        const d = gain / op.length; for (let t = 0; t < op.length; t++) f[op[t]] -= d;
      }
    }
  }

  // vertical transport: w > 0 sinks (m d⁻¹). deposit -> sediment organic carbon
  vertical(field, w, dtd, deposit, mul) {
    if (w === 0) return;
    const f = this.f[field], s = this.solid;
    let mm = 1; if (mul) for (const c of this.water) if (mul[c] > mm) mm = mul[c];
    const cfl = Math.abs(w) * mm * dtd / DX;
    const n = Math.max(1, Math.ceil(cfl / 0.8));
    const fr0 = cfl / n / mm;
    for (let sub = 0; sub < n; sub++) {
      for (let i = 0; i < NX; i++) {
        if (w > 0) {
          for (let j = 0; j < NY; j++) {
            const c = i + j * NX; if (s[c]) continue;
            const m = fr0 * (mul ? mul[c] : 1) * f[c];
            const below = j > 0 ? c - NX : -1;
            if (below >= 0 && !s[below]) { f[below] += m; f[c] -= m; }
            else if (deposit === 'drop') f[c] -= m;              // trait content leaves with the cells it belongs to
            else if (deposit) { this.SOC[i] += m * DX; this.labile()[i] += m * DX; f[c] -= m; }   // µM·m = mmol m⁻²; fresh deposit is labile
          }
        } else {
          for (let j = NY - 1; j >= 0; j--) {
            const c = i + j * NX; if (s[c]) continue;
            const m = fr0 * (mul ? mul[c] : 1) * f[c];
            const above = j < NY - 1 ? c + NX : -1;
            if (above >= 0 && !s[above]) { f[above] += m; f[c] -= m; }
          }
        }
      }
    }
  }

  // ------------------------------------------------------------------ light
  lampLevel(hour) {
    const t = ((hour - P.lightsOn) % 24 + 24) % 24;
    if (t >= P.photoperiod) return 0;
    const r = Math.max(1e-3, P.ramp);
    return Math.min(smooth01(t / r), smooth01((P.photoperiod - t) / r));
  }
  computeLight(hour) {
    const lvl = this.lampLevel(hour);
    this.lightLevel = lvl;
    const I0 = P.lampPAR * lvl + P.moonPAR * (this.moonF ?? 1) * (1 - lvl);   // moonF: lunar phase (sim.forcing)
    this.surfacePAR = I0;
    const F = this.f;
    for (let i = 0; i < NX; i++) {
      const x = (i + 0.5) * DX;
      const prof = smooth01((x - 0.05) / 0.4) * smooth01((LX - 0.05 - x) / 0.4) * 0.85 + 0.15;
      let I = I0 * prof, shade = 1;
      for (let j = NY - 1; j >= 0; j--) {
        const c = i + j * NX;
        if (this.solid[c]) { this.light[c] = 0; if (this.solid[c] === 2) shade = 0.18; continue; }
        const chl = F.PHY[c] * 12 * P.chlC;
        const kd = P.kWater + P.kChl * chl + P.kCDOM * F.DOC[c] + P.kDet * (F.DET[c] + F.BAC[c]);
        this.kd[c] = kd;
        const tau = kd * DX + P.kCanopy * this.canopy[c];
        const Ii = I * shade;
        this.light[c] = tau > 1e-5 ? Ii * (1 - Math.exp(-tau)) / tau : Ii;
        I *= Math.exp(-tau);
        if (shade < 1) shade = Math.min(1, shade + 0.06);   // diffuse light refills shadows
      }
    }
  }

  // ------------------------------------------------------------------ carbonate system
  carb(c, res) {
    const F = this.f, K = this.cK[c], T = F.T[c], S = F.S[c];
    if (Math.abs(T - K.T) > 0.05 || Math.abs(S - K.S) > 0.03) { carbConsts(T, S, K); K.T = T; K.S = S; }
    return solveWith(K, F.DIC[c], F.TA[c], this.pH[c], res);
  }
  updateCarb(full) {
    const F = this.f;
    const res = this._res || (this._res = {});
    const cells = full ? [...this.water, N] : this.water;
    for (const c of cells) this.pH[c] = solveCarb(F.T[c], F.S[c], F.DIC[c], F.TA[c], this.pH[c], null);
    this.pH[N] = solveCarb(F.T[N], F.S[N], F.DIC[N], F.TA[N], this.pH[N], res);
  }

  // ------------------------------------------------------------------ main chemistry step
  stepChem(dtReal, dtBio, hour, roomT) {
    const dtd = dtBio / 86400;
    const F = this.f;
    if (!this.phxInit) {                                  // tanks saved before trait plankton: start every cell at 5 µm
      if (!F.PHX || F.PHX.length !== N + 1) F.PHX = new Float32Array(N + 1);
      for (let c = 0; c <= N; c++) F.PHX[c] = F.PHY[c] * PHY_X0;
      this.phxInit = true;
    }
    this.applyDeposits();
    this.advectScalars(dtReal);
    this.diffuseScalars(dtBio);
    this.zVent(dtBio);
    odourStep(this, dtReal, dtBio);                       // P3 shadow: odour bins (js/env-signal.js)
    this.vertical('DET', P.detSink, dtd, true);
    {
      const sk = this._sk || (this._sk = new Float32Array(N + 1));
      for (const c of this.water) sk[c] = P.phyTrait ? phyTrait(F.PHY[c] > 1e-9 ? Math.min(4.6, Math.max(0, F.PHX[c] / F.PHY[c])) : PHY_X0, _pt).sk : 1;
      this.vertical('PHY', P.phySink, dtd, true, sk);
      this.vertical('PHX', P.phySink, dtd, 'drop', sk);
    }
    this.vertical('ZOO', (this.lightLevel > 0.2 ? 1 : -1) * P.zooDVM * 14, dtd, false);
    this.computeLight(hour);
    spectralLight(this);                                  // P3 shadow: 4-band light field for senses (js/env-signal.js)
    this.thermal(dtBio, hour, roomT);
    // reactions in every water cell and in the sump
    const res = this._res2 || (this._res2 = {});
    for (let k = 0; k < this.water.length; k++) this.react(this.water[k], dtd, res);
    if (this.equip) this.react(N, dtd, res);
    this.surfaceExchange(dtBio, res);
    this.sediment(dtd, res);
    this.calcification(dtd);
    if (this.equip) this.sump(dtBio);
    if (P.alkDose > 0) for (const c of this.water) { F.TA[c] += P.alkDose * dtd; F.DIC[c] += P.alkDose * dtd; }
    this.evaporation(dtd);
  }

  applyDeposits() {
    const F = this.f;
    for (const k of DEPOSITS) {
      const d = this.dep[k], a = F[k];
      for (let c = 0; c <= N; c++) {
        if (d[c] === 0) continue;
        const vol = c === N ? P.filterVol : this.VC, v = a[c] + d[c] / vol;
        // an uptake larger than the cell holds is not conjured up: the shortfall stays owed until the next step
        if (v >= 0) { a[c] = v; d[c] = 0; } else { a[c] = 0; d[c] = v * vol; }
      }
    }
  }

  react(c, dtd, res) {
    const F = this.f;
    const T = F.T[c], th = T - 20;
    let O2 = F.O2[c], DIC = F.DIC[c], TA = F.TA[c], NH4 = F.NH4[c], NO2 = F.NO2[c], NO3 = F.NO3[c], PO4 = F.PO4[c];
    let DOC = F.DOC[c], DET = F.DET[c], PHY = F.PHY[c], ZOO = F.ZOO[c], BAC = F.BAC[c], AOB = F.AOB[c], NOB = F.NOB[c], PATH = F.PATH[c];
    const I = c < N ? this.light[c] : P.refugPAR * (1 - this.lightLevel);   // sump refugium on a reverse photoperiod
    const NC = 16 / 106, PC = 1 / 106;
    const o2lim = O2 / (O2 + 4);
    let resp = 0, gpp = 0;

    // --- phytoplankton (Platt 1980 P–I, Eppley 1972 temperature, Liebig nutrient limitation), at the community's
    //     mean cell size (trait multipliers are 1 at 5 µm)
    const muT = P.phyMu * Math.pow(P.eppley, th);
    const xb = PHY > 1e-9 ? Math.min(4.6, Math.max(0, F.PHX[c] / PHY)) : PHY_X0, tr = P.phyTrait ? phyTrait(xb, _pt) : null;
    const tMu = tr ? tr.mu : 1, tKs = tr ? tr.ks : 1, tAl = tr ? tr.al : 1, tGz = tr ? tr.gz : 1, tSk = tr ? tr.sk : 1;
    const DIN0 = NH4 + NO3, PO40 = PO4, PHY0 = PHY;
    let grazPC = 0;
    if (PHY > 1e-6) {
      const DIN = NH4 + NO3, muX = muT * tMu;
      const fN = DIN / (P.phyKsN * tKs + DIN), fP = PO4 / (P.phyKsP * tKs + PO4);
      const fI = muX > 0 ? (1 - Math.exp(-P.phyAlpha * tAl * I / muX)) * Math.exp(-P.phyBeta * I / muX) : 0;
      let g = muX * fI * Math.min(fN, fP) * PHY * dtd;
      g = Math.min(g, 0.8 * DIN / NC, 0.8 * PO4 / PC, 0.5 * DIC);
      if (g > 0) {
        const wNH = 3 * NH4, fNH = wNH / (wNH + NO3 + 1e-9);
        const nUp = g * NC;
        NH4 -= nUp * fNH; NO3 -= nUp * (1 - fNH); PO4 -= g * PC;
        DIC -= g; PHY += g;
        O2 += g * (1 + 2 * NC * (1 - fNH));
        TA += nUp * (1 - fNH) - nUp * fNH + g * PC;
        gpp += g;
      }
      const r = Math.min(PHY * 0.5, P.phyResp * Math.pow(P.eppley, th) * PHY * dtd * o2lim);
      PHY -= r; DIC += r; O2 -= r; NH4 += r * NC; PO4 += r * PC; TA += r * NC - r * PC; resp += r;
      const m = P.phyMort * PHY * dtd;
      PHY -= m; DET += m;
    }

    // --- zooplankton (Holling III on phyto + bacteria: copepods reduce clearance at low prey density and switch
    //     prey, giving phytoplankton a low-density refuge; Gentleman et al. 2003, Fasham et al. 1990)
    if (ZOO > 1e-6) {
      const food = PHY * tGz + P.zooPrefBac * BAC, f2 = food * food;   // copepods see phyto by how well its size suits them
      let G = P.zooG * Math.pow(1.07, th) * ZOO * f2 / (P.zooKs * P.zooKs + f2) * dtd * o2lim;
      G = Math.min(G, 0.7 * food);
      if (G > 0 && food > 0) {
        const fp = PHY * tGz / food;
        PHY -= G * fp; grazPC = PHY0 > 1e-9 ? G * fp / PHY0 / Math.max(1e-9, dtd) / tGz : 0;   // per unit grazing suitability BAC -= G * (1 - fp) / Math.max(1e-6, P.zooPrefBac) * P.zooPrefBac;
        const ass = P.zooAE * G, growth = P.zooNGE * ass, r = ass - growth;
        ZOO += growth; DET += G - ass;
        const gb = G * (1 - fp);                         // bacterial C eaten (C:N 5, C:P 80) becomes Redfield matter
        NH4 += gb * (1 / 5 - NC); PO4 += gb * (1 / 80 - PC); TA += gb * (1 / 5 - NC) - gb * (1 / 80 - PC);
        DIC += r; O2 -= r; NH4 += r * NC; PO4 += r * PC; TA += r * NC - r * PC; resp += r;
      }
      const m = Math.min(ZOO * 0.5, P.zooMort * ZOO * ZOO * dtd);
      ZOO -= m; DET += m;
      const rb = 0.03 * ZOO * dtd * o2lim;
      ZOO -= rb; DIC += rb; O2 -= rb; NH4 += rb * NC; PO4 += rb * PC; resp += rb;
    }

    // --- detritus hydrolysis
    const hyd = P.hydrolysis * Math.pow(1.07, th) * DET * dtd;
    DET -= hyd; DOC += hyd;

    // --- heterotrophic bacteria (Monod on DOC, BGE partition, N mineralisation vs immobilisation)
    if (BAC > 1e-6) {
      let U = P.bacMu * Math.pow(1.07, th) * BAC * DOC / (P.bacKs + DOC) * (O2 / (O2 + 8)) * dtd;
      U = Math.min(U, 0.8 * DOC, 0.8 * O2 / Math.max(0.05, 1 - P.bacBGE) + 1e-9);
      if (U > 0) {
        // growth efficiency falls when N or P for new biomass runs short (excess carbon is respired; Goldman et al. 1987)
        const grow = Math.max(0, Math.min(P.bacBGE * U, 5 * (U * NC + 0.8 * NH4), 80 * (U * PC + 0.8 * PO4))), r = U - grow;
        DOC -= U; BAC += grow; DIC += r; O2 -= r; resp += r;
        const nMin = U * NC - grow / 5, pMin = U * PC - grow / 80;
        NH4 += nMin; TA += nMin; PO4 += pMin; TA -= pMin;
      }
      const m = P.bacMort * BAC * dtd;
      BAC -= m; DOC += 0.5 * m; DET += 0.5 * m;
      NH4 += m * (1 / 5 - NC); TA += m * (1 / 5 - NC); PO4 += m * (1 / 80 - PC); TA -= m * (1 / 80 - PC);
    }

    // --- nitrification in biofilm (double Monod; attached biomass with surface carrying capacity)
    const cap = this.biofilmCap(c);
    const thn = Math.pow(P.nitrTheta, th);
    {
      let rN = (P.aobMu / P.aobYield) * AOB * NH4 / (P.aobKsN + NH4) * O2 / (P.aobKsO + O2) * thn * dtd;
      rN = Math.min(rN, 0.9 * NH4, 0.9 * O2 / 1.5, 0.45 * TA);
      NH4 -= rN; NO2 += rN; O2 -= 1.5 * rN; TA -= 2 * rN;
      const seed = 1e-4 * cap;                         // seed population persists in the biofilm (decay stops there)
      const fix = Math.min(P.aobYield * rN * Math.max(0, 1 - AOB / Math.max(1e-6, cap)), 4 * NH4, 60 * PO4);
      const dA = P.nitrDecay * Math.max(0, AOB - seed) * dtd;
      AOB += fix - dA; DIC -= fix; NH4 -= fix / 5; PO4 -= fix / 80; TA -= fix / 5 - fix / 80;
      let rO = (P.nobMu / P.nobYield) * NOB * NO2 / (P.nobKsN + NO2) * O2 / (P.nobKsO + O2) * thn * dtd;
      rO = Math.min(rO, 0.9 * NO2, 0.9 * O2 / 0.5);
      NO2 -= rO; NO3 += rO; O2 -= 0.5 * rO;
      const fix2 = Math.min(P.nobYield * rO * Math.max(0, 1 - NOB / Math.max(1e-6, cap)), 4 * NH4, 60 * PO4);
      const dB = P.nitrDecay * Math.max(0, NOB - seed) * dtd;
      NOB += fix2 - dB; DIC -= fix2; NH4 -= fix2 / 5; PO4 -= fix2 / 80; TA -= fix2 / 5 - fix2 / 80;
      // dead nitrifier biomass becomes organic matter (N and P above Redfield mineralised)
      const dd = dA + dB; DOC += dd; NH4 += dd * (1 / 5 - NC); PO4 += dd * (1 / 80 - PC); TA += dd * (1 / 5 - NC) - dd * (1 / 80 - PC);
    }

    // --- pathogen decay
    PATH -= PATH * (1 - Math.exp(-P.pathDecay * dtd));

    F.O2[c] = Math.max(0, O2); F.DIC[c] = Math.max(0, DIC); F.TA[c] = Math.max(0, TA);
    F.NH4[c] = Math.max(0, NH4); F.NO2[c] = Math.max(0, NO2); F.NO3[c] = Math.max(0, NO3); F.PO4[c] = Math.max(0, PO4);
    // --- trait selection: the mean size climbs the per-capita growth gradient (growth minus grazing and sinking)
    let xn = xb;
    if (P.phyTrait && PHY0 > 1e-6 && c < N) {
      const sinkPC = P.phySink / LY;
      const fit = x => {
        const t = phyTrait(x, _pt), mu = muT * t.mu;
        const fN = DIN0 / (P.phyKsN * t.ks + DIN0), fP = PO40 / (P.phyKsP * t.ks + PO40);
        const fI = mu > 0 ? (1 - Math.exp(-P.phyAlpha * t.al * I / mu)) * Math.exp(-P.phyBeta * I / mu) : 0;
        return mu * fI * Math.min(fN, fP) - grazPC * t.gz - sinkPC * t.sk;
      };
      const grad = (fit(xb + 0.05) - fit(xb - 0.05)) / 0.1;
      xn = Math.min(4.6, Math.max(0, xb + Math.max(-0.02, Math.min(0.02, P.phyTraitV * grad * dtd))));
    }
    F.DOC[c] = Math.max(0, DOC); F.DET[c] = Math.max(0, DET); F.PHY[c] = Math.max(1e-4, PHY); F.ZOO[c] = Math.max(1e-3, ZOO);
    F.PHX[c] = F.PHY[c] * xn;
    F.BAC[c] = Math.max(1e-3, BAC); F.AOB[c] = AOB; F.NOB[c] = NOB; F.PATH[c] = Math.max(0, PATH);
    const vol = c === N ? P.filterVol : this.VC;
    this.flux.gpp += gpp * vol; this.flux.resp += resp * vol;
    // pH update (Newton from last value with cached constants)
    this.pH[c] = this.carb(c, res);
  }

  surfaceExchange(dtBio, res) {
    const F = this.f;
    for (let i = 0; i < NX; i++) {
      const c = this.topCell[i]; if (c < 0) continue;
      const kL = P.kPiston / 86400 * (1 + P.agitation * hypot2(this.u[c], this.v[c]));
      const fr = 1 - Math.exp(-kL * dtBio / DX);
      this.gasRelax(c, fr, res);
    }
    if (P.airRate > 0) {
      const kla = P.bubbleKLa * P.airRate / 3600;
      const fr = 1 - Math.exp(-kla * dtBio);
      for (const c of this.plumeCells) this.gasRelax(c, fr, res);
    }
  }
  gasRelax(c, fr, res) {
    const F = this.f;
    const sat = o2sat(F.T[c], F.S[c]);
    const dO = fr * (sat - F.O2[c]);
    F.O2[c] += dO; this.flux.airO2 += dO * this.VC;
    this.carb(c, res);
    const dC = fr * (res.K0 * P.pCO2atm - res.CO2);
    F.DIC[c] = Math.max(0, F.DIC[c] + dC); this.flux.airCO2 += dC * this.VC;
  }

  /** Labile (fresh, digestible) part of the sediment organic carbon, mmol C m⁻² (a sub-pool of SOC: it never changes
   *  the C, N or P totals). Tanks saved before 2026-12-07 start with 8 % of their stock labile. */
  labile() {
    let L = this.SOCL;
    if (!L || L.length !== NX) { L = new Float32Array(NX); for (let i = 0; i < NX; i++) L[i] = this.SOC[i] * 0.08; this.SOCL = L; }
    return L;
  }

  // sediment diagenesis under every column: O2 -> NO3 -> SO4 oxidant cascade
  sediment(dtd, res) {
    const F = this.f;
    for (let i = 0; i < NX; i++) {
      const c = this.ter.bedCell[i]; if (c < 0) continue;
      const T = F.T[c];
      const M = P.sedDecay * Math.pow(1.07, T - 20) * this.SOC[i] * dtd;   // mmol C m⁻²
      const bur = P.sedBurial * this.SOC[i] * dtd;
      const L = this.labile(), s0 = this.SOC[i];
      this.SOC[i] = Math.max(0, this.SOC[i] - M - bur);
      // the labile part loses its share of mineralisation and burial and ages into refractory matter
      L[i] = Math.min(this.SOC[i], L[i] * (s0 > 1e-9 ? this.SOC[i] / s0 : 0) * Math.exp(-P.socAge * dtd));
      this.flux.burial += bur * DX * this.LZs;
      const Mv = M / DX;                                // mmol m⁻³ of the bed cell
      const O2 = F.O2[c];
      // the sediment is layered: oxygen penetrates only millimetres, so nitrate diffusing into the anoxic layer below is
      // denitrified even under fully oxygenated water (coupled with nitrification; Seitzinger 1988, Rysgaard et al. 1994).
      // Flux = transfer velocity x bottom-water NO3 (mmol m^-2 d^-1), weakly reduced by high O2 (thinner anoxic zone),
      // limited by the organic carbon being mineralised (5 C per 4 N).
      const denN = P.denitV * Math.pow(1.07, T - 20) * F.NO3[c] * dtd * P.denitKiO / (P.denitKiO + 0.1 * O2) / DX;   // mmol N m^-3
      const den = Math.min(Mv, denN / 0.8);                 // mmol C oxidised by nitrate
      const aer = Math.min(Mv - den, 0.6 * O2 * O2 / (O2 + 15));
      let rem = Mv - den - aer;
      F.O2[c] -= aer;
      F.NO3[c] = Math.max(0, F.NO3[c] - 0.8 * den);
      this.flux.denit += 0.8 * den * this.VC;
      const sr = Math.max(0, rem);
      this.H2S[i] += 0.5 * sr * DX;                      // mmol S m⁻²
      F.DIC[c] += Mv; F.NH4[c] += Mv * 16 / 106;
      F.TA[c] += Mv * 16 / 106 + 0.8 * den + sr;
      // phosphorus: mineralised P to sorbed pool (oxic) or released (anoxic)
      const pm = Mv / 106;
      const oxic = O2 > 30 ? 1 : O2 / 30;
      const sorb = P.poAdsorb * F.PO4[c] * dtd * oxic;
      const rel = P.pRelease * this.SEDP[i] * dtd * (1 - oxic) * (1 - oxic);
      F.PO4[c] = Math.max(0, F.PO4[c] + pm - sorb + rel / DX);
      this.SEDP[i] = Math.max(0, this.SEDP[i] + sorb * DX - rel);
      // sulfide re-oxidation at the interface
      const sox = Math.min(this.H2S[i], P.sulfOx * this.H2S[i] * O2 / (O2 + 10) * dtd, 0.4 * F.O2[c] * DX / 2);
      this.H2S[i] -= sox; F.O2[c] = Math.max(0, F.O2[c] - 2 * sox / DX);   // TA-neutral over the S loop
      // O2 penetration depth for zero-order consumption: δ = 2 D C₀ / J
      const J = (aer + 2 * sox / DX) * DX / (dtd * 86400) + 1e-12;   // mmol m⁻² s⁻¹
      this.OPD[i] = Math.min(0.05, 2 * P.dSed * O2 / J);
      this.RPD[i] = Math.min(0.12, this.OPD[i] * P.bioturb + 0.002);
      this.sedResp[i] = J * 86400;                       // mmol O2 m⁻² d⁻¹
      // Beggiatoa-like mats where sulfide meets traces of oxygen
      const matTarget = Math.min(1, this.H2S[i] / 40) * (O2 > 3 ? 1 : 0.2) * (O2 < 120 ? 1 : 0.4);
      this.MAT[i] += (matTarget - this.MAT[i]) * Math.min(1, dtd * 1.5);
    }
  }

  calcification(dtd) {
    const F = this.f;
    const d = this.diag;
    const om = d.omega || 3;
    const rate = P.calcif * (om - 1);                     // mmol m⁻² d⁻¹ (negative = dissolution)
    if (rate > 0) {
      for (const c of this.water) {
        const a = this.rockFace[c]; if (!a) continue;
        const r = Math.min(rate * a * dtd / this.VC, 0.2 * F.TA[c] / 2);
        F.TA[c] -= 2 * r; F.DIC[c] -= r;
      }
    } else if (rate < 0) {
      for (let i = 0; i < NX; i++) {
        const c = this.ter.bedCell[i]; if (c < 0) continue;
        const r = -rate * 0.5 * DX * this.LZs * dtd / this.VC;
        F.TA[c] += 2 * r; F.DIC[c] += r;
      }
    }
  }

  thermal(dtBio, hour, roomT) {
    const F = this.f, T = F.T;
    const capC = RHO_CP * this.VC;
    // thermostat
    const Ts = T[this.sensorCell];
    if (!P.heaterOn) this.heaterState = false;
    else if (Ts < P.heaterSet + ((this.heatOffset || 0) + (this.seasonOff || 0)) - P.heaterHyst / 2) this.heaterState = true;
    else if (Ts > P.heaterSet + ((this.heatOffset || 0) + (this.seasonOff || 0)) + P.heaterHyst / 2) this.heaterState = false;
    const Tm = this.diag.T || Ts;
    if (!P.chillerOn) this.chillerState = false;
    else if (Tm > P.chillerSet + ((this.heatOffset || 0) + (this.seasonOff || 0)) + 0.15) this.chillerState = true;
    else if (Tm < P.chillerSet + ((this.heatOffset || 0) + (this.seasonOff || 0)) - 0.15) this.chillerState = false;
    const Qh = this.equip && this.heaterState ? P.heaterW : 0;
    const Qc = this.equip && this.chillerState ? P.chillerW : 0;
    const Ql = P.lampW * P.lampHeat * this.lightLevel / this.S;   // the lamp spans the whole tank
    const evap = this.evapRateM(Tm);                      // m s⁻¹
    const Qe = evap * LX * this.LZs * 1000 * 2.45e6;           // W
    this.heatBudget = { heater: Qh, chiller: -Qc, lamp: Ql, evap: -Qe, glass: 0 };
    let glass = 0;
    for (const c of this.water) {
      const i = c % NX, j = (c / NX) | 0;
      let A = (this.sec === 0 ? DX * DX : 0) + (this.sec === this.S - 1 ? DX * DX : 0);   // front + back panes (end sections)
      if (i === 0 || i === NX - 1) A += DX * this.LZs;
      if (j === 0) A += DX * this.LZs;
      let q = P.glassU * A * (roomT - T[c]);
      glass += q;
      q += Qh * this.heaterW[c] - Qc * this.returnW[c];
      if (j >= NY - 4) q += Ql / (NX * 4);
      if (j === NY - 1) q -= Qe / NX;
      T[c] += q * dtBio / capC;
    }
    this.heatBudget.glass = glass;
    // sump exchanges heat with the room too
    if (this.equip) T[N] += P.glassU * 1.2 * (roomT - T[N]) * dtBio / (RHO_CP * P.filterVol);
  }

  evapRateM(Tw) {
    return P.evapRate / 1000 / 86400 * Math.max(0, 1 + 0.06 * (Tw - 25));
  }

  evaporation(dtd) {
    if (P.ato) { this.waterDeficit = 0; return; }
    const Tm = this.diag.T || 25;
    const dV = this.evapRateM(Tm) * 86400 * dtd * LX * this.LZs;
    const V = this.volume + (this.equip ? P.filterVol : 0);
    const fac = 1 / (1 - dV / V);
    this.waterDeficit += dV;
    for (const k of CONSERVATIVE) { const a = this.f[k]; for (const c of this.water) a[c] *= fac; if (this.equip) a[N] *= fac; }
  }

  // well-mixed sump: intake -> media (nitrifiers) -> skimmer (aeration) -> UV -> return jet.
  // Intake water leaves at its own concentration; the return jet carries the sump water, so
  // the tank's net change q(c_sump − c_intake) is applied at the return plume. Mass-exact.
  sump(dtBio) {
    const Q = P.filterTurnover * (this.tankVolume || this.volume) / 3600;   // M9: the whole tank's turnover passes the equipment section    // m³ s⁻¹
    const F = this.f;
    // sump gas exchange: skimmer air injection is a strong gas exchanger
    {
      const kla = (P.skimOn ? 8 : 1.5) / 3600;
      const fr = 1 - Math.exp(-kla * dtBio);
      const res = this._res4 || (this._res4 = {});
      const sat = o2sat(F.T[N], F.S[N]);
      F.O2[N] += fr * (sat - F.O2[N]);
      this.carb(N, res);
      F.DIC[N] = Math.max(0, F.DIC[N] + fr * (res.K0 * P.pCO2atm - res.CO2));
    }
    this.refugium(dtBio);
    this.copepods(dtBio);
    this.pump(dtBio);
  }

  // refugium macroalgae: nutrient export by harvest, photosynthetic O2, carbon uptake (a system boundary: the keeper
  // harvests the algae)
  refugium(dtBio) {
    const F = this.f;
    {
      const lvl = 1 - this.lightLevel, DIN = F.NH4[N] + F.NO3[N];
      if (P.refugN > 0 && lvl > 0 && DIN > 0) {
        const up = Math.min(P.refugN * lvl * (P.refugPAR / 160) * DIN / (2 + DIN) * dtBio / 86400, 0.5 * DIN * P.filterVol);
        const c = up / P.filterVol, fNH = F.NH4[N] / (DIN + 1e-9);
        F.NH4[N] -= c * fNH; F.NO3[N] -= c * (1 - fNH);
        const pu = Math.min(c / 18, 0.5 * F.PO4[N]); F.PO4[N] -= pu;
        F.DIC[N] = Math.max(0, F.DIC[N] - c * 6.6); F.O2[N] += c * 6.6 * 1.25;
        F.TA[N] += c * (1 - 2 * fNH);
        this.flux.refug = (this.flux.refug || 0) + up;
      }
    }
  }

  copepods(dtBio) {
    const F = this.f;
    // benthic harpacticoid copepods grazing the epiphytic microalgae of the refugium.
    // Epiphyte production is light- and nutrient-driven (DIC, DIN, PO4 -> O2); copepod
    // growth is logistic; nauplii drift into the water and reach the display tank.
    {
      const dtd = dtBio / 86400, Vf0 = P.filterVol;
      const DIN = F.NH4[N] + F.NO3[N];
      const Zr = this.refZ;
      const prod = 30 * (P.refugPAR / 160) * DIN / (DIN + 1) * F.PO4[N] / (F.PO4[N] + 0.05);   // mmol C d⁻¹ (daily mean)
      let ing = 1.6 * Math.pow(1.07, F.T[N] - 20) * Zr * (1 - Zr / Math.max(1, P.refugCope)) * prod / (prod + 8) * dtd;
      ing = Math.max(0, Math.min(ing, 0.3 * F.DIC[N] * Vf0, 0.3 * DIN * Vf0 / (16 / 106) + 1e-9));
      const g = 0.45 * ing, resp = ing - g;
      const fNH = F.NH4[N] / (DIN + 1e-9);
      const nUp = ing * 16 / 106;
      F.DIC[N] -= (ing - resp) / Vf0; F.O2[N] += (ing - resp) / Vf0;
      F.NH4[N] = Math.max(0, F.NH4[N] - nUp * fNH / Vf0 + resp * 16 / 106 / Vf0);
      F.NO3[N] = Math.max(0, F.NO3[N] - nUp * (1 - fNH) / Vf0);
      F.PO4[N] = Math.max(0, F.PO4[N] - (ing - resp) / 106 / Vf0);
      const exp = 0.35 * Zr * dtd, mort = 0.02 * Zr * dtd;
      this.refZ = Zr + g - exp - mort;
      F.ZOO[N] += exp / Vf0; F.DET[N] += mort / Vf0;
    }
  }

  // sump circulation: intake -> sump -> return jet, with the skimmer (export: a system boundary) and UV
  pump(dtBio) {
    const Q = P.filterTurnover * (this.tankVolume || this.volume) / 3600, F = this.f;
    if (Q <= 0 || !P.pumpOn) return;
    const Vf = P.filterVol;
    if (!this.returnCells) {
      this.returnCells = [];
      for (let c = 0; c < N; c++) if (this.returnW[c] > 0) this.returnCells.push(c);
    }
    const rc = this.returnCells, rw = this.returnW, ic = this.intakeCells, ni = ic.length;
    let remaining = Q * dtBio;
    const maxSub = 0.25 * Vf;
    let n = 0;
    // M9: a section's cells are 1/S of the volume while the whole tank's turnover passes them; cap the sub-step so
    // neither mixing clamp below (0.9) binds, which keeps the pass mass-exact
    let qCap = Infinity, nMax = 40;
    if (this.S > 1) { let wm = 0; for (const c of rc) if (rw[c] > wm) wm = rw[c]; qCap = 0.85 * Math.min(this.VC / Math.max(wm, 1e-9), ni * this.VC); nMax = 400; }
    while (remaining > 1e-9 && n < nMax) {
      const q = Math.min(remaining, Math.max(maxSub, remaining / 40), qCap); remaining -= q; n++;
      const mix = 1 - Math.exp(-q / Vf);
      const Vr = ni * this.VC;
      for (const k of ADVECTED) {
        const a = F[k];
        let cin = 0; for (let t = 0; t < ni; t++) cin += a[ic[t]]; cin /= ni;
        const cf = a[N];
        const cfNew = cf + (cin - cf) * mix;
        a[N] = cfNew;
        // mean outflow concentration over the pass, chosen so the sump gains exactly what the tank loses
        const cOut = cin - (cfNew - cf) * Vf / q;
        // return jet mixes the nozzle region toward sump water
        let cret = 0;
        for (const c of rc) { const m = Math.min(0.9, q * rw[c] / this.VC); cret += a[c] * rw[c]; a[c] += (cOut - a[c]) * m; }
        // displaced tank water travels to the intake: closes the mass balance exactly
        // (tank change = q(c_out − c_in); sump change = q(c_in − c_out))
        const corr = Math.min(0.9, q / Vr) * (cret - cin);
        for (let t = 0; t < ni; t++) a[ic[t]] = Math.max(0, a[ic[t]] + corr);
      }
      const pass = q / Vf;
      if (P.skimOn && P.skimEff > 0) {
        const r = Math.min(0.95, P.skimEff * pass);
        for (const [k, sel] of [['DOC', 1], ['DET', 1], ['PHY', 0.15], ['BAC', 0.15]]) {
          const m = F[k][N] * r * sel; this.flux.skim += m * Vf; F[k][N] -= m;
          this.flux.skimN = (this.flux.skimN || 0) + m * Vf * (k === 'BAC' ? 1 / 5 : 16 / 106);
          this.flux.skimP = (this.flux.skimP || 0) + m * Vf * (k === 'BAC' ? 1 / 80 : 1 / 106);
        }
      }
      if (P.skimOn && P.skimEff > 0) F.PHX[N] *= 1 - Math.min(0.95, P.skimEff * pass) * 0.15;   // trait content leaves with the cells
      const zs = F.ZOO[N] * P.zooShear * mix;              // pump shear mortality per pass (adults largely avoid the overflow)
      F.ZOO[N] -= zs; F.DET[N] += zs;
      if (P.uvOn && P.uvKill > 0) {
        const r = Math.min(0.98, P.uvKill * pass);
        F.PATH[N] *= 1 - r;
        // UV-killed cells become organic matter (bacterial N and P above Redfield mineralised)
        const kb = F.BAC[N] * 0.5 * r, kp = F.PHY[N] * 0.5 * r;
        F.BAC[N] -= kb; F.PHY[N] -= kp; F.PHX[N] *= 1 - 0.5 * r; F.DOC[N] += kb; F.DET[N] += kp;
        F.NH4[N] += kb * (1 / 5 - 16 / 106); F.PO4[N] += kb * (1 / 80 - 1 / 106);
      }
    }
  }

  // partial water change with fresh make-up water
  waterChange(frac, rng) {
    const F = this.f;
    const fresh = {
      T: null, S: P.salSet, O2: null, DIC: P.dicInit, TA: P.taInit, NH4: 0, NO2: 0, NO3: 0.2, PO4: 0.02,
      DOC: 40, DET: 0, PHY: null, ZOO: null, BAC: 0.4, PATH: 0, PHX: null,
    };
    for (const k of ADVECTED) {
      const a = F[k];
      for (const c of [...this.water, N]) {
        let tgt = fresh[k];
        if (k === 'T') tgt = a[c];
        else if (k === 'O2') tgt = o2sat(F.T[c], P.salSet);
        else if (k === 'PHY' || k === 'ZOO' || k === 'PHX') tgt = a[c] * 0.5;
        const old = a[c];
        a[c] = old * (1 - frac) + tgt * frac;
        if (k === 'NO3') this.flux.wc += (old - a[c]) * (c === N ? P.filterVol : this.VC);
      }
    }
  }

  // ------------------------------------------------------------------ diagnostics
  computeDiag() {
    const F = this.f, d = this.diag, res = this._res3 || (this._res3 = {});
    let n = 0;
    const sums = {};
    for (const k of FIELDS) sums[k] = 0;
    let pH = 0, minO2 = 1e9, bedO2 = 0, nb = 0, nh3 = 0, kd = 0, spd = 0, maxSpd = 0;
    for (const c of this.water) {
      for (const k of FIELDS) sums[k] += F[k][c];
      pH += this.pH[c]; if (F.O2[c] < minO2) minO2 = F.O2[c];
      nh3 += F.NH4[c] * nh3Fraction(F.T[c], this.pH[c]);
      kd += this.kd[c];
      const s = hypot2(this.u[c], this.v[c]); spd += s; if (s > maxSpd) maxSpd = s;
      n++;
    }
    for (let i = 0; i < NX; i++) { const c = this.ter.bedCell[i]; if (c >= 0) { bedO2 += F.O2[c]; nb++; } }
    for (const k of FIELDS) d[k] = sums[k] / n;
    {
      const o = this._o2s || (this._o2s = new Float32Array(this.water.length));
      for (let k = 0; k < this.water.length; k++) o[k] = F.O2[this.water[k]];
      o.sort();
      d.minO2 = o[Math.floor(o.length * 0.02)]; d.absMinO2 = minO2;
    }
    d.pH = pH / n; d.bedO2 = bedO2 / nb; d.NH3 = nh3 / n; d.kd = kd / n;
    d.meanSpeed = spd / n; d.maxSpeed = maxSpd;
    d.O2sat = 100 * d.O2 / o2sat(d.T, d.S);
    solveCarb(d.T, d.S, d.DIC, d.TA, d.pH, res);
    d.pCO2 = res.pCO2; d.CO3 = res.CO3; d.HCO3 = res.HCO3;
    d.omega = omegaAragonite(d.T, d.S, res.CO3);
    d.chl = d.PHY * 12 * P.chlC;
    d.phyESD = d.PHY > 1e-9 ? Math.exp(d.PHX / d.PHY) : null;   // biomass-weighted mean log cell size (µm)
    d.DIN = d.NH4 + d.NO2 + d.NO3;
    // light at the bed
    let pb = 0; nb = 0;
    for (let i = 0; i < NX; i++) { const c = this.ter.bedCell[i]; if (c >= 0) { pb += this.light[c]; nb++; } }
    d.bedPAR = pb / nb; d.surfPAR = this.surfacePAR;
    let soc = 0, h2s = 0, rpd = 0, opd = 0, sr = 0;
    for (let i = 0; i < NX; i++) { soc += this.SOC[i]; h2s += this.H2S[i]; rpd += this.RPD[i]; opd += this.OPD[i]; sr += this.sedResp[i]; }
    d.SOC = soc / NX; d.H2S = h2s / NX; d.RPD = rpd / NX; d.OPD = opd / NX; d.SOD = sr / NX;
    d.sumpNH4 = F.NH4[N]; d.sumpAOB = F.AOB[N]; d.refZ = this.refZ;
    d.heater = this.heaterState; d.chiller = this.chillerState;
    d.lamp = this.lightLevel;
    // total system nitrogen & phosphorus (water + sump + sediment organic)
    let TN = 0, TP = 0;
    const NC = 16 / 106;
    for (const c of this.water) {
      TN += (F.NH4[c] + F.NO2[c] + F.NO3[c] + (F.DOC[c] + F.DET[c] + F.PHY[c] + F.ZOO[c]) * NC + F.BAC[c] / 5 + (F.AOB[c] + F.NOB[c]) / 5) * this.VC;
      TP += (F.PO4[c] + (F.DOC[c] + F.DET[c] + F.PHY[c] + F.ZOO[c]) / 106 + F.BAC[c] / 80) * this.VC;
    }
    d.TN = TN / this.volume; d.TP = TP / this.volume;
    return d;
  }

  // packs render textures: A = (Chl mg m⁻³, DOC µM, particulate µM, nutrient index), B = (ZOO, O2 µM, PATH, kd)
  packRender(A, B) {
    const F = this.f;
    for (let c = 0; c < N; c++) {
      const o = c * 4;
      A[o] = F.PHY[c] * 12 * P.chlC;
      A[o + 1] = F.DOC[c];
      A[o + 2] = F.DET[c] + F.BAC[c];
      A[o + 3] = Math.min(4, (F.NO3[c] + F.NH4[c]) / 20 + F.PO4[c] / 1.0);
      B[o] = F.ZOO[c]; B[o + 1] = F.O2[c]; B[o + 2] = F.PATH[c]; B[o + 3] = this.light[c];
    }
  }
}

// M9 defaults for tanks restored from snapshots (decode does not run the constructor): one section holding everything
Object.assign(Environment.prototype, { S: 1, sec: 0, equip: true, VC, LZs: LZ });
export { NX, NY, N, LX, LY, LZ, DX, VC, KB_EV };
