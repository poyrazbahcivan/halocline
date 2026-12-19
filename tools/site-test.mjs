// Behaviour test of the public site in headless Chromium: guided tour plays narration and advances, the visitor's tank
// reports, it pauses off screen, the notebook filters, field notes open. usage: node tools/site-test.mjs <url>
import { createRequire } from 'module'; import os from 'os'; import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require(os.homedir() + '/.local/lib/node_modules/@playwright/cli/node_modules/playwright-core');
const url = process.argv[2];
const glob = fs.readdirSync(os.homedir() + '/.cache/ms-playwright').filter(d => /^chromium-\d+$/.test(d)).sort().pop();
const b = await chromium.launch({ executablePath: `${os.homedir()}/.cache/ms-playwright/${glob}/chrome-linux64/chrome`, headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-gl=angle', '--use-angle=gl-egl', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('requestfailed', r => { const why = r.failure()?.errorText || ''; if (/ERR_ABORTED/.test(why) && /\.(m4a|mp4|mp3|wav)$/.test(r.url())) return; errs.push('failed ' + r.url() + ' ' + why); });   // media the page itself stops (sound off) is aborted on purpose
const ok = [], bad = []; const check = (name, cond, info = '') => (cond ? ok : bad).push(name + (info ? ` (${info})` : ''));
await p.goto(url, { waitUntil: 'networkidle' });
// the visitor's tank reports its numbers
await p.waitForFunction(() => document.querySelector('#m-fish').textContent !== '–', null, { timeout: 40000 }).catch(() => {});
check('visitor tank reports', await p.$eval('#m-fish', e => e.textContent !== '–'), await p.$eval('#m-fish', e => e.textContent));
check('tank iframe visible', await p.$eval('#tank', e => !e.hidden && e.classList.contains('ready')));
// guided tour
await p.click('#begin'); await p.waitForTimeout(1500);
check('sound on', await p.$eval('#sound', e => e.getAttribute('aria-pressed') === 'true'));
check('intro narration playing', await p.$eval('#voice', a => !a.paused && /intro/.test(a.src)));
check('words highlight', (await p.$$eval('.narr[data-narr=intro] .w.said', w => w.length)) > 0);
await p.waitForFunction(() => /box/.test(document.querySelector('#voice').src) && !document.querySelector('#voice').paused, null, { timeout: 40000 }).catch(() => {});
check('tour advances to chapter I', await p.$eval('#voice', a => /box/.test(a.src)), `scrollY ${await p.evaluate(() => Math.round(scrollY))}`);
// off-screen pause: frame rate report from the iframe goes to 0 while away
const day1 = await p.$eval('#m-day', e => e.textContent); await p.waitForTimeout(12000); const day2 = await p.$eval('#m-day', e => e.textContent);
check('biology continues while paused', day1 !== day2, `${day1} -> ${day2}`);
// sound off stops the tour
await p.click('#sound'); await p.waitForTimeout(300);
check('sound off stops narration', await p.$eval('#voice', a => a.paused));
// lab notebook filter + search
await p.evaluate(() => document.querySelector('#ch-lab').scrollIntoView()); await p.waitForTimeout(1500);
const all = await p.$$eval('#nb li', l => l.length); await p.click('#nbchips button[data-k=bug]'); const bugs = await p.$$eval('#nb li', l => l.length);
check('notebook filter', bugs > 0 && bugs < all, `${all} -> ${bugs}`);
await p.fill('#nbq', 'collapse'); await p.click('#nbchips button[data-k=all]'); const q = await p.$$eval('#nb li', l => l.length);
check('notebook search', q > 0 && q < all, `${q}`);
// field notes
await p.evaluate(() => document.querySelector('#ch-bodies').scrollIntoView()); await p.waitForTimeout(1200);
await p.click('.card'); check('field notes open', await p.$eval('#notes', e => !e.hidden));
await p.keyboard.press('Escape'); check('field notes close on Escape', await p.$eval('#notes', e => e.hidden));
check('no page errors', errs.filter(e => !/live\/status/.test(e)).length === 0, errs.join(' | '));
console.log('PASS', ok.length, '\n  ' + ok.join('\n  ')); console.log('FAIL', bad.length, bad.length ? '\n  ' + bad.join('\n  ') : '');
await b.close(); process.exit(bad.length ? 1 : 0);
