// Static link check for the public site (no browser): every local href/src/poster/srcset/url() in site/**/*.html and
// site/css/*.css must resolve to a file. usage: node tools/site-links.mjs   (run after tools/site-build.sh)
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
const SITE = new URL('../site/', import.meta.url).pathname;
const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? (f === 'tank' ? [] : walk(p)) : [p]; });
const files = walk(SITE).filter(f => /\.(html|css)$/.test(f));
let bad = 0, n = 0;
for (const f of files) {
  const s = readFileSync(f, 'utf8'), refs = new Set();
  for (const m of s.matchAll(/(?:href|src|poster|data-src)=["']([^"'#?]+)[^"']*["']/g)) refs.add(m[1]);
  for (const m of s.matchAll(/srcset=["']([^"']+)["']/g)) m[1].split(',').forEach(x => refs.add(x.trim().split(/\s+/)[0]));
  for (const m of s.matchAll(/url\(["']?([^"')#?]+)/g)) refs.add(m[1]);
  for (const r of refs) {
    if (/^(https?:|mailto:|data:|javascript:|\/\/|\$\{)/.test(r) || r === '' || r.includes('${')) continue;
    n++;
    let p = r.startsWith('/') ? join(SITE, r) : resolve(dirname(f), r);
    if (p.endsWith('/')) p = join(p, 'index.html');
    if (!existsSync(p)) { bad++; console.log(`MISSING ${relative(SITE, f)} -> ${r}`); }
  }
}
console.log(`${files.length} files, ${n} local links, ${bad} missing`); process.exit(bad ? 1 : 0);
