#!/bin/bash
# Runs every emergence run that has no finished result yet, one at a time, at low priority (resumable).
cd "$(dirname "$0")/../.."
DAYS=${DAYS:-150}
for SEED in 1 2 3 4 5; do for T in ${TESTS:-E6 E5 E4 E3}; do for C in test ctrl; do
  OUT=data/emerge/$T-$C-$SEED.json
  if [ -f "$OUT" ] && grep -q wallMin "$OUT"; then continue; fi
  nice -n 15 /home/pyro/.local/node22/bin/node --max-old-space-size=3000 tools/emerge/run.mjs $T $C $SEED $DAYS data/gallery/emerge-base.json "$OUT"
done; done; done
