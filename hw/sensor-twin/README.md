# Sensor twin: a real nano reef drives the simulated one (ECE showpiece, plan + firmware)

A small real aquarium (or just a jar of seawater on a windowsill) carries three sensors. An ESP32 reads them once a
minute and posts JSON to the server. The Halocline engine maps them onto its forcing: the real temperature offsets the
thermostat, real light scales the simulated sun, real pH nudges the alkalinity target. The simulated reef then lives
under real weather, and the site can show both side by side.

## Hardware (about $45, verify prices before buying)

| Part | Use | Interface |
|---|---|---|
| ESP32-C3 or ESP32-S3 dev board | Wi-Fi microcontroller | |
| DS18B20, waterproof probe + 4.7 kΩ pull-up | water temperature, ±0.5 °C | 1-Wire, GPIO 4 |
| Analog pH probe + signal board (e.g. DFRobot SEN0161-V2 class) | pH, two-point calibration (pH 7.00, 4.01) | analog |
| ADS1115 16-bit ADC | clean pH reading (the ESP32 ADC is noisy and nonlinear) | I²C 0x48 |
| BH1750 | light, lux | I²C 0x23 |
| 5 V USB supply, small enclosure, cable glands | | |

Wiring: I²C SDA GPIO 8, SCL GPIO 9 (C3) shared by ADS1115 and BH1750; pH board output to ADS1115 A0; DS18B20 data to
GPIO 4 with the pull-up to 3.3 V. Keep the pH probe's ground isolated from pump grounds (ground loops shift pH).

## Data path

ESP32 → `POST http://your-server:8093/twin` (LAN or Tailscale only, shared-secret header) → `data/twin.json` →
engine reads it at each save and applies the mapping below (off unless `P.twin = 1`). No cloud service.

## Mapping onto the model (all bounded so a broken sensor cannot wreck the tank)

| Sensor | Model term | Rule |
|---|---|---|
| water °C | thermostat set-point offset | offset = clamp(T_real − 25, −3, +3) °C, EMA over 6 h |
| lux | surface irradiance multiplier | clamp(lux / lux_ref, 0.2, 1.5); day length from the real light curve |
| pH | alkalinity dosing target | nudge TA target by 50 µM per 0.1 pH below 8.1, bounded |

## Firmware

`twin.ino` (Arduino core for ESP32; libraries: OneWire, DallasTemperature, Adafruit_ADS1X15, BH1750). Fill in
`secrets.h` (Wi-Fi and the shared secret; never committed). Deep sleep between readings: about 2 mA average.

## Status
Firmware written, not flashed (no hardware yet). Server endpoint and engine mapping are specified, not built.
