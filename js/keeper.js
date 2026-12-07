// The keeper: if a founding lineage (counting all its descendant species) falls below 3 fish, restock 6.
// Shared by the background engine and the stand-alone showcase.
import { FOUNDERS } from './genome.js';

export function keeper(sim) {
  const counts = new Map();
  for (const f of sim.biota.fish) counts.set(f.sp, (counts.get(f.sp) || 0) + 1);
  for (let k = 0; k < Math.min(FOUNDERS.length, 17); k++) {   // M8 radiation lineages are not restocked: their extinctions are data
    const fd = FOUNDERS[k];
    const root = s => { while (s.parent) s = sim.species.get(s.parent); return s.id; };
    const living = sim.species.list.filter(s => s.extinct === null && root(s) === fd.spId);
    const n = living.reduce((a, s) => a + (counts.get(s.id) || 0), 0);
    if (n < 3) { sim.stock(k, 6, true); sim.log('keeper', `Keeper restocked 6 × ${fd.genus} ${fd.epithet}.`); }
  }
}
