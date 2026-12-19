// Broad state digest of a tank: every animal's state, all water fields, the living surfaces, plants, eggs, pellets and
// the rng position, folded into one number. Two tanks with the same digest are, for practical purposes, bit-identical.
// Used by tools/m1c-check.mjs (golden determinism) and the site's "reproduce this" page (site/reproduce.html).
export function stateDigest(sim) {
  const b = sim.biota, mix = (a, v) => (a * 31 + (Number.isFinite(v) ? v : 7.77)) % 1e15;
  let h = 0;
  for (const f of b.fish) for (const k of ['id', 'x', 'y', 'z', 'vx', 'vy', 'vz', 'E', 'M', 'gut', 'repro', 'health', 'age', 'ate', 'met', 'infected', 'immune']) h = mix(h, f[k]);
  for (const k of Object.keys(sim.env.f)) { const arr = sim.env.f[k]; let s = 0; for (let i = 0; i < arr.length; i++) s += arr[i] * (1 + (i % 7)); h = mix(h, s); }
  const bn = sim.benthos; if (bn) for (const arr of [bn.turf, bn.cca, bn.mat, bn.def]) { let s = 0; for (let i = 0; i < arr.length; i++) s += arr[i] * (1 + (i % 5)); h = mix(h, s); }
  for (const pl of b.plants) { h = mix(h, pl.C); h = mix(h, pl.blades.length); }
  for (const e of b.eggs) h = mix(h, e.E + e.x);
  for (const p of b.pellets) h = mix(h, p.E + p.y);
  h = mix(h, sim.rng.f());
  return h;
}

/** Mean dissolved oxygen over the main section's water cells (µM): an aggregate for comparing diverged runs. */
export function meanO2(sim) {
  const f = sim.env.f.O2, solid = sim.env.solid; let s = 0, n = 0;
  for (let i = 0; i < f.length; i++) if (!solid || !solid[i]) { s += f[i]; n++; }
  return n ? +(s / n).toFixed(3) : null;
}
