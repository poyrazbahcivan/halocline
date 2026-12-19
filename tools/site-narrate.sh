#!/bin/bash
# Narration for the public site: Kokoro-82M (local, Apache-2.0) -> WAV -> AAC (.m4a, plays everywhere). usage: tools/site-narrate.sh [voice]
cd "$(dirname "$0")/.."
PY=$HOME/kalman/tools/tts-venv/bin/python; TTS=$HOME/kalman/tools/tts.py
FF=$(ls $HOME/kalman/tools/catt-venv/lib/python3.12/site-packages/imageio_ffmpeg/binaries/ffmpeg-linux-* | head -1)
V=${1:-$(python3 -c "import json;print(json.load(open('site/data/narration.json'))['voice'])")}
SP=$(python3 -c "import json;print(json.load(open('site/data/narration.json'))['speed'])")
python3 -c "import json,os;ONLY=os.environ.get('ONLY','').split();[print(c['id']+'\t'+c['text']) for c in json.load(open('site/data/narration.json'))['chapters'] if not ONLY or c['id'] in ONLY]" | while IFS=$'\t' read -r id text; do
  nice -n 5 $PY $TTS "$V" "$SP" "$TMPDIR/$id.wav" "$text" < /dev/null 2>/dev/null | tail -1
  # gentle mastering: high-pass rumble, light compression, a touch of room, loudness to -18 LUFS for speech under music
  $FF -nostdin -y -loglevel error -i "$TMPDIR/$id.wav" -af "highpass=f=70,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=120,aecho=0.8:0.5:40:0.12,loudnorm=I=-18:TP=-2:LRA=9" -c:a aac -b:a 112k "site/media/narration/$id.m4a"
done
ls -la site/media/narration | tail -n +4 | awk '{print $5, $9}'
