"use client";

import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/cn";

/**
 * Movement coach (UX spec §5-S2): a ghost-device loops the exact motion —
 * tilt ~30°, hold a beat, return to neutral — with a gold arc tracing the
 * path and a green tick when the ghost "returns to neutral". Plays until the
 * first real cycle; it is the only instruction the participant needs.
 */
export default function MovementCoach({
  done,
  className,
}: {
  /** First validated cycle happened — the coach has taught its lesson. */
  done: boolean;
  className?: string;
}) {
  const reduced = useReducedMotion() ?? false;
  const loop = reduced
    ? undefined
    : {
        duration: 2.4,
        repeat: Infinity,
        times: [0, 0.3, 0.5, 0.8, 1],
        ease: "easeInOut" as const,
      };

  return (
    <div
      className={cn(
        "relative flex flex-col items-center gap-2 rounded-2xl border border-cream/10 bg-panel/70 p-4",
        done && "opacity-60",
        className,
      )}
    >
      <svg viewBox="0 0 120 110" className="h-24 w-24" aria-hidden>
        {/* gold arc tracing the tilt path */}
        <motion.path
          d="M60 88 A 52 52 0 0 1 24 44"
          fill="none"
          stroke="#F4B860"
          strokeWidth={2.5}
          strokeLinecap="round"
          initial={false}
          animate={
            reduced
              ? { pathLength: 0.7, opacity: 0.8 }
              : { pathLength: [0, 1, 1, 0, 0], opacity: [0.2, 1, 1, 0.2, 0.2] }
          }
          transition={loop ?? { duration: 0.12 }}
        />
        {/* ghost device */}
        <motion.g
          initial={false}
          animate={reduced ? { rotate: -18 } : { rotate: [0, -30, -30, 0, 0] }}
          transition={loop ?? { duration: 0.12 }}
          style={{ transformBox: "fill-box", transformOrigin: "50% 85%" }}
        >
          <rect x={47} y={26} width={26} height={46} rx={7} fill="none" stroke="#7EB6FF" strokeWidth={3} strokeDasharray="5 4" opacity={0.9} />
          <circle cx={60} cy={64} r={3} fill="#7EB6FF" opacity={0.9} />
        </motion.g>
        {/* green tick when the ghost is back at neutral */}
        <motion.g
          initial={false}
          animate={
            reduced ? { opacity: 0 } : { opacity: [0, 0, 0, 1, 0], scale: [0.6, 0.6, 0.6, 1.1, 0.6] }
          }
          transition={loop ?? { duration: 0.12 }}
          style={{ transformBox: "fill-box", transformOrigin: "50% 50%" }}
        >
          <circle cx={92} cy={30} r={11} fill="#7FC8A9" />
          <path d="M86.5 30 l4 4 7 -8" stroke="#242A47" strokeWidth={2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </motion.g>
      </svg>
      <p className="text-center text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
        {done ? "You’ve got it" : "Tilt ~30° · hold · come back"}
      </p>
    </div>
  );
}
