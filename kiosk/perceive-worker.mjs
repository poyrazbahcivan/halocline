// A perception replica (see perceive-pool.mjs): an identical copy of the tank running the engine's driver loop.
import { workerData } from 'node:worker_threads';
const { importSnapshot } = await import('../js/persist.js');
const { keeper } = await import('../js/keeper.js');
const { installReplica } = await import('./perceive-pool.mjs');
const { sab, r, W, text } = workerData;
const sim = importSnapshot(text).sim;
installReplica(sim, sab, r, W);
let keepDay = workerData.keepDay;
const ctrl = new Int32Array(sab, 0, 8);
const failAt = +(process.env.HALO_FAIL_AT || 0);                    // test hook: crash after this many steps
try { while (!Atomics.load(ctrl, 2)) { if (failAt && r === 1 && sim.steps > failAt) throw new Error('test crash'); sim.advance(64); if (sim.day - keepDay > 0.02) { keepDay = sim.day; keeper(sim); } } }
catch (e) { Atomics.store(ctrl, 2, 1); Atomics.notify(ctrl, 1); throw e; }      // release the main thread at once
process.exit(0);
