"use client";

import { useMotionValue, useAnimationFrame } from "framer-motion";
import { useRef } from "react";
import { useMochaStore } from "./store";

/**
 * Live movement-stream analysis — used by MochaCharacter to derive ambient
 * liveliness (e.g. a walking-with-you pose) from the REAL device orientation
 * stream in the store. Reads inside one rAF callback: no re-renders, no
 * simulated data. Movement is detected from the angular rate between
 * successive orientation samples; the resulting `activity` motion value
 * (0..1) measures *moving*, never speed.
 *
 * Honesty contract: `hasStream` is false until the first real orientation
 * sample arrives; callers hide movement-driven meters rather than simulate.
 */

/** Angular rate (deg/s) above which the stream counts as "moving". */
export const MOVE_RATE_DEG_S = 12;
/** Reported stillness (ms) before the sniffing-around pose takes over. */
export const STILL_POSE_MS = 3000;

export interface MovementStream {
  /** Smoothed 0..1 movement activity (motion value — read in loops). */
  activity: ReturnType<typeof useMotionValue<number>>;
  /** Estimated gait frequency in Hz (1.3–2.6), for trot/ear-flap cycles. */
  gaitHz: { current: number };
  /** Accumulated stillness in ms while the stream reports no motion. */
  stillForMs: { current: number };
  /** Latest smoothed fill increment target — set by consumers if needed. */
  lastSampleAt: { current: number | null };
}

export function useMovementStream(): MovementStream {
  const activity = useMotionValue(0);
  const gaitHz = useRef(1.6);
  const stillForMs = useRef(0);
  const lastSampleAt = useRef<number | null>(null);
  const lastSample = useRef<{
    pitch: number;
    roll: number;
    ts: number;
  } | null>(null);

  useAnimationFrame((_, delta) => {
    const device = useMochaStore.getState().device;
    const dtMs = Math.min(delta, 100);
    if (!device.orientation || device.orientationAt === null) {
      lastSample.current = null;
      activity.set(Math.max(0, activity.get() - dtMs / 400));
      return;
    }
    const o = device.orientation;
    lastSampleAt.current = device.orientationAt;

    let target = 0;
    const prev = lastSample.current;
    if (prev) {
      const dt = Math.max(0.02, (device.orientationAt - prev.ts) / 1000);
      const rate =
        (Math.abs(o.pitchDeg - prev.pitch) + Math.abs(o.rollDeg - prev.roll)) /
        dt;
      target = rate > MOVE_RATE_DEG_S * 2 ? 1 : rate > MOVE_RATE_DEG_S ? 0.6 : 0;
    }
    lastSample.current = { pitch: o.pitchDeg, roll: o.rollDeg, ts: device.orientationAt };

    const dtSec = Math.max(dtMs / 1000, 0.001);
    const k = 1 - Math.exp(-dtSec / 0.25);
    const next = activity.get() + (target - activity.get()) * k;
    activity.set(next);

    // Gait estimate: energy-scaled trot frequency, clamped to a natural range.
    const gaitTarget = 1.3 + next * 1.3;
    gaitHz.current += (gaitTarget - gaitHz.current) * k;

    if (next > 0.3) stillForMs.current = 0;
    else stillForMs.current += dtMs;
  });

  return { activity, gaitHz, stillForMs, lastSampleAt };
}

/**
 * True when the store carries a live orientation stream (any mode). Selector
 * granularity is stream presence only — it does NOT re-render per sample.
 */
export function useHasOrientationStream(): boolean {
  return useMochaStore((s) => s.device.orientationAt !== null);
}
