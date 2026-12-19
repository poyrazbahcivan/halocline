// Field guide: one static page per living lineage of the real tank (site/species/<slug>.html) plus an index.
// Built from site/data/story.json, so run tools/site-data.mjs first (tools/site-build.sh does both).
// usage: node tools/site-species.mjs [root]
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
const ROOT = process.argv[2] || new URL('..', import.meta.url).pathname, OUT = join(ROOT, 'site/species');
const S = JSON.parse(readFileSync(join(ROOT, 'site/data/story.json'), 'utf8'));
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const slug = s => s.name.toLowerCase().replace(/\(.*?\)/g, '').trim().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
const fmt = (v, d = 0) => v == null ? '–' : (+v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
const PLAN = { fish: 'fish', shrimp: 'cleaner shrimp', crab: 'crab', snail: 'sea snail', worm: 'bristle worm', urchin: 'sea urchin', anemone: 'anemone', acropora: 'branching coral', platygyra: 'brain coral', sponge: 'sponge', fanworm: 'fan worm', softcoral: 'soft coral', zoanthid: 'zoanthid colony', tunicate: 'sea squirt', bivalve: 'pearl oyster' };
const DIET = d => d < 0.2 ? 'grazes plants and algae' : d < 0.45 ? 'eats plants and small animals' : d < 0.7 ? 'eats mostly animals' : 'hunts other animals';
// headline colour: the lineage colour, lightened toward white only as far as needed to read on deep water (4.5:1)
const lum = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4).reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i], 0);
const ink = h => { const mix = k => '#' + [1, 3, 5].map(i => { const v = parseInt(h.slice(i, i + 2), 16); return Math.round(v + (255 - v) * k).toString(16).padStart(2, '0'); }).join('');
  for (let k = 0; k <= 1; k += 0.05) { const c = mix(k); if ((lum(c) + 0.05) / (lum('#05090b') + 0.05) >= 4.5) return c; } return '#ffffff'; };
const phy = Object.fromEntries((S.phylo || []).map(p => [p.id, p]));
const P = S.pop.length > 2 && S.pop[1].t - S.pop[0].t > 300 ? S.pop.slice(1) : S.pop;
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
const head = (title, desc, img = 'https://hc.poyraz.us/media/og.jpg') => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><meta name="theme-color" content="#05090b">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${img}"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="../media/favicon.svg" type="image/svg+xml"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@300..800&family=JetBrains+Mono:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="../css/site.css"><link rel="stylesheet" href="../css/pages.css"></head><body class="page">
<header class="solid"><a class="mark" href="../"><i></i>Halocline</a><nav class="pnav"><a href="../#ch-bodies">The story</a><a href="./" class="${title.startsWith('Field guide') ? 'on' : ''}">Field guide</a><a href="../gazette.html">Gazette</a><a href="../press.html">Press</a></nav></header>`;
const foot = `<footer><p class="faint small">Figures from the real tank's save of ${S.built}: day ${fmt(S.tank.day, 1)}, generation ${S.tank.gen}. Halocline is built by <a href="https://poyraz.us">Poyraz</a>.</p></footer>`;
// index
const sorted = [...S.species].sort((a, b) => b.members - a.members);
writeFileSync(join(OUT, 'index.html'), head('Field guide · Halocline', `The ${S.species.length} living lineages of the Halocline reef, read from their genes and anatomy.`) + `
<main class="pmain"><p class="eyebrow">Field guide</p><h1 class="ph1">The living lineages</h1>
<p class="lede2">${S.species.length} lineages alive in the real tank on day ${fmt(S.tank.day)}, ${fmt(S.tank.animals)} animals in all. Each page is generated from the lineage's genes, anatomy and census.</p>
<div class="cards guide">${sorted.map(s => `<a class="card" href="${slug(s)}.html" style="--c:${s.c}"><canvas class="glyph" data-id="${s.id}"></canvas><i>${esc(s.name)}</i><small>${fmt(s.members)} alive · gen ${fmt(s.gen)}</small><small>${PLAN[s.plan] || s.plan}</small></a>`).join('')}</div></main>${foot}
<script type="module">import { sketch } from '../js/bodies.js'; const S = await (await fetch('../data/story.json')).json(); const by = Object.fromEntries(S.species.map(s => [s.id, s]));
document.querySelectorAll('canvas[data-id]').forEach(c => sketch(c, by[c.dataset.id]));</script></body></html>`);
// one page per lineage
for (const s of S.species) {
  const series = P.map(p => [p.t, p.c[s.id] || 0]), peak = series.reduce((m, x) => x[1] > m[1] ? x : m, [0, 0]);
  const first = series.find(x => x[1] > 0);
  const anc = []; let x = phy[s.id]; while (x && x.p != null && phy[x.p] && anc.length < 6) { x = phy[x.p]; anc.push(x); }
  const kids = (S.phylo || []).filter(p => p.p === s.id);
  const modes = Object.entries(s.modes || {}).sort((a, b) => b[1] - a[1]), mt = modes.reduce((a, m) => a + m[1], 0) || 1;
  const tis = (s.tis || []).map((v, i) => [v, i]).filter(t => t[0] > 0.01).sort((a, b) => b[0] - a[0]);
  const TIS = ['muscle', 'skeleton', 'gut', 'nerve', 'gill', 'eye', 'gland', 'shell', 'sting', 'filter', 'fat', 'gonad'];
  const desc = `${s.name}: a ${PLAN[s.plan] || 'lineage'} in the Halocline reef, ${fmt(s.members)} alive after ${fmt(s.gen)} generations.`;
  const sentence = s.sessile ? `A ${PLAN[s.plan]} that lives fixed in place, feeding, growing and spreading where its larva settled.` : `A ${PLAN[s.plan]} about ${fmt(s.L, 1)} cm long that ${DIET(s.diet || 0)} and moves at up to ${fmt(s.swim, 0)} cm/s.`;
  writeFileSync(join(OUT, slug(s) + '.html'), head(`${s.name} · Halocline field guide`, desc) + `
<main class="pmain sp" style="--c:${s.c}">
  <p class="eyebrow"><a href="./">Field guide</a> · lineage ${s.id}</p>
  <div class="sphead"><div><h1 class="ph1" style="color:${ink(s.c)}">${esc(s.name)}</h1><p class="lede2">${sentence}</p>
    <div class="kv4"><div><b>${fmt(s.members)}</b><small>alive now</small></div><div><b>${fmt(s.gen)}</b><small>generations</small></div><div><b>${fmt(peak[1])}</b><small>census peak, day ${fmt(peak[0])}</small></div><div><b>${fmt(s.organs, 1)}</b><small>organs per body</small></div></div></div>
    <canvas class="bigglyph" data-id="${s.id}" role="img" aria-label="Sketch of ${esc(s.name)}"></canvas></div>
  <section class="spgrid">
    <div class="vis"><h2 class="h3">Census</h2><canvas class="spark2" role="img" data-series='${JSON.stringify(series.map(x => [+x[0].toFixed(0), x[1]]))}' aria-label="Population over time"></canvas><p class="faint small">Agents counted at each census since day ${fmt(P[0].t)}${first && first[0] > P[0].t + 50 ? `; first seen on day ${fmt(first[0])}` : ''}.</p></div>
    <div class="vis"><h2 class="h3">Anatomy</h2>${tis.length ? `<div class="tisbar">${tis.map(([v, i]) => `<span style="flex:${v}" class="t${i}" title="${TIS[i]}"></span>`).join('')}</div><ul class="tl">${tis.map(([v, i]) => `<li><i class="t${i}"></i>${TIS[i]} <b>${(v * 100).toFixed(0)}%</b></li>`).join('')}</ul>` : '<p class="faint">Colonial tissue, not resolved into organs.</p>'}</div>
    <div class="vis"><h2 class="h3">Traits</h2><table class="tt">${[['diet (0 plants · 1 animals)', fmt(s.diet, 2)], ['armour', fmt(s.armour, 2)], ['toxicity', fmt(s.toxic, 2)], ['visual acuity', fmt(s.vision, 2)], ['synapses per brain', fmt(s.syn)], ['mass', `${fmt(s.M, 3)} g`], ...(s.lh ? [['eggs per batch (log)', fmt(s.lh.batch, 2)], ['larval days', fmt(s.lh.pld, 1)], ['clonal spread', fmt(s.lh.clonal, 2)], ['parental care', fmt(s.lh.care, 2)]] : [])].map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table></div>
    <div class="vis"><h2 class="h3">Right now</h2>${modes.length ? `<ul class="modes">${modes.slice(0, 7).map(([m, n]) => `<li><span>${m}</span><i style="width:${(n / mt * 100).toFixed(1)}%"></i><b>${(n / mt * 100).toFixed(0)}%</b></li>`).join('')}</ul>` : '<p class="faint">Sessile: no behavioural modes.</p>'}
      <h2 class="h3" style="margin-top:22px">Lineage</h2><p class="small">${anc.length ? `Descends from ${anc.map(a => `<i>${esc(a.name)}</i>`).join(' ← ')}.` : 'A founding lineage of the tank.'}${kids.length ? ` Gave rise to ${kids.length} daughter lineage${kids.length > 1 ? 's' : ''}.` : ''}</p></div>
  </section>
  <p class="cta2"><a class="btn" href="./">All lineages</a><a class="btn primary" href="../">Watch the tank</a></p>
</main>${foot}
<script type="module">import { sketch } from '../js/bodies.js'; const S = await (await fetch('../data/story.json')).json(); const s = S.species.find(x => x.id === ${s.id});
const c = document.querySelector('.bigglyph'); if (s) sketch(c, s);
const k = document.querySelector('.spark2'), d = JSON.parse(k.dataset.series), DPR = Math.min(2, devicePixelRatio || 1), w = k.width = k.clientWidth * DPR, h = k.height = k.clientHeight * DPR, g = k.getContext('2d');
const t0 = d[0][0], t1 = d[d.length - 1][0], mx = Math.max(1, ...d.map(x => x[1])), X = t => (t - t0) / (t1 - t0 || 1) * w, Y = v => h - 18 * DPR - v / mx * (h - 26 * DPR);
g.beginPath(); d.forEach(([t, v], i) => i ? g.lineTo(X(t), Y(v)) : g.moveTo(X(t), Y(v))); g.lineTo(w, h - 18 * DPR); g.lineTo(0, h - 18 * DPR); g.closePath(); g.fillStyle = '${s.c}33'; g.fill();
g.beginPath(); d.forEach(([t, v], i) => i ? g.lineTo(X(t), Y(v)) : g.moveTo(X(t), Y(v))); g.strokeStyle = '${s.c}'; g.lineWidth = 1.6 * DPR; g.stroke();
g.fillStyle = 'rgba(223,232,230,.62)'; g.font = (10 * DPR) + 'px "JetBrains Mono"'; g.fillText('day ' + t0, 0, h - 4 * DPR); g.textAlign = 'right'; g.fillText('day ' + t1, w, h - 4 * DPR); g.fillText(mx.toLocaleString(), w, 10 * DPR);</script></body></html>`);
}
console.log('field guide:', S.species.length, 'pages');
