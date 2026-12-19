#!/usr/bin/env python3
# Census stream poster (18 x 24 in, vector PDF): every lineage of the real tank as a band of a streamgraph over the
# detailed census, with names, counts and the tank's headline numbers. From site/data/story.json.
# usage: python3 tools/poster.py [out.pdf]
import json, math, os, sys
# the site's fonts (Geist, JetBrains Mono) from docs/fonts, through a project fontconfig
os.environ['FONTCONFIG_FILE'] = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'docs', 'fonts', 'fonts.conf')
import cairo
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
S = json.load(open(os.path.join(ROOT, 'site/data/story.json')))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'docs/press/poster-census.pdf')
W, H = 18 * 72, 24 * 72
P = S['pop'][1:] if len(S['pop']) > 2 and S['pop'][1]['t'] - S['pop'][0]['t'] > 300 else S['pop']
sp = sorted(S['species'], key=lambda s: -s['members'])
ids = [str(s['id']) for s in sp]
def hexrgb(h): h = h.lstrip('#'); return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
# smooth each series a little (3-point) so the stream reads as a river
def smooth(a):
    return [(a[max(0, i - 1)] + 2 * a[i] + a[min(len(a) - 1, i + 1)]) / 4 for i in range(len(a))]
ser = {i: smooth([math.sqrt(p['c'].get(i, 0)) for p in P]) for i in ids}   # sqrt so small lineages stay visible
tot = [sum(ser[i][k] for i in ids) for k in range(len(P))]
srf = cairo.PDFSurface(OUT, W, H); g = cairo.Context(srf)
# ground
grd = cairo.RadialGradient(W * 0.7, -H * 0.1, 0, W * 0.7, -H * 0.1, H * 0.9)
grd.add_color_stop_rgb(0, 0.055, 0.145, 0.19); grd.add_color_stop_rgb(1, 0.02, 0.035, 0.043)
g.set_source(grd); g.paint()
ink = (0.875, 0.91, 0.9)
def text(x, y, s, size, face='Geist', italic=False, rgb=ink, alpha=1.0, align='left', bold=False):
    face = {'serif': 'Geist', 'sans-serif': 'Geist', 'monospace': 'JetBrains Mono'}.get(face, face)
    # no italics anywhere (matches the site)
    g.select_font_face(face, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD if bold else cairo.FONT_WEIGHT_NORMAL)
    g.set_font_size(size); e = g.text_extents(s)
    dx = {'left': 0, 'center': -e.width / 2, 'right': -e.width}[align]
    g.set_source_rgba(*rgb, alpha); g.move_to(x + dx, y); g.show_text(s)
M = 80
text(M, 150, 'Halocline', 128, bold=True)
text(M, 205, 'The census of an evolving reef', 34, alpha=0.85)
text(M, 245, f"Every lineage of the real tank, day {round(P[0]['t']):,} to day {round(P[-1]['t']):,}. Band width: square root of the number alive.", 15, face='sans-serif', alpha=0.6)
# stream: centred (silhouette) layout, time runs down the page
top, bot, cx, half = 300, H - 330, W / 2, W * 0.36
mx = max(tot)
ys = [top + (bot - top) * (p['t'] - P[0]['t']) / (P[-1]['t'] - P[0]['t']) for p in P]
base = [-t / 2 for t in tot]
for i, s in zip(ids, sp):
    a = ser[i]
    left = [cx + (base[k]) / mx * half * 2 for k in range(len(P))]
    right = [cx + (base[k] + a[k]) / mx * half * 2 for k in range(len(P))]
    g.move_to(left[0], ys[0])
    for k in range(1, len(P)): g.line_to(left[k], ys[k])
    for k in range(len(P) - 1, -1, -1): g.line_to(right[k], ys[k])
    g.close_path(); r, gg, b = hexrgb(s['c']); g.set_source_rgba(r, gg, b, 0.88); g.fill_preserve()
    g.set_source_rgba(0.02, 0.035, 0.043, 0.35); g.set_line_width(0.5); g.stroke()
    for k in range(len(P)): base[k] += a[k]
# time ticks
g.set_source_rgba(*ink, 0.35); g.set_line_width(0.6)
d0 = int(math.ceil(P[0]['t'] / 100) * 100)
for d in range(d0, int(P[-1]['t']) + 1, 100):
    y = top + (bot - top) * (d - P[0]['t']) / (P[-1]['t'] - P[0]['t'])
    g.move_to(M, y); g.line_to(M + 18, y); g.stroke()
    text(M + 26, y + 5, f'day {d:,}', 13, face='monospace', alpha=0.55)
# legend: living lineages with counts
lx, ly = M, H - 290
text(lx, ly, 'LIVING LINEAGES', 12, face='monospace', rgb=(0.56, 0.76, 0.85))
cols, rowh = 3, 26
for n, s in enumerate(sp):
    x = lx + (n % cols) * ((W - 2 * M) / cols); y = ly + 30 + (n // cols) * rowh
    r, gg, b = hexrgb(s['c']); g.set_source_rgb(r, gg, b); g.rectangle(x, y - 11, 12, 12); g.fill()
    text(x + 20, y, s['name'].split(' (')[0], 15, italic=True)
    text(x + 20 + 230, y, f"{s['members']:,}", 13, face='monospace', alpha=0.6)
T = S['tank']
text(W - M, H - 70, f"day {T['day']:,.0f} · generation {T['gen']} · {T['animals']:,} animals · hc.poyraz.us", 14, face='monospace', alpha=0.6, align='right')
text(M, H - 70, 'Halocline / Poyraz', 14, italic=True, alpha=0.6)
srf.finish(); print(OUT)
