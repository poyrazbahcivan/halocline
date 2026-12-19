// P9 electroreception test: physics of the field, port gating (off by default, MEC + GLA required) and organ readings.
// usage: node tools/p9-electro-test.mjs
const { portsOf, SENSE_OPT } = await import('../js/evo/develop.js');
const { bioField, ampullaeOf, ELE_TH } = await import('../js/evo/sense.js');
const { T, NT, toLogits } = await import('../js/evo/organ.js');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const frac = o => { const f = new Float32Array(NT).fill(0); for (const [k, v] of Object.entries(o)) f[T[k]] = v; return toLogits(f); };
const gene = (id, o) => ({ t: 'org', on: true, id, tb: frac(o), tt: frac(o) });
// 1. physics: 100 µV at the surface of a 1 cm-radius body, dipole fall-off, ~detection distance
const a = 0.01;
ok(Math.abs(bioField(a, a) - 1e-2) < 1e-12, `surface field ${bioField(a, a)} V/m = V0/a`);
ok(Math.abs(bioField(a, 2 * a) / bioField(a, a) - 1 / 8) < 1e-12, 'dipole: field falls as 1/d^3');
const dmax = a * Math.cbrt(1e-4 / a / ELE_TH);
ok(dmax > 0.1 && dmax < 0.5, `detection range for a 2 cm prey at threshold: ${(dmax * 100).toFixed(0)} cm (sharks: tens of cm; Kalmijn 1971)`);
// 2. gating
const amp = gene(5, { MEC: 0.3, GLA: 0.3, EPI: 0.4 }), mecOnly = gene(6, { MEC: 0.5, EPI: 0.5 });
SENSE_OPT.electro = false;
ok(!portsOf([amp]).inputs.some(p => p.name === 'ELE.field'), 'off: no ELE.field port even with MEC + GLA');
SENSE_OPT.electro = true;
ok(portsOf([amp]).inputs.some(p => p.name === 'ELE.field'), 'on: MEC + GLA organ gets ELE.field');
ok(!portsOf([mecOnly]).inputs.some(p => p.name === 'ELE.field'), 'on: MEC without GLA gets no ELE.field');
const slots = portsOf([amp]).inputs.filter(p => p.owner === 5).map(p => p.name);
ok(slots.indexOf('MEC.touch') < slots.indexOf('ELE.field'), 'slot appended after MEC.touch (old refs unchanged)');
SENSE_OPT.electro = false;
// 3. organs: bigger receptor patch, lower threshold
const A = ampullaeOf([{ St: Object.assign(new Float32Array(NT), { [T.MEC]: 0.2, [T.GLA]: 0.1 }), gene: 5 }, { St: Object.assign(new Float32Array(NT), { [T.MEC]: 0.02, [T.GLA]: 0.02 }), gene: 5 }], 0.01);   // 1 cm animal (at 10 cm both patches sit at the 0.3 floor)
ok(A.length === 2 && A[0].eth < A[1].eth, `area sets threshold: ${A[0].eth.toExponential(2)} < ${A[1].eth.toExponential(2)} V/m`);
ok(ampullaeOf([{ St: Object.assign(new Float32Array(NT), { [T.MEC]: 0.3 }), gene: 1 }], 0.1).length === 0, 'no GLA, no ampulla');
console.log(fails ? `${fails} FAILED` : 'all pass'); process.exit(fails ? 1 : 0);
