// Overlay requested by Poyraz (2026-12-06): a quiet "I love y'all" drifting slowly over the tank, changing language
// every few seconds. Remove the <script> tag in showcase.html to undo.
const LINES = ["I love y'all", 'Hepinizi seviyorum', 'Yêu mọi người', 'Los quiero a todos', 'Ich hab euch alle lieb',
  'Vi voglio bene', 'Je vous aime tous', 'Amo todos vocês', 'Я люблю вас всех', 'Kocham was wszystkich',
  'みんな大好き', '我爱你们', 'Ik hou van jullie allemaal', 'Σας αγαπώ όλους'];
const el = document.createElement('div');
el.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;pointer-events:none;white-space:nowrap;font:italic 300 44px/1.2 "IBM Plex Serif","DejaVu Serif","Droid Sans Fallback",serif;color:rgba(255,238,230,0.55);text-shadow:0 1px 3px rgba(0,0,0,.45),0 0 16px rgba(0,0,0,.3);letter-spacing:.02em;transition:opacity 1.2s ease;will-change:transform,opacity';
document.body.appendChild(el);
let x = 120, y = 140, vx = 22, vy = 14, li = 0, until = 0, last = performance.now();
const show = now => {
  el.style.opacity = '0';
  setTimeout(() => { el.textContent = LINES[li++ % LINES.length]; el.style.opacity = '1'; }, 1200);
  until = now + 6000;
};
el.textContent = LINES[li++]; until = last + 6000;
const tick = now => {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (now > until) show(now);
  const w = el.offsetWidth, h = el.offsetHeight, W = innerWidth, H = innerHeight;
  x += vx * dt; y += vy * dt;
  if (x < 0) { x = 0; vx = Math.abs(vx); } if (x + w > W) { x = Math.max(0, W - w); vx = -Math.abs(vx); }
  if (y < 0) { y = 0; vy = Math.abs(vy); } if (y + h > H) { y = Math.max(0, H - h); vy = -Math.abs(vy); }
  el.style.transform = `translate(${x}px,${y}px)`;
  requestAnimationFrame(tick);
};
requestAnimationFrame(tick);
