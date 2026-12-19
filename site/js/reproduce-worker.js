// "Reproduce this" worker: founds the same fresh tank as tools/reproduce-ref.mjs with the same code (../tank/js) and the
// same loop, and posts the state digest at every checkpoint so the page can compare it with the published reference.
const T = new URL('../tank/js/', import.meta.url);
const [{ Simulation }, { keeper }, { stateDigest, meanO2 }] = await Promise.all([
  import(new URL('sim.js', T)), import(new URL('keeper.js', T)), import(new URL('digest.js', T))]);
self.postMessage({ type: 'ready' });
self.onmessage = ({ data: ref }) => {
  const t0 = performance.now(), sim = new Simulation(ref.seed, 0);
  self.postMessage({ type: 'founded', ms: performance.now() - t0, animals: sim.biota.fish.length });
  const t1 = performance.now(); let keepDay = sim.day;
  for (let s = 0; s < ref.steps; s += ref.chunk) {
    sim.advance(ref.chunk); if (sim.day - keepDay > ref.keeperEvery) { keepDay = sim.day; keeper(sim); }
    const step = s + ref.chunk;
    if (step % ref.every === 0) self.postMessage({ type: 'cp', step, day: sim.day, animals: sim.biota.fish.length, o2: meanO2(sim), digest: stateDigest(sim), ms: performance.now() - t1 });
    else if (step % 128 === 0) self.postMessage({ type: 'tick', step, ms: performance.now() - t1 });
  }
  self.postMessage({ type: 'done', ms: performance.now() - t1 });
};
