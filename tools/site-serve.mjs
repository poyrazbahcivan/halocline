// Static server for the public site (hc.poyraz.us), meant to run behind the cloudflared tunnel on 127.0.0.1.
// No dependencies. Range requests (film and gazette audio seek), cache headers, security headers, no listings.
// usage: node tools/site-serve.mjs [root=site] [port=12100]
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { resolve, join, extname, sep } from 'node:path';

const ROOT = resolve(process.argv[2] || new URL('../site', import.meta.url).pathname);
const PORT = +(process.argv[3] || process.env.PORT || 12100);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.mp4': 'video/mp4', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.vtt': 'text/vtt; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.csv': 'text/csv; charset=utf-8',
  '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.glsl': 'text/plain; charset=utf-8', '.pdf': 'application/pdf',
  '.webmanifest': 'application/manifest+json',
};
const SEC = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'Cross-Origin-Opener-Policy': 'same-origin',
};
// live data changes every few minutes; media and code are versioned by rebuilds, so a short cache is enough
const cacheFor = p => /\/data\/(live|story|gazette)\.json$/.test(p) ? 'no-cache' : /\.(mp4|m4a|jpg|png|webp|svg|woff2)$/.test(p) ? 'public, max-age=86400' : 'public, max-age=300';

function send(res, code, body, head = {}) { res.writeHead(code, { ...SEC, 'Content-Type': 'text/plain; charset=utf-8', ...head }); res.end(body); }

http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed', { Allow: 'GET, HEAD' });
  let path;
  try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return send(res, 400, 'bad request'); }
  if (path.includes('\0')) return send(res, 400, 'bad request');
  let file = resolve(join(ROOT, path));
  if (file !== ROOT && !file.startsWith(ROOT + sep)) return send(res, 403, 'forbidden');
  let st;
  try { st = statSync(file); if (st.isDirectory()) { file = join(file, 'index.html'); st = statSync(file); } }
  catch { try { file = join(ROOT, '404.html'); st = statSync(file); res.statusCode = 404; } catch { return send(res, 404, 'not found'); } }
  if (/(^|\/)\./.test(file.slice(ROOT.length))) return send(res, 404, 'not found');          // no dotfiles
  const head = { ...SEC, 'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': cacheFor(file),
    'Last-Modified': st.mtime.toUTCString(), 'Accept-Ranges': 'bytes' };
  if (req.headers['if-modified-since'] && new Date(req.headers['if-modified-since']) >= new Date(st.mtime.toUTCString())) { res.writeHead(304, head); return res.end(); }
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (m && res.statusCode !== 404) {
    let a = m[1] === '' ? st.size - +m[2] : +m[1], b = m[1] !== '' && m[2] !== '' ? +m[2] : st.size - 1;
    if (isNaN(a) || a < 0 || a > b || b >= st.size) { res.writeHead(416, { ...head, 'Content-Range': `bytes */${st.size}` }); return res.end(); }
    res.writeHead(206, { ...head, 'Content-Range': `bytes ${a}-${b}/${st.size}`, 'Content-Length': b - a + 1 });
    return req.method === 'HEAD' ? res.end() : createReadStream(file, { start: a, end: b }).pipe(res);
  }
  res.writeHead(res.statusCode || 200, { ...head, 'Content-Length': st.size });
  req.method === 'HEAD' ? res.end() : createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`halocline site: ${ROOT} on http://127.0.0.1:${PORT}`));
