#!/bin/bash
# X session for the Halocline showcase screen: local web server + full-screen Chromium.
ROOT="$HOME/kalman/projects/halocline"
PORT=8090
CHROME="$(ls -d "$HOME"/.cache/ms-playwright/chromium-*/chrome-linux64/chrome 2>/dev/null | sort -V | tail -1)"
PROFILE="$HOME/.local/share/halocline-kiosk"
mkdir -p "$PROFILE"
xset s off s noblank -dpms 2>/dev/null
python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$ROOT" >/dev/null 2>&1 &
WEB=$!
trap 'kill $WEB 2>/dev/null' EXIT
sleep 1
read -r W H < <(xrandr 2>/dev/null | awk '/\*/{split($1,a,"x"); print a[1], a[2]; exit}')
W=${W:-1920}; H=${H:-1080}
# Chromium restarts if it ever exits or crashes.
while true; do
  "$CHROME" --kiosk --app="http://127.0.0.1:$PORT/showcase.html" \
    --user-data-dir="$PROFILE" --window-position=0,0 --window-size="$W,$H" \
    --no-first-run --noerrdialogs --disable-infobars --disable-session-crashed-bubble \
    --disable-translate --disable-features=Translate,MediaRouter --check-for-update-interval=31536000 \
    --ignore-gpu-blocklist --enable-gpu-rasterization --overscroll-history-navigation=0 \
    --password-store=basic --disable-background-timer-throttling --disable-renderer-backgrounding \
    >/dev/null 2>&1
  sleep 3
done
