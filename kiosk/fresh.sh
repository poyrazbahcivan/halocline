#!/bin/bash
# Start the showcase over with a brand-new tank. The current tank's save is discarded.
DIR="$(cd "$(dirname "$0")" && pwd)"
date +%s%N > "$DIR/fresh-token.txt"
pkill -f "halocline-kiosk" 2>/dev/null   # the kiosk loop relaunches Chromium, which sees the new token
echo "Fresh tank requested. The monitor restarts in a few seconds."
