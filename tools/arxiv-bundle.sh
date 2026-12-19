#!/bin/bash
# Pack the technical report for arXiv (or a conference upload) and prove the bundle compiles on its own.
# usage: tools/arxiv-bundle.sh   ->  docs/paper/halocline-arxiv.tar.gz
set -euo pipefail; cd "$(dirname "$0")/.."
OUT=docs/paper/halocline-arxiv.tar.gz
T=$(mktemp -d "${TMPDIR:-/tmp}/arxiv.XXXX"); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/src/data"; cp docs/paper/halocline.tex "$T/src/"; cp docs/paper/data/*.dat docs/paper/data/*.tex "$T/src/data/"
grep -o '\\input{[^}]*}\|table\[[^]]*\]{[^}]*}' docs/paper/halocline.tex | grep -o '{[^}]*}$' | tr -d '{}' | sort -u | while read f; do
  [ -e "$T/src/$f" ] || [ -e "$T/src/$f.tex" ] || { echo "missing from bundle: $f"; exit 1; }; done
tar -czf "$OUT" -C "$T/src" .
mkdir "$T/check"; tar -xzf "$OUT" -C "$T/check"
( cd "$T/check" && pdflatex -interaction=nonstopmode halocline.tex >/dev/null 2>&1; pdflatex -interaction=nonstopmode halocline.tex > build.log 2>&1 || true
  e=$(grep -c '^!' build.log || true); p=$(pdfinfo halocline.pdf 2>/dev/null | awk '/Pages/{print $2}')
  echo "bundle: $(tar -tzf "$OLDPWD/$OUT" | grep -c .) files, $(du -h "$OLDPWD/$OUT" | cut -f1); clean build: $e errors, ${p:-0} pages" )
