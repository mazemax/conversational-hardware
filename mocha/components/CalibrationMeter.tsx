"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useMochaStore } from "@/lib/store";
import type { InteractionMode } from "@/lib/types";
import { cn } from "@/lib/cn";

/**
 * Calibration meter (UX spec §5-S2): "Hold still for a moment…" — a 2s
 * stability ring fills (gold sweep) from LIVE orientation variance on the
 * SSE stream. Success: leaf flash + `onSuccess` (Mocha nods). After 6s
 * without stability a gentle hint appears — never an error. No stream →
 * AWAITING DEVICE; the quest can still start (§8 honesty). Explore calls
 * the device "Mocha" (she is being carried); tilt calls it "the device".
 */

const STABLE_VARIANCE = 6; // deg² — generous; a palm-held device is calm
const FILL_MS = 2000;
const HINT_AFTER_MS = 6000;

export default function CalibrationMeter({
  mode = "tilt",
  onSuccess,
  className,
}: {
  mode?: InteractionMode;
  onSuccess?: () => void;
  className?: string;
}) {
  const reduced = useReducedMotion() ?? false;
  const orientation = useMochaStore((s) => s.device.orientation);
  const [fill, setFill] = useState(0);
  const [succeeded, setSucceeded] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const samples = useRef<{ pitch: number; roll: number }[]>([]);
  const fillRef = useRef(0);
  const startAt = useRef(0);
  const onSuccessRef = useRef(onSuccess);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);

  const awaiting = !orientation;

  useEffect(() => {
    if (awaiting || succeeded) return;
    if (!startAt.current) startAt.current = Date.now();
    const id = setInterval(() => {
      const o = useMochaStore.getState().device.orientation;
      if (!o) return;
      samples.current.push({ pitch: o.pitchDeg, roll: o.rollDeg });
      if (samples.current.length > 20) samples.current.shift(); // ~2s at 10Hz

      const n = samples.current.length;
      let variance = 0;
      if (n >= 8) {
        const meanP = samples.current.reduce((a, s) => a + s.pitch, 0) / n;
        const meanR = samples.current.reduce((a, s) => a + s.roll, 0) / n;
        variance =
          samples.current.reduce(
            (a, s) => a + (s.pitch - meanP) ** 2 + (s.roll - meanR) ** 2,
            0,
          ) / n;
      }

      fillRef.current =
        n >= 8 && variance < STABLE_VARIANCE
          ? Math.min(1, fillRef.current + 100 / FILL_MS)
          : Math.max(0, fillRef.current - 200 / FILL_MS);
      setFill(fillRef.current);
      if (fillRef.current >= 1) {
        setSucceeded(true);
        onSuccessRef.current?.();
      }

      if (Date.now() - startAt.current > HINT_AFTER_MS) setShowHint(true);
    }, 100);
    return () => clearInterval(id);
  }, [awaiting, succeeded]);

  const R = 30;
  const CIRC = 2 * Math.PI * R;

  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-2xl border border-ink/10 bg-panel/70 px-4 py-3 shadow-panel",
        className,
      )}
    >
      <svg viewBox="0 0 72 72" className="h-14 w-14 -rotate-90" aria-hidden>
        <circle cx={36} cy={36} r={R} fill="none" stroke="#7A748C" strokeWidth={5} opacity={0.25} />
        <motion.circle
          cx={36}
          cy={36}
          r={R}
          fill="none"
          stroke={succeeded ? "#4E9B6B" : "#F4B860"}
          strokeWidth={5}
          strokeLinecap="round"
          strokeDasharray={CIRC}
          animate={{ strokeDashoffset: CIRC * (1 - (succeeded ? 1 : fill)) }}
          transition={reduced ? { duration: 0.12 } : { duration: 0.15 }}
        />
      </svg>
      <div>
        <p className="text-[13px] font-bold uppercase tracking-[0.08em] text-muted">
          {awaiting
            ? "Awaiting device"
            : succeeded
              ? "Nicely still"
              : mode === "explore"
                ? "Hold Mocha still for a moment…"
                : "Hold the device still…"}
        </p>
        {showHint && !succeeded && !awaiting && (
          <p className="mt-0.5 text-sm italic text-ink/70">psst… rest it on your palm</p>
        )}
        {succeeded && (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="mt-0.5 text-sm font-semibold text-leaf"
          >
            Calibration set — Mocha nods
          </motion.p>
        )}
      </div>
    </div>
  );
}
