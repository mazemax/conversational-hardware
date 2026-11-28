# Mocha device firmware (ESP-Mosaico CoreBoard V1.2)

Movement recognition for the Mocha handheld. Runs on the ESP32-S31 with the onboard BMI270 IMU and vibration motor, and reports movements to the Mocha app (`mocha/`) as `/api/telemetry` messages, over USB (via `bridge/bridge.py`) or directly over Wi-Fi.

Architecture and diagrams: [`docs/mocha-device-architecture.md`](../../docs/mocha-device-architecture.md).

## What it detects

| Recogniser | Movement | Default thresholds | Console line |
|---|---|---|---|
| Explore (carry-and-walk) | moving vs still, never speed | score > 0.5 m/s² for 3 s, then one event per 4 s; 1 s still ends the bout | `EVENT explore seq=N dur=MS` |
| Tilt-and-return | tilt ≥ 30°, hold 300 ms, back to neutral within 2 s; 1.5 s refractory; neutral auto-adopts after 1.5 s held still | | `EVENT cycle seq=N tilt=DEG dur=MS` |
| Wheel turns | full 360° rotation on any axis, progress every 90° | | `EVENT turn ...`, `EVENT progress ...` |

Every counted explore/tilt movement pulses the motor. Orientation streams at ~10 Hz (`ORIENT pitch= roll= tilt=`).

## Build

Requires ESP-IDF on `release/v6.2` (ESP32-S31 is a preview target) and the Mosaico BSP cloned next to the repo root:

```bash
git clone --depth 1 https://github.com/esp-mosaico/esp-mosaico-bsp.git esp-mosaico-bsp   # from repo root
git clone -b release/v6.2 --recursive https://github.com/espressif/esp-idf.git ~/esp/esp-idf
~/esp/esp-idf/install.sh esp32s31
. ~/esp/esp-idf/export.sh
cd firmware/mocha-turn
idf.py --preview set-target esp32s31
idf.py --preview build
```

## Flash

The Type-C port is the chip's native USB. The running firmware exposes a CDC console named **Mocha Turn Sensor**.

- **Already running this firmware:** send `dfu` on the console to reboot into ROM download mode, then flash.
- **First time / other firmware:** power off, hold **BOOT**, tap **POWER**, release BOOT (screen stays black).

Use `--no-stub` (the stub flasher drops the USB-OTG link on this chip):

```bash
cd build
python -m esptool --chip esp32s31 -p /dev/serial/by-id/usb-Espressif_ESP32-S31_* \
  --before no-reset --after no-reset --no-stub write-flash @flash_args
```

Then power-cycle (hold POWER ~5 s, tap POWER). To restore the factory firmware use the web flasher at https://mosaico.ai/en/firmware.

On Linux the serial port belongs to the `uucp` (Arch) or `dialout` (Debian/Ubuntu) group.

## Console commands

Type on the USB console (115200, line-terminated), or on `bridge.py`'s stdin, which forwards lines to the board.

| Command | Effect |
|---|---|
| `tilt 30` · `stability 300` · `return 2000` · `refractory 1500` | tilt thresholds |
| `neutral` · `state` | re-capture neutral pose · print tilt thresholds |
| `explore 0.5` · `hold 3000` · `still 1000` · `erefractory 4000` · `explore` | explore thresholds · print them |
| `mode explore` / `mode tilt` | which movements are sent over Wi-Fi (must match the app session mode) |
| `wifi <ssid> <password>` · `url http://<app-host>:3000` · `session <id>` / `session clear` · `wifistatus` | Wi-Fi telemetry (stored in NVS, password never logged) |
| `dfu` · `reboot` | reboot to ROM download mode · restart |

Use either Wi-Fi telemetry **or** the USB bridge, not both, or movements are sent twice.

## Tester guide

1. Press POWER. Leave Mocha still on the table ~8 s until she buzzes (gyro warm-up + calibration).
2. **Walk** holding her: buzz after ~3 s, then every ~4 s. **Stand or sit still:** nothing.
3. **Tilt** ~30°+, hold half a second, return: one buzz.
4. Battery is small (65–80 mAh): charge over USB-C between sessions.

## Telemetry sent (both paths)

Matches `mocha/lib/types.ts`; every message has `inputSource: "live"`.

```json
{"type":"movement","seq":1795843832,"mode":"explore","ts":1795843832143,"inputSource":"live","meta":{"durationMs":4000}}
{"type":"movement","seq":1795843833,"mode":"tilt","ts":1795843832500,"inputSource":"live","meta":{"tiltDeg":42.0,"durationMs":1500}}
{"type":"orientation","pitchDeg":3.2,"rollDeg":-1.1,"ts":1795843831536,"inputSource":"live"}
{"type":"state","ts":1795843831536,"inputSource":"live","audioPath":"web","wifiRssi":-52,"thresholds":{"tiltDeg":30,"stabilityMs":300,"returnMs":2000,"refractoryMs":1500}}
```

## Verified on hardware

- Tilt-and-return: 14/14 deliberate cycles counted, 0 while still.
- Explore: continuous walking → one event every 4.0 s; still on table → score 0.01–0.05, 0 events.
- No reboots over multi-minute runs (8 KB main stack).
- Wi-Fi telemetry: builds and boots; not yet tested against the live app.
