// Interaction kernel (master plan F, P6), stage 1: predator strike outcome from capabilities and state.
// Replaces the lumped strike probability once its shadow statistics match (biota.interShadow, tools/p6-shadow.mjs).
//   P(capture) = K x S x G x C x A x D x light x refuge x interference
//   S  pursuit/escape: sigmoid(3 (Ua - Ue) / Ue). Ua = predator lunge = max(current speed, fast-start burst);
//      Ue = prey speed + alertness x its burst. Fast-start bursts reach ~2.5x the sustained maximum (Domenici &
//      Blake 1997); alertness = the prey's fear drive (an unalerted prey has an escape latency, so it is slower).
//      Sessile attackers: S = 1 - 0.7 alertness (contact capture; an alert prey pulls free).
//   G  gape fit: smooth step of (gape - effective prey depth); spines add to the depth a predator must swallow
//      (gape limitation; Mihalitsis & Bellwood 2017). Effective depth = depth x (1 + 0.6 deter).
//   C  confusion: 1 / (1 + 0.15 n), n = prey neighbours in contact range (Landeau & Terborgh 1986: success falls
//      steeply with group size).
//   A  armour: 1 - 0.8 armour x (1 - crush), crush = predator bite / 1.2 (shell-crushing ability).
//   D  chemical and stinging defence: 1 - clamp(0.92 sting + 0.7 venom + 0.15 deter).
// Every factor is in [0,1] except K, the single calibration constant (P.strikeK).
const sig = x => 1 / (1 + Math.exp(-x));
const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;

export function burst(f) {
  const c = f.cap; if (!c || f.sessile) return 0;
  return 2.5 * (c.swimBL || 0) * f.L * Math.min(1.3, Math.max(0.15, f.perf ?? 1)) * (0.3 + 0.7 * (f.health ?? 1));
}

/** Factors of a strike by pred on prey (ctx: light advantage, refuge, interference already computed by the caller). */
export function strike(pred, prey) {
  const Ua = Math.max(pred.U || 0, burst(pred));
  const alert = clamp01(prey.dr ? prey.dr[1] || 0 : 0);
  const Ue = (prey.U || 0) + alert * burst(prey);
  // sessile attackers (tentacles, fanworm crowns) capture on contact: success depends on the prey not reacting in time
  const S = pred.sessile ? 1 - 0.7 * alert : Ue < 1e-4 ? 1 : sig(3 * (Ua - Ue) / Ue);
  const pc = prey.cap, qc = pred.cap;
  const gapeD = (qc ? qc.gape : pred.ph.gape) * pred.L * 0.5;
  const depth = prey.L * (pc ? pc.depthR : prey.ph.depthR) * (1 + 0.6 * (pc ? pc.deter : 0));
  const G = gapeD > 0 ? sig((gapeD - depth) / (0.12 * gapeD)) : 0;
  const n = prey.sch ? prey.sch[0] || 0 : 0;
  const C = 1 / (1 + 0.15 * n);
  const crush = qc ? clamp01(qc.bite / 1.2) : 0.3;
  const A = 1 - 0.8 * (pc ? pc.armour : 0) * (1 - crush);
  const D = 1 - clamp01(pc ? 0.92 * pc.sting + 0.7 * pc.venom + 0.15 * pc.deter : 0);
  return { S, G, C, A, D, p: S * G * C * A * D };
}

// ---- post-ingestion toxicity and learned aversion (master plan F; aposematism without scripting)
// A predator that eats toxic prey is harmed (health, pain) and learns to avoid the prey's colour: aversion over 8
// hue bins with Gaussian generalisation (sigma 0.08 of the colour circle), learned faster for conspicuous prey
// (Gittleman & Harvey 1980; Roper & Redston 1987) and forgotten over days (tau 5 d). Prey choice is scaled by
// (1 - aversion at the prey's hue). Memory is the predator's own (saved, enumerable).
export const AV_BINS = 8, AV_SIG = 0.08, AV_TAU = 5;
const hd = (a, b) => { const d = Math.abs(a - b) % 1; return d > 0.5 ? 1 - d : d; };
export function aversion(f, hue, day) {
  const a = f.avers; if (!a) return 0;
  const k = Math.exp(-(day - (f.aversDay ?? day)) / AV_TAU);
  let s = 0; for (let b = 0; b < AV_BINS; b++) { const d = hd(hue, (b + 0.5) / AV_BINS); s += a[b] * Math.exp(-d * d / (2 * AV_SIG * AV_SIG)); }
  return Math.min(0.95, s * k);
}
export function learnAversion(f, hue, toxic, conspic, day) {
  if (!f.avers) { f.avers = new Array(AV_BINS).fill(0); f.aversDay = day; }
  const k = Math.exp(-(day - f.aversDay) / AV_TAU);
  const lr = toxic * (0.3 + 0.7 * conspic);
  for (let b = 0; b < AV_BINS; b++) { const d = hd(hue, (b + 0.5) / AV_BINS); f.avers[b] = Math.min(1, f.avers[b] * k + lr * Math.exp(-d * d / (2 * AV_SIG * AV_SIG))); }
  f.aversDay = day;
}
