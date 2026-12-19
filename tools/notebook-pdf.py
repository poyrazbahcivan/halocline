#!/usr/bin/env python3
# The lab notebook as a designed PDF (docs/press/lab-notebook.pdf): cover, verdict summary, every entry with a coloured
# verdict tag. Source: docs/LAB-NOTEBOOK.md (prose + verdict kinds, parsed by js/lab-export.js). Uses LuaLaTeX with the
# site's fonts (Geist, JetBrains Mono from docs/fonts), no italics; font cache in data/texmf-var (sandbox-safe).
# usage: python3 tools/notebook-pdf.py
import json, os, re, subprocess
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
md = open(os.path.join(ROOT, 'docs/LAB-NOTEBOOK.md')).read()
# kinds parsed fresh from the notebook (the engine's data/lab.json can lag behind it)
NODE = os.path.expanduser('~/.local/node22/bin/node')
lab = json.loads(subprocess.run([NODE, '--input-type=module', '-e', "const { labExport } = await import(process.argv[1] + '/js/lab-export.js'); console.log(JSON.stringify(labExport(process.argv[1])));", os.path.abspath(ROOT)], capture_output=True, text=True, check=True).stdout)
kind = {}
for e in lab['notebook']:   # an (update) entry replaces the entry it updates
    if e['n'] not in kind or e.get('upd'): kind[e['n']] = e['kind']
COL = {'pass': 'green2', 'fail': 'warm', 'bug': 'rose', 'finding': 'cool', 'partial': 'gold', 'open': 'violet', 'abandoned': 'mute'}
LABEL = {'pass': 'passed', 'fail': 'failed', 'bug': 'bug fixed', 'finding': 'finding', 'partial': 'partial', 'open': 'open', 'abandoned': 'abandoned'}

def tex(s):
    s = s.replace('\\', r'\textbackslash{}')
    for a, b in [('&', r'\&'), ('%', r'\%'), ('$', r'\$'), ('#', r'\#'), ('_', r'\_'), ('{', r'\{'), ('}', r'\}'), ('~', r'\textasciitilde{}'), ('^', r'\textasciicircum{}')]:
        s = s.replace(a, b)
    s = s.replace(r'\textbackslash\{\}', r'\textbackslash{}')
    s = re.sub(r'`([^`]+)`', lambda m: r'\texttt{' + m.group(1) + '}', s)
    s = re.sub(r'\*\*([^*]+)\*\*', r'\\textbf{\1}', s)
    s = re.sub(r'(?<![\w*])\*([^*\n]+)\*(?![\w*])', r'\\emph{\1}', s)
    # unicode the fonts lack
    for a, b in [('→', r'$\rightarrow$'), ('←', r'$\leftarrow$'), ('×', r'$\times$'), ('≤', r'$\leq$'), ('≥', r'$\geq$'), ('±', r'$\pm$'), ('µ', r'$\mu$'), ('°', r'$^\circ$'), ('≈', r'$\approx$'), ('−', '-'), ('–', '--'), ('—', '--'), ('…', '...'), ('²', r'$^2$'), ('³', r'$^3$'), ('¾', r'3/4'), ('⁻¹', r'$^{-1}$'), ('⁻', '-'), ('¹', r'$^1$'), ('½', '1/2'), ('τ', r'$\tau$'), ('σ', r'$\sigma$'), ('λ', r'$\lambda$'), ('Δ', r'$\Delta$'), ('κ', r'$\kappa$'), ('α', r'$\alpha$'), ('β', r'$\beta$'), ('π', r'$\pi$'), ('Ω', r'$\Omega$'), ('ω', r'$\omega$'), ('u̇', r'$\dot u$'), ('√', r'$\surd$'), ('∑', r'$\Sigma$'), ('Σ', r'$\Sigma$'), ('ρ', r'$\rho$'), ('μ', r'$\mu$'), ('“', '``'), ('”', "''"), ('’', "'"), ('‘', '`'), ('₂', r'$_2$'), ('₃', r'$_3$'), ('₄', r'$_4$'), ('⁺', r'$^+$'), ('ℓ', 'l'), ('≠', r'$\neq$'), ('∞', r'$\infty$'), ('∝', r'$\propto$'), ('·', r'$\cdot$'), ('✓', 'ok'), ('é', r"\'e"), ('ü', r'\"u'), ('ö', r'\"o'), ('Å', r'\AA{}')]:
        s = s.replace(a, b)
    return s   # LuaLaTeX takes Unicode; glyphs Geist lacks are reported as 'Missing character' in the log

body, date = [], ''
for line in md.splitlines():
    m = re.match(r'^## (\d{4}-\d{2}-\d{2})', line)
    if m: body.append(r'\daterule{' + m.group(1) + '}'); continue
    m = re.match(r'^\*\*(\d+)\.\s*(.+?)\*\*\s*(.*)$', line)
    if m:
        n, title, rest = int(m.group(1)), m.group(2).rstrip('.'), m.group(3)
        k = kind.get(n, 'finding')
        body.append(r'\entry{%d}{%s}{%s}{%s}{%s}' % (n, tex(title), COL.get(k, 'cool'), LABEL.get(k, k), tex(rest)))
        continue
    if body and line.strip() and not line.startswith('#') and not line.startswith('---') and body[-1].startswith(r'\entry'):
        body[-1] = body[-1][:-1] + ' ' + tex(line.strip()) + '}'
counts = {}
for k in kind.values(): counts[k] = counts.get(k, 0) + 1
summary = ' \\quad '.join(r'\tag{%s}{%d %s}' % (COL.get(k, 'cool'), v, LABEL.get(k, k)) for k, v in sorted(counts.items(), key=lambda x: -x[1]))
doc = r'''\documentclass[10pt]{article}
\usepackage[paperwidth=6in,paperheight=9in,margin=0.62in,bottom=0.75in]{geometry}
\usepackage{fontspec}\usepackage{microtype}\defaultfontfeatures{Path=../fonts/,Extension=.ttf}\setmainfont{Geist}[UprightFont=*-Regular,BoldFont=*-Bold,ItalicFont=*-Medium,BoldItalicFont=*-Bold]\setsansfont{Geist}[UprightFont=*-Regular,BoldFont=*-Bold,ItalicFont=*-Medium,BoldItalicFont=*-Bold]\setmonofont{JetBrainsMono}[UprightFont=*-Regular,BoldFont=*-SemiBold,ItalicFont=*-Regular,Scale=0.86]\newfontfamily\heavy{Geist}[UprightFont=*-ExtraBold]\usepackage{xcolor,graphicx,tikz,fancyhdr}
\usetikzlibrary{fadings}
\definecolor{deep}{HTML}{05090b}\definecolor{cool}{HTML}{3c7f99}\definecolor{warm}{HTML}{c07446}\definecolor{green2}{HTML}{5f8f43}\definecolor{gold}{HTML}{a88f22}\definecolor{rose}{HTML}{b0567a}\definecolor{violet}{HTML}{7f5aa6}\definecolor{mute}{HTML}{6b7b80}
\newcommand{\tag}[2]{{\sffamily\scriptsize\color{#1}\fbox{\MakeUppercase{#2}}}}
\newcommand{\daterule}[1]{\par\vspace{14pt}{\sffamily\small\color{cool}\textbf{#1}}\par\vspace{2pt}{\color{cool!40}\hrule}\vspace{8pt}}
\newcommand{\entry}[5]{\par\noindent\begin{minipage}{\linewidth}{\sffamily\footnotesize\color{mute}#1}\hspace{6pt}{\bfseries #2}\hfill\tag{#3}{#4}\end{minipage}\par\vspace{3pt}{\small #5}\par\vspace{9pt}}
\setlength{\parindent}{0pt}\pagestyle{fancy}\fancyhf{}\renewcommand{\headrulewidth}{0pt}\fancyfoot[C]{\sffamily\scriptsize\color{mute}Halocline lab notebook \textperiodcentered{} \thepage}
\sloppy
\begin{document}
\thispagestyle{empty}
\begin{tikzpicture}[remember picture,overlay]
\fill[deep] (current page.south west) rectangle (current page.north east);
\node[anchor=north,inner sep=0] at (current page.north){\includegraphics[width=\paperwidth,height=5.2in,trim=200 0 200 0,clip]{../../site/media/stills/still-5.jpg}};
\fill[deep,path fading=north] ([yshift=-5.21in]current page.north west) rectangle ([yshift=-3.2in]current page.north east);
\node[anchor=north west,text=white,align=left,text width=4.8in] at ([xshift=0.6in,yshift=-5.4in]current page.north west){{\fontsize{40}{40}\selectfont\heavy Halocline}\\[8pt]{\Large\bfseries The lab notebook}\\[22pt]{\sffamily\small\color{white!75}Every experiment, trial, test and fix attempt, in order, including the ones that failed. Nothing deleted or rewritten: when an entry turned out wrong, a later entry says so.}\\[20pt]{\sffamily\scriptsize\color{white!60}%d entries \textperiodcentered{} Poyraz \textperiodcentered{} hc.poyraz.us}};
\end{tikzpicture}
\newpage
{\Large\bfseries How to read this}\par\vspace{8pt}
{\small Each entry is one attempt: the question, the method (tool, snapshot, days, seeds, controls), the measured result, a verdict and what it led to. Verdict tags:}\par\vspace{8pt}
%s
\par\vspace{10pt}{\small The rule for every agent and every human on the project: write the entry when the result is in, before moving on, whether it worked or not.}
\newpage
%s
\end{document}
''' % (len(kind), summary, '\n'.join(body))
out = os.path.join(ROOT, 'docs/press')
open(os.path.join(out, 'lab-notebook.tex'), 'w').write(doc)
for _ in range(2):
    r = subprocess.run(['lualatex', '-interaction=nonstopmode', 'lab-notebook.tex'], cwd=out, capture_output=True, text=True, env={**os.environ, 'TEXMFVAR': os.path.join(os.path.abspath(ROOT), 'data', 'texmf-var')})
errs = [l for l in r.stdout.splitlines() if l.startswith('!')]
print('errors:', errs[:5]); print([l for l in r.stdout.splitlines() if 'Output written' in l])
