#!/bin/bash
# Parallel emergence queue: every unfinished run (seed-major order, so seed 1 of every test lands first), P at a time,
# at low priority. Resumable: finished outputs (with wallMin) are skipped. usage: P=5 TESTS="E2 E3 ..." tools/emerge/pqueue.sh
cd "$(dirname "$0")/../.."
DAYS=${DAYS:-150}; P=${P:-5}
for SEED in 1 2 3 4 5; do for T in ${TESTS:-E2 E3 E4 E5 E6 E7 E8 E9 E10}; do for C in test ctrl; do
  OUT=data/emerge/$T-$C-$SEED.json
  if [ -f "$OUT" ] && grep -q wallMin "$OUT"; then continue; fi
  echo "$T $C $SEED $OUT"
done; done; done | xargs -P "$P" -L 1 sh -c 'nice -n 19 ionice -c3 chrt --idle 0 /home/pyro/.local/node22/bin/node --max-old-space-size=2500 tools/emerge/run.mjs "$0" "$1" "$2" '"$DAYS"' data/gallery/emerge-base.json "$3" > "$3.log" 2>&1; echo "done $0 $1 $2 rc=$?"'
