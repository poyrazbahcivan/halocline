#!/bin/bash
# Build the public site (site/): refresh story.json from the real tank, copy the simulation for the in-browser tank.
# Static output, no server code: any static host can serve site/. Nothing private is copied (only tracked sim code).
set -e; cd "$(dirname "$0")/.."
NODE=${NODE:-$HOME/.local/node22/bin/node}
$NODE tools/site-data.mjs .
$NODE tools/site-species.mjs .
$NODE tools/gazette.mjs . --audio   # narrated edition every build, so the audio always matches the text
python3 tools/notebook-pdf.py >/dev/null 2>&1 || echo '  notebook PDF failed (previous copy kept)'
$NODE tools/site-pages.mjs .
rm -rf site/tank && mkdir -p site/tank/css
cp showcase.html site/tank/; cp css/showcase.css site/tank/css/
git ls-files js | while read -r f; do mkdir -p "site/tank/$(dirname "$f")"; cp "$f" "site/tank/$f"; done
# working-tree edits not yet committed still count (the site tracks the code as it is)
for f in js/showcase.js; do cp "$f" "site/tank/$f"; done
# reference digests for site/reproduce.html, computed from the exact code just copied (~40 s)
$NODE tools/reproduce-ref.mjs . 7168 896
du -sh site site/tank site/media 2>/dev/null | sed 's/^/  /'
