// M9 acceptance comparison: parses the S = 3 and S = 1 run logs (tools/m9-sections.mjs output) and reports habitat
// structure (sessile biomass and composition by section, Bray-Curtis), chemistry differences between sections, and
// whole-tank totals against the single-section control. usage: node tools/m9-compare.mjs [s3.txt] [s1.txt]
import { readFileSync } from 'node:fs';
const R = new URL('..', import.meta.url).pathname;
const [f3 = R + 'data/m9/run-s3.txt', f1 = R + 'data/m9/run-s1.txt'] = process.argv.slice(2);
function parse(f) {
  const out = []; let cur = null;
  for (const l of readFileSync(f, 'utf8').split('\n')) {
    let m = l.match(/^day ([\d.]+)\s+animals (\d+)\s+species (\d+)/);
    if (m) { cur = { day: +m[1], animals: +m[2], species: +m[3], sec: {} }; out.push(cur); continue; }
    m = l.match(/^\s+(lagoon|crest|back reef)\s+T ([\d.]+) O2 (\d+) bedO2 (\d+) NO3 ([\d.]+) PO4 ([\d.]+) PHY ([\d.]+) bedPAR (\d+) flow ([\d.]+) cm\/s \| animals (\d+) sessile (\d+) \((\d+) g\) spp (\d+) plants (\d+) mmolC turf (\d+) CCA (\d+)%/);
    if (m && cur) { const k = ['T', 'O2', 'bedO2', 'NO3', 'PO4', 'PHY', 'bedPAR', 'flow', 'animals', 'sessile', 'sessileG', 'spp', 'plants', 'turf', 'CCA']; cur.sec[m[1]] = Object.fromEntries(k.map((x, i) => [x, +m[i + 2]])); continue; }
    m = l.match(/Bray-Curtis lagoon\/crest ([\d.]+) lagoon\/back reef ([\d.]+) crest\/back reef ([\d.]+)/);
    if (m && cur) cur.bc = { lc: +m[1], lb: +m[2], cb: +m[3] };
  }
  return out;
}
const a = parse(f3), b = parse(f1), A = a[a.length - 1], B = b[b.length - 1];
console.log(`S=3 last record day ${A.day} · S=1 last record day ${B.day}`);
console.log('\nS=3 by section (last record):');
console.log('section     animals sessile  sessile g  spp  bedO2  bedPAR  flow  turf  CCA  NO3    PO4');
for (const [k, s] of Object.entries(A.sec)) console.log(`${k.padEnd(10)} ${String(s.animals).padStart(7)} ${String(s.sessile).padStart(7)} ${String(s.sessileG).padStart(9)} ${String(s.spp).padStart(4)} ${String(s.bedO2).padStart(6)} ${String(s.bedPAR).padStart(7)} ${s.flow.toFixed(2).padStart(5)} ${String(s.turf).padStart(5)} ${String(s.CCA).padStart(3)}% ${s.NO3.toFixed(1).padStart(6)} ${s.PO4.toFixed(2).padStart(6)}`);
if (A.bc) console.log(`Bray-Curtis (species composition): lagoon/crest ${A.bc.lc} · lagoon/back reef ${A.bc.lb} · crest/back reef ${A.bc.cb}`);
const bcs = a.filter(r => r.bc).map(r => `${r.day}:${r.bc.lc}`); console.log(`lagoon/crest Bray-Curtis over time: ${bcs.join('  ')}`);
const S = Object.values(A.sec), rng = k => Math.max(...S.map(s => s[k])) - Math.min(...S.map(s => s[k])), mean = k => S.reduce((t, s) => t + s[k], 0) / S.length;
console.log(`\nChemistry spread between sections: bed O2 ${rng('bedO2')} µM (${(100 * rng('bedO2') / mean('bedO2')).toFixed(1)} %), NO3 ${rng('NO3').toFixed(1)} µM (${(100 * rng('NO3') / mean('NO3')).toFixed(2)} %), PO4 ${rng('PO4').toFixed(2)} µM, T ${rng('T').toFixed(2)} °C`);
const sumK = k => S.reduce((t, s) => t + s[k], 0), s1 = B.sec.lagoon || Object.values(B.sec)[0];
console.log(`\nWhole tank, S=3 vs S=1: animals ${A.animals} vs ${B.animals} · species ${A.species} vs ${B.species} · sessile ${sumK('sessile')} vs ${s1.sessile} (${sumK('sessileG')} g vs ${s1.sessileG} g) · turf ${sumK('turf')} vs ${s1.turf}`);
const habitat = A.bc && A.bc.lc >= 0.2 && Math.abs(A.sec.lagoon.sessileG - A.sec.crest.sessileG) / Math.max(A.sec.lagoon.sessileG, A.sec.crest.sessileG) > 0.25;
console.log(`\nHabitat structure (lagoon vs crest differ: Bray-Curtis >= 0.2 and sessile biomass differs > 25 %): ${habitat ? 'YES' : 'NO'}`);
console.log(`Chemistry differs measurably between sections (bed O2 spread >= 2 %): ${100 * rng('bedO2') / mean('bedO2') >= 2 ? 'YES' : 'NO'}`);
