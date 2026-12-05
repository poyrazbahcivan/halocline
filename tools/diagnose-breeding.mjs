// Load a snapshot and explain why fish are or are not breeding.
import { readFileSync } from 'node:fs';
const root = process.argv[2], file = process.argv[3];
const { importSnapshot } = await import(root + '/js/persist.js');
const { P } = await import(root + '/js/params.js');
const { sim } = importSnapshot(readFileSync(file, 'utf8'));
const b = sim.biota, day = sim.day;
console.log('day', day.toFixed(1), 'fish', b.fish.length, 'eggs', b.eggs.length, 'spawnInterval', P.spawnInterval);
const by = new Map(); for (const f of b.fish) { if (!by.has(f.sp)) by.set(f.sp, []); by.get(f.sp).push(f); }
const avg = (a, g) => a.length ? (a.reduce((s, x) => s + g(x), 0) / a.length) : NaN;
for (const [sp, a] of by) {
  const s = sim.species.get(sp), fem = a.filter(f => !f.male), mal = a.filter(f => f.male);
  const mat = x => x.filter(f => f.mature);
  console.log(`\n${s.name}: n=${a.length} F=${fem.length} M=${mal.length} matureF=${mat(fem).length} matureM=${mat(mal).length} gen=${Math.max(...a.map(f=>f.gen))}`);
  console.log(`  age mean ${avg(a,f=>f.age).toFixed(1)} ageMat ${avg(a,f=>f.ph.ageMat).toFixed(1)} M/Mmax ${avg(a,f=>f.M/f.Mmax).toFixed(2)} health ${avg(a,f=>f.health).toFixed(2)} E/cap ${avg(a,f=>f.E/b.reserveCap(f)).toFixed(2)}`);
  const mf = mat(fem);
  console.log(`  mature F: repro/(5 eggE) ${avg(mf,f=>f.repro/(f.ph.eggE*5)).toFixed(2)} sinceSpawn ${avg(mf,f=>day-f.lastSpawn).toFixed(1)} ready ${mf.filter(f=>b.ready(f,day)).length} hasMate ${mf.filter(f=>f.mate&&!f.mate.dead).length} drive3>0.3 ${mf.filter(f=>f.dr&&f.dr[3]>0.3).length}`);
  const mm = mat(mal); console.log(`  mature M ready ${mm.filter(f=>b.ready(f,day)).length} health<.5 ${a.filter(f=>f.health<0.5).length}`);
  const imm = a.filter(f=>!f.mature); console.log(`  immature: ${imm.length} age ${avg(imm,f=>f.age).toFixed(1)} ageMat ${avg(imm,f=>f.ph.ageMat).toFixed(1)} M/Mmax ${avg(imm,f=>f.M/f.Mmax).toFixed(3)}`);
}
const d = sim.analytics.deathsRec.filter(x => day - x.day < 10); const c = {}; for (const x of d) c[x.cause] = (c[x.cause]||0)+1; console.log('\ndeaths last 10 d', c);
