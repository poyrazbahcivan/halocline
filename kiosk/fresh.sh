#!/bin/bash
# Start over with a brand-new tank. The current tank moves to data/old-<time>/ (not deleted), the engine
# founds a new one, and the monitor reloads onto it.
DIR="$(cd "$(dirname "$0")" && pwd)"; DATA="$DIR/../data"
if [ -f "$DATA/tank.json" ]; then OLD="$DATA/old-$(date +%Y%m%d-%H%M%S)"; mkdir -p "$OLD"; systemctl --user stop halocline-engine; mv "$DATA"/tank.json "$DATA"/status.json "$OLD"/ 2>/dev/null; mv "$DATA/archive" "$OLD/" 2>/dev/null; fi
touch "$DATA/FRESH"; systemctl --user start halocline-engine
date +%s%N > "$DIR/fresh-token.txt"
sleep 6; pkill -f "[c]hrome-linux64/chrome --kiosk"
echo "Fresh tank founded. Old tank kept in ${OLD:-nowhere (there was none)}. The monitor reloads in a few seconds."
