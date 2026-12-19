// Cache-busting: Cloudflare's edge and browsers keep CSS, JS and media for hours, so a change to site.css or a new
// film under the same name reached visitors late or mixed with stale bytes. This stamps every local reference with
// ?v=<content hash>: in JS (module imports, media strings) first, then in every HTML page. Run after site-pages.
// usage: node tools/site-version.mjs [siteDir]
import fs from 'fs'; import path from 'path'; import crypto from 'crypto';
const root = path.resolve(process.argv[2] || 'site');
const hash = f => crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex').slice(0, 8);
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? (e.name === 'tank' || e.name === 'data' ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]);
const files = walk(root); let n = 0;
const stamp = (from, ref) => { const f = ref.startsWith('media/') && from.endsWith('.js') ? path.join(root, ref) : path.resolve(path.dirname(from), ref); if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return null; n++; return `${ref}?v=${hash(f)}`; };
const sub = (file, re) => { const s = fs.readFileSync(file, 'utf8'); const t = s.replace(re, (m, pre, ref, post) => { const v = stamp(file, ref); return v ? pre + v + post : m; }); if (t !== s) fs.writeFileSync(file, t); };
// JS leaves first (imported modules carry no imports of their own here), then site.js, then pages
const js = files.filter(f => f.endsWith('.js')).sort((a, b) => /site\.js$/.test(a) - /site\.js$/.test(b));
for (const f of js) { sub(f, /(from\s*['"])(\.{1,2}\/[^'"?]+\.js)(?:\?v=[0-9a-f]{8})?(['"])/g); sub(f, /(['"])(media\/[^'"?]+\.(?:mp4|vtt|jpg|webp|m4a))(?:\?v=[0-9a-f]{8})?(['"])/g); }
for (const f of files.filter(f => f.endsWith('.html'))) sub(f, /((?:src|href|poster)=")((?!https?:|\/\/|#|data:|mailto:)[^"?#]+\.(?:css|js|mp4|vtt|jpg|webp|png|svg|m4a|pdf))(?:\?v=[0-9a-f]{8})?(")/g);
console.log(`versioned ${n} references`);
