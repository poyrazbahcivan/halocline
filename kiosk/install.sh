#!/bin/bash
# One-time setup (run with sudo): show the Halocline showcase on the HDMI monitor, at boot.
set -e
[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }
DIR="$(cd "$(dirname "$0")" && pwd)"
chmod +x "$DIR/session.sh"
usermod -aG video,render,input pyro
install -m 0644 "$DIR/apparmor-halocline-chromium" /etc/apparmor.d/halocline-chromium
apparmor_parser -r /etc/apparmor.d/halocline-chromium
install -m 0644 "$DIR/halocline-kiosk.service" /etc/systemd/system/halocline-kiosk.service
systemctl daemon-reload
systemctl enable --now halocline-kiosk.service
sleep 4
systemctl --no-pager --lines=5 status halocline-kiosk.service || true
echo
echo "Halocline is on the monitor. Stop: sudo systemctl stop halocline-kiosk   Disable: sudo systemctl disable --now halocline-kiosk"
