"use client";

import { motion, useAnimationFrame, useMotionValue } from "framer-motion";
import { useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { useMovementStream, useHasOrientationStream } from "@/lib/movement";

/**
 * Wander Pulse (UX spec §6.3) — the explore-mode live movement mirror at
 * Mocha's feet. A rounded capsule that fills leaf→gold while the REAL
 * movement stream reports motion; stillness drains it softly (1.2s ease-out)
 * — stillness visibly decays, it never snaps. When a bout hold completes (a
 * validated `movement` event) the capsule flashes gold-hot and a ring pulse
 * travels toward the path (cause → effect). Slow walking fills at exactly
 * the same rate as fast walking — the meter measures moving, never speed.
 *
 * Honesty rule (§6.3/§9): no orientation stream → the meter is HIDDEN, never
 * simulated. While paused it still renders real data at 40% saturation with
 * a "resting" ribbon — movement visibly doesn't count (PRD G2).
 */

interface WanderPulseProps {
  paused: boolean;
  /** Increment per validated movement — gold-hot flash + ring toward path. */
  cycleKey?: number;
  className?: string;
}

const LEAF = "#4E9B6B";
const GOLD = "#F4B860";
const GOLD_HOT = "#FFD98E";

/** Fixed fill rate per second while moving — identical for every pace. */
const FILL_PER_S = 0.55;
/** Soft drain duration: full → empty in 1.2s of reported stillness. */
const DRAIN_S = 1.2;

export default function WanderPulse({
  paused,
  cycleKey = 0,
  className,
}: WanderPulseProps) {
  const hasStream = useHasOrientationStream();
  const { activity } = useMovementStream();
  const fill = useMotionValue(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [flash, setFlash] = useState(0);
  const [lastCycleKey, setLastCycleKey] = useState(cycleKey);

  // Counted bout: gold-hot flash + ring pulse (render-phase derived state —
  // the newest causal event wins, nothing queues).
  if (cycleKey !== lastCycleKey) {
    setLastCycleKey(cycleKey);
    setFlash((f) => f + 1);
  }

  useAnimationFrame((_, delta) => {
    const dt = Math.min(delta / 1000, 0.1);
    const moving = activity.get() > 0.3;
    const f = fill.get();
    fill.set(
      moving
        ? Math.min(1, f + dt * FILL_PER_S)
        : Math.max(0, f - dt / DRAIN_S),
    );
    rootRef.current?.setAttribute(
      "aria-valuenow",
      String(Math.round(fill.get() * 100)),
    );
  });

  // Honesty rule: no stream → no meter (PRD F-W7/F-B10).
  if (!hasStream) return null;

  return (
    <div
      ref={rootRef}
      className={cn("relative flex w-44 flex-col items-center gap-1", className)}
      style={paused ? { filter: "saturate(0.4)" } : undefined}
      data-paused={paused || undefined}
      role="progressbar"
      aria-label="Wander pulse — live movement at Mocha's feet"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={0}
    >
      <div className="relative h-5 w-full overflow-hidden rounded-full border border-ink/15 bg-panel/80 shadow-panel">
        {/* leaf→gold fill, driven by the real stream */}
        <motion.div
          className="h-full w-full origin-left rounded-full"
          style={{
            scaleX: fill,
            background: `linear-gradient(90deg, ${LEAF} 0%, ${GOLD} 100%)`,
          }}
        />
        {/* gold-hot flash when a bout lands */}
        {flash > 0 && (
          <motion.div
            key={flash}
            className="pointer-events-none absolute inset-0 rounded-full"
            style={{ background: GOLD_HOT }}
            initial={{ opacity: 0.85 }}
            animate={{ opacity: 0 }}
            transition={{ duration: 0.5, ease: "easeOut" }}
          />
        )}
      </div>

      {/* ring pulse traveling from the meter toward the path (cause → effect) */}
      {flash > 0 && (
        <svg
          key={`pulse-${flash}`}
          viewBox="0 0 176 28"
          className="pointer-events-none absolute -top-1 left-1/2 h-8 w-44 -translate-x-1/2"
          aria-hidden
        >
          <motion.circle
            cx={20}
            cy={14}
            r={7}
            fill="none"
            stroke={GOLD_HOT}
            strokeWidth={2.5}
            initial={{ cx: 20, opacity: 0.8 }}
            animate={{ cx: 156, opacity: 0 }}
            transition={{ duration: 0.6, ease: "easeOut" }}
          />
        </svg>
      )}

      <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
        wander pulse
      </span>

      {paused && (
        <span className="absolute -right-3 -top-2 rounded-md bg-rest px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-ink">
          resting
        </span>
      )}
    </div>
  );
}
