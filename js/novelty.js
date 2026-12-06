// Novelty observatory (M12): morphological disparity and novelty of the living animals.
// Pure computation, no DOM. Morphospace = f.morph = morphVector(body) (js/evo/develop.js, set in organism.grow). Disparity = mean Euclidean distance of
// individuals to the centroid of their group (Foote 1993). Novelty of an animal = mean distance to its k nearest
// neighbours among the current population plus an archive of past morphologies (Lehman & Stanley 2011, novelty search).
// Cheap by construction: vectors are the per-animal cached f.morph, results are recomputed at most every MIN_MS of wall time, and
// the reference set is sampled to REF_MAX animals, so a 500-animal tank costs a few milliseconds per refresh.

const MIN_MS = 4000, REF_MAX = 200, K = 8, ARCH_MAX = 160, ARCH_ADD = 4, HIST_MAX = 300;
// f.morph = morphVector(body), computed once per animal in organism.grow() (the stored f.body is a slim copy without axis traits)
const vecOf = f => f.morph;
const dist = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return Math.sqrt(s); };
function disparityOf(vs) {
  if (vs.length < 2) return 0;
  const c = new Float32Array(vs[0].length);
  for (const v of vs) for (let i = 0; i < c.length; i++) c[i] += v[i];
  for (let i = 0; i < c.length; i++) c[i] /= vs.length;
  let s = 0; for (const v of vs) s += dist(v, c);
  return s / vs.length;
}

export class Novelty {
  constructor() {
    this.hist = [];                  // {day, d, n}: overall disparity through time
    this.archive = [];               // vectors of past (no longer living) novel morphologies
    this.pending = new Map();        // animal id -> vector, most novel ones last refresh; archived once they are gone
    this.score = new Map();          // animal id -> novelty (raw)
    this.rank = new Map();           // animal id -> novelty scaled 0..1 (score / 90th percentile, clipped)
    this.top = [];                   // most novel living animals, best first
    this.bySp = new Map();           // species id -> {n, d}
    this.disparity = 0; this.n = 0; this.p90 = 1;
    this.sim = null; this.at = -1e9;
  }
  /** Recompute if stale (wall clock). force: ignore the throttle. Returns true if it recomputed. */
  update(sim, force = false, now = Date.now()) {
    if (sim !== this.sim) { this.sim = sim; this.pending = new Map(); this.at = -1e9; }
    if (!force && now - this.at < MIN_MS) return false;
    this.at = now;
    const live = [];
    for (const f of sim.biota.fish) if (!f.dead && f.morph) live.push(f);
    this.n = live.length;
    if (live.length < 3) { this.score.clear(); this.rank.clear(); this.top = []; this.bySp.clear(); this.disparity = 0; return true; }
    const V = live.map(f => vecOf(f));
    const alive = new Set(live.map(f => f.id));
    // archive the morphologies of last refresh's novel animals that have since died
    for (const [id, v] of this.pending) if (!alive.has(id)) { this.archive.push(v); }
    if (this.archive.length > ARCH_MAX) this.archive.splice(0, this.archive.length - ARCH_MAX);
    this.pending = new Map();
    // reference set: whole population, or a random sample if large
    let ref = V;
    if (V.length > REF_MAX) { ref = []; const step = V.length / REF_MAX, o = Math.random() * step; for (let i = 0; i < REF_MAX; i++) ref.push(V[Math.floor(o + i * step)]); }
    const pool = this.archive.length ? ref.concat(this.archive) : ref;
    const sc = new Float32Array(live.length), kk = Math.min(K, pool.length - 1), best = new Float32Array(K);
    for (let i = 0; i < live.length; i++) {
      best.fill(Infinity); let worst = Infinity;
      const a = V[i];
      for (let j = 0; j < pool.length; j++) {
        const b = pool[j]; if (b === a) continue;                     // skip itself (same cached vector)
        const d = dist(a, b);
        if (d < best[K - 1]) { let p = K - 1; while (p > 0 && best[p - 1] > d) { best[p] = best[p - 1]; p--; } best[p] = d; }
      }
      let s = 0, m = 0; for (let q = 0; q < kk; q++) if (best[q] < Infinity) { s += best[q]; m++; }
      sc[i] = m ? s / m : 0;
    }
    const sorted = Float32Array.from(sc).sort(), p90 = Math.max(1e-6, sorted[Math.floor(sorted.length * 0.9)]);
    this.p90 = p90; this.score.clear(); this.rank.clear();
    live.forEach((f, i) => { this.score.set(f.id, sc[i]); this.rank.set(f.id, Math.min(1, sc[i] / p90)); });
    // most novel: best animal of each species first (so one clonal swarm cannot fill the list), then the next best
    const order = live.map((f, i) => i).sort((a, b) => sc[b] - sc[a]), seen = new Set(); this.top = [];
    for (const i of order) { if (seen.has(live[i].sp)) continue; seen.add(live[i].sp); this.top.push({ f: live[i], score: sc[i], rank: this.rank.get(live[i].id) }); if (this.top.length >= 12) break; }
    for (const t of this.top.slice(0, ARCH_ADD)) this.pending.set(t.f.id, vecOf(t.f));
    // disparity: overall and per species
    this.disparity = disparityOf(V);
    const by = new Map(); live.forEach((f, i) => { let a = by.get(f.sp); if (!a) by.set(f.sp, a = []); a.push(V[i]); });
    this.bySp = new Map([...by].map(([id, vs]) => [id, { n: vs.length, d: disparityOf(vs) }]));
    this.hist.push({ day: sim.day, d: this.disparity, n: live.length });
    if (this.hist.length > HIST_MAX) this.hist.shift();
    return true;
  }
  /** novelty 0..1 of a living animal (0 if unknown) */
  novelty(f) { return this.rank.get(f.id) || 0; }
}

/** one shared observatory for the rail and the director */
export const observatory = new Novelty();
