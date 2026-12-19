// Secondary pages of the public site: press kit, embed, API docs, sitemap, robots. From site/data/story.json.
// usage: node tools/site-pages.mjs [root] [base url, default https://hc.poyraz.us]
import { readFileSync, writeFileSync, readdirSync, existsSync, copyFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { execSync } from 'node:child_process';
const ROOT = process.argv[2] || new URL('..', import.meta.url).pathname, BASE = process.argv[3] || 'https://hc.poyraz.us';
const S = JSON.parse(readFileSync(join(ROOT, 'site/data/story.json'), 'utf8')), T = S.tank, C = S.code;
const fmt = (v, d = 0) => (+v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
const head = (title, desc, active) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><meta name="description" content="${desc}"><meta name="theme-color" content="#05090b">
<meta property="og:title" content="${title}"><meta property="og:description" content="${desc}"><meta property="og:image" content="${BASE}/media/og.jpg"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="media/favicon.svg" type="image/svg+xml"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@300..800&family=JetBrains+Mono:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="css/site.css"><link rel="stylesheet" href="css/pages.css"></head><body class="page">
<header class="solid"><a class="mark" href="./"><i></i>Halocline</a><nav class="pnav"><a href="./#ch-bodies">The story</a><a href="species/">Field guide</a><a href="gazette.html">Gazette</a><a href="film.html" class="${active === 'film' ? 'on' : ''}">Film</a><a href="press.html" class="${active === 'press' ? 'on' : ''}">Press</a></nav></header>`;
const foot = `<footer><p class="faint small">Halocline is designed, built and run by <a href="https://poyraz.us">Poyraz</a>. Figures from the real tank's save of ${S.built}.</p></footer></body></html>`;
const one = `Halocline is an evolving reef ecosystem simulated from physics, chemistry and genomes, where every body is grown and every brain is evolved.`;
const para = `Halocline is an open-ended evolutionary simulation of a coral reef, written from scratch in JavaScript with no simulation libraries. Light, water flow, carbonate chemistry, the nitrogen cycle and a living sediment are computed on a grid; animals are grown from organ genomes into bodies whose abilities follow from their anatomy, and behave through evolved neural networks. A headless engine has run the tank continuously for ${fmt(T.day)} simulated days and ${T.gen} generations, with nitrogen and phosphorus conserved to within 0.01 %. It is run like a lab: preregistered experiments against controls, and a notebook of ${S.lab.total} entries that keeps the failures.`;
const embedCode = `<iframe src="${BASE}/embed.html" width="640" height="360" style="border:0;border-radius:12px" title="Halocline, a live evolving reef" allow="fullscreen" loading="lazy"></iframe>`;
const stills = existsSync(join(ROOT, 'site/media/stills')) ? readdirSync(join(ROOT, 'site/media/stills')).filter(f => f.endsWith('.jpg')).sort() : [];
// documents: copied into site/media at build time so the site always serves the latest PDFs
const DOCS = [['docs/paper/halocline.pdf', 'halocline-report.pdf', 'Technical report', 'the system, the verification and the record'],
  ['docs/press/lab-notebook.pdf', 'halocline-lab-notebook.pdf', 'Lab notebook', 'every experiment, failures included'],
  ['docs/press/poster-census.pdf', 'halocline-census-poster.pdf', 'Census poster', 'every lineage of the real tank over time, print-ready']];
const docs = DOCS.filter(([src]) => existsSync(join(ROOT, src))).map(([src, dst, name, what]) => {
  copyFileSync(join(ROOT, src), join(ROOT, 'site/media', dst));
  let pages = 0; try { pages = +(execSync(`pdfinfo "${join(ROOT, src)}"`).toString().match(/Pages:\s+(\d+)/) || [])[1] || 0; } catch {}
  const kb = Math.round(statSync(join(ROOT, src)).size / 1024);
  return `<a class="btn" href="media/${dst}">${name} · PDF</a> <small class="faint">${what}${pages ? ` · ${pages} page${pages === 1 ? '' : 's'}` : ''} · ${kb} KB</small><br>`; });
const docsBlock = docs.length ? `<h2>Documents</h2><p style="line-height:2.6">${docs.join('')}</p>` : '';
writeFileSync(join(ROOT, 'site/press.html'), head('Press kit · Halocline', one, 'press') + `
<main class="pmain"><div class="prose"><p class="eyebrow">Press kit</p><h1 class="ph1">Halocline, in brief</h1>
<div class="filmbox"><video controls playsinline preload="metadata" poster="media/pitch-poster.jpg" src="media/pitch-1080.mp4"><track kind="captions" src="media/pitch.vtt" srclang="en" label="English"></video></div>
<p class="faint small">The 60-second pitch. <a href="media/pitch-1080.mp4" download>Download MP4 (1080p)</a> · the full film (5 min 20 s), chapters and transcript: <a href="film.html">Film</a>. Footage recorded from the simulation, frame by frame at 4K; narration and score generated on the same machine.</p>
<h2>One sentence</h2><p>${one}</p>
<h2>One paragraph</h2><p>${para}</p>
<h2>Facts</h2><div class="kv4" style="margin:8px 0 6px"><div><b>${fmt(T.day)}</b><small>simulated days</small></div><div><b>${T.gen}</b><small>generations</small></div><div><b>${fmt(T.animals)}</b><small>animals alive</small></div><div><b>${S.species.length}</b><small>living lineages</small></div><div><b>${fmt(C.loc)}</b><small>lines of code</small></div><div><b>${C.commits}</b><small>commits</small></div><div><b>${S.lab.total}</b><small>lab notebook entries</small></div><div><b>0.01 %</b><small>max internal N, P imbalance</small></div></div>
<h2>Stills</h2></div><div class="stills">${stills.map((f, i) => `<a href="media/stills/${f}" download><img src="media/stills/${f}" width="1280" height="720" alt="Halocline tank still ${i + 1} (download)" loading="lazy"></a>`).join('')}</div><div class="prose">
<p class="faint small">1280 x 720, free to use with credit "Halocline / Poyraz". Click to download.</p>
${docsBlock}<h2>Embed a live tank</h2><p>One line puts a tank on any page. It is simulated in the visitor's browser; nothing is tracked.</p><pre><code>${embedCode.replace(/</g, '&lt;')}</code></pre>
<h2>Mark</h2><p><img src="media/favicon.svg" width="64" height="64" alt="Halocline mark" style="vertical-align:middle;margin-right:14px"> <a href="media/favicon.svg" download>SVG</a> · type: Geist and JetBrains Mono · ink #dfe8e6 on deep water #05090b.</p>
<h2>Contact</h2><p>Poyraz, electrical and computer engineering: <a href="https://poyraz.us">poyraz.us</a>. Commissions: <a href="work.html">work with me</a>.</p></div></main>` + foot);
writeFileSync(join(ROOT, 'site/embed.html'), `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Halocline · live tank</title>
<style>html,body{margin:0;height:100%;background:#04080a;overflow:hidden;font-family:system-ui,sans-serif}iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
a{position:absolute;left:12px;bottom:10px;z-index:2;color:#dfe8e6;font:14px Geist,system-ui,sans-serif;text-decoration:none;opacity:.86;text-shadow:0 1px 6px #000;padding:14px 4px;margin:-14px -4px}a:hover,a:focus-visible{opacity:1}</style></head>
<body><iframe src="tank/showcase.html?embed&lite" title="A live Halocline tank" allow="fullscreen"></iframe><a href="${BASE}" target="_blank" rel="noopener">Halocline · an evolving reef ↗</a></body></html>`);
writeFileSync(join(ROOT, 'site/api.html'), head('Open data · Halocline', 'Read-only JSON feeds of the real Halocline tank.', '') + `
<main class="pmain"><div class="prose"><p class="eyebrow">Open data</p><h1 class="ph1">Read the tank</h1>
<p>Halocline publishes read-only JSON. No keys, no tracking; cache politely (the real tank saves every few minutes).</p>
<h2>Live status</h2><pre><code>GET ${BASE}/live/status.json</code></pre><p>The real tank's latest save: <code>at</code> (ms epoch), <code>day</code>, <code>gen</code>, <code>animals</code>, <code>species</code>, <code>daysPerHour</code>, <code>T</code> (°C), <code>pH</code>, <code>O2</code> (µM). Present only while the owner runs the live feed.</p>
<h2>Story data</h2><pre><code>GET ${BASE}/data/story.json</code></pre><p>Everything the site is drawn from: <code>tank</code> (headline numbers), <code>species</code> (traits, tissues, behaviour mix, body plan), <code>phylo</code> (lineage tree), <code>pop</code> (census history), <code>chem</code> (water chemistry history), <code>brain</code> (the evolved network of one animal: <code>src</code>, <code>dst</code>, <code>w</code>), <code>lab</code> (tests and the notebook), <code>code</code> (repository statistics).</p>
<h2>Gazette</h2><pre><code>GET ${BASE}/data/gazette.json</code></pre><p>The latest automatically written edition: <code>stories[]</code> with <code>k</code> (kind), <code>h</code> (headline), <code>p</code> (paragraph).</p>
<h2>Example</h2><pre><code>const s = await (await fetch('${BASE}/data/story.json')).json();
console.log(\`Day \${s.tank.day}: \${s.tank.animals} animals in \${s.species.length} lineages\`);</code></pre>
<p class="faint">Data is free to use with credit "Halocline / Poyraz".</p></div></main>` + foot);
// Work page: the commercial path from the showcase
writeFileSync(join(ROOT, 'site/work.html'), head('Work with me · Halocline', 'Interactive simulations, scroll-driven stories and live data sites, built to order by the maker of Halocline.', 'work') + `
<main class="pmain"><div class="prose"><p class="eyebrow">Work with me</p><h1 class="ph1">Sites that feel alive</h1>
<p>Halocline is a narrated story, a live simulation and an open data service in one static site. I build the same kind
of thing for other people: research labs, technical startups, museums and data teams who need a page people
remember and share.</p>
<h2>What I build</h2>
<div class="offer"><div><h3>Story page</h3><p>One scroll-driven page from your research or data: charts that build as you read, optional narration, a share card.</p></div>
<div><h3>Live visual</h3><p>A WebGL or canvas view of your system, simulation, network or map, embedded in your site and fed by your data.</p></div>
<div><h3>Lab or exhibit site</h3><p>Several pages with a live data feed, dashboards, a public API page and a film, like this one.</p></div></div>
<h2>How it works</h2><p>Fixed scope and price agreed up front, two rounds of changes, and you own the source at the end. A first call is
free: send me what you have and I will come back with a one-page plan.</p>
<h2>Why me</h2><div class="kv4" style="margin:8px 0 6px"><div><b>${fmt(C.loc)}</b><small>lines of code in Halocline, no frameworks</small></div><div><b>${fmt(T.day)}</b><small>days the simulation has run</small></div><div><b>3:24</b><small>film made on the same machine</small></div><div><b>${S.lab.total}</b><small>logged experiments</small></div></div>
<p>I study electrical and computer engineering at Carnegie Mellon and build hardware and software end to end.</p>
<h2>Get in touch</h2><p><a class="btn" href="https://poyraz.us">poyraz.us</a></p></div></main>` + foot);
const urls = ['', 'species/', 'gazette.html', 'press.html', 'api.html', 'work.html', 'ambient.html', 'reproduce.html', ...['tests.html'].filter(f => existsSync(join(ROOT, 'site', f))), ...readdirSync(join(ROOT, 'site/species')).filter(f => f !== 'index.html').map(f => 'species/' + f)];
writeFileSync(join(ROOT, 'site/sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${BASE}/${u}</loc><lastmod>${S.built}</lastmod></url>`).join('\n')}\n</urlset>\n`);
writeFileSync(join(ROOT, 'site/robots.txt'), `User-agent: *\nAllow: /\nDisallow: /tank/\nSitemap: ${BASE}/sitemap.xml\n`);
console.log('pages: press, embed, api, work, sitemap (' + urls.length + ' urls), robots');
