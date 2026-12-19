# Living Painting (idea 12): Halocline on the wall

A framed matte screen that shows a living reef all day. It runs Halocline Ambient (`site/ambient.html`): the
visitor's own tank, simulated on the device and saved there, so the painting slowly evolves for months.

**Status:** software written and tested in a desktop browser (the ambient app); the Pi setup script is
**untested on hardware**.

## Parts (about $190 to $260)
| Part | Example | Approx. |
|---|---|---|
| Raspberry Pi 5, 4 GB | official | $60 |
| Active cooler + 27 W USB-C supply | official | $20 |
| 15.6" matte IPS panel, 1080p, HDMI | portable-monitor class, anti-glare | $80-140 |
| micro-HDMI to HDMI cable, 30 cm | | $8 |
| 32 GB microSD, A2 | | $10 |
| Shadow-box frame 16x12", matte mat | craft store | $15-25 |

A matte panel matters more than resolution: it is what makes it read as a painting, not a TV.

## Build
1. Flash Raspberry Pi OS (Bookworm, desktop) with auto-login and Wi-Fi set in Raspberry Pi Imager.
2. Copy `setup.sh` to the Pi and run `bash setup.sh` (defaults: hc.poyraz.us/ambient.html, panel on 07:00, off 23:00).
   For a fully offline painting, serve `site/` on the Pi and pass `http://localhost:12100/ambient.html`.
3. Reboot. Mount the panel in the frame with the Pi behind it; one cable to the wall.

## Performance
The ambient app picks the lite tank on small screens. On a Pi 5, expect the lite tank at 24-30 fps at 1080p
(estimate, not measured). If it stutters, open `ambient.html?lite` by passing that URL to `setup.sh`.
