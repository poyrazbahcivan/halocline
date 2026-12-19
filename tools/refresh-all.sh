#!/bin/bash
# Regenerate every derived public document from the current tank and notebook, in dependency order, then check.
# Sandbox-safe (no browser, no network). usage: tools/refresh-all.sh
set -e; cd "$(dirname "$0")/.."
NODE=${NODE:-$HOME/.local/node22/bin/node}
# 1. lab record from docs/LAB-NOTEBOOK.md + emergence runs (the engine writes the same file at each save)
$NODE -e "import('./js/lab-export.js').then(m => require('fs').writeFileSync('data/lab.json', JSON.stringify(m.labExport(process.cwd()))))"
# 2. site (story.json, species pages, gazette, pages, tank copy)
tools/site-build.sh
# 3. papers and print
$NODE tools/paper-data.mjs . >/dev/null
(cd docs/paper && pdflatex -interaction=nonstopmode halocline.tex >/dev/null 2>&1; pdflatex -interaction=nonstopmode halocline.tex > build.log 2>&1 || true; echo "  report: $(grep -c '^!' build.log) LaTeX errors")
(cd docs/press && TEXMFVAR="$PWD/../../data/texmf-var" lualatex -interaction=nonstopmode onepager.tex > build.log 2>&1 || true; echo "  one-pager: $(grep -c '^!' build.log) LaTeX errors")
python3 tools/notebook-pdf.py | sed 's/^/  notebook: /'
python3 tools/poster.py >/dev/null && echo "  poster ok"
$NODE tools/dataset-export.mjs | sed 's/^/  /'
# 4. checks
$NODE tools/site-links.mjs | tail -1 | sed 's/^/  links: /'
$NODE tools/site-check.mjs | tail -1 | sed 's/^/  data: /'
