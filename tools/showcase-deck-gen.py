import json, math, os
from PIL import Image
S = '/tmp/claude-1000/s/190594042181/scratchpad/'
OUT = S + 'deck/project/slides/'
FIG = S + 'fig/'
os.makedirs(FIG, exist_ok=True)
d = json.load(open(S + 'sdata.json'))
uv = json.load(open(S + 'uv.json'))
NX, NY = d['NX'], d['NY']
solid = d['solid']
# orientation: put the row with most solid cells at the bottom
top_solid = sum(solid[:NX]); bot_solid = sum(solid[(NY - 1) * NX:])
FLIP = top_solid > bot_solid   # True: row 0 is the bottom -> flip vertically for display
def rowmap(j): return NY - 1 - j if FLIP else j

def hexrgb(h): h = h.lstrip('#'); return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))
def cmap(stops):
    cs = [hexrgb(s) for s in stops]
    def f(t):
        t = min(1, max(0, t)) * (len(cs) - 1); i = min(int(t), len(cs) - 2); u = t - i
        return tuple(round(cs[i][k] * (1 - u) + cs[i + 1][k] * u) for k in range(3))
    return f
CM = {
 'magma': ['#000004', '#3b0f70', '#8c2981', '#de4968', '#fe9f6d', '#fcfdbf'],
 'viridis': ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'],
 'cividis': ['#00204c', '#31446b', '#666970', '#958f78', '#cbba69', '#ffea46'],
 'greens': ['#08160e', '#1d4a2b', '#4f8a4a', '#a9cc8d', '#eef5c8'],
 'plasma': ['#0d0887', '#6a00a8', '#b12a90', '#e16462', '#fca636', '#f0f921'],
 'teal': ['#06161a', '#123f45', '#2d7f80', '#7fcfc4', '#e3fff8'],
}
def pct(vals, p):
    v = sorted(vals); return v[min(len(v) - 1, max(0, int(p * (len(v) - 1))))]
def heat(name, arr, cm, W=1040, H=488, lo=None, hi=None):
    water = [arr[c] for c in range(NX * NY) if not solid[c]]
    lo = pct(water, 0.02) if lo is None else lo; hi = pct(water, 0.98) if hi is None else hi
    f = cmap(CM[cm]); im = Image.new('RGB', (NX, NY))
    for j in range(NY):
        for i in range(NX):
            c = i + j * NX
            im.putpixel((i, rowmap(j)), (14, 22, 25) if solid[c] else f((arr[c] - lo) / ((hi - lo) or 1)))
    im = im.resize((W, H), Image.BICUBIC); im.save(FIG + name + '.png')
    return lo, hi
def bar_grad(cm):  # css linear gradient for a colorbar
    st = CM[cm]; return 'linear-gradient(90deg,' + ','.join(st) + ')'

F = d['fields']
FIELDS = [('T', 'Temperature', '°C', 'magma', F['T'], 2), ('O2', 'Dissolved O₂', 'µM', 'viridis', F['O2'], 0), ('pH', 'pH · total scale', '', 'cividis', F['pH'], 3),
          ('NO3', 'Nitrate', 'µM', 'greens', F['NO3'], 0), ('speed', 'Flow speed', 'cm/s', 'plasma', F['speed'], 1), ('BAC', 'Bacterioplankton', 'µM C', 'teal', F['BAC'], 1)]
ranges = {}
for k, lab, u, cm, arr, dp in FIELDS: ranges[k] = heat('f-' + k, arr, cm)
heat('cover', F['speed'], 'plasma', 1920, 900)
water = [c for c in range(NX * NY) if not solid[c]]
mean = lambda k: sum(F[k][c] for c in water) / len(water)

# ---------- shared html bits
def head(eyebrow, title):
    return f'<p class="eyebrow r1">{eyebrow}</p>\n<h2 class="title r1">{title}</h2>\n'
def fh(label, value='', col=None):
    return f'<div class="fh"><p class="plabel">{label}</p><p class="pval"{f" style=\"color:{col}\"" if col else ""}>{value}</p></div>'
def write(id, html):
    open(OUT + id + '.html', 'w').write(html)
def svgsize(s, name):
    n = len(s.encode()); assert n < 52000, (name, n); return s
TX = lambda x, y, s, size=22, fill='#8FA3A7', anchor='start', extra='': f'<text x="{x:.0f}" y="{y:.0f}" fill="{fill}" font-size="{size}" font-family="IBM Plex Mono, Menlo, monospace" text-anchor="{anchor}" {extra}>{s}</text>'
TI = lambda x, y, s, size=22, fill='#DCE6E4', anchor='start': f'<text x="{x:.0f}" y="{y:.0f}" fill="{fill}" font-size="{size}" font-family="IBM Plex Serif, Georgia, serif" font-style="italic" text-anchor="{anchor}">{s}</text>'
spname = {s['sp']: s['name'] for s in d['species']}
spname.update({p['id']: p['name'] for p in d['phylo']})
TISCOL = ['#E8AB84', '#C9B08A', '#6F8288', '#E3B3C8', '#E7D48C', '#A9CC8D', '#8FC1D8', '#7FCFC4', '#C8A2E0', '#93D1A0', '#A3B8EF', '#FF6B4A']
TISNAME = ['Muscle', 'Mineral', 'Epithelium', 'Chromatophore', 'Photoreceptor', 'Chemoreceptor', 'Mechanoreceptor', 'Cilia', 'Gland', 'Symbiont', 'Lining', 'Nerve']

# ================= 1 COVER: live flow particles over the real flow field
# downsample u,v to 48 x 23 (display orientation, y down)
GW, GH = 48, 23
U = []; V = []
for gj in range(GH):
    for gi in range(GW):
        su = sv = n = 0
        for dj in range(2):
            for di in range(2):
                i, jd = gi * 2 + di, gj * 2 + dj
                if i >= NX or jd >= NY: continue
                j = NY - 1 - jd if FLIP else jd    # display row -> model row
                c = i + j * NX
                if solid[c]: continue
                su += uv['u'][c]; sv += uv['v'][c]; n += 1
        U.append(round(su / n * 100, 1) if n else 0); V.append(round((-sv if FLIP else sv) / n * 100, 1) if n else 0)
SOL = ''.join('1' if all(solid[(gi * 2 + di) + ((NY - 1 - (gj * 2 + dj)) if FLIP else (gj * 2 + dj)) * NX] for di in range(2) for dj in range(2) if gi * 2 + di < NX and gj * 2 + dj < NY) else '0' for gj in range(GH) for gi in range(GW))
embed = f'''<!doctype html><html><body style="margin:0;background:transparent;overflow:hidden"><canvas id="c"></canvas><script>
const W=1920,H=900,GW={GW},GH={GH},U={json.dumps(U)},V={json.dumps(V)},S="{SOL}";
const c=document.getElementById('c');c.width=W;c.height=H;const x=c.getContext('2d');
const sx=W/GW,sy=H/GH;
function f(px,py){{const i=Math.min(GW-1,Math.max(0,px/sx|0)),j=Math.min(GH-1,Math.max(0,py/sy|0)),k=j*GW+i;return [U[k],V[k],S[k]==='1'];}}
let P=[];function sp(){{let px,py;do{{px=Math.random()*W;py=Math.random()*H;}}while(f(px,py)[2]);return {{x:px,y:py,a:Math.random()*120|0}};}}
for(let i=0;i<1600;i++)P.push(sp());
function step(){{x.globalCompositeOperation='destination-out';x.fillStyle='rgba(0,0,0,0.06)';x.fillRect(0,0,W,H);x.globalCompositeOperation='source-over';
for(const p of P){{const [u,v,s]=f(p.x,p.y);const sp2=Math.hypot(u,v);const nx=p.x+u*1.6,ny=p.y+v*1.6;
x.strokeStyle=sp2>3?'rgba(255,140,110,0.55)':'rgba(127,207,196,0.45)';x.lineWidth=1.4;x.beginPath();x.moveTo(p.x,p.y);x.lineTo(nx,ny);x.stroke();
p.x=nx;p.y=ny;p.a++;if(s||p.a>160||p.x<0||p.x>W||p.y<0||p.y>H||sp2<0.05&&Math.random()<0.02)Object.assign(p,sp());}}requestAnimationFrame(step);}}step();
</script></body></html>'''
assert len(embed.encode()) < 16000, len(embed.encode())
write('cover', f'''<section id="cover" data-transition="fade" style="padding:0;background:#05090B">
<img src="FIG:cover" alt="Flow speed field of the live tank, a 96 by 45 cell hydrodynamic section, rock silhouettes in black" class="fd" style="position:absolute;left:0;top:90px;width:1920px;height:900px;object-fit:cover;opacity:.34">
<x-embed style="position:absolute;left:0;top:90px;width:1920px;height:900px">{embed}</x-embed>
<div style="position:absolute;left:0;top:0;width:1920px;height:1080px;background:linear-gradient(90deg,rgba(5,9,11,.96) 0%,rgba(5,9,11,.8) 34%,rgba(5,9,11,.1) 68%,rgba(5,9,11,0) 100%)"></div>
<div style="position:absolute;left:128px;top:128px;width:1000px;display:flex;flex-direction:column">
<p class="eyebrow r1">An evolving reef · built from physics</p>
<h1 class="r2" style="font-size:160px;font-weight:300;letter-spacing:-.04em;line-height:1;margin-top:40px;color:#DCE6E4">Halocline</h1>
<p class="r3" style="font-size:40px;line-height:1.3;color:#DCE6E4;margin-top:40px;width:900px">A living ocean in a box, where genes grow bodies, bodies obey physics, and evolution writes everything else.</p>
<p class="r4" style="font-size:28px;color:#8FA3A7;margin-top:36px">A project by Poyraz</p>
</div>
<div class="r5" style="position:absolute;left:128px;bottom:96px;width:1300px;display:flex;gap:48px;font-family:'IBM Plex Mono','Courier New',monospace;font-size:24px;letter-spacing:.1em;color:#DCE6E4">
<span><span style="color:#FF6B4A">●</span> LIVE</span><span>DAY {int(d["day"])}</span><span>GEN 55</span><span>520 ANIMALS</span><span>17 SPECIES</span><span style="color:#8FA3A7">FLOW FIELD · REAL</span>
</div>
<p class="r5" style="position:absolute;right:128px;bottom:96px;width:420px;text-align:right;font-family:'IBM Plex Mono','Courier New',monospace;font-size:24px;color:#8FA3A7">u, v from the solver · day {d["day"]:.1f}</p>
<aside>Background: the tank’s real water velocity field at day {d["day"]:.0f}, exported from the engine. The moving streaks are particles carried by that flow: the pump jet, the airstone plume and the eddies behind the rockwork.</aside>
</section>''')

# ================= 2 LAWS + nutrient cycle diagram
pools = [('LIGHT', '#E7D48C', 'PAR · LED'), ('PHYTO', '#93D1A0', 'C fixation'), ('ZOO', '#8FC1D8', 'grazers'), ('ANIMALS', '#FF6B4A', '520 · 17 spp'),
         ('DETRITUS', '#C9B08A', 'faeces · corpses'), ('BACTERIA', '#7FCFC4', f'{mean("BAC"):.1f} µM C'), ('NUTRIENTS', '#A9CC8D', f'NO₃ {mean("NO3"):.0f} µM')]
cx, cy, R = 430, 340, 250
svg = [f'<svg viewBox="0 0 860 670" width="860" height="670" aria-label="Closed nutrient cycle of the tank: light, phytoplankton, zooplankton, animals, detritus, bacteria, nutrients, back to phytoplankton">']
svg.append(f'<circle cx="{cx}" cy="{cy}" r="{R}" fill="none" stroke="#1D2B31" stroke-width="2"/>')
svg.append(f'<circle cx="{cx}" cy="{cy}" r="{R}" fill="none" stroke="#7FCFC4" stroke-width="3" stroke-dasharray="6 22" opacity=".8"><animateTransform attributeName="transform" type="rotate" from="0 {cx} {cy}" to="360 {cx} {cy}" dur="60s" repeatCount="indefinite"/></circle>')
for r2 in (90, 150):
    svg.append(f'<circle cx="{cx}" cy="{cy}" r="{r2}" fill="none" stroke="#16242A" stroke-width="1.5"/>')
for k, (n, col, sub) in enumerate(pools):
    a = -math.pi / 2 + k * 2 * math.pi / len(pools); x, y = cx + R * math.cos(a), cy + R * math.sin(a)
    svg.append(f'<line x1="{cx}" y1="{cy}" x2="{x:.0f}" y2="{y:.0f}" stroke="#16242A" stroke-width="1.5"/>')
    svg.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="40" fill="#0A1114" stroke="{col}" stroke-width="3"/><circle cx="{x:.0f}" cy="{y:.0f}" r="10" fill="{col}"/>')
    lx = x + (62 if math.cos(a) > 0.2 else -62 if math.cos(a) < -0.2 else 0); anc = 'start' if math.cos(a) > 0.2 else 'end' if math.cos(a) < -0.2 else 'middle'
    ly = y + (-58 if math.sin(a) < -0.9 else 66 if math.sin(a) > 0.9 else 0)
    svg.append(TX(lx, ly - 4, n, 22, col, anc, 'letter-spacing="2"') + TX(lx, ly + 24, sub, 20, '#8FA3A7', anc))
svg.append(TX(cx, cy - 8, 'N · P · C', 26, '#DCE6E4', 'middle') + TX(cx, cy + 26, 'LEAK 0.000 %', 20, '#7FCFC4', 'middle'))
svg.append('</svg>')
write('laws', f'''<section id="laws" class="alt" data-transition="fade">
{head('FIG 01 · The three laws', 'Every rule answers to <b>three principles</b>.')}
<div style="display:grid;grid-template-columns:1fr 860px;gap:64px;margin-top:24px;flex:1;align-items:center">
<div style="display:flex;flex-direction:column">
<div class="law r2"><p class="lnum" style="color:#7FCFC4">I</p><div><h3>Nothing scripted</h3><p>No “if crab”, no behaviour modes, no signal dictionary. Labels like “eye” are computed afterwards and never fed back.</p></div></div>
<div class="law r3"><p class="lnum" style="color:#E7D48C">II</p><div><h3>Nothing free</h3><p>Every gram of tissue and every neuron costs energy, paid out as real CO₂, ammonia and phosphate.</p></div></div>
<div class="law r4"><p class="lnum" style="color:#FF6B4A">III</p><div><h3>Everything measured</h3><p>Each layer is tested against published biology with a null control: 3 of 5 seeds, never in the control.</p></div></div>
</div>
<div class="r3">{svgsize(''.join(svg), 'laws')}</div>
</div>
<aside>The ring is the tank’s closed matter cycle. Every arrow is a modelled flux, and the audit shows nitrogen and phosphorus leak 0.000 percent per day inside it.</aside>
</section>''')

# ================= 3 NUMBERS + rank abundance
sp = d['species']; mx = max(s['n'] for s in sp)
rows = []
H3 = 30 * len(sp) + 16
svg = [f'<svg viewBox="0 0 900 {H3}" width="900" height="{H3}" aria-label="Rank abundance of the 17 living species, from Lysmatella pellucida with 239 individuals to three species with 3">']
for k, s in enumerate(sp):
    y = 8 + k * 30; w = 380 * math.log10(1 + s['n']) / math.log10(1 + mx)
    col = 'rgb(%d,%d,%d)' % tuple(int(255 * c) for c in s['color']) if s.get('color') else '#7FCFC4'
    svg.append(TI(330, y + 21, s['name'], 21, '#DCE6E4', 'end'))
    svg.append(f'<rect x="350" y="{y + 6}" width="{w:.0f}" height="20" rx="2" fill="{col}" opacity=".9"/>')
    svg.append(TX(360 + w, y + 23, f"{s['n']}", 20, '#DCE6E4') + TX(890, y + 23, f"{s['M']:.2g} g", 20, '#8FA3A7', 'end'))
svg.append('</svg>')
write('numbers', f'''<section id="numbers" data-transition="fade">
{head('FIG 02 · Live census, day ' + str(int(d['day'])), 'The tank has been evolving <b>without a pause</b>.')}
<div style="display:grid;grid-template-columns:640px 1fr;gap:64px;margin-top:48px;flex:1">
<div class="kgrid">
<div class="kc r2"><p class="kn">{int(d['day']):,}</p><p class="kl">Simulated days</p></div>
<div class="kc r2"><p class="kn">55</p><p class="kl">Generations</p></div>
<div class="kc r3"><p class="kn" style="color:#7FCFC4">520</p><p class="kl">Animals alive</p></div>
<div class="kc r3"><p class="kn" style="color:#FF6B4A">17</p><p class="kl">Species</p></div>
<div class="kc r4"><p class="kn" style="color:#E7D48C">244</p><p class="kl">Diploid loci</p></div>
<div class="kc r4"><p class="kn" style="color:#C8A2E0">30</p><p class="kl">Organ types · 3 new</p></div>
</div>
<div class="fig r3" style="border-top-color:#FF6B4A">
{fh('Rank abundance · log scale', 'n · mean mass')}
<div style="margin-top:12px">{svgsize(''.join(svg), 'numbers')}</div>
</div>
</div>
<aside>Read from the running engine. Bar colours are each species’ own registry colour. Two invertebrate species, a shrimp and a polychaete worm, dominate; corals, sponges and fish hold small populations.</aside>
</section>''')

# ================= 4 WORLD: six real fields
cells = []
for i, (k, lab, u, cm, arr, dp) in enumerate(FIELDS):
    lo, hi = ranges[k]
    cells.append(f'''<div class="fig r{2 + i // 3}" style="padding:20px 22px 18px">
{fh(lab, u)}
<img src="FIG:f-{k}" alt="{lab} field across the tank section, {lo:.{dp}f} to {hi:.{dp}f} {u}" style="width:400px;height:188px;object-fit:cover;border-radius:3px;margin-top:10px">
<div style="height:8px;border-radius:2px;margin-top:12px;background:{bar_grad(cm)}"></div>
<div class="cbl"><span>{lo:.{dp}f}</span><span>{hi:.{dp}f}</span></div>
</div>''')
write('stack', f'''<section id="stack" class="alt" data-transition="fade">
{head('FIG 03 · The world, solved', 'A 3.0 × 1.4 × 0.9 m reef, <b>field by field</b>.')}
<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin-top:20px">
{''.join(cells)}
</div>
<aside>Six of the seventeen advected fields, exported at day {d["day"]:.0f}. Stable-fluids hydrodynamics on a 96 by 45 grid carries heat, oxygen, carbonate chemistry, nutrients and plankton. The black shapes are rockwork. Note the oxygen-poor, nitrate-rich pockets in the lee of the rocks, which are where detritus settles.</aside>
</section>''')

# ================= 5 DIEL
dl = d['diel']; hrs = [x['h'] for x in dl]
series = [('O2', 'Dissolved O₂', 'µM', '#7FCFC4', 0), ('pH', 'pH', '', '#A3B8EF', 2), ('pCO2', 'pCO₂', 'µatm', '#E8AB84', 0), ('omega', 'Ω aragonite', '', '#E7D48C', 2)]
W5, H5 = 1100, 560; X0, X1, Y0, Y1 = 40, 1040, 30, 520
X = lambda h: X0 + (h - hrs[0]) / (hrs[-1] - hrs[0]) * (X1 - X0)
svg = [f'<svg viewBox="0 0 {W5} {H5}" width="{W5}" height="{H5}" aria-label="Diel cycle over 24 simulated hours: oxygen, pH and aragonite saturation rise while the lights are on and fall at night; pCO2 does the opposite">']
# light period: where O2 increases
on = [dl[i + 1]['O2'] - dl[i]['O2'] > 0.4 for i in range(len(dl) - 1)]
k = 0
while k < len(on):
    if on[k]:
        j = k
        while j < len(on) and on[j]: j += 1
        svg.append(f'<rect x="{X(hrs[k]):.0f}" y="{Y0}" width="{X(hrs[j]) - X(hrs[k]):.0f}" height="{Y1 - Y0}" fill="#E7D48C" opacity=".07"/>')
        svg.append(TX(X(hrs[k]) + 12, Y0 + 30, 'NET PHOTOSYNTHESIS', 18, '#E7D48C'))
        k = j
    k += 1
for g in range(5): yy = Y0 + g * (Y1 - Y0) / 4; svg.append(f'<line x1="{X0}" x2="{X1}" y1="{yy:.0f}" y2="{yy:.0f}" stroke="#1D2B31" stroke-width="1.5"/>')
stats = []
for key, lab, u, col, dp in series:
    v = [x[key] for x in dl]; lo, hi = min(v), max(v); pad = (hi - lo) * 0.12 or 1
    Y = lambda q: Y1 - (q - lo + pad) / (hi - lo + 2 * pad) * (Y1 - Y0)
    pts = ' '.join(f'{X(h):.0f},{Y(q):.0f}' for h, q in zip(hrs, v))
    svg.append(f'<polyline points="{pts}" fill="none" stroke="{col}" stroke-width="{5 if key == "O2" else 3.5}" stroke-linejoin="round" opacity="{1 if key == "O2" else .9}"/>')
    stats.append((lab, u, col, lo, hi, dp))
for h in range(0, 25, 6):
    clock = (dl[0]['hour'] + h) % 24
    svg.append(TX(X(hrs[0] + h), H5 - 8, f'{int(clock):02d}:{int((clock % 1) * 60):02d}', 20, '#8FA3A7', 'middle'))
svg.append('</svg>')
rws = ''.join(f'<div class="row"><span class="k"><span class="dot" style="background:{c}"></span>{l}</span><span class="v">{lo:.{dp}f} – {hi:.{dp}f}<span class="u"> {u}</span></span></div>' for l, u, c, lo, hi, dp in stats)
write('diel', f'''<section id="diel" data-transition="fade">
{head('FIG 04 · Diel cycle · 24 h · whole tank', 'The tank <b>breathes</b>, once a day.')}
<div style="display:grid;grid-template-columns:1100px 1fr;gap:48px;margin-top:40px;flex:1">
<div class="fig r2" style="border-top-color:#7FCFC4">{fh('Normalised · each series to its own range', 'shaded: O₂ rising')}<div style="margin-top:10px">{svgsize(''.join(svg), 'diel')}</div></div>
<div class="fig r3" style="border-top-color:#A3B8EF">{fh('Daily swing', 'min – max')}<div style="margin-top:8px">{rws}</div>
<p class="note">Photosynthesis by plankton, seagrass and coral symbionts pulls CO₂ out by day; respiration of every animal and microbe puts it back at night. The carbonate system follows: pH, pCO₂ and aragonite saturation swing together.</p></div>
</div>
<aside>A 24-hour run on a copy of the live tank, sampled every half hour. Nothing in the code says “the tank should oscillate”: the cycle emerges from the light schedule acting on photosynthesising organisms and the full carbonate chemistry.</aside>
</section>''')

# ================= 6 LEDGER (bacteria calibrations)
before = [44.22, 53.68, 30.32, 19.37, 36.02, 65.37, 48.18, 33.14, 23.94, 15.67, 13.57]
crash = [44.22, 18.12, 4.09, 0.88, 0.23, 0.10, 0.06, 0.05, 0.05, 0.04, 0.04]
fix = [9.89, 8.13, 15.68, 10.74, 6.80, 4.90, 3.27, 3.42, 4.75, 7.13, 10.22]
X6 = lambda i: 90 + i * 2 * 44; Y6 = lambda v: 470 - (math.log10(v) + 2) * 107.5
pts = lambda a: ' '.join(f'{X6(i):.0f},{Y6(v):.0f}' for i, v in enumerate(a))
svg = ['<svg viewBox="0 0 1000 530" width="1000" height="530" aria-label="Bacterioplankton over 20 days, log scale: old model 14 to 65, first fix collapses to 0.04, recalibrated stays between 3 and 16 micromolar carbon">']
for e in range(-2, 3):
    svg.append(f'<line x1="90" x2="970" y1="{Y6(10 ** e):.0f}" y2="{Y6(10 ** e):.0f}" stroke="#1D2B31" stroke-width="2"/>' + TX(72, Y6(10 ** e) + 8, ['0.01', '0.1', '1', '10', '100'][e + 2], 20, '#8FA3A7', 'end'))
for i in (0, 5, 10): svg.append(TX(X6(i), 512, str(2 * i) + ' d', 20, '#8FA3A7', 'middle'))
svg.append(f'<rect x="90" y="{Y6(16):.0f}" width="880" height="{Y6(3) - Y6(16):.0f}" fill="#7FCFC4" opacity=".07"/>')
svg.append(f'<polyline points="{pts(before)}" fill="none" stroke="#E8AB84" stroke-width="4" stroke-linejoin="round"/>')
svg.append(f'<polyline points="{pts(crash)}" fill="none" stroke="#8FA3A7" stroke-width="4" stroke-dasharray="10 8"/>')
svg.append(f'<polyline points="{pts(fix)}" fill="none" stroke="#7FCFC4" stroke-width="6" stroke-linejoin="round"/><circle cx="{X6(10)}" cy="{Y6(10.22):.0f}" r="8" fill="#7FCFC4"/></svg>')
write('ledger', f'''<section id="ledger" class="alt" data-transition="fade">
{head('FIG 05 · Closed ledger · microbial loop', 'Not one atom of nitrogen <b>appears from nowhere</b>.')}
<div style="display:grid;grid-template-columns:560px 1fr;gap:48px;margin-top:40px;flex:1">
<div class="fig r2" style="border-top-color:#A9CC8D">{fh('Mass balance audit', '2 sim days')}
<div class="row"><span class="k"><span class="dot" style="background:#A9CC8D"></span>Nitrogen non-conservation</span><span class="v">0.000 %</span></div>
<div class="row"><span class="k"><span class="dot" style="background:#E3B3C8"></span>Phosphorus non-conservation</span><span class="v">0.000 %</span></div>
<div class="row"><span class="k"><span class="dot" style="background:#C8A2E0"></span>Stoichiometry</span><span class="v">106 : 16 : 1</span></div>
<div class="row"><span class="k"><span class="dot" style="background:#7FCFC4"></span>Bacterial growth</span><span class="v">1.2 d⁻¹</span></div>
<div class="row"><span class="k"><span class="dot" style="background:#E8AB84"></span>Filter clearance fix</span><span class="v">÷ 5.6</span></div>
<p class="note">Water, sediment, microbes, plants, every animal, egg, corpse and pellet are summed. Only real boundaries change the totals: feeding, water changes, burial, denitrification.</p></div>
<div class="fig r3" style="border-top-color:#7FCFC4">{fh('Bacterioplankton · <span style="text-transform:none">µM</span> C · log · 20 d', 'three calibrations')}
<div style="margin-top:8px">{svgsize(''.join(svg), 'ledger')}</div>
<div class="legend"><span><span class="dot" style="background:#E8AB84"></span>Old model 14–65</span><span><span class="dot" style="background:#8FA3A7"></span>Bacterivory alone: crash</span><span style="color:#DCE6E4"><span class="dot" style="background:#7FCFC4"></span>Recalibrated: stable 3–16</span></div></div>
</div>
<aside>Found and fixed today: Riisgård’s clearance law is per dry gram but was applied to wet mass, so filter feeders cleared water 5.6 times too fast; bacteria grew 3 to 4 times too slowly. With growth recalibrated to about 1.2 per day, sponges and sea squirts can eat bacteria and the loop holds.</aside>
</section>''')

# ================= 7 GENOME strips
fo = d['focal']; ga, gb = fo['genome']
GC = {'axis': '#E7D48C', 'org': '#E3B3C8', 'mod': '#E3B3C8', 'hox': '#8FC1D8', 'node': '#C8A2E0', 'conn': '#A9CC8D'}
ids = sorted(set(g['id'] for g in ga) | set(g['id'] for g in gb)); pos = {i: k for k, i in enumerate(ids)}
W7 = 1600; cw = W7 / len(ids)
svg = [f'<svg viewBox="0 0 {W7} 290" width="{W7}" height="290" aria-label="Both haplotypes of a Nereidella flammea genome, {len(ids)} genes aligned by innovation id, coloured by gene type">']
for r, (h, lab) in enumerate(((ga, 'a'), (gb, 'b'))):
    y = 20 + r * 130; m = {g['id']: g for g in h}
    for i in ids:
        x = pos[i] * cw
        if i in m:
            g = m[i]; col = GC.get(g['t'], '#8FA3A7')
            if g['on']: svg.append(f'<rect x="{x + 1:.1f}" y="{y}" width="{max(1, cw - 2):.1f}" height="96" fill="{col}"/>')
            else: svg.append(f'<rect x="{x + 1.5:.1f}" y="{y + 1}" width="{max(1, cw - 3):.1f}" height="94" fill="none" stroke="{col}" stroke-width="1.5"/>')
# heterozygosity ticks
sa = {g['id'] for g in ga}; sb = {g['id'] for g in gb}
for i in ids:
    if (i in sa) != (i in sb): svg.append(f'<rect x="{pos[i] * cw:.1f}" y="124" width="{max(2, cw - 1):.1f}" height="8" fill="#E8B04A"/>')
svg.append(f'<rect x="0" y="282" width="{W7}" height="2" fill="#1D2B31"/>')
svg.append('</svg>')
cnt = lambda h, t: sum(1 for g in h if g['t'] == t)
het = len(sa ^ sb)
write('genome', f'''<section id="genome" data-transition="fade">
{head('FIG 06 · Developmental genome · ' + fo['name'], 'Two copies of every gene, <b>like ours</b>.')}
<div class="fig r2" style="margin-top:40px;border-top-color:#E3B3C8">{fh('<span class="sp" style="text-transform:none;letter-spacing:0">' + fo['name'] + '</span> · haplotype a (top) · b (bottom)', f'{len(ga)} | {len(gb)} genes')}
<div style="margin-top:16px">{svgsize(''.join(svg), 'genome')}</div><div class="legend"><span><span class="dot" style="background:#E7D48C"></span>Axis</span><span><span class="dot" style="background:#E3B3C8"></span>Organ</span><span><span class="dot" style="background:#8FC1D8"></span>Hox</span><span><span class="dot" style="background:#C8A2E0"></span>Neuron</span><span><span class="dot" style="background:#A9CC8D"></span>Synapse</span><span><span class="dot" style="background:#E8B04A"></span>One strand only</span><span>hollow = silenced</span></div></div>
<div style="display:grid;grid-template-columns:repeat(5,1fr);gap:0;margin-top:28px;border-top:1px solid #1D2B31" class="r3">
<div class="gs"><p class="gn" style="color:#E3B3C8">{cnt(ga, 'org') + cnt(ga, 'mod')}</p><p class="gl">Organ genes</p></div>
<div class="gs"><p class="gn" style="color:#C8A2E0">{cnt(ga, 'node')}</p><p class="gl">Neuron genes</p></div>
<div class="gs"><p class="gn" style="color:#A9CC8D">{cnt(ga, 'conn')}</p><p class="gl">Synapse genes</p></div>
<div class="gs"><p class="gn" style="color:#E8B04A">{het}</p><p class="gl">On one strand only</p></div>
<div class="gs"><p class="gn">244</p><p class="gl">Quantitative loci</p></div>
</div>
<aside>A real genome from the live tank: the polychaete worm Nereidella flammea, {fo["L"]:.0f} mm. Genes are aligned by innovation number, as in NEAT, so duplications and new genes keep their identity. Amber ticks mark genes present on one haplotype only. Eggs and sperm are made by meiosis with Poisson crossovers.</aside>
</section>''')

# ================= 8 TISSUE MATRIX
rows8 = sp
W8, RH = 1664, 33
H8 = 70 + RH * len(rows8)
svg = [f'<svg viewBox="0 0 {W8} {H8}" width="{W8}" height="{H8}" aria-label="Tissue composition by volume of all 17 living species across the 12 tissues">']
C0, CW8 = 400, 88
for t in range(12):
    x = C0 + t * CW8 + CW8 / 2
    svg.append(TX(x, 26, ['MUS', 'MIN', 'EPI', 'CHR', 'PHO', 'CHE', 'MEC', 'CIL', 'GLA', 'SYM', 'LIN', 'NRV'][t], 22, TISCOL[t], 'middle'))
    svg.append(f'<rect x="{x - 30:.0f}" y="38" width="60" height="3" fill="{TISCOL[t]}"/>')
svg.append(TX(C0 + 12 * CW8 + 30, 26, 'MASS', 22, '#8FA3A7') + TX(W8, 26, 'DIET', 22, '#8FA3A7', 'end'))
for r, s in enumerate(rows8):
    y = 60 + r * RH
    if r % 2 == 0: svg.append(f'<rect x="0" y="{y - 4}" width="{W8}" height="{RH}" fill="#0F1A1E"/>')
    svg.append(TI(C0 - 24, y + 20, s['name'], 21, '#DCE6E4', 'end'))
    for t in range(12):
        v = s['tissue'][t]
        if v <= 0.001: svg.append(f'<circle cx="{C0 + t * CW8 + CW8 / 2:.0f}" cy="{y + 13}" r="1.5" fill="#33444A"/>'); continue
        rr = 3 + 13 * math.sqrt(v / 0.75)
        svg.append(f'<circle cx="{C0 + t * CW8 + CW8 / 2:.0f}" cy="{y + 13}" r="{rr:.1f}" fill="{TISCOL[t]}" opacity="{0.35 + 0.65 * min(1, v * 3):.2f}"/>')
    svg.append(TX(C0 + 12 * CW8 + 30, y + 20, f"{s['M']:.3g} g", 20, '#DCE6E4'))
    dw = 110 * s['diet']; svg.append(f'<rect x="{W8 - 110}" y="{y + 8}" width="110" height="10" fill="#16242A"/><rect x="{W8 - 110}" y="{y + 8}" width="{dw:.0f}" height="10" fill="#FF6B4A"/>')
svg.append('</svg>')
write('tissues', f'''<section id="tissues" class="alt" data-transition="fade">
{head('FIG 07 · Body chemistry of 17 species', 'Twelve tissues. <b>Every body is a recipe of them.</b>')}
<div class="fig r2" style="margin-top:36px;border-top-color:#E7D48C;padding:22px 0 14px">{svgsize(''.join(svg), 'tissues')}</div>
<aside>Each dot is the share of a species’ body volume in that tissue, from its developed organs. Corals and anemones carry symbionts (SYM) and cilia; the shrimp and crab are rich in mineral and muscle; the predator fish Lucidraco carries photoreceptors and nerve. Diet bar: 0 = plant and detritus, 1 = animal prey. Swim speed, drag, vision and metabolism are computed from these volumes and organ geometry: no organ type exists in the code.</aside>
</section>''')

# ================= 9 EYES
E = {1: [.04, .04, .04, .04, .40, 2.28, 4.11, 5.12, 5.17, 5.22, 5.29, 5.29, 5.29], 2: [.04, .58, 3.80, 5.03, 5.29, 5.29, 5.29, 5.29, 5.29, 5.29, 5.29, 5.29, 5.29],
     3: [.04, .04, .04, .04, .04, .04, .04, .04, .20, 1.34, 3.52, 3.91, 4.90], 4: [.04, .22, 2.68, 4.56, 5.33, 5.51, 5.53, 5.53, 5.54, 5.54, 5.54, 5.54, 5.54],
     5: [.04, .04, .04, .04, 1.21, 3.59, 5.13, 5.23, 5.29, 5.29, 5.29, 5.29, 5.29]}
G9 = [66 * k for k in range(13)]
X9 = lambda g: 70 + g / 800 * 920; Y9 = lambda v: 440 - v / 6 * 410
EC = {1: '#FF6B4A', 2: '#E8AB84', 3: '#E7D48C', 4: '#E3B3C8', 5: '#C8A2E0'}
svg = ['<svg viewBox="0 0 1000 490" width="1000" height="490" aria-label="Vision of the best animal over 800 generations in five independent seeds: all five rise from 0.04 to about 5, at generations 66 to 600; the five controls stay at 0.04">']
for v in (0, 2, 4, 6): svg.append(f'<line x1="70" x2="990" y1="{Y9(v):.0f}" y2="{Y9(v):.0f}" stroke="#1D2B31" stroke-width="2"/>' + TX(52, Y9(v) + 8, str(v), 20, '#8FA3A7', 'end'))
for g in (0, 200, 400, 600, 800): svg.append(TX(X9(g), 480, str(g), 20, '#8FA3A7', 'middle'))
svg.append(f'<line x1="{X9(0)}" x2="{X9(800)}" y1="{Y9(.04):.0f}" y2="{Y9(.04):.0f}" stroke="#8FA3A7" stroke-width="5" stroke-dasharray="10 8"/>')
for s, v in E.items():
    p = ' '.join(f'{X9(g):.0f},{Y9(q):.0f}' for g, q in zip(G9, v))
    svg.append(f'<polyline points="{p}" fill="none" stroke="{EC[s]}" stroke-width="{6 if s == 1 else 4}" stroke-linejoin="round" opacity="{1 if s == 1 else .85}"/><circle cx="{X9(792):.0f}" cy="{Y9(v[-1]):.0f}" r="6" fill="{EC[s]}"/>')
svg.append('</svg>')
write('eyes', f'''<section id="eyes" data-transition="fade">
{head('FIG 08 · Emergence test E1 · blind-light', 'Evolution invented <b>an eye</b>, from nothing.')}
<div style="display:grid;grid-template-columns:1080px 1fr;gap:48px;margin-top:40px;flex:1">
<div class="fig r2" style="border-top-color:#FF6B4A">{fh('Vision of the best animal · by generation', '5 seeds · 5 controls')}
<div style="margin-top:8px">{svgsize(''.join(svg), 'eyes')}</div>
<div class="legend"><span style="color:#DCE6E4"><span class="dot" style="background:#FF6B4A"></span>Seeds 1–5, evolving</span><span><span class="dot" style="background:#8FA3A7"></span>All 5 controls: no tissue drift</span></div></div>
<div style="display:flex;flex-direction:column;gap:20px">
<div class="fig r3" style="border-top-color:#FF6B4A;padding:22px 30px"><p class="kn" style="color:#FF6B4A">132×</p><p class="kl">Vision past the founder maximum</p></div>
<div class="fig r4" style="padding:22px 30px"><p class="kn">5 / 5</p><p class="kl">Seeds evolved eyes · 4 passed the formal test</p></div>
<div class="fig r5" style="padding:22px 30px"><p class="kn" style="color:#8FA3A7">0 / 5</p><p class="kl">Controls</p></div>
</div>
</div>
<aside>The founders have no photoreceptor organ at all. In a world where seeing pays, photoreceptor tissue drifted into a new branched light-sensing organ in every seed. Four passed the formal test (ablation costs fitness, capability beyond 1.5 times the founder maximum); seed 3 got there late, at generation 600. None of the controls did.</aside>
</section>''')

# ================= 10 SENSES: physics curves
def logx(v, lo, hi, x0, x1): return x0 + (math.log10(v) - math.log10(lo)) / (math.log10(hi) - math.log10(lo)) * (x1 - x0)
# (a) lateral line
U0, A0 = 0.05, 0.005
rs = [0.004 * (1.06 ** k) for k in range(80) if 0.004 * (1.06 ** k) < 0.3]
Xa = lambda r: logx(r, 0.004, 0.3, 60, 480); Ya = lambda v: logx(v, 1e-6, 1e-1, 300, 20)
sa_ = ['<svg viewBox="0 0 500 340" width="500" height="340" aria-label="Dipole near-field velocity falls with the cube of distance; the canal neuromast threshold reaches about 8.6 cm, the superficial about 4 cm">']
for e in range(-6, 0): sa_.append(f'<line x1="60" x2="480" y1="{Ya(10 ** e):.0f}" y2="{Ya(10 ** e):.0f}" stroke="#1D2B31" stroke-width="1.5"/>' + TX(52, Ya(10 ** e) + 7, f'1e{e}', 18, '#8FA3A7', 'end'))
pp = ' '.join(f'{Xa(r):.0f},{Ya(U0 * (A0 / max(r, A0)) ** 3):.0f}' for r in rs)
sa_.append(f'<polyline points="{pp}" fill="none" stroke="#8FC1D8" stroke-width="4"/>')
for th, col, lab in ((1e-4, '#8FA3A7', 'SUPERFICIAL'), (1e-5, '#7FCFC4', 'CANAL')):
    r = A0 * (U0 / th) ** (1 / 3)
    sa_.append(f'<line x1="60" x2="480" y1="{Ya(th):.0f}" y2="{Ya(th):.0f}" stroke="{col}" stroke-width="2" stroke-dasharray="6 6"/><circle cx="{Xa(r):.0f}" cy="{Ya(th):.0f}" r="7" fill="{col}"/>' + TX(Xa(r) + 12, Ya(th) - 10, f'{lab} {r * 100:.1f} cm', 18, col))
for r in (0.01, 0.03, 0.1, 0.3): sa_.append(TX(Xa(r), 330, f'{r * 100:g} cm', 18, '#8FA3A7', 'middle'))
sa_.append('</svg>')
# (b) chemoreception
cs = [10 ** (-12 + k * 0.05) for k in range(101)]
Xb = lambda c: logx(c, 1e-12, 1e-7, 60, 480); Yb = lambda v: 300 - v * 270
sb_ = ['<svg viewBox="0 0 500 340" width="500" height="340" aria-label="Receptor occupancy rises with concentration toward saturation at 1 nanomolar while Berg-Purcell counting noise falls; median concentration met in the tank 0.65 nanomolar">']
for v in (0, .5, 1): sb_.append(f'<line x1="60" x2="480" y1="{Yb(v):.0f}" y2="{Yb(v):.0f}" stroke="#1D2B31" stroke-width="1.5"/>' + TX(52, Yb(v) + 7, f'{v:g}', 18, '#8FA3A7', 'end'))
occ = ' '.join(f'{Xb(c):.0f},{Yb(c / (c + 1e-9)):.0f}' for c in cs)
noise = ' '.join(f'{Xb(c):.0f},{Yb(min(1, 1 / math.sqrt(math.pi * 1e-9 * 1e-4 * c * 6.022e26))):.0f}' for c in cs)
sb_.append(f'<polyline points="{occ}" fill="none" stroke="#A9CC8D" stroke-width="4"/><polyline points="{noise}" fill="none" stroke="#E8AB84" stroke-width="3.5" stroke-dasharray="8 6"/>')
sb_.append(f'<line x1="{Xb(6.5e-10):.0f}" x2="{Xb(6.5e-10):.0f}" y1="30" y2="300" stroke="#DCE6E4" stroke-width="2" stroke-dasharray="3 5"/>' + TX(Xb(6.5e-10) - 8, 200, 'TANK MEDIAN', 18, '#DCE6E4', 'end'))
for e in (-12, -11, -10, -9, -8, -7): sb_.append(TX(Xb(10 ** e), 330, f'1e{e}', 18, '#8FA3A7', 'middle'))
sb_.append(TX(470, Yb(.78), 'OCCUPANCY', 18, '#A9CC8D', 'end') + TX(140, Yb(.82), 'NOISE δc/c', 18, '#E8AB84'))
sb_.append('</svg>')
# (c) tropotaxis
bars = [('Chance', 50, '#56686D'), ('Independent noise', 49, '#8FA3A7'), ('Shared plume', 97, '#A9CC8D')]
sc_ = ['<svg viewBox="0 0 500 340" width="500" height="340" aria-label="Correct turns toward an odour source: chance 50 percent, independent noise per nostril 49 percent, shared plume model 97 percent">']
for k, (l, v, c) in enumerate(bars):
    y = 40 + k * 95
    sc_.append(TX(20, y, l.upper(), 18, '#8FA3A7') + f'<rect x="20" y="{y + 14}" width="400" height="34" fill="#16242A"/><rect x="20" y="{y + 14}" width="{4 * v}" height="34" fill="{c}"/>' + TX(490, y + 40, f'{v} %', 24, '#DCE6E4', 'end'))
sc_.append('</svg>')
write('senses', f'''<section id="senses" class="alt" data-transition="fade">
{head('FIG 09 · Sensory physics', 'Animals perceive only what <b>the water carries</b>.')}
<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin-top:40px;flex:1">
<div class="fig r2" style="border-top-color:#8FC1D8">{fh('Lateral line · velocity m/s', 'r⁻³')}<div style="margin-top:14px">{svgsize(''.join(sa_), 'sa')}</div><p class="note">A neighbour’s dipole wake fades with the cube of distance. Canals inside the body reject current noise by 40 dB and feel it twice as far. Range 0.95 body lengths; real fish 1–2.</p></div>
<div class="fig r3" style="border-top-color:#A9CC8D">{fh('Chemoreception · concentration M', 'Berg–Purcell')}<div style="margin-top:14px">{svgsize(''.join(sb_), 'sb')}</div><p class="note">Receptors count molecules: noise 1/√(πDacT), saturating at 1 nM. 418 of 520 animals carry noses.</p></div>
<div class="fig r4" style="border-top-color:#E7D48C">{fh('Tropotaxis · correct turns', 'paired noses')}<div style="margin-top:14px">{svgsize(''.join(sc_), 'sc')}</div><p class="note">Mirrored noses compare left and right. Turbulent plume noise shared by both nostrils makes the comparison work, as in real crabs (Weissburg 2000).</p></div>
</div>
<aside>All three curves are the engine’s own sensory equations, plotted with its constants: dipole near field for the lateral line, Berg and Purcell counting statistics and receptor saturation for smell, and the measured steering accuracy.</aside>
</section>''')

# ================= 11 BRAIN graph
b = fo['brain']; nIn, N = b['nIn'], b['N']; nOut = 7; nHid = N - nIn - nOut
OUTN = ['forage', 'flee', 'school', 'mate', 'explore', 'rest', 'vigour']
ORGF = [n for t, ns in fo['orgIn'] for n in ns]
names = []
for i in range(nIn):
    o = b['inOwner'][i] if b['inOwner'] else 0; s_ = b['inSlot'][i] if b['inSlot'] else i
    names.append(fo['coreIn'][s_] if o == 0 else f'organ {o} · {ORGF[s_] if s_ < len(ORGF) else s_}')
W11, H11 = 1180, 650
pos = {}
for i in range(nIn): pos[i] = (250, 30 + i * (H11 - 60) / (nIn - 1))
for k in range(nHid):
    ang = k / max(1, nHid) * 2 * math.pi
    pos[nIn + k] = (590 + 110 * math.cos(ang), 380 + 230 * math.sin(ang))
for k in range(nOut): pos[N - nOut + k] = (940, 90 + k * (H11 - 180) / (nOut - 1))
edges = sorted(range(len(b['src'])), key=lambda e: abs(b['w'][e]))
svg = [f'<svg viewBox="0 0 {W11} {H11}" width="{W11}" height="{H11}" aria-label="The wiring of a live Nereidella flammea brain: {nIn} inputs, {nHid} hidden neurons, 7 drive outputs, {len(b["src"])} synapses; teal excitatory, coral inhibitory, dashed plastic">']
paths = []
for e in edges:
    s0, d0, w = b['src'][e], b['dst'][e], b['w'][e]
    (x1, y1), (x2, y2) = pos[s0], pos[d0]
    if s0 == d0: continue
    mx_ = (x1 + x2) / 2
    dpath = f'M{x1:.0f} {y1:.0f} C{mx_:.0f} {y1:.0f} {mx_:.0f} {y2:.0f} {x2:.0f} {y2:.0f}' if x2 > x1 + 20 else f'M{x1:.0f} {y1:.0f} Q{(x1 + x2) / 2 + 160:.0f} {(y1 + y2) / 2:.0f} {x2:.0f} {y2:.0f}'
    col = '#7FCFC4' if w > 0 else '#FF6B4A'; plast = b['eta'] and b['eta'][e] != 0
    svg.append(f'<path d="{dpath}" fill="none" stroke="{col}" stroke-width="{0.6 + min(4, abs(w) * 1.2):.1f}" opacity="{0.18 + min(.6, abs(w) * .2):.2f}"{" stroke-dasharray=\"5 5\"" if plast else ""}/>')
    paths.append((abs(w), x1, y1, x2, y2, col, mx_))
# pulses along strongest edges (relative paths)
for k, (aw, x1, y1, x2, y2, col, mx_) in enumerate(sorted(paths, reverse=True)[:14]):
    if x2 <= x1 + 20: continue
    rel = f'M0 0 C{mx_ - x1:.0f} 0 {mx_ - x1:.0f} {y2 - y1:.0f} {x2 - x1:.0f} {y2 - y1:.0f}'
    svg.append(f'<circle cx="{x1:.0f}" cy="{y1:.0f}" r="5" fill="{col}"><animateMotion path="{rel}" dur="{2.2 + (k % 5) * 0.35:.2f}s" begin="{(k * 0.37) % 2:.2f}s" repeatCount="indefinite"/></circle>')
act = b['a']
for i in range(N):
    x, y = pos[i]; a_ = abs(act[i]) if i < len(act) else 0
    if i < nIn:
        col = '#DCE6E4' if (b['inOwner'] and b['inOwner'][i] == 0) else '#E7D48C'
        svg.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="7" fill="#0A1114" stroke="{col}" stroke-width="2.5"/>' + TX(x - 16, y + 7, names[i], 19, '#8FA3A7' if col == '#DCE6E4' else '#E7D48C', 'end'))
    elif i < N - nOut:
        tau = b['tau'][i] if b['tau'] else 1
        svg.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{10 + 8 * min(1, a_):.0f}" fill="#C8A2E0" opacity="{0.35 + 0.6 * min(1, a_):.2f}"/><circle cx="{x:.0f}" cy="{y:.0f}" r="20" fill="none" stroke="#C8A2E0" stroke-width="1" opacity=".5"/>')
    else:
        svg.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="14" fill="#0A1114" stroke="#FF6B4A" stroke-width="3"/><circle cx="{x:.0f}" cy="{y:.0f}" r="{4 + 8 * min(1, a_):.0f}" fill="#FF6B4A"/>' + TX(x + 26, y + 8, OUTN[i - (N - nOut)], 24, '#DCE6E4'))
svg.append(TX(250, H11 - 2, 'INPUTS', 18, '#56686D', 'middle') + TX(590, H11 - 2, 'HIDDEN', 18, '#56686D', 'middle') + TX(940, H11 - 2, 'DRIVES', 18, '#56686D', 'middle'))
svg.append('</svg>')
s11 = svgsize(''.join(svg), 'brain')
npl = sum(1 for x in b['eta'] if x) if b['eta'] else 0
nexc = sum(1 for w in b['w'] if w > 0)
orgports = sum(1 for o in (b['inOwner'] or []) if o)
write('brain', f'''<section id="brain" data-transition="fade">
{head('FIG 10 · Live connectome · ' + fo['name'], 'Neural networks that <b>evolve and learn</b>.')}
<div style="display:grid;grid-template-columns:1180px 1fr;gap:40px;margin-top:28px;flex:1">
<div class="r2">{s11}</div>
<div class="fig r3" style="border-top-color:#C8A2E0;align-self:start">{fh('Network', 'animal #' + str(fo['id']))}
<div class="row"><span class="k"><span class="dot" style="background:#DCE6E4"></span>Core inputs</span><span class="v">{nIn - orgports}</span></div>
<div class="row"><span class="k"><span class="dot" style="background:#E7D48C"></span>Organ sense ports</span><span class="v">{orgports}</span></div>
<div class="row"><span class="k"><span class="dot" style="background:#C8A2E0"></span>Hidden neurons</span><span class="v">{nHid}</span></div>
<div class="row"><span class="k"><span class="dot" style="background:#7FCFC4"></span>Excitatory · inhibitory</span><span class="v">{nexc} · {len(b['w']) - nexc}</span></div>
<div class="row"><span class="k"><span class="dot" style="background:#A9CC8D"></span>Plastic synapses</span><span class="v">{npl}</span></div>
<div class="row"><span class="k"><span class="dot" style="background:#FF6B4A"></span>Drive outputs</span><span class="v">7</span></div>
<p class="note">Wiring is inherited and grows by mutation (NEAT). Weights keep learning through life, reward-modulated Hebbian plasticity. Neurons carry time constants τ for rhythm and memory.</p></div>
</div>
<aside>This is the actual connectome of the most connected animal in the tank right now: a {fo["L"]:.0f} mm polychaete worm. Yellow inputs are physical readings from its own evolved sense organs; the moving dots trace the strongest pathways. Node brightness is the current activation.</aside>
</section>''')

# ================= 12 GATE
fits = [(1, [None, None, .51, None]), (4, [None, .27, .53, None]), (5, [.09, None, .09, .30]), (6, [None, .77, None, .29]), (7, [.16, None, .15, .16]), (12, [.90, None, None, None]), (14, [.47, None, .97, None]), (15, [.13, None, .58, None])]
def cell(v):
    if v is None: return '<td style="color:#56686D">–</td>'
    return f'<td style="color:{"#7FCFC4" if v >= .5 else "#DCE6E4" if v >= .2 else "#8FA3A7"}">{v:.2f}</td>'
trs = ''.join(f'<tr><td><i>{spname.get(s, s)}</i></td>{"".join(cell(v) for v in vs)}</tr>' for s, vs in fits)
bars = [('Crowd', 0.23, '#8FC1D8'), ('Prey', 0.13, '#A9CC8D'), ('Threat', 0.09, '#E8AB84'), ('Shuffled', 0.0, '#56686D')]
bb = ''.join(f'<div class="hb"><p>{n}</p><div class="hbt"><div style="width:{max(v / 0.25 * 100, 0.8):.1f}%;background:{c};animation-delay:{0.3 + i * 0.1:.1f}s"></div></div><p class="mono">{v:.2f}</p></div>' for i, (n, v, c) in enumerate(bars))
write('gate', f'''<section id="gate" class="alt" data-transition="fade">
{head('FIG 11 · Retiring the script · gate g', 'Selection decides <b>when the training wheels come off</b>.')}
<div style="display:grid;grid-template-columns:760px 1fr;gap:40px;margin-top:36px;flex:1">
<div style="display:flex;flex-direction:column;gap:24px">
<div class="fig r2" style="border-top-color:#FF6B4A">{fh('Gate g · physical share of behaviour', 'heritable')}
<div style="position:relative;height:44px;background:#0A1114;border:1px solid #1D2B31;border-radius:4px;margin-top:18px">
<div style="position:absolute;left:0;top:0;height:42px;width:10%;background:#FF6B4A;border-radius:3px"></div>
<div style="position:absolute;left:95%;top:-10px;width:3px;height:64px;background:#DCE6E4"></div></div>
<div class="cbl" style="margin-top:12px"><span style="color:#FF6B4A">today 10 %</span><span>script deleted at 95 %</span></div>
<p class="note">Each brain runs twice per decision: on the old scripted inputs, and on raw physical senses. drives = g · physical + (1 − g) · legacy.</p></div>
<div class="fig r3" style="border-top-color:#8FC1D8">{fh('Shadow test · R² of script from physics', '16 µs / decision')}{bb}</div>
</div>
<div class="fig r3" style="border-top-color:#A9CC8D">{fh('Distillation · test R² per species', '70/30 time split')}
<table class="tb"><tr><th style="width:40%">Species</th><th>Prey</th><th>Threat</th><th>Crowd</th><th>Mate</th></tr>{trs}</table>
<p class="note">Fitted neurons written into 1,561 genomes on day 2728. Only fits beating a shuffled control by 0.05 were kept.</p></div>
</div>
<aside>The table is the per-species ridge regression that built the distilled neurons: how well each scripted input can be reproduced from that species’ own organ readings on held-out data. Threat is hardest because physics carries no predator label; animals must evolve recognition.</aside>
</section>''')

# ================= 13 ENGINE
write('engine', f'''<section id="engine" data-transition="fade">
{head('FIG 12 · The machine', 'One home server. <b>Running every hour of every day.</b>')}
<div style="display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:40px;flex:1">
<div class="fig r2" style="border-top-color:#7FCFC4">{fh('Pipeline', '24/7')}
<div class="pipe"><p class="pn" style="border-color:#7FCFC4">engine.mjs</p><p class="pa">headless Node · i7-8700 · 58 sim-days / h</p></div>
<div class="pipe"><p class="pn" style="border-color:#E7D48C">tank.json</p><p class="pa">full snapshot every 60 s · archive every 10 days</p></div>
<div class="pipe"><p class="pn" style="border-color:#C8A2E0">perceive-pool</p><p class="pa">worker threads for perception</p></div>
<div class="pipe"><p class="pn" style="border-color:#FF6B4A">showcase + rail</p><p class="pa">WebGL monitor · live science panels</p></div>
<p class="note">Every new model runs in shadow mode beside the old one, changing nothing, until it passes its tests.</p></div>
<div class="fig r3" style="border-top-color:#E7D48C">{fh('Golden digest · 3,000 steps', 'bit-exact')}
<table class="tb"><tr><th style="width:52%">Change</th><th>State digest</th></tr>
<tr><td>Baseline after M5</td><td class="mono">461461391409628</td></tr>
<tr><td>Founder filter-gene fix</td><td class="mono">118298309312924</td></tr>
<tr><td>Dry-mass clearance</td><td class="mono">798640293492478</td></tr>
<tr><td>Microbial loop</td><td class="mono" style="color:#7FCFC4">352527180817000.5</td></tr>
<tr><td>Gate, τ, senses (shadow)</td><td style="color:#8FA3A7">unchanged</td></tr></table>
<p class="note">Same seed, same tank, to the last bit. Any change that moves the digest must be explained.</p></div>
</div>
<aside>The digest is a fingerprint of the whole simulation state after 3,000 steps from a fixed snapshot. Render and shadow work must reproduce it exactly; biology fixes change it, and each change is recorded with its cause.</aside>
</section>''')

# ================= 14 PROGRESS
PH = [('P0', 'Harness', 100), ('P1', 'Body compiler', 60), ('P2', 'Organs from tissues', 100), ('P3', 'Physics channels', 40), ('P4', 'Senses', 85), ('P5', 'Brain & effectors', 40), ('P6', 'Interactions', 0), ('P7', 'Communication', 0), ('P8', 'Life cycles, plankton', 0), ('P9', 'World & validation', 0)]
tot = sum(p for _, _, p in PH) / len(PH)
rr = 230; circ = 2 * math.pi * rr
ring = f'''<svg viewBox="0 0 560 560" width="560" height="560" aria-label="Overall master plan progress about {tot:.0f} percent">
<circle cx="280" cy="280" r="{rr}" fill="none" stroke="#16242A" stroke-width="28"/>
<circle cx="280" cy="280" r="{rr}" fill="none" stroke="#FF6B4A" stroke-width="28" stroke-dasharray="{circ * tot / 100:.0f} {circ:.0f}" transform="rotate(-90 280 280)" stroke-linecap="round"/>
<circle cx="280" cy="280" r="{rr - 40}" fill="none" stroke="#1D2B31" stroke-width="2" stroke-dasharray="2 10"/>
{TX(280, 270, f"{tot:.0f}%", 110, "#DCE6E4", "middle")}{TX(280, 330, "OF THE MASTER PLAN", 22, "#8FA3A7", "middle")}</svg>'''
prow = ''.join(f'<div class="pr"><p class="mono" style="color:{"#FF6B4A" if 0 < p < 100 else "#A9CC8D" if p == 100 else "#56686D"}">{c}</p><p>{n}</p><div class="hbt"><div style="width:{max(p, 0.5)}%;background:{"#A9CC8D" if p == 100 else "#FF6B4A" if p else "#1D2B31"}"></div></div><p class="mono" style="text-align:right">{p} %</p></div>' for c, n, p in PH)
write('roadmap', f'''<section id="roadmap" class="alt" data-transition="fade">
{head('FIG 13 · Master plan progress', 'Ten phases from <b>scripted fish to open-ended life</b>.')}
<div style="display:grid;grid-template-columns:600px 1fr;gap:64px;margin-top:40px;flex:1;align-items:center">
<div class="r2">{ring}</div>
<div class="fig r3" style="border-top-color:#FF6B4A">{fh('Phases', 'estimate')}{prow}</div>
</div>
<aside>Now in P5, the brain rebuild: the heritable gate and neuron time constants are live; motor outputs and nerve-bounded brain size come next, after the body-segment trunk gives bodies a central nervous system. Percentages are my working estimate of each phase’s scope.</aside>
</section>''')

# ================= 15 EMERGENCE table
EM = [('E1', 'New organ types', 'No shape or tissue drift', 'Eyes: 5/5 seeds, 4 formal pass', '#FF6B4A'), ('E2', 'Communication', 'Shuffled signals', 'Needs P7', '#8FA3A7'),
      ('E3', 'Schooling under predation', 'No predators', 'Needs P5–P6', '#8FA3A7'), ('E4', 'Warning colours', 'No predator learning', 'Needs P6', '#8FA3A7'),
      ('E5', 'Cleaning mutualism', 'No ectoparasites', 'Needs P6', '#8FA3A7'), ('E6', 'Shelter mutualism', 'No sting', 'Needs P6', '#8FA3A7'),
      ('E7', 'Alarm signals with kin', 'High dispersal', 'Needs P7', '#8FA3A7'), ('E8', 'Territoriality', 'Uniform resources', 'Needs P7', '#8FA3A7'),
      ('E9', 'Parental care', 'No egg predators', 'Needs P7', '#8FA3A7'), ('E10', 'Sensory drive', 'Same water colour', 'Needs P9', '#8FA3A7')]
trs = ''.join(f'<tr><td class="mono" style="color:{c}">{a}</td><td>{b_}</td><td style="color:#8FA3A7">{c_}</td><td style="color:{c}">{d_}</td></tr>' for a, b_, c_, d_, c in EM)
write('emergence', f'''<section id="emergence" data-transition="fade">
{head('FIG 14 · Emergence test suite', 'Ten behaviours nobody coded. <b>Each must evolve.</b>')}
<div class="fig r2" style="margin-top:36px;border-top-color:#FF6B4A">{fh('Pass rule: 3 of 5 seeds, never in the control', 'E1–E10')}
<table class="tb"><tr><th style="width:8%">Test</th><th style="width:32%">Must evolve</th><th style="width:28%">Null control</th><th>Status</th></tr>{trs}</table></div>
<aside>These are experiments, not promises. If schooling or cleaning never evolve, that is reported honestly and the pressures are tuned, never scripted. E1 also ran a drifter and a pump regime; they passed formally but I flagged them because the new organs were reused gas-exchange surfaces, not true floats or pumps.</aside>
</section>''')

# ================= 16 CLOSE
lines = []
import random
random.seed(7)
ptsN = [(random.uniform(1380, 1900), random.uniform(40, 1040)) for _ in range(34)]
for i, (x, y) in enumerate(ptsN):
    for j in range(i + 1, len(ptsN)):
        x2, y2 = ptsN[j]
        if math.hypot(x - x2, y - y2) < 190: lines.append(f'<line x1="{x:.0f}" y1="{y:.0f}" x2="{x2:.0f}" y2="{y2:.0f}" stroke="#0A1114" stroke-width="1.5" opacity=".28"/>')
for x, y in ptsN: lines.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{random.choice([3, 4, 6])}" fill="#0A1114" opacity=".45"/>')
net = '<svg viewBox="0 0 1920 1080" width="1920" height="1080" aria-label="">' + ''.join(lines) + '</svg>'
write('close', f'''<section id="close" class="statement">
<div class="fd" style="position:absolute;left:0;top:0;width:1920px;height:1080px">{svgsize(net, 'close')}</div>
<p class="mono r1" style="font-size:24px;letter-spacing:.14em;color:#2A1009;font-weight:500">HALOCLINE · DAY {int(d["day"])} AND COUNTING</p>
<h2 class="huge r2" style="margin-top:40px;width:1200px">A reef that invents its own animals.</h2>
<p class="sub r3" style="width:1100px">Nothing in the tank was designed except the laws of physics. Everything else, it found on its own.</p>
<p class="r4" style="font-size:28px;margin-top:72px;color:#2A1009">A project by Poyraz</p>
<aside>Thank you. The tank is running right now and will keep evolving after this talk ends.</aside>
</section>''')
print('ok', 'FLIP', FLIP, 'tot', tot)
