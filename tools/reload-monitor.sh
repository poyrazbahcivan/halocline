#!/bin/bash
# Restart the kiosk browser so the monitor picks up code changes (the kiosk loop relaunches it in ~3 s).
# The tank state is not affected: the monitor reloads it from the engine's data/tank.json.
ps -eo pid,args | awk '$2 ~ /chrome$/ && /--kiosk/ {print $1}' | xargs -r kill
echo "monitor reloading"
