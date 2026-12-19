#!/bin/bash
# Record footage of a display-only copy of the real tank for the public site (poster, reel). Real tank untouched.
# usage: tools/site-capture.sh <display_tank.json> [seconds] [WxH]   (runs headless Chromium on the GPU; needs no sandbox)
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; K="$HOME/kalman"; T="$K/tools/halocline-tv"
DT="$1"; SEC="${2:-90}"; RES="${3:-1280x720}"; W="${RES%x*}"; H="${RES#*x}"; FPS=30; PORT=8096
FF="$(ls "$K"/tools/catt-venv/lib/python3*/site-packages/imageio_ffmpeg/binaries/ffmpeg-linux-* | head -1)"
OUT="$ROOT/site/media"; RAW="${TMPDIR:-/tmp}/hc-raw.mp4"; mkdir -p "$OUT"
python3 -I "$T/display-serve.py" "$ROOT" "$DT" $PORT & SP=$!; sleep 1
# 12 s of warm-up (tank load, shader compile, first camera settle) are cut
"$HOME/.local/node22/bin/node" "$T/render.mjs" "http://127.0.0.1:$PORT/showcase.html?clean&fps=$FPS&scale=1" "$W" "$H" $FPS 2>/dev/null \
  | nice -n 10 "$FF" -hide_banner -loglevel error -y -f image2pipe -framerate $FPS -c:v mjpeg -i - -ss 12 -t "$SEC" -c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p "$RAW"
kill $SP 2>/dev/null; ps -eo pid,args | grep "[r]ender.mjs http://127.0.0.1:$PORT" | awk '{print $1}' | xargs -r kill 2>/dev/null
# web encodes: 720p reel, 540p reel for phones, poster + social card
nice -n 10 "$FF" -nostdin -loglevel error -y -i "$RAW" -c:v libx264 -preset slow -crf 29 -profile:v high -pix_fmt yuv420p -movflags +faststart -an "$OUT/reel-720.mp4"
nice -n 10 "$FF" -nostdin -loglevel error -y -i "$RAW" -vf scale=960:-2 -c:v libx264 -preset slow -crf 30 -profile:v main -pix_fmt yuv420p -movflags +faststart -an "$OUT/reel-540.mp4"
"$FF" -nostdin -loglevel error -y -ss 20 -i "$RAW" -frames:v 1 -q:v 3 "$OUT/poster.jpg"
"$FF" -nostdin -loglevel error -y -ss 20 -i "$RAW" -frames:v 1 -vf "scale=1200:-2,crop=1200:630" -q:v 3 "$OUT/og.jpg"
mkdir -p "$ROOT/data/site-media"; cp "$RAW" "$ROOT/data/site-media/reel-${REELTAG:-master}.mp4"
ls -la "$OUT" | awk 'NR>3{print $5, $9}'
