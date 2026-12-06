// Temporary overlay requested by Poyraz (2026-12-06): a message bouncing over the tank like a screensaver,
// cycling languages every 3 s, occasionally a longer roommate line. Remove the <script> tag in showcase.html to undo.
const LINES = ['FUCK YOU NHI', 'SİKTİR GİT NHI', 'ĐỊT MẸ MÀY NHI', 'JÓDETE NHI', 'FICK DICH NHI', 'VAFFANCULO NHI',
  'NIQUE TA MÈRE NHI', 'VAI SE FODER NHI', 'ИДИ НАХУЙ NHI', 'PIERDOL SIĘ NHI', 'くたばれ NHI', '操你 NHI'];
const ROOMIE = 'FUCK MY MOTHERFUCKING ROOMMATE';
const COLS = ['#ff3b3b', '#3bff6b', '#3bb6ff', '#ffd23b', '#ff3bf0', '#ff8c2b'];
const el = document.createElement('div');
el.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;pointer-events:none;white-space:nowrap;font:900 120px/1 "DejaVu Sans","Droid Sans Fallback",sans-serif;-webkit-text-stroke:5px #000;paint-order:stroke fill;text-shadow:0 0 18px rgba(0,0,0,.6);will-change:transform';
document.body.appendChild(el);
let x = 80, y = 60, vx = 140, vy = 95, ci = 0, li = 0, until = 0, last = performance.now();
const show = now => {
  const roomie = Math.random() < 0.18;
  el.textContent = roomie ? ROOMIE : LINES[li++ % LINES.length];
  el.style.fontSize = roomie ? '96px' : '120px';
  const w = el.offsetWidth; if (w > innerWidth * 0.95) el.style.fontSize = parseFloat(el.style.fontSize) * innerWidth * 0.95 / w + 'px';
  until = now + (roomie ? 7000 : 3000);
};
el.style.color = COLS[0]; show(last);
const tick = now => {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (now > until) show(now);
  const w = el.offsetWidth, h = el.offsetHeight, W = innerWidth, H = innerHeight;
  x += vx * dt; y += vy * dt;
  if (x < 0) { x = 0; vx = Math.abs(vx); el.style.color = COLS[ci = (ci + 1) % COLS.length]; }
  if (x + w > W) { x = Math.max(0, W - w); vx = -Math.abs(vx); el.style.color = COLS[ci = (ci + 1) % COLS.length]; }
  if (y < 0) { y = 0; vy = Math.abs(vy); el.style.color = COLS[ci = (ci + 1) % COLS.length]; }
  if (y + h > H) { y = Math.max(0, H - h); vy = -Math.abs(vy); el.style.color = COLS[ci = (ci + 1) % COLS.length]; }
  el.style.transform = `translate(${x}px,${y}px)`;
  requestAnimationFrame(tick);
};
requestAnimationFrame(tick);
