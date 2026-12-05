#!/bin/bash
# Remove the showcase service (run with sudo).
[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }
systemctl disable --now halocline-kiosk.service 2>/dev/null
rm -f /etc/systemd/system/halocline-kiosk.service
apparmor_parser -R /etc/apparmor.d/halocline-chromium 2>/dev/null; rm -f /etc/apparmor.d/halocline-chromium
systemctl daemon-reload
chvt 1 2>/dev/null
echo "Showcase removed."
