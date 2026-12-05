import { chromium } from '/home/pyro/.local/lib/node_modules/@playwright/cli/node_modules/playwright/index.mjs';
const url = process.argv[2], out = process.argv[3], secs = +(process.argv[4]||20);
const b = await chromium.launch({ args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport:{width:1600,height:950} });
const logs=[];
p.on('console', m => { if (['error','warning'].includes(m.type())) logs.push(m.type()+': '+m.text()); });
p.on('pageerror', e => logs.push('PAGEERROR: '+e.message+'\n'+(e.stack||'').split('\n').slice(0,4).join('\n')));
await p.goto(url, { waitUntil:'load' });
await p.waitForTimeout(4000);
await p.screenshot({ path: out+'/s0.png' });
try { await p.click('#speeds button[data-s="64"]'); } catch(e){ logs.push('click fail '+e.message); }
await p.waitForTimeout(secs*1000);
await p.screenshot({ path: out+'/s1.png' });
const st = await p.evaluate(() => { const h=window.halocline; if(!h) return 'no window.halocline';
  const s=h.sim; const o={keys:Object.keys(s)};
  try{ o.day=document.querySelector('#day')?.textContent; o.rate=document.querySelector('#rate')?.textContent; o.boot=getComputedStyle(document.querySelector('#boot')).display; o.bootnote=document.querySelector('#bootnote')?.textContent;}catch(e){o.err=e.message}
  return o; });
console.log(JSON.stringify(st,null,1));
console.log(logs.slice(0,40).join('\n'));
await b.close();
