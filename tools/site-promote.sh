#!/bin/bash
# Publish staged pages: copy everything in site-staging/ into site/ (served live by halocline-site), add the pages to
# the sitemap, and refresh the live feeds. Run only with Poyraz's go-ahead.   usage: tools/site-promote.sh [--list]
set -e; cd "$(dirname "$0")/.."
if [ "${1:-}" = "--list" ]; then find site-staging -type f ! -path '*/live/*' | sed 's#^site-staging/#  #'; exit 0; fi
PAGES=$(find site-staging -type f ! -path '*/live/*' | sed 's#^site-staging/##' | tr '\n' ' ')
cp -r site-staging/. site/
# home page: link the experiments page from the lab chapter (once)
if [ -f site/tests.html ] && ! grep -q 'href="tests.html"' site/index.html; then
  sed -i 's#<a class="btn" href="reproduce.html">Reproduce it in your browser →</a>#<a class="btn" href="tests.html">All ten experiments →</a> <a class="btn" href="reproduce.html">Reproduce it in your browser →</a>#' site/index.html
  sed -i 's#<a href="reproduce.html">Reproduce this</a> ·#<a href="reproduce.html">Reproduce this</a> · <a href="tests.html">Experiments</a> ·#' site/index.html
fi
NODE=${NODE:-$HOME/.local/node22/bin/node}
$NODE tools/site-live.mjs . >/dev/null && $NODE tools/site-pages.mjs . && $NODE tools/site-version.mjs site >/dev/null && $NODE tools/site-links.mjs | tail -1
# staging empties once published, so a later promote can never overwrite the live page with a stale copy
for f in $PAGES; do git rm -q --cached "site-staging/$f" 2>/dev/null || true; rm -f "site-staging/$f"; done
echo "promoted: $PAGES"
