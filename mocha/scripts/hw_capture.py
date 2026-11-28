#!/usr/bin/env python3
"""ESP-Mosaico raw IMU capture -- Phase 0 hardware check (implementation plan).

Streams lines from the device's serial port into a timestamped JSONL file for
offline scoring by hw_score.py (the move-vs-still decision gate). Works with
any line-based serial output; parsing of the IMU fields happens at score time
so this tool is independent of the starter SDK's exact format.

Capture protocol for the decision gate (10 repetitions):
  alternate carrying Mocha in motion (~5s walking) and holding her still (~5s),
  starting with stillness. hw_score.py assumes this layout; keep it steady.

Usage:
  python scripts/hw_capture.py --port COM7 --out capture/gate-run1.jsonl
  python scripts/hw_capture.py --port COM7 --duration 105 --preview

Requires: pyserial (pip install pyserial)
"""

import argparse
import json
import sys
import time
from datetime import datetime
from pathlib import Path

try:
    import serial
except ImportError:
    sys.exit("pyserial required: pip install pyserial")


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--port", required=True, help="Serial port, e.g. COM7")
    p.add_argument("--baud", type=int, default=115200, help="Baud rate (default 115200)")
    p.add_argument("--out", required=True, help="Output JSONL path")
    p.add_argument("--duration", type=float, default=105.0,
                   help="Seconds to capture (default 105 = 10 reps of 5s move + 5s still + margin)")
    p.add_argument("--preview", action="store_true",
                   help="Print a live line preview every 5s so you can see data flowing")
    return p.parse_args()


def main() -> None:
    args = parse_args()
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)

    print(f"Opening {args.port} @ {args.baud} …")
    ser = serial.Serial(args.port, args.baud, timeout=0.5)
    time.sleep(0.3)
    ser.reset_input_buffer()

    print(f"Capturing {args.duration:.0f}s -> {out}")
    print("Protocol: START STILL ~5s, then alternate walk ~5s / still ~5s, 10 reps.")

    t0 = time.time()
    last_preview = 0.0
    lines = 0
    with out.open("w", encoding="utf-8") as f:
        while time.time() - t0 < args.duration:
            raw = ser.readline()
            if not raw:
                continue
            line = raw.decode("utf-8", errors="replace").strip()
            if not line:
                continue
            rec = {"ts": round(time.time() * 1000), "line": line}
            f.write(json.dumps(rec) + "\n")
            lines += 1
            if args.preview and time.time() - last_preview >= 5:
                last_preview = time.time()
                print(f"  [{time.time() - t0:5.1f}s] {lines:6d} lines | last: {line[:80]}")

    ser.close()
    elapsed = time.time() - t0
    print(f"Done: {lines} lines in {elapsed:.1f}s -> {out}")
    print("Next: python scripts/hw_score.py --capture " + str(out))


if __name__ == "__main__":
    main()
