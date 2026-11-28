"use client";

import {
  motion,
  useAnimationFrame,
  useMotionValue,
  useReducedMotion,
} from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useMochaStore } from "@/lib/store";
import { cn } from "@/lib/cn";

/**
 * The Tilt Wheel (UX spec §6.3) — the live movement mirror. A brass
 * garden-wheel gauge at Mocha's feet, driven by the device's REAL orientation
 * stream (lerped at 60fps): tilting turns the wheel gold in the same
 * direction; returning to neutral brings it home. On a counted movement it
 * flashes gold and fires a ring pulse toward the gates (cause → effect).
 * While paused it renders at 40% saturation with a "resting" ribbon — real
 * data, visibly not counting. Honesty rule: no orientation stream → render
 * nothing. Never simulated.
 */

interface TiltWheelProps {
  paused: boolean;
  /** Increment per validated movement — gold flash + ring pulse toward gates. */
  cycleKey?: number;
  className?: string;
}

const BRASS = "#B08D57";
const BRASS_DARK = "#8A6A3F";
const BRASS_LIGHT = "#D9B880";
const GOLD_HOT = "#FFD98E";

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

export default function TiltWheel({ paused, cycleKey = 0, className }: TiltWheelProps) {
  const reduced = useReducedMotion() ?? false;
  const orientation = useMochaStore((s) => s.device.orientation);
  const rotation = useMotionValue(0);
  const targetDeg = useRef(0);
  const [flash, setFlash] = useState(0);
  const [lastCycleKey, setLastCycleKey] = useState(cycleKey);

  // Counted movement: gold flash + ring pulse (render-phase derived state, per
  // React docs — the newest causal event wins, nothing queues).
  if (cycleKey !== lastCycleKey) {
    setLastCycleKey(cycleKey);
    if (!reduced) setFlash((f) => f + 1);
  }

  // Latest real telemetry → rotation target (dominant tilt axis).
  useEffect(() => {
    if (!orientation) return;
    const dominant =
      Math.abs(orientation.pitchDeg) >= Math.abs(orientation.rollDeg)
        ? orientation.pitchDeg
        : orientation.rollDeg;
    targetDeg.current = clamp(dominant, -60, 60);
  }, [orientation]);

  // 60fps lerp toward the real angle.
  useAnimationFrame((_, delta) => {
    if (reduced) {
      rotation.set(targetDeg.current);
      return;
    }
    const dt = Math.min(delta / 1000, 0.1);
    const current = rotation.get();
    rotation.set(current + (targetDeg.current - current) * (1 - Math.exp(-dt / 0.12)));
  });

  // Honesty rule (§6.3/§8): no stream → no wheel.
  if (!orientation) return null;

  const tilt = Math.round(
    Math.abs(orientation.pitchDeg) >= Math.abs(orientation.rollDeg)
      ? orientation.pitchDeg
      : orientation.rollDeg,
  );

  return (
    <div
      className={cn("relative flex flex-col items-center gap-1", className)}
      style={paused ? { filter: "saturate(0.4)" } : undefined}
      role="img"
      aria-label={`Tilt wheel, device tilted ${tilt} degrees${paused ? ", resting" : ""}`}
    >
      <svg viewBox="0 0 170 170" className="w-28">
        {/* ring pulse toward the gates on a counted movement */}
        {flash > 0 && (
          <motion.circle
            key={flash}
            cx={85}
            cy={85}
            fill="none"
            stroke={GOLD_HOT}
            strokeWidth={3}
            initial={{ r: 30, x: 0, opacity: 0.75 }}
            animate={{ r: 52, x: 90, opacity: 0 }}
            transition={{ duration: 0.6, ease: "easeOut" }}
          />
        )}

        <motion.g style={{ rotate: rotation, transformBox: "fill-box", transformOrigin: "50% 50%" }}>
          {/* spokes + handles */}
          {Array.from({ length: 6 }).map((_, i) => (
            <g key={i} transform={`rotate(${i * 60} 85 85)`}>
              <line x1={85} y1={85} x2={85} y2={22} stroke={BRASS_DARK} strokeWidth={6} strokeLinecap="round" />
              <circle cx={85} cy={16} r={6} fill={BRASS} stroke={BRASS_DARK} strokeWidth={2} />
            </g>
          ))}
          {/* rim */}
          <circle cx={85} cy={85} r={58} fill="none" stroke={BRASS} strokeWidth={9} />
          <circle cx={85} cy={85} r={58} fill="none" stroke={BRASS_LIGHT} strokeWidth={2} opacity={0.6} />
          {/* hub */}
          <circle cx={85} cy={85} r={13} fill={BRASS} stroke={BRASS_DARK} strokeWidth={3} />
          <circle cx={85} cy={85} r={4} fill={BRASS_DARK} />
        </motion.g>

        {/* gold flash on a counted movement */}
        {flash > 0 && (
          <motion.circle
            key={`flash-${flash}`}
            cx={85}
            cy={85}
            r={64}
            fill="none"
            stroke={GOLD_HOT}
            strokeWidth={4}
            initial={{ opacity: 0.9 }}
            animate={{ opacity: 0 }}
            transition={{ duration: 0.5, ease: "easeOut" }}
          />
        )}
      </svg>

      {/* real degrees readout — honesty made visible */}
      <span className="font-count text-sm font-bold tabular-nums text-muted">
        {tilt > 0 ? `+${tilt}` : tilt}°
      </span>

      {paused && (
        <span className="absolute -right-2 top-0 rounded-md bg-rest px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-ink">
          resting
        </span>
      )}
    </div>
  );
}
