// Seawater thermodynamics: gas solubility, carbonate system, ammonia speciation.
// Concentrations in µmol kg⁻¹ (treated as µM; ρ ≈ 1.025 is folded into tolerances).

// O2 solubility, Weiss (1970), ml/L -> µmol/L (×44.659).
export function o2sat(T, S) {
  const t = (T + 273.15) / 100;
  const lnC = -173.4292 + 249.6339 / t + 143.3483 * Math.log(t) - 21.8492 * t
    + S * (-0.033096 + 0.014259 * t - 0.0017 * t * t);
  return Math.exp(lnC) * 44.659;
}

// CO2 solubility K0 (mol kg⁻¹ atm⁻¹), Weiss (1974).
export function K0(T, S) {
  const t = (T + 273.15) / 100;
  return Math.exp(-60.2409 + 93.4517 / t + 23.3585 * Math.log(t)
    + S * (0.023517 - 0.023656 * t + 0.0047036 * t * t));
}

// Dissociation constants, total pH scale. Lueker et al. (2000) K1, K2; Dickson (1990) KB; Millero (1995) Kw.
export function carbConsts(T, S, out) {
  const Tk = T + 273.15, lnT = Math.log(Tk), sS = Math.sqrt(S);
  const pK1 = 3633.86 / Tk - 61.2172 + 9.6777 * lnT - 0.011555 * S + 0.0001152 * S * S;
  const pK2 = 471.78 / Tk + 25.929 - 3.16967 * lnT - 0.01781 * S + 0.0001122 * S * S;
  const lnKB = (-8966.9 - 2890.53 * sS - 77.942 * S + 1.728 * S * sS - 0.0996 * S * S) / Tk
    + 148.0248 + 137.1942 * sS + 1.62142 * S
    - (24.4344 + 25.085 * sS + 0.2474 * S) * lnT + 0.053105 * sS * Tk;
  const lnKw = 148.9802 - 13847.26 / Tk - 23.6521 * lnT
    + (-5.977 + 118.67 / Tk + 1.0495 * lnT) * sS - 0.01615 * S;
  out.K1 = Math.pow(10, -pK1);
  out.K2 = Math.pow(10, -pK2);
  out.KB = Math.exp(lnKB);
  out.Kw = Math.exp(lnKw);
  out.BT = 4.157e-4 * S / 35;   // total boron, Uppström (1974)
  out.K0 = K0(T, S);
  return out;
}

const KC = {};
// Solve total-scale [H+] from DIC and TA (µmol/kg) with precomputed constants.
// Newton iterations from the previous pH, bisection fallback. Fills res with speciation.
export function solveWith(K, DIC, TA, pHguess, res) {
  const C = Math.max(DIC, 1) * 1e-6, A = Math.max(TA, 1) * 1e-6;
  const K1 = K.K1, K2 = K.K2, KB = K.KB, Kw = K.Kw, BT = K.BT;
  let H = Math.pow(10, -(pHguess || 8.1));
  let ok = false;
  for (let it = 0; it < 10; it++) {
    const D = H * H + K1 * H + K1 * K2;
    const fv = C * K1 * (H + 2 * K2) / D + BT * KB / (KB + H) + Kw / H - H - A;
    const dCA = C * K1 * (D - (H + 2 * K2) * (2 * H + K1)) / (D * D);
    const df = dCA - BT * KB / ((KB + H) * (KB + H)) - Kw / (H * H) - 1;
    let Hn = H - fv / df;
    if (!(Hn > 0)) Hn = H * 0.5;
    if (Hn > H * 10) Hn = H * 10; else if (Hn < H * 0.1) Hn = H * 0.1;
    const done = Math.abs(Hn - H) < 1e-6 * H;
    H = Hn;
    if (done) { ok = true; break; }
  }
  if (!ok || !(H > 1e-12 && H < 1e-3)) {
    const f = h => { const D = h * h + K1 * h + K1 * K2; return C * K1 * (h + 2 * K2) / D + BT * KB / (KB + h) + Kw / h - h - A; };
    let lo = 3, hi = 12;
    for (let it = 0; it < 50; it++) { const mid = 0.5 * (lo + hi); if (f(Math.pow(10, -mid)) > 0) hi = mid; else lo = mid; }
    H = Math.pow(10, -0.5 * (lo + hi));
  }
  if (res) {
    const D = H * H + K1 * H + K1 * K2;
    res.CO2 = DIC * H * H / D;
    res.HCO3 = DIC * K1 * H / D;
    res.CO3 = DIC * K1 * K2 / D;
    res.pCO2 = res.CO2 / K.K0;
    res.K0 = K.K0;
  }
  return -Math.log10(H);
}
export function solveCarb(T, S, DIC, TA, pHguess, res) {
  carbConsts(T, S, KC);
  return solveWith(KC, DIC, TA, pHguess, res);
}

// Aragonite solubility product, Mucci (1983); Ω = [Ca][CO3]/Ksp.
export function omegaAragonite(T, S, CO3umol) {
  const Tk = T + 273.15, sS = Math.sqrt(S);
  const logK = -171.945 - 0.077993 * Tk + 2903.293 / Tk + 71.595 * Math.log10(Tk)
    + (-0.068393 + 0.0017276 * Tk + 88.135 / Tk) * sS - 0.10018 * S + 0.0059415 * S * sS;
  const Ksp = Math.pow(10, logK);
  const Ca = 0.010282 * S / 35;  // mol/kg
  return Ca * CO3umol * 1e-6 / Ksp;
}

// Fraction of total ammonia present as NH3 (Emerson et al. 1975, with seawater ionic-strength shift).
export function nh3Fraction(T, pH) {
  const pKa = 0.09018 + 2729.92 / (T + 273.15) + 0.12;
  return 1 / (1 + Math.pow(10, pKa - pH));
}

// Seawater density, linearised UNESCO EOS around 25 °C / 35 psu (kg m⁻³).
export function density(T, S, alpha, beta) {
  return 1023.3 * (1 - alpha * (T - 25) + beta * (S - 35));
}
