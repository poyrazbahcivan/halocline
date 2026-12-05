#!/bin/bash
# Screenshot what the HDMI monitor is showing right now (X display :7). Needs to run outside any sandbox.
# Usage: tools/monitor-shot.sh [out.png]
OUT="${1:-/tmp/halocline-monitor.png}"
DISPLAY=:7 import -window root "$OUT" && echo "$OUT"
