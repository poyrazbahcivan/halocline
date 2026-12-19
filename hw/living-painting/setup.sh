#!/bin/bash
# Living Painting: turn a fresh Raspberry Pi 5 (Raspberry Pi OS Bookworm, desktop, auto-login) into a wall display
# that boots straight into Halocline Ambient, full screen, and sleeps the panel at night.
# Run on the Pi as the desktop user:  bash setup.sh [url] [on-hour] [off-hour]
# UNTESTED on hardware (written 2026-12-19 without a Pi); every step is standard Bookworm (labwc/wayfire) practice.
set -euo pipefail
URL="${1:-https://hc.poyraz.us/ambient.html}"; ON="${2:-7}"; OFF="${3:-23}"
sudo apt-get update -qq && sudo apt-get install -y -qq chromium-browser unclutter wlr-randr >/dev/null
mkdir -p ~/.config/systemd/user ~/.local/bin
# 1. kiosk launcher: GPU on, no first-run prompts, no restore bubble after a power cut
cat > ~/.local/bin/halocline-kiosk <<EOK
#!/bin/bash
sed -i 's/"exited_cleanly":false/"exited_cleanly":true/; s/"exit_type":"[^"]*"/"exit_type":"Normal"/' ~/.config/chromium/Default/Preferences 2>/dev/null || true
exec chromium-browser --kiosk --noerrdialogs --disable-infobars --no-first-run --disable-session-crashed-bubble \\
  --enable-gpu-rasterization --ignore-gpu-blocklist --autoplay-policy=no-user-gesture-required \\
  --check-for-update-interval=31536000 "$URL"
EOK
chmod +x ~/.local/bin/halocline-kiosk
# 2. user service: restarts the browser if it ever exits
cat > ~/.config/systemd/user/halocline-kiosk.service <<EOK
[Unit]
Description=Halocline Living Painting kiosk
After=graphical-session.target
[Service]
Environment=WAYLAND_DISPLAY=wayland-1 XDG_RUNTIME_DIR=/run/user/%U
ExecStart=%h/.local/bin/halocline-kiosk
Restart=always
RestartSec=5
[Install]
WantedBy=graphical-session.target
EOK
systemctl --user daemon-reload && systemctl --user enable halocline-kiosk.service
# 3. night: panel off at OFF, on at ON (the reef keeps evolving; only the screen sleeps)
OUTPUT="$(wlr-randr 2>/dev/null | awk 'NR==1{print $1}')"; OUTPUT="${OUTPUT:-HDMI-A-1}"
( crontab -l 2>/dev/null | grep -v halocline-panel
  echo "0 $OFF * * * WAYLAND_DISPLAY=wayland-1 XDG_RUNTIME_DIR=/run/user/$(id -u) wlr-randr --output $OUTPUT --off # halocline-panel"
  echo "0 $ON * * * WAYLAND_DISPLAY=wayland-1 XDG_RUNTIME_DIR=/run/user/$(id -u) wlr-randr --output $OUTPUT --on # halocline-panel" ) | crontab -
# 4. no screen blanking during the day
sudo raspi-config nonint do_blanking 1 || true
echo "Done. Reboot: the reef starts by itself. Panel off at $OFF:00, on at $ON:00 ($OUTPUT)."
