// Diagnostic twin of the reproduce loop (not linked from any page): component digests every 64 steps, with no rng
// draw, so Node and a browser can be compared step by step to find the first quantity that differs.
export async function diag(base, steps, seed = 4127) {
  const T = new URL('../tank/js/', base);
  const [{ Simulation }, { keeper }] = await Promise.all([import(new URL('sim.js', T)), import(new URL('keeper.js', T))]);
  const mix = (a, v) => (a * 31 + (Number.isFinite(v) ? v : 7.77)) % 1e15;
  const comp = sim => {
    const b = sim.biota, o = {}; let h = 0;
    for (const f of b.fish) for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz']) h = mix(h, f[k]); o.fishPos = h; h = 0;
    for (const f of b.fish) for (const k of ['E', 'M', 'gut', 'repro', 'health', 'age', 'ate', 'met']) h = mix(h, f[k]); o.fishState = h;
    for (const k of Object.keys(sim.env.f)) { const arr = sim.env.f[k]; let s = 0; for (let i = 0; i < arr.length; i++) s += arr[i] * (1 + (i % 7)); o['env.' + k] = s; }
    const bn = sim.benthos; if (bn) for (const nm of ['turf', 'cca', 'mat', 'def']) { let s = 0; const arr = bn[nm]; for (let i = 0; i < arr.length; i++) s += arr[i] * (1 + (i % 5)); o['ben.' + nm] = s; }
    h = 0; for (const pl of b.plants) { h = mix(h, pl.C); h = mix(h, pl.blades.length); } o.plants = h;
    o.rng = Array.from(sim.rng.s).join(':'); o.n = b.fish.length;
    return o;
  };
  const sim = new Simulation(seed, 0), rows = []; let keepDay = sim.day;
  for (let s = 0; s < steps; s += 64) { sim.advance(64); if (sim.day - keepDay > 0.02) { keepDay = sim.day; keeper(sim); } rows.push({ step: s + 64, ...comp(sim) }); }
  return rows;
}
