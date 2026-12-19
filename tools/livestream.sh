#!/bin/bash
# Halocline 24/7 livestream (idea 10): renders a DISPLAY-ONLY culled copy of the real tank (the real tank is untouched),
# overlays a live caption (day, animals, site), loops the film's score quietly, and pushes 720p30 RTMP to YouTube
# (or any RTMP ingest). Reuses the halocline-tv renderer. Needs Chromium, so run it outside the Claude sandbox.
#
#   tools/livestream.sh --test            record 20 s to data/stream-test.mp4 (no account, nothing leaves the machine)
#   tools/livestream.sh                   stream to $RTMP_URL/<key>, key read from ~/.config/halocline/stream.key (0600)
#
# Env: RTMP_URL (default rtmp://a.rtmp.youtube.com/live2), ANIMALS (350), RES (1280x720), FPS (30), VBIT (4500k)
# Timing: frames are stamped with wall-clock time and the output is constant-rate, so the stream stays real-time even
# when the renderer is slower than FPS (frames are repeated, never sped up).
set -u
K="$HOME/kalman"; ROOT="$K/projects/halocline"; T="$K/tools/halocline-tv"
NODE="$HOME/.local/node22/bin/node"
FF="$(ls "$K"/tools/catt-venv/lib/python3*/site-packages/imageio_ffmpeg/binaries/ffmpeg-linux-* | head -1)"
ANIMALS="${ANIMALS:-350}"; RES="${RES:-1280x720}"; W="${RES%x*}"; H="${RES#*x}"; FPS="${FPS:-30}"; VBIT="${VBIT:-4500k}"
RTMP_URL="${RTMP_URL:-rtmp://a.rtmp.youtube.com/live2}"
SCORE="$ROOT/data/site-media/film-work/score.wav"
FONT="/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
CAP="$ROOT/data/stream-caption.txt"
TEST=0; [ "${1:-}" = "--test" ] && TEST=1

if [ $TEST = 1 ]; then OUT=(-t 20 -movflags +faststart "$ROOT/data/stream-test.mp4"); FMT=mp4
else
  KEYF="$HOME/.config/halocline/stream.key"
  [ -s "$KEYF" ] || { echo "No stream key. Create it: mkdir -p ~/.config/halocline && (umask 077; cat > $KEYF)  # paste key, Ctrl-D"; exit 1; }
  OUT=("$RTMP_URL/$(tr -d '[:space:]' < "$KEYF")"); FMT=flv
fi

DTANK="$T/display/tank-$ANIMALS.json"; mkdir -p "$T/display"
[ -s "$DTANK" ] || "$NODE" "$T/cull.mjs" "$ANIMALS" "$DTANK" >&2
pids=(); cleanup() { kill "${pids[@]}" 2>/dev/null; wait 2>/dev/null; }; trap cleanup EXIT INT TERM

# caption: refreshed every 60 s from the real tank's public live feed (site/live/status.json, written by site-live.mjs)
caption() { "$NODE" -e "
  const fs=require('fs'); let s={}; try{s=JSON.parse(fs.readFileSync('$ROOT/site/live/status.json','utf8'))}catch(e){}
  const f=n=>Math.round(n).toLocaleString('en-US');
  const t=s.day?'HALOCLINE  ·  real tank day '+f(s.day)+'  ·  '+f(s.animals)+' animals  ·  hc.poyraz.us':'HALOCLINE  ·  an evolving reef  ·  hc.poyraz.us';
  fs.writeFileSync('$CAP.tmp',t); fs.renameSync('$CAP.tmp','$CAP');"; }
caption; ( while sleep 60; do caption; done ) & pids+=($!)

PORT=8095
python3 -I "$T/display-serve.py" "$ROOT" "$DTANK" $PORT & pids+=($!)
sleep 1
"$NODE" "$T/render.mjs" "http://127.0.0.1:$PORT/showcase.html?fps=$FPS&scale=0.85&clean" "$W" "$H" "$FPS" \
  | nice -n 10 "$FF" -hide_banner -loglevel warning -nostdin \
      -use_wallclock_as_timestamps 1 -f image2pipe -c:v mjpeg -i - \
      -stream_loop -1 -i "$SCORE" \
      -filter_complex "[0:v]drawtext=fontfile=$FONT:textfile=$CAP:reload=1:fontsize=18:fontcolor=0xdfe8e6@0.85:x=28:y=h-46:box=1:boxcolor=0x05090b@0.45:boxborderw=10,scale=out_range=tv,format=yuv420p[v];[1:a]volume=0.35,aresample=48000[a]" \
      -map "[v]" -map "[a]" -fps_mode cfr -r "$FPS" -color_range tv -c:v libx264 -preset veryfast -profile:v high -pix_fmt yuv420p \
      -b:v "$VBIT" -maxrate "$VBIT" -bufsize 9000k -g $((FPS*2)) -keyint_min $((FPS*2)) -sc_threshold 0 \
      -c:a aac -b:a 128k -ar 48000 -f $FMT "${OUT[@]}"
