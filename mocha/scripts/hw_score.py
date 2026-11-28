#!/usr/bin/env python3
"""Move-vs-still decision-gate scorer -- the brief's "first hardware check".

Scores a raw capture (hw_capture.py) with the candidate explore pipeline and
prints the confusion matrix that decides the demo interaction:
choose `explore` only if moved-vs-still classification is >=9/10 correct both
ways AND a deliberate-stillness stretch yields zero false movement.

The detection pipeline mirrors the server constants (lib/constants.ts) and the
implementation plan: high-passed |a| (gravity removal), std-dev over a ~1.5s
window as the movement score, bout = score above threshold continuously for
>= HOLD_MS, ended by STILL_MS of quiet, refractory between counted bouts.

Protocol assumption (hw_capture.py instructs the user):
  start with ~STILL_S of stillness, then alternate MOVE_S walk / STILL_S still
  for --reps repetitions. First second of each segment is discarded (transient).

Usage:
  python scripts/hw_score.py --capture capture/gate-run1.jsonl
  python scripts/hw_score.py --capture run.jsonl --reps 10 --move-s 5 --still-s 5
      --threshold 0.5 --min-bout-s 3.0 --quiet-s 1.0 --refractory-s 4.0
"""

import argparse
import json
import math
import sys
from dataclasses import dataclass
from pathlib import Path

# Defaults mirror mocha/lib/constants.ts (implementation plan reference values).
DEFAULT_THRESHOLD = 0.5      # EXPLORE_MOVEMENT_THRESHOLD (m/s^2)
DEFAULT_MIN_BOUT_S = 3.0     # EXPLORE_HOLD_MS / 1000
DEFAULT_QUIET_S = 1.0        # EXPLORE_STILL_MS / 1000
DEFAULT_REFRACTORY_S = 4.0   # EXPLORE_REFRACTORY_MS / 1000
WINDOW_S = 1.5               # score window
LOWPASS_ALPHA = 0.1          # gravity-removal smoothing (~0.5s @ 50Hz)
SETTLE_S = 1.0               # discarded at each segment start


@dataclass
class Sample:
    t: float                  # seconds since capture start
    hp: tuple[float, float, float]  # high-passed ax, ay, az (gravity removed)


# ---------------------------------------------------------------------------
# Parsing -- the starter's exact format is confirmed at first hardware contact.
# Generic strategy: pull all numbers out of each line; if a line carries at
# least 3 numbers take the first three as ax, ay, az. Units: m/s^2 by default;
# pass g_scale=9.81 when the device reports g so the threshold stays in m/s^2.
# ---------------------------------------------------------------------------

def parse_capture(path: Path, g_scale: float = 1.0) -> list[Sample]:
    """Best-effort conversion of a capture file into (t, high-passed axyz)."""
    rows: list[tuple[float, tuple[float, float, float]]] = []
    t0_ms: float | None = None
    for raw in path.read_text(encoding="utf-8", errors="replace").splitlines():
        try:
            rec = json.loads(raw)
        except json.JSONDecodeError:
            continue
        ts_ms, line = float(rec["ts"]), str(rec["line"])
        nums = _numbers(line)
        if len(nums) < 3:
            continue
        if t0_ms is None:
            t0_ms = ts_ms
        rows.append(((ts_ms - t0_ms) / 1000.0,
                     (nums[0] * g_scale, nums[1] * g_scale, nums[2] * g_scale)))

    if len(rows) < 10:
        sys.exit(f"Too few IMU samples parsed ({len(rows)}). Check the capture format.")

    # High-pass per axis: hp = a - lowpass(a). Magnitude-domain std saturates
    # against the gravity DC; per-axis variance is the sensitive energy measure.
    samples: list[Sample] = []
    lp = [rows[0][1][0], rows[0][1][1], rows[0][1][2]]
    for t, (ax, ay, az) in rows:
        lp[0] += LOWPASS_ALPHA * (ax - lp[0])
        lp[1] += LOWPASS_ALPHA * (ay - lp[1])
        lp[2] += LOWPASS_ALPHA * (az - lp[2])
        samples.append(Sample(t=t, hp=(ax - lp[0], ay - lp[1], az - lp[2])))
    return samples


def parse_score_capture(path: Path) -> list[tuple[float, float]]:
    """Device-pipeline captures: extract the explore score from firmware lines
    like 'mocha_explore: EXPLORE score=0.42 moving=1 bout=0'. The device IS the
    pipeline under test, so the gate thresholds its own score stream."""
    out: list[tuple[float, float]] = []
    t0_ms: float | None = None
    for raw in Path(path).read_text(encoding="utf-8", errors="replace").splitlines():
        try:
            rec = json.loads(raw)
        except json.JSONDecodeError:
            continue
        ts_ms, line = float(rec["ts"]), str(rec["line"])
        if "score=" not in line:
            continue
        try:
            score = float(line.split("score=")[1].split()[0])
        except (IndexError, ValueError):
            continue
        if t0_ms is None:
            t0_ms = ts_ms
        out.append(((ts_ms - t0_ms) / 1000.0, score))
    if len(out) < 5:
        sys.exit("Too few EXPLORE score lines parsed. Is the explore firmware running?")
    return out


def _numbers(line: str) -> list[float]:
    """Extract floats from a line, accepting common separators/labels."""
    out: list[float] = []
    for token in line.replace(":", " ").replace(",", " ").replace("=", " ").split():
        try:
            out.append(float(token))
        except ValueError:
            continue
    return out


# ---------------------------------------------------------------------------
# Detection -- mirrors the firmware/server explore pipeline.
# ---------------------------------------------------------------------------

def movement_score(samples: list[Sample], i: int, window_s: float, dt: float) -> float:
    """sqrt(sum of per-axis variances) over the trailing window -- the movement
    energy. (0 before enough data.)"""
    n = max(1, int(window_s / dt))
    start = max(0, i - n + 1)
    window = samples[start:i + 1]
    if len(window) < n // 2:
        return 0.0
    score_sq = 0.0
    for axis in range(3):
        vals = [s.hp[axis] for s in window]
        mean = sum(vals) / len(vals)
        score_sq += sum((v - mean) ** 2 for v in vals) / len(vals)
    return math.sqrt(score_sq)


def detect_bouts(samples: list[Sample], threshold: float, min_bout_s: float,
                 quiet_s: float, refractory_s: float) -> list[tuple[float, float]]:
    """Return counted bouts as (start_t, end_t). Mirrors F-D2a semantics."""
    dt = _median_dt(samples)
    bouts: list[tuple[float, float]] = []
    candidate_start: float | None = None
    quiet_since: float | None = None
    refractory_until = -1.0

    for i, s in enumerate(samples):
        score = movement_score(samples, i, WINDOW_S, dt)
        moving = score > threshold

        if moving:
            quiet_since = None
            if candidate_start is None and s.t >= refractory_until:
                candidate_start = s.t
        else:
            if candidate_start is not None:
                quiet_since = s.t if quiet_since is None else quiet_since
                if s.t - quiet_since >= quiet_s:
                    if quiet_since - candidate_start >= min_bout_s:
                        bouts.append((candidate_start, quiet_since))
                        refractory_until = quiet_since + refractory_s
                    candidate_start = None
                    quiet_since = None
    # Trailing candidate that never got its quiet exit: count if long enough.
    if candidate_start is not None and samples[-1].t - candidate_start >= min_bout_s:
        bouts.append((candidate_start, samples[-1].t))
    return bouts


def _median_dt(samples: list[Sample]) -> float:
    dts = [b.t - a.t for a, b in zip(samples, samples[1:]) if b.t > a.t]
    dts.sort()
    return dts[len(dts) // 2] if dts else 0.02


# ---------------------------------------------------------------------------
# Scoring -- confusion matrix against the protocol's ground truth.
# ---------------------------------------------------------------------------

def ground_truth_segments(total_s: float, reps: int, move_s: float, still_s: float,
                          settle_s: float) -> list[tuple[float, float, str]]:
    """(start, end, label) segments per the capture protocol."""
    segs: list[tuple[float, float, str]] = []
    t = 0.0
    label = "still"
    for _ in range(reps + 1):
        end = t + still_s if label == "still" else t + move_s
        segs.append((t + settle_s, min(end, total_s), label))
        t = end
        label = "move" if label == "still" else "still"
    return [s for s in segs if s[1] - s[0] >= 0.5]


def classify_segments(samples: list[Sample], threshold: float,
                      segs: list[tuple[float, float, str]]) -> dict[str, dict[str, int]]:
    """Per segment: majority vote of per-sample moving/still classification."""
    dt = _median_dt(samples)
    tp = tn = fp = fn = 0
    for start, end, label in segs:
        votes = {"move": 0, "still": 0}
        for i, s in enumerate(samples):
            if start <= s.t < end:
                votes["move" if movement_score(samples, i, WINDOW_S, dt) > threshold else "still"] += 1
        predicted = "move" if votes["move"] > votes["still"] else "still"
        if label == "move" and predicted == "move":
            tp += 1
        elif label == "move":
            fn += 1
        elif predicted == "move":
            fp += 1
        else:
            tn += 1
    return {"tp": tp, "tn": tn, "fp": fp, "fn": fn}


def _load_labels(path: Path) -> list[tuple[float, float, str]]:
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    segs = [(float(a), float(b), str(l)) for a, b, l in raw]
    bad = [l for _, _, l in segs if l not in ("move", "still")]
    if bad:
        sys.exit(f"--labels entries must be 'move' or 'still', got: {bad}")
    return segs


def score_stream(args: argparse.Namespace,
                 label_segs: list[tuple[float, float, str]] | None = None) -> None:
    """Gate a device-pipeline capture: classify each EXPLORE-score sample by
    the threshold, majority-vote per labeled/protocol segment, print the matrix."""
    stream = parse_score_capture(args.capture)
    total_s = stream[-1][0]
    segs = label_segs or ground_truth_segments(
        total_s, args.reps, args.move_s, args.still_s, SETTLE_S)
    tp = tn = fp = fn = 0
    for start, end, label in segs:
        votes = {"move": 0, "still": 0}
        for t, score in stream:
            if start <= t < end:
                votes["move" if score > args.threshold else "still"] += 1
        predicted = "move" if votes["move"] > votes["still"] else "still"
        if label == "move" and predicted == "move":
            tp += 1
        elif label == "move":
            fn += 1
        elif predicted == "move":
            fp += 1
        else:
            tn += 1
    move_total, still_total = tp + fn, tn + fp
    move_ok = tp / move_total if move_total else 0.0
    still_ok = tn / still_total if still_total else 0.0
    peak_still = max((s for t, s in stream
                      if any(l == "still" and a <= t < b for a, b, l in segs)), default=0.0)

    print(f"Capture: {args.capture} (device-pipeline score stream)")
    print(f"  score samples={len(stream)} span={total_s:.1f}s")
    print(f"  segments: {len(segs)} ({move_total} move / {still_total} still)")
    print()
    print("Confusion matrix (per-segment majority vote on EXPLORE score):")
    print(f"  move  classified correctly : {tp}/{move_total}  ({move_ok:.0%})")
    print(f"  still classified correctly : {tn}/{still_total}  ({still_ok:.0%})")
    print(f"  false movement on stillness: {fp}")
    print(f"  missed movement            : {fn}")
    print(f"  peak score during stillness: {peak_still:.3f} (threshold {args.threshold})")
    print()
    bar = 0.9
    verdict = (
        "CHOOSE EXPLORE -- device pipeline reliably separates movement from stillness"
        if move_ok >= bar and still_ok >= bar and fp == 0
        else "FALL BACK TO TILT -- device pipeline misses the 9/10 + zero-false-positive bar"
    )
    print(f"threshold={args.threshold} -> {verdict}")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--capture", required=True, type=Path)
    p.add_argument("--reps", type=int, default=10, help="move/still repetitions (default 10)")
    p.add_argument("--move-s", type=float, default=5.0)
    p.add_argument("--still-s", type=float, default=5.0)
    p.add_argument("--threshold", type=float, default=DEFAULT_THRESHOLD,
                   help="Movement-energy threshold in m/s^2 (default 0.5)")
    p.add_argument("--g", action="store_true",
                   help="Capture reports accelerations in g; scale to m/s^2 before scoring")
    p.add_argument("--min-bout-s", type=float, default=DEFAULT_MIN_BOUT_S)
    p.add_argument("--quiet-s", type=float, default=DEFAULT_QUIET_S)
    p.add_argument("--refractory-s", type=float, default=DEFAULT_REFRACTORY_S)
    p.add_argument("--format", choices=["accel", "score"], default="accel",
                   help="accel: re-derive movement from raw ax/ay/az lines (default). "
                        "score: threshold the firmware's own EXPLORE score= stream — "
                        "the device pipeline is under test.")
    p.add_argument("--labels", type=Path, default=None,
                   help="JSON file [[start_s, end_s, 'move'|'still'], ...] — ground truth "
                        "for captures where the protocol timing wasn't followed exactly. "
                        "Overrides the --reps protocol segmentation.")
    args = p.parse_args()

    label_segs = _load_labels(args.labels) if args.labels else None

    if args.format == "score":
        score_stream(args, label_segs)
        return

    samples = parse_capture(args.capture, g_scale=9.81 if args.g else 1.0)
    total_s = samples[-1].t
    segs = ground_truth_segments(total_s, args.reps, args.move_s, args.still_s, SETTLE_S)
    m = classify_segments(samples, args.threshold, segs)
    bouts = detect_bouts(samples, args.threshold, args.min_bout_s, args.quiet_s, args.refractory_s)

    move_total = m["tp"] + m["fn"]
    still_total = m["tn"] + m["fp"]
    move_ok = m["tp"] / move_total if move_total else 0.0
    still_ok = m["tn"] / still_total if still_total else 0.0

    print(f"Capture: {args.capture}")
    print(f"  samples={len(samples)} span={total_s:.1f}s "
          f"median dt={_median_dt(samples) * 1000:.1f}ms")
    print(f"  segments: {len(segs)} ({move_total} move / {still_total} still)")
    print()
    print("Confusion matrix (per-segment majority vote):")
    print(f"  move  classified correctly : {m['tp']}/{move_total}  ({move_ok:.0%})")
    print(f"  still classified correctly : {m['tn']}/{still_total}  ({still_ok:.0%})")
    print(f"  false movement on stillness: {m['fp']}")
    print(f"  missed movement            : {m['fn']}")
    print()
    print(f"Detected bouts: {len(bouts)} "
          + (", ".join(f"[{a:.1f}-{b:.1f}s]" for a, b in bouts[:12]) or "none"))
    print()
    explore_bar = 0.9
    verdict = (
        "CHOOSE EXPLORE -- pipeline reliably separates movement from stillness"
        if move_ok >= explore_bar and still_ok >= explore_bar and m["fp"] == 0
        else "FALL BACK TO TILT -- pipeline does not meet the 9/10 + zero-false-positive bar"
    )
    print(f"threshold={args.threshold} hold={args.min_bout_s}s quiet={args.quiet_s}s "
          f"refractory={args.refractory_s}s -> {verdict}")


if __name__ == "__main__":
    main()
