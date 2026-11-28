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
SCORE = re.compile(r"EXPLORE score=([-\d.]+)")
TURN_EVENT = re.compile(r"mocha_turn: EVENT")

# Score-gated bout derivation (--threshold): mirrors the explore constants.
HOLD_S, STILL_EXIT_S, REFRACTORY_S = 3.0, 1.0, 4.0


class ScoreGater:
    """Derives movement bouts from the device's live score stream at a chosen
    threshold, instead of the firmware's compiled-in one (F-D3 runtime tuning).
    Emits at most one movement event per bout, with refractory."""

    def __init__(self, threshold: float, emit) -> None:
        self.threshold = threshold
        self.emit = emit            # callable(seq, duration_ms)
        self.seq = 0
        self.candidate_start: float | None = None
        self.quiet_since: float | None = None
        self.refractory_until = 0.0

    def feed(self, t: float, score: float) -> None:
        moving = score > self.threshold
        if moving:
            self.quiet_since = None
            if self.candidate_start is None and t >= self.refractory_until:
                self.candidate_start = t
            return
        if self.candidate_start is None:
            return
        self.quiet_since = t if self.quiet_since is None else self.quiet_since
        if t - self.quiet_since >= STILL_EXIT_S:
            bout_dur = self.quiet_since - self.candidate_start
            if bout_dur >= HOLD_S:
                self.seq += 1
                self.emit(self.seq, round(bout_dur * 1000))
                self.refractory_until = self.quiet_since + REFRACTORY_S
            self.candidate_start = None
            self.quiet_since = None

    def finish(self, t: float) -> None:
        """Flush a bout still open at end-of-stream (replay/test use)."""
        if self.candidate_start is not None and t - self.candidate_start >= HOLD_S:
            self.seq += 1
            self.emit(self.seq, round((t - self.candidate_start) * 1000))
        self.candidate_start = None
        self.quiet_since = None


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--port", required=True, help="Serial port, e.g. COM10")
    p.add_argument("--baud", type=int, default=115200)
    p.add_argument("--url", default="http://localhost:3000",
                   help="Base URL of the Mocha app")
    p.add_argument("--session", default=None,
                   help="Session id to route telemetry to (default: current session)")
    p.add_argument("--threshold", type=float, default=None,
                   help="If set, derive bouts from the device's live score= stream at "
                        "this threshold (hold 3s / still exit 1s / refractory 4s) instead "
                        "of forwarding firmware EVENTs. Runtime tuning without reflashing (F-D3).")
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

    def send_movement(seq: int, dur_ms: int) -> None:
        nonlocal forwarded, dropped
        ok = post(url, args.session, {
            "type": "movement", "seq": seq, "mode": "explore",
            "ts": round(time.time() * 1000),
            "inputSource": "live",
            "meta": {"durationMs": dur_ms},
        })
        forwarded += ok
        dropped += not ok
        print(f"-> movement seq={seq} dur={dur_ms}ms "
              f"(score-gated @{args.threshold}) {'OK' if ok else 'REJECTED'}", flush=True)

    gater = ScoreGater(args.threshold, send_movement) if args.threshold else None

    try:
        while True:
            raw = ser.readline()
            if not raw:
                continue
            line = raw.decode("utf-8", errors="replace").strip()
            now = time.time()

            m = SCORE.search(line)
            if m and gater:
                gater.feed(now, float(m.group(1)))
                continue

            m = EXPLORE_EVENT.search(line)
            if m and not gater:
                seq, dur = int(m.group(1)), int(m.group(2))
                send_movement(seq, dur)
                continue

            m = ORIENT.search(line)
            if m:
                post(url, args.session, {
                    "type": "orientation",
                    "pitchDeg": float(m.group(1)), "rollDeg": float(m.group(2)),
                    "ts": round(now * 1000),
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
