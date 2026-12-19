#!/bin/bash
# Build the public site (site/): refresh story.json from the real tank, copy the simulation for the in-browser tank.
# Static output, no server code: any static host can serve site/. Nothing private is copied (only tracked sim code).
set -e; cd "$(dirname "$0")/.."
NODE=${NODE:-$HOME/.local/node22/bin/node}
$NODE tools/site-data.mjs .
$NODE tools/site-species.mjs .
$NODE tools/gazette.mjs . --audio   # narrated edition every build, so the audio always matches the text
python3 tools/notebook-pdf.py >/dev/null 2>&1 || echo '  notebook PDF failed (previous copy kept)'
# the technical report, with today's tank figures (pgfplots data from tools/paper-data.mjs)
$NODE tools/paper-data.mjs . >/dev/null && (cd docs/paper && pdflatex -interaction=nonstopmode halocline.tex >/dev/null 2>&1; pdflatex -interaction=nonstopmode halocline.tex > build.log 2>&1; grep -q '^!' build.log && echo '  report: LaTeX errors (see docs/paper/build.log)' || true)
$NODE tools/site-pages.mjs .
# the in-browser tank is assembled beside the live one and swapped in, so visitors never see a half-copied folder
rm -rf site/.tank-new && mkdir -p site/.tank-new/css
cp showcase.html site/.tank-new/; cp css/showcase.css site/.tank-new/css/
git ls-files js | while read -r f; do mkdir -p "site/.tank-new/$(dirname "$f")"; cp "$f" "site/.tank-new/$f"; done
# working-tree edits not yet committed still count (the site tracks the code as it is)
for f in js/showcase.js; do cp "$f" "site/.tank-new/$f"; done
rm -rf site/.tank-old; [ -d site/tank ] && mv site/tank site/.tank-old; mv site/.tank-new site/tank; rm -rf site/.tank-old
# reference digests for site/reproduce.html, computed from the exact code just copied (~40 s)
$NODE tools/reproduce-ref.mjs . 7168 896
du -sh site site/tank site/media 2>/dev/null | sed 's/^/  /'
