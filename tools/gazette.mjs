// The Halocline Gazette: an automatically written front page of the real tank's recent days (site/gazette.html,
// site/data/gazette.json). Every story is computed from data/dash.json and data/lab.json; nothing is invented.
// --audio also reads the headlines aloud with the local narration voice (site/media/gazette.m4a).
// usage: node tools/gazette.mjs [root] [--audio]
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import os from 'node:os';
const ROOT = (process.argv[2] && !process.argv[2].startsWith('--')) ? process.argv[2] : new URL('..', import.meta.url).pathname;
const d = JSON.parse(readFileSync(join(ROOT, 'data/dash.json'), 'utf8')), lab = JSON.parse(readFileSync(join(ROOT, 'data/lab.json'), 'utf8'));
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (v, k = 0) => (+v).toLocaleString('en-US', { maximumFractionDigits: k, minimumFractionDigits: k });
const name = id => d.phylo.find(p => String(p.id) === String(id))?.name || d.species.find(s => String(s.id) === String(id))?.name || `lineage ${id}`;
const short = n => n.replace(/\s*\(.*\)/, '');
const P = d.pop, now = P[P.length - 1], WIN = 20;   // an edition covers the last 20 simulated days
const then = [...P].reverse().find(p => p.t <= now.t - WIN) || P[0], span = now.t - then.t;
const stories = [];
// 1. who rose and who fell
const ch = Object.keys({ ...now.c, ...then.c }).map(id => ({ id, a: then.c[id] || 0, b: now.c[id] || 0 })).map(x => ({ ...x, dlt: x.b - x.a, rel: (x.b - x.a) / Math.max(5, x.a) }));
const up = ch.filter(x => x.dlt > 0).sort((p, q) => q.rel - p.rel)[0], down = ch.filter(x => x.dlt < 0).sort((p, q) => p.rel - q.rel)[0];
if (up && up.rel > 0.1) stories.push({ k: 'boom', h: `${short(name(up.id))} numbers up ${Math.round(up.rel * 100)} %`, p: `The census counted ${fmt(up.b)} agents of ${name(up.id)}, against ${fmt(up.a)} on day ${fmt(then.t)}.` });
if (down && down.rel < -0.1) stories.push({ k: 'decline', h: `${short(name(down.id))} falls to ${fmt(down.b)}`, p: `${name(down.id)} lost ${fmt(-down.dlt)} agents (${Math.round(-down.rel * 100)} %) over ${fmt(span, 0)} days.` });
// 2. the deadliest cause of death since the last count
const C = d.deaths?.causes || {}, tot = Object.entries(C).map(([c, m]) => [c, Object.values(m).reduce((a, b) => a + b, 0), m]).sort((a, b) => b[1] - a[1]);
if (tot.length) { const [c, n, m] = tot[0], vic = Object.entries(m).sort((a, b) => b[1] - a[1])[0], all = tot.reduce((a, x) => a + x[1], 0);
  stories.push({ k: 'deaths', h: `${c[0].toUpperCase() + c.slice(1)} the leading cause of death`, p: `Since day ${fmt(d.deaths.since, 1)}, ${fmt(n)} of ${fmt(all)} recorded deaths were from ${c}, most of them ${short(name(vic[0]))} (${fmt(vic[1])}). Next: ${tot.slice(1, 3).map(x => `${x[0]} ${fmt(x[1])}`).join(', ')}.` }); }
// 3. water report
const S = d.series.s, last = k => S[k]?.[S[k].length - 1], back = k => { const i = d.series.t.findIndex(t => t >= then.t); return S[k]?.[Math.max(0, i)]; };
const dO = last('O2') - back('O2'), dN = last('NO3') - back('NO3');
stories.push({ k: 'water', h: `Water at ${fmt(last('T'), 1)} °C, pH ${fmt(last('pH'), 2)}`, p: `Oxygen ${fmt(last('O2'))} µM (${dO >= 0 ? 'up' : 'down'} ${fmt(Math.abs(dO))}), nitrate ${fmt(last('NO3'))} µM (${dN >= 0 ? 'up' : 'down'} ${fmt(Math.abs(dN))}), phosphate ${fmt(last('PO4'), 1)} µM. ${last('PATH') > 5 ? `Waterborne pathogens are present (${fmt(last('PATH'))}).` : 'No waterborne pathogen to speak of.'}` });
// 4. disease strains
if (d.balance?.nStrains) stories.push({ k: 'disease', h: `${d.balance.nStrains} disease strains circulating`, p: `Strains mutate, jump between hosts and meet immunity; ${(d.balance.ended || []).length} recent strains have died out, the newest by ${d.balance.ended?.at(-1)?.how || 'host loss'}.` });
// 5. the oldest generation
const topGen = [...d.species].sort((a, b) => b.gen - a.gen)[0];
stories.push({ k: 'evolution', h: `${short(topGen.name)} reaches generation ${topGen.gen}`, p: `The fastest-breeding lineage in the tank. It is ${topGen.sessile ? 'sessile' : `about ${fmt(topGen.L, 1)} cm long, with ${fmt(topGen.syn)} synapses per brain`}, and ${fmt(topGen.lh?.members ?? topGen.n)} are alive.` });
// 6. from the lab
const nb = lab.notebook[lab.notebook.length - 1];
stories.push({ k: 'lab', h: `From the lab: ${nb.title}`, p: `${nb.verdict}. Notebook entry ${nb.n}, ${nb.date}.` });
const running = lab.tests.filter(t => /RUN|QUEUE/i.test(t.verdict || '')).length;
if (running) stories.push({ k: 'lab', h: `${running} experiments under way`, p: `Each runs the same tank twice, once with one thing removed; verdicts are written before the runs.` });
const ed = { day: +now.t.toFixed(1), from: +then.t.toFixed(1), gen: d.gen, animals: d.lh?.members ?? d.animals.length, species: d.species.length, at: d.at, stories };
mkdirSync(join(ROOT, 'site/data'), { recursive: true });
writeFileSync(join(ROOT, 'site/data/gazette.json'), JSON.stringify(ed));
const lead = stories[0];
writeFileSync(join(ROOT, 'site/gazette.html'), `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>The Halocline Gazette · day ${fmt(ed.day)}</title><meta name="description" content="${esc(lead.h)}. News from an evolving reef, written by the data.">
<meta property="og:title" content="The Halocline Gazette · day ${fmt(ed.day)}"><meta property="og:description" content="${esc(lead.h)}"><meta property="og:image" content="https://hc.poyraz.us/media/og.jpg"><meta name="theme-color" content="#05090b">
<link rel="icon" href="media/favicon.svg" type="image/svg+xml"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Geist:wght@300..800&family=JetBrains+Mono:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="css/site.css"><link rel="stylesheet" href="css/pages.css"></head><body class="page">
<header class="solid"><a class="mark" href="./"><i></i>Halocline</a><nav class="pnav"><a href="./#ch-bodies">The story</a><a href="species/">Field guide</a><a href="gazette.html" class="on">Gazette</a><a href="press.html">Press</a></nav></header>
<main class="pmain"><p class="eyebrow">News from the reef, written by the data</p><h1 class="ph1">The Halocline Gazette</h1>
<div class="masthead"><span>Day ${fmt(ed.day)} · generation ${ed.gen}</span><span>covering days ${fmt(ed.from)} to ${fmt(ed.day)}</span><span>${fmt(ed.animals)} animals · ${ed.species} lineages</span></div>
${process.argv.includes('--audio') ? '<p><audio controls preload="none" src="media/gazette.m4a" aria-label="Listen to this edition" style="width:100%;max-width:520px"></audio></p>' : ''}
<h2 class="sr">This edition</h2><div class="gz">${stories.map(s => `<article><p class="k">${s.k}</p><h3>${esc(s.h)}</h3><p>${esc(s.p)}</p></article>`).join('')}</div>
<p class="faint small">Every line on this page is computed from the tank's last save by tools/gazette.mjs. Nothing is written by hand.</p></main></body></html>`);
console.log('gazette: day', ed.day, '·', stories.length, 'stories ·', lead.h);
if (process.argv.includes('--audio')) {
  const text = `The Halocline Gazette, day ${fmt(ed.day)}. ` + stories.slice(0, 6).map(s => `${s.h}. ${s.p}`).join(' ').replace(/µM/g, 'micromolar').replace(/°C/g, 'degrees').replace(/%/g, ' percent');
  const tmp = join(os.tmpdir(), 'gazette.wav'), FFD = join(os.homedir(), 'kalman/tools/catt-venv/lib/python3.12/site-packages/imageio_ffmpeg/binaries');
  const FF = join(FFD, readdirSync(FFD).find(f => f.startsWith('ffmpeg-linux')));
  spawnSync(join(os.homedir(), 'kalman/tools/tts-venv/bin/python'), [join(os.homedir(), 'kalman/tools/tts.py'), 'bm_george', '0.95', tmp, text], { stdio: 'inherit' });
  spawnSync(FF, ['-nostdin', '-loglevel', 'error', '-y', '-i', tmp, '-af', 'highpass=f=70,loudnorm=I=-18:TP=-2', '-c:a', 'aac', '-b:a', '96k', join(ROOT, 'site/media/gazette.m4a')], { stdio: 'inherit' });
}
