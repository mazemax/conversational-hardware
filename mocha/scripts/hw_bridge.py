#!/usr/bin/env python3
"""ESP-Mosaico serial-to-HTTP bridge — connects the real device to the app.

The Mocha firmware detects movement on-device and prints results over USB
serial (mocha_tilt / mocha_explore / mocha_turn tags). This bridge relays
those real detections to the Next.js telemetry API so the live hardware
drives the activity. Messages are tagged input_source: 'live' because they
genuinely originate from the physical device — this bridge must never
synthesize or replay events (PRD §8 honesty contract).

Forwarded:
  mocha_explore: EVENT explore seq=N dur=MS  -> movement event (explore)
  mocha_tilt:  ORIENT pitch=P roll=R tilt=T  -> orientation (~10Hz stream)
  mocha_turn:  EVENT ...                     -> logged only (no app mapping)

Usage:
  python scripts/hw_bridge.py --port COM10 --url http://localhost:3002
  python scripts/hw_bridge.py --port COM10 --session <id>

Requires: pyserial
"""

import argparse
import json
import re
import sys
import time
import urllib.request

try:
    import serial
except ImportError:
    sys.exit("pyserial required: pip install pyserial")

EXPLORE_EVENT = re.compile(r"EVENT explore seq=(\d+) dur=(\d+)")
ORIENT = re.compile(r"ORIENT pitch=([-\d.]+) roll=([-\d.]+) tilt=([-\d.]+)")
TURN_EVENT = re.compile(r"mocha_turn: EVENT")


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--port", required=True, help="Serial port, e.g. COM10")
    p.add_argument("--baud", type=int, default=115200)
    p.add_argument("--url", default="http://localhost:3000",
                   help="Base URL of the Mocha app")
    p.add_argument("--session", default=None,
                   help="Session id to route telemetry to (default: current session)")
    return p.parse_args()


def post(url: str, session: str | None, payload: dict) -> bool:
    body = {**payload, "sessionId": session} if session else payload
    req = urllib.request.Request(
        f"{url}/api/telemetry",
        data=json.dumps(body).encode(),
        method="POST",
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as res:
            return res.status < 300
    except Exception as error:  # noqa: BLE001 — report and keep streaming
        print(f"  ! POST failed: {error}", flush=True)
        return False


def main() -> None:
    args = parse_args()
    url = args.url.rstrip("/")
    print(f"Bridge: {args.port} -> {url}/api/telemetry"
          f"{f' (session {args.session})' if args.session else ' (current session)'}")
    print("Relaying real device events as input_source 'live'. Ctrl+C to stop.")

    ser = serial.Serial(args.port, args.baud, timeout=0.5)
    time.sleep(0.2)
    ser.reset_input_buffer()
    forwarded = dropped = 0

    try:
        while True:
            raw = ser.readline()
            if not raw:
                continue
            line = raw.decode("utf-8", errors="replace").strip()

            m = EXPLORE_EVENT.search(line)
            if m:
                seq, dur = int(m.group(1)), int(m.group(2))
                ok = post(url, args.session, {
                    "type": "movement", "seq": seq, "mode": "explore",
                    "ts": round(time.time() * 1000),
                    "inputSource": "live",
                    "meta": {"durationMs": dur},
                })
                forwarded += ok
                dropped += not ok
                print(f"-> movement seq={seq} dur={dur}ms {'OK' if ok else 'REJECTED'}", flush=True)
                continue

            m = ORIENT.search(line)
            if m:
                post(url, args.session, {
                    "type": "orientation",
                    "pitchDeg": float(m.group(1)), "rollDeg": float(m.group(2)),
                    "ts": round(time.time() * 1000),
                    "inputSource": "live",
                })
                continue

            if TURN_EVENT.search(line):
                print(f"   (turn event, not mapped: {line[:70]})", flush=True)
    except KeyboardInterrupt:
        pass
    finally:
        ser.close()
        print(f"\nBridge stopped. forwarded={forwarded} rejected={dropped}")


if __name__ == "__main__":
    main()
