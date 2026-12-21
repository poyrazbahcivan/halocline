#!/bin/bash
# Extra worker (notebook 80): walks the unfinished run list from the end, one run at a time, at low priority.
# run.mjs skips runs that are finished or locked, so this can share the list with pqueue.sh.
cd "$(dirname "$0")/../.."
DAYS=${DAYS:-150}
for SEED in 5 4 3 2 1; do for T in ${TESTS:-E10 E9 E8 E7 E6 E5 E4 E3 E2}; do for C in ctrl test; do
  OUT=data/emerge/$T-$C-$SEED.json
  if [ -f "$OUT" ] && grep -q wallMin "$OUT"; then continue; fi
  [ -f "$OUT.lock" ] && kill -0 "$(cat "$OUT.lock")" 2>/dev/null && continue
  echo "$(date +%F' '%T) start $T $C $SEED"
  nice -n 19 ionice -c3 chrt --idle 0 /home/pyro/.local/node22/bin/node --max-old-space-size=2500 tools/emerge/run.mjs $T $C $SEED $DAYS data/gallery/emerge-base.json $OUT > $OUT.tail.log 2>&1
  echo "$(date +%F' '%T) done $T $C $SEED rc=$?"
done; done; done
echo "tail worker finished"
