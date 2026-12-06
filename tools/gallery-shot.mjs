// Screenshot the body-plan gallery with software GL: node tools/gallery-shot.mjs <outDir> [query]
import { chromium } from '/home/pyro/.local/lib/node_modules/@playwright/cli/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
const [out = '.', qs = ''] = process.argv.slice(2), root = new URL('..', import.meta.url).pathname, port = 8097;
const srv = spawn('python3', ['-I', root + 'kiosk/serve.py', root, String(port)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
const logs = []; p.on('console', m => { if (['error', 'warning'].includes(m.type())) logs.push(m.text()); }); p.on('pageerror', e => logs.push('PAGEERROR ' + e.message));
await p.goto(`http://127.0.0.1:${port}/gallery.html?${qs}`, { waitUntil: 'commit', timeout: 600000 }); await p.waitForFunction(() => window.gallery, null, { timeout: 600000 }); await p.waitForTimeout(6000);
await p.screenshot({ path: out + '/gallery.png' });
console.log(logs.slice(0, 20).join('\n') || 'no errors');
await b.close(); srv.kill();
