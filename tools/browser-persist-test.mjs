import { chromium } from '/home/pyro/.local/lib/node_modules/@playwright/cli/node_modules/playwright/index.mjs';
const [url,out]=process.argv.slice(2);
const b = await chromium.launch({ args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport:{width:1920,height:1080} }); const p = await ctx.newPage();
const logs=[]; p.on('console',m=>{ if(m.type()==='error'||(m.type()==='warning'&&!/GL Driver|GPU stall/.test(m.text()))) logs.push(m.type()+': '+m.text());}); p.on('pageerror',e=>logs.push('PAGEERROR '+e.message+' '+(e.stack||'').split('\n')[1]));
await p.goto(url); await p.waitForFunction(()=>window.halocline,null,{timeout:90000});
await p.evaluate(async()=>{const s=window.halocline.sim; const end=s.day+5; while(s.day<end){ for(let i=0;i<40;i++) s.advance(64); await new Promise(r=>setTimeout(r,0)); }});
const d1 = await p.evaluate(async()=>{ const {saveTank}=await import('./js/persist.js'); const s=window.halocline.sim; await saveTank(s); return [s.day, s.biota.fish.length, s.seed]; });
console.log('saved', JSON.stringify(d1));
await p.reload(); await p.waitForFunction(()=>window.halocline,null,{timeout:90000});
const d2 = await p.evaluate(()=>{ const s=window.halocline.sim; return [s.day, s.biota.fish.length, s.seed]; });
console.log('resumed', JSON.stringify(d2), Math.abs(d2[0]-d1[0])<0.05 && d2[2]===d1[2] ? 'RESUME OK' : 'RESUME FAILED');
for (let i=0;i<8;i++){ await p.evaluate(()=>{const r=window.halocline.rail; r.t=r.dwell;}); await p.waitForTimeout(2600); const t=await p.textContent('#p-title'); await p.screenshot({path:`${out}/r${i}.png`, clip:{x:1540,y:0,width:380,height:1080}}); console.log(i,t); }
await p.screenshot({path:`${out}/full.png`});
await p.goto(url+'#fresh'); await p.reload(); await p.waitForFunction(()=>window.halocline,null,{timeout:90000});
const d3 = await p.evaluate(()=>{ const s=window.halocline.sim; return [s.day, s.seed]; }); console.log('fresh', JSON.stringify(d3), d3[0] < 1 ? 'FRESH OK' : 'FRESH FAILED');
console.log(logs.join('\n')||'NO ERRORS'); await b.close();
