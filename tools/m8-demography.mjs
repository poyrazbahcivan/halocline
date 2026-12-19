// M8 founding demography (notebook 65): lineage sizes, maturity and survival by adult mass from a radiation snapshot.
// usage: node tools/m8-demography.mjs <root> <snapshot.json>
const root = process.argv[2], file = process.argv[3];
const { readFileSync } = await import('node:fs');
const { importSnapshot } = await import(root + '/js/persist.js');
const { sim } = importSnapshot(readFileSync(file, 'utf8'));
const by = new Map();
for (const f of sim.biota.fish) { if (f.dead) continue; const k = f.sp; const o = by.get(k) || { n: 0, mat: 0, off: 0, sess: 0, ages: [], amat: f.ph.ageMat }; o.n++; if (f.mature) o.mat++; if (f.gen > 0) o.off++; if (f.sessile) o.sess++; o.ages.push(f.age); by.set(k, o); }
const L = [...by.values()];
const hist = {}; for (const o of L) { const b = o.n >= 10 ? '10+' : String(o.n); hist[b] = (hist[b] || 0) + 1; }
console.log('lineages alive', L.length, 'size histogram', JSON.stringify(hist));
console.log('with any mature', L.filter(o => o.mat > 0).length, '| with offspring', L.filter(o => o.off > 0).length, '| sessile', L.filter(o => o.sess > 0).length);
const tm = L.map(o => o.amat - Math.max(...o.ages)).filter(x => x > 0).sort((a, b) => a - b);
console.log('lineages with no mature member: days until oldest matures, quartiles', [0.25, 0.5, 0.75].map(q => tm[Math.floor(q * (tm.length - 1))]?.toFixed(0)).join(' / '), 'n', tm.length);
const { FOUNDERS } = await import(root + '/js/genome.js');
const alive = new Map(); for (const f of sim.biota.fish) if (!f.dead) alive.set(f.sp, (alive.get(f.sp) || 0) + 1);
const rel = FOUNDERS.slice(17);
console.log('founders', FOUNDERS.length);
const rows = rel.map(fd => { const sp = sim.species.list.find(s => s.name === fd.genus + ' ' + fd.epithet); return { m: Math.pow(10, fd.t.logMmax), diet: fd.t.diet, sess: !!fd.sessile || fd.t.sessile, ok: sp && sp.extinct === null && (alive.get(sp.id) || 0) > 0, n: sp ? alive.get(sp.id) || 0 : -1 }; });
const q = (a, p) => { a = [...a].sort((x, y) => x - y); return a[Math.floor(p * (a.length - 1))]; };
for (const [lab, set] of [['surviving', rows.filter(r => r.ok)], ['lost', rows.filter(r => !r.ok)]]) console.log(lab, set.length, 'adult mass g median', q(set.map(r => r.m), 0.5)?.toFixed(1), 'IQR', q(set.map(r => r.m), 0.25)?.toFixed(1), '-', q(set.map(r => r.m), 0.75)?.toFixed(1), '| predators', set.filter(r => r.diet >= 0.6).length);
const bins = [[0, 2], [2, 10], [10, 50], [50, 1e9]];
for (const [a, b] of bins) { const s = rows.filter(r => r.m >= a && r.m < b); console.log(`mass ${a}-${b < 1e9 ? b : '...'} g: ${s.filter(r => r.ok).length}/${s.length} survive`); }
console.log('unmatched', rows.filter(r => r.n < 0).length);
