"""Mocha device bridge: ESP-Mosaico USB serial -> Next.js /api/telemetry.

Board log lines handled (ESP-IDF prefix like `I (12345) mocha_tilt: ` is ignored):
    EVENT cycle seq=<n> tilt=<deg> dur=<ms>      tilt-and-return cycle   -> movement mode=tilt
    EVENT explore seq=<n> dur=<ms>               carry-and-walk bout     -> movement mode=explore
    ORIENT pitch=<deg> roll=<deg> tilt=<deg>     orientation (<=10 Hz)   -> orientation
    STATE tilt=<deg> stability=<ms> return=<ms> refractory=<ms>          -> state.thresholds
    EVENT turn / EVENT progress                  ignored

Messages follow TelemetryMessage (mocha/lib/types.ts), all with inputSource "live":
    {type:"movement", seq, mode, ts, inputSource, meta:{tiltDeg?, durationMs}}
    {type:"orientation", pitchDeg, rollDeg, ts, inputSource}
    {type:"state", audioPath:"web", thresholds?, ts, inputSource}

Only movement events matching --mode are posted (the server rejects a mode
mismatch with 409). The board restarts its per-recogniser seq counters on
reboot, so the bridge posts its own monotonic seq starting at --seq-start
(default: current unix seconds, always above previous runs).

Usage:
    .venv/bin/python bridge/bridge.py --app http://localhost:3000
    .venv/bin/python bridge/bridge.py --mode explore --session <id>
    .venv/bin/python bridge/bridge.py --mode tilt --seq-start 1 --port /dev/ttyACM0

Lines typed on stdin are sent to the board, e.g. `tilt 25`, `neutral`,
`explore 0.5`, `state`.
"""

import argparse
import glob
import json
import queue
import re
import sys
import threading
import time
import urllib.error
import urllib.request

import serial

CYCLE_RE = re.compile(r"EVENT cycle seq=(\d+) tilt=([-\d.]+) dur=(\d+)")
EXPLORE_RE = re.compile(r"EVENT explore seq=(\d+) dur=(\d+)")
ORIENT_RE = re.compile(r"ORIENT pitch=([-\d.]+) roll=([-\d.]+)")
STATE_RE = re.compile(r"STATE tilt=([-\d.]+) stability=(\d+) return=(\d+) refractory=(\d+)")
IGNORED_RE = re.compile(r"EVENT (turn|progress)\b")

STATE_PERIOD_S = 2.0
ORIENT_MIN_INTERVAL_S = 0.1


def log(msg):
    print(time.strftime("%H:%M:%S"), msg, flush=True)


def now_ms():
    return int(time.time() * 1000)


class Bridge:
    def __init__(self, app, session, port, verbose, mode="tilt", seq_start=None):
        self.url = app.rstrip("/") + "/api/telemetry"
        self.session = session
        self.port_arg = port
        self.verbose = verbose
        self.mode = mode
        self.next_seq = int(time.time()) if seq_start is None else seq_start
        self.thresholds = None
        self.ser = None
        self.ser_lock = threading.Lock()
        self.last_orient = 0.0
        self.ordered = queue.Queue()
        threading.Thread(target=self._ordered_loop, daemon=True).start()

    def build(self, msg):
        msg = dict(msg, inputSource="live", ts=now_ms())
        if self.session:
            msg["sessionId"] = self.session
        return msg

    def post(self, msg, quiet=False, label=None):
        label = label or msg["type"]
        req = urllib.request.Request(self.url, data=json.dumps(msg).encode(),
                                     headers={"Content-Type": "application/json"},
                                     method="POST")
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                body = resp.read().decode(errors="replace")
                if not quiet or self.verbose:
                    note = ""
                    if msg["type"] == "movement" and '"counted":false' in body.replace(" ", ""):
                        note = " (not counted: quest not active, refractory, or stale seq)"
                    log(f"-> {label} {resp.status} {body}{note}")
        except urllib.error.HTTPError as e:
            body = e.read().decode(errors="replace")[:300]
            log(f"-> {label} REJECTED {e.code}: {body}")
        except OSError as e:
            if not quiet or self.verbose:
                log(f"-> {label} app unreachable: {e}")

    def _ordered_loop(self):
        while True:
            msg, quiet, label = self.ordered.get()
            self.post(msg, quiet, label)

    def send(self, msg, quiet=False, label=None):
        self.ordered.put((self.build(msg), quiet, label))

    def send_unordered(self, msg, quiet=False):
        threading.Thread(target=self.post, args=(self.build(msg), quiet), daemon=True).start()

    def state_loop(self):
        while True:
            time.sleep(STATE_PERIOD_S)
            if self.ser is None:
                continue
            msg = {"type": "state", "audioPath": "web"}
            if self.thresholds:
                msg["thresholds"] = self.thresholds
            self.send(msg, quiet=True)

    def stdin_loop(self):
        for line in sys.stdin:
            cmd = line.strip()
            if not cmd:
                continue
            with self.ser_lock:
                if self.ser is None:
                    log("board not connected")
                    continue
                self.ser.write((cmd + "\r\n").encode())
            log(f"sent to board: {cmd}")

    def movement(self, mode, board_seq, meta, desc):
        if mode != self.mode:
            log(f"board: {desc} board_seq={board_seq} ignored (mode {mode}, bridge in {self.mode})")
            return
        seq = self.next_seq
        self.next_seq += 1
        log(f"board: {desc} board_seq={board_seq} -> posting seq={seq}")
        self.send({"type": "movement", "seq": seq, "mode": mode, "meta": meta},
                  label=f"movement seq={seq}")

    def handle_line(self, line):
        m = CYCLE_RE.search(line)
        if m:
            tilt, dur = float(m.group(2)), int(m.group(3))
            self.movement("tilt", int(m.group(1)), {"tiltDeg": tilt, "durationMs": dur},
                          f"cycle tilt={tilt:.1f} dur={dur}ms")
            return
        m = EXPLORE_RE.search(line)
        if m:
            dur = int(m.group(2))
            self.movement("explore", int(m.group(1)), {"durationMs": dur},
                          f"explore dur={dur}ms")
            return
        m = ORIENT_RE.search(line)
        if m:
            t = time.monotonic()
            if t - self.last_orient < ORIENT_MIN_INTERVAL_S:
                return
            self.last_orient = t
            self.send_unordered({"type": "orientation", "pitchDeg": float(m.group(1)),
                                 "rollDeg": float(m.group(2))}, quiet=True)
            return
        m = STATE_RE.search(line)
        if m:
            self.thresholds = {"tiltDeg": float(m.group(1)), "stabilityMs": int(m.group(2)),
                               "returnMs": int(m.group(3)), "refractoryMs": int(m.group(4))}
            log(f"board thresholds: {self.thresholds}")
            self.send({"type": "state", "audioPath": "web", "thresholds": self.thresholds})
            return
        if IGNORED_RE.search(line):
            if self.verbose:
                log(f"board (ignored): {line}")
            return
        if self.verbose or " W (" in line or " E (" in line or "suppressed" in line or "discarded" in line:
            log(f"board: {line}")

    def serial_loop(self):
        while True:
            port = self.port_arg or next(iter(glob.glob("/dev/serial/by-id/*Mocha*")), None)
            if not port:
                time.sleep(1)
                continue
            try:
                with serial.Serial(port, 115200, timeout=1) as ser:
                    with self.ser_lock:
                        self.ser = ser
                    log(f"board connected on {port}")
                    ser.write(b"state\r\n")
                    while True:
                        raw = ser.readline()
                        if raw:
                            self.handle_line(raw.decode(errors="replace").strip())
            except (serial.SerialException, OSError) as e:
                with self.ser_lock:
                    self.ser = None
                log(f"board disconnected ({e}), retrying")
                time.sleep(1)


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--app", default="http://localhost:3000", help="Next.js app base URL")
    ap.add_argument("--session", help="sessionId (default: app routes to current session)")
    ap.add_argument("--port", help="board serial port (default: auto-detect Mocha)")
    ap.add_argument("--mode", choices=("tilt", "explore"), default="tilt",
                    help="movement mode to forward; must match the session mode (default tilt)")
    ap.add_argument("--seq-start", type=int, default=None,
                    help="first posted movement seq (default: current unix seconds)")
    ap.add_argument("-v", "--verbose", action="store_true")
    args = ap.parse_args()
    if args.seq_start is not None and args.seq_start < 0:
        ap.error("--seq-start must be non-negative")

    b = Bridge(args.app, args.session, args.port, args.verbose, args.mode, args.seq_start)
    log(f"posting to {b.url} mode={b.mode} seq_start={b.next_seq}")
    threading.Thread(target=b.state_loop, daemon=True).start()
    threading.Thread(target=b.stdin_loop, daemon=True).start()
    b.serial_loop()


if __name__ == "__main__":
    main()
