// Body sketches of each lineage, drawn from its body plan and traits (shared by the story and the field guide).
const DPR = Math.min(2, devicePixelRatio || 1);
export const PLAN = { fish: 'fish', shrimp: 'cleaner shrimp', crab: 'crab', snail: 'sea snail', worm: 'bristle worm', urchin: 'sea urchin', anemone: 'anemone', acropora: 'branching coral', platygyra: 'brain coral', sponge: 'sponge', fanworm: 'fan worm', softcoral: 'soft coral', zoanthid: 'zoanthid colony', tunicate: 'sea squirt', bivalve: 'pearl oyster' };
export const TIS = ['muscle', 'skeleton', 'gut', 'nerve', 'gill', 'eye', 'gland', 'shell', 'sting', 'filter', 'fat', 'gonad'];
export const TISC = ['#e8ab84', '#dfe8e6', '#a9cc8d', '#c8a2e0', '#8fc1d8', '#e7d48c', '#e3b3c8', '#b9a58a', '#ef8f8f', '#7fcfc4', '#f2d6a0', '#d9a0c0'];
export function sketch(cv, s) {
  const w = cv.width = cv.clientWidth * DPR, h = cv.height = cv.clientHeight * DPR, g = cv.getContext('2d'), c = s.c, u = Math.min(w, h) / 100;
  g.translate(w / 2, h / 2); g.strokeStyle = c; g.fillStyle = c; g.lineCap = 'round'; g.lineJoin = 'round';
  const line = (pts, lw = 2) => { g.lineWidth = lw * DPR; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x * u, y * u) : g.moveTo(x * u, y * u)); g.stroke(); };
  const disc = (x, y, rx, ry = rx, a = 0.9) => { g.globalAlpha = a; g.beginPath(); g.ellipse(x * u, y * u, rx * u, ry * u, 0, 0, 7); g.fill(); g.globalAlpha = 1; };
  const branch = (x, y, a, l, d, max, spread) => { if (d > max) return; const x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l; g.globalAlpha = 0.55 + d * 0.1; line([[x, y], [x2, y2]], 2.4 - d * 0.35); branch(x2, y2, a - spread, l * 0.72, d + 1, max, spread); branch(x2, y2, a + spread * 0.9, l * 0.7, d + 1, max, spread); };
  switch (s.plan) {
    case 'acropora': branch(0, 46, -Math.PI / 2, 26, 0, 4, 0.42); break;
    case 'softcoral': branch(0, 46, -Math.PI / 2, 22, 0, 3, 0.6); for (let i = 0; i < 14; i++) disc(-30 + i * 4.6, -18 + Math.sin(i) * 8, 2.2, 2.2, 0.6); break;
    case 'platygyra': disc(0, 18, 34, 24, 0.85); g.strokeStyle = '#05090b'; for (let i = -3; i <= 3; i++) line([[-28, 18 + i * 5], [-14, 14 + i * 5], [0, 20 + i * 5], [14, 14 + i * 5], [28, 18 + i * 5]], 1.1); break;
    case 'sponge': for (let i = -2; i <= 2; i++) { g.globalAlpha = 0.85; g.beginPath(); g.roundRect((i * 13 - 5) * u, (-10 - Math.abs(2 - Math.abs(i)) * 9) * u, 10 * u, (56 - Math.abs(i) * 6) * u, 5 * u); g.fill(); g.fillStyle = '#05090b'; disc(i * 13, -6 - Math.abs(2 - Math.abs(i)) * 9, 2.5, 2.5, 1); g.fillStyle = c; } break;
    case 'anemone': disc(0, 34, 12, 10); for (let i = 0; i < 13; i++) { const a = -Math.PI + (i + 0.5) * Math.PI / 13; g.globalAlpha = 0.8; line([[0, 26], [Math.cos(a) * 18, 26 + Math.sin(a) * 26], [Math.cos(a) * 30, 26 + Math.sin(a) * 40 + 6]], 1.6); } break;
    case 'zoanthid': for (let i = 0; i < 9; i++) { const x = -32 + (i % 5) * 16 + (i > 4 ? 8 : 0), y = i > 4 ? 22 : 8; disc(x, y, 7, 7, 0.85); g.fillStyle = '#05090b'; disc(x, y, 2.4, 2.4, 1); g.fillStyle = c; } break;
    case 'fanworm': line([[0, 46], [0, 4]], 3); for (let i = 0; i < 15; i++) { const a = -Math.PI * 0.95 + i * Math.PI * 0.9 / 14; g.globalAlpha = 0.75; line([[0, 4], [Math.cos(a) * 30, 4 + Math.sin(a) * 30]], 1.2); } break;
    case 'tunicate': disc(0, 14, 16, 30, 0.8); g.fillStyle = '#05090b'; disc(-5, -12, 4, 3, 1); disc(7, -4, 3.4, 2.6, 1); break;
    case 'bivalve': g.globalAlpha = 0.85; g.beginPath(); g.moveTo(-34 * u, 10 * u); g.quadraticCurveTo(0, -38 * u, 34 * u, 10 * u); g.quadraticCurveTo(0, 26 * u, -34 * u, 10 * u); g.fill(); g.strokeStyle = '#05090b'; for (let i = -3; i <= 3; i++) line([[0, 16], [i * 9, -10 + Math.abs(i) * 4]], 0.8); break;
    case 'urchin': for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; g.globalAlpha = 0.7; line([[Math.cos(a) * 12, 8 + Math.sin(a) * 10], [Math.cos(a) * 40, 8 + Math.sin(a) * 32]], 1); } disc(0, 8, 15, 12, 1); break;
    case 'snail': disc(4, 30, 30, 6, 0.6); g.globalAlpha = 0.9; g.beginPath(); for (let t = 0; t < 14; t += 0.1) { const r = 2 + t * 1.9; g.lineTo((-4 + Math.cos(t) * r) * u, (8 - t * 1.6 + Math.sin(t) * r * 0.55) * u); } g.lineWidth = 6 * DPR; g.stroke(); line([[26, 26], [34, 14]], 1.4); line([[22, 26], [26, 12]], 1.4); break;
    case 'crab': disc(0, 10, 26, 16); for (const sx of [-1, 1]) { for (let k = 0; k < 4; k++) line([[sx * 16, 14 + k * 3], [sx * (32 + k * 2), 22 + k * 5], [sx * (38 + k * 2), 36 + k * 3]], 1.6); line([[sx * 18, 2], [sx * 34, -14]], 2.4); disc(sx * 38, -20, 8, 6); } g.fillStyle = '#05090b'; disc(-6, 0, 2, 2, 1); disc(6, 0, 2, 2, 1); break;
    case 'shrimp': g.globalAlpha = 0.9; g.lineWidth = 9 * DPR; g.beginPath(); g.moveTo(30 * u, -4 * u); g.bezierCurveTo(10 * u, -16 * u, -26 * u, -12 * u, -30 * u, 14 * u); g.stroke(); line([[-30, 14], [-38, 8]], 3); line([[-30, 14], [-36, 22]], 3); g.globalAlpha = 0.6; line([[30, -4], [44, -26]], 0.8); line([[30, -4], [46, -14]], 0.8); for (let k = 0; k < 5; k++) line([[16 - k * 9, -6], [14 - k * 9, 12]], 1); break;
    case 'worm': g.globalAlpha = 0.9; g.lineWidth = 7 * DPR; g.beginPath(); for (let x = -40; x <= 40; x += 2) g.lineTo(x * u, Math.sin(x / 9) * 10 * u); g.stroke(); g.globalAlpha = 0.5; for (let x = -38; x <= 38; x += 5) line([[x, Math.sin(x / 9) * 10 - 6], [x, Math.sin(x / 9) * 10 + 6]], 0.8); break;
    default: { // fish: proportions from size, armour and swimming
      const L = Math.min(44, 26 + Math.log1p(s.L || 5) * 5), H = L * (0.26 + 0.3 * (s.armour || 0) + 0.12 * (1 - Math.min(1, (s.swim || 0) / 20)));
      const grd = g.createLinearGradient(-L * u, 0, L * u, 0); grd.addColorStop(0, c); grd.addColorStop(1, '#0b1418');
      g.fillStyle = grd; g.beginPath(); g.moveTo(L * u, 0); g.bezierCurveTo(L * 0.6 * u, -H * 1.1 * u, -L * 0.6 * u, -H * u, -L * 0.75 * u, 0); g.bezierCurveTo(-L * 0.6 * u, H * u, L * 0.6 * u, H * 1.1 * u, L * u, 0); g.fill();
      g.beginPath(); g.moveTo(-L * 0.7 * u, 0); g.lineTo(-L * 1.05 * u, -H * 0.9 * u); g.lineTo(-L * 0.95 * u, 0); g.lineTo(-L * 1.05 * u, H * 0.9 * u); g.closePath(); g.fill();
      g.fillStyle = '#05090b'; disc(L * 0.62, -H * 0.18, Math.max(1.6, H * 0.14 * (0.5 + (s.vision || 0))), undefined, 1);
    }
  }
  if (s.toxic > 0.05) { g.setTransform(1, 0, 0, 1, w / 2, h / 2); g.strokeStyle = '#ef8f8f'; g.globalAlpha = 0.6; g.setLineDash([2 * DPR, 3 * DPR]); g.lineWidth = DPR; g.beginPath(); g.ellipse(0, 0, 46 * u, 40 * u, 0, 0, 7); g.stroke(); }
}
