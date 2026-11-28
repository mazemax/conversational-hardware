"use client";

import { motion, useReducedMotion } from "framer-motion";
import type { InteractionMode } from "@/lib/types";
import { cn } from "@/lib/cn";

/**
 * Movement coach (UX spec §5-S2): a ghost loops the exact motion with a gold
 * trail tracing it and a green tick on the "rest" beat — the only
 * instruction the participant needs; it plays until the first real event.
 *
 * explore: a walking figure, the device bobbing gently, a gold trail tracing
 *   a few steps, a green tick when the ghost "pauses" (stillness shown NOT
 *   counting). tilt: tilt ~30°, hold a beat, return to neutral — gold arc,
 *   green tick on return-to-neutral.
 */

const GHOST = "#4A90D9";
const GOLD = "#F4B860";
const LEAF = "#4E9B6B";
const INK = "#2F2A3A";

export default function MovementCoach({
  mode = "tilt",
  done,
  className,
}: {
  mode?: InteractionMode;
  /** First validated movement happened — the coach has taught its lesson. */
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
        "relative flex flex-col items-center gap-2 rounded-2xl border border-ink/10 bg-panel/70 p-4 shadow-panel",
        done && "opacity-60",
        className,
      )}
    >
      {mode === "explore" ? (
        <ExploreCoach reduced={reduced} loop={loop} />
      ) : (
        <TiltCoach reduced={reduced} loop={loop} />
      )}
      <p className="text-center text-[13px] font-bold uppercase tracking-[0.08em] text-muted">
        {done
          ? "You’ve got it"
          : mode === "explore"
            ? "Walk gently · rest any time"
            : "Tilt ~30° · hold · come back"}
      </p>
    </div>
  );
}

/** Walking ghost: bobs along a gold trail, pauses, green tick on the pause. */
function ExploreCoach({
  reduced,
  loop,
}: {
  reduced: boolean;
  loop?: { duration: number; repeat: number; times: number[]; ease: "easeInOut" };
}) {
  return (
    <svg viewBox="0 0 120 110" className="h-24 w-24" aria-hidden>
      {/* gold trail tracing a few steps */}
      <motion.path
        d="M22 92 C 40 84 66 84 92 88"
        fill="none"
        stroke={GOLD}
        strokeWidth={3}
        strokeLinecap="round"
        strokeDasharray="2 8"
        initial={false}
        animate={
          reduced
            ? { pathLength: 0.8, opacity: 0.8 }
            : { pathLength: [0, 1, 1, 1, 0.2], opacity: [0.2, 1, 1, 0.6, 0.2] }
        }
        transition={loop ?? { duration: 0.12 }}
      />
      {/* walking ghost figure with the device bobbing */}
      <motion.g
        initial={false}
        animate={
          reduced
            ? { x: 24 }
            : { x: [0, 26, 26, 34, 0], y: [0, 0, 0, 0, 0] }
        }
        transition={loop ?? { duration: 0.12 }}
      >
        <motion.g
          animate={reduced ? undefined : { y: [0, -4, 0, -4, 0] }}
          transition={{ duration: 0.6, repeat: reduced ? 0 : Infinity, ease: "easeInOut" }}
        >
          {/* head + body */}
          <circle cx={44} cy={40} r={9} fill="none" stroke={GHOST} strokeWidth={2.5} strokeDasharray="4 3" />
          <path
            d="M44 50 L44 70 M44 56 L34 62 M44 56 L54 62 M44 70 L36 84 M44 70 L52 84"
            stroke={GHOST}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeDasharray="4 3"
            fill="none"
          />
          {/* the carried device, bobbing gently */}
          <motion.g
            animate={reduced ? undefined : { y: [0, -3, 0, -3, 0], rotate: [-6, 6, -6, 6, -6] }}
            transition={{ duration: 0.6, repeat: reduced ? 0 : Infinity, ease: "easeInOut" }}
          >
            <rect x={50} y={54} width={16} height={24} rx={5} fill="none" stroke={GOLD} strokeWidth={2.5} />
            <circle cx={58} cy={72} r={2} fill={GOLD} />
          </motion.g>
        </motion.g>
      </motion.g>
      {/* green tick when the ghost "pauses" — stillness shown not counting */}
      <motion.g
        initial={false}
        animate={
          reduced ? { opacity: 0 } : { opacity: [0, 0, 0, 1, 0], scale: [0.6, 0.6, 0.6, 1.1, 0.6] }
        }
        transition={loop ?? { duration: 0.12 }}
        style={{ transformBox: "fill-box", transformOrigin: "50% 50%" }}
      >
        <circle cx={92} cy={34} r={11} fill={LEAF} />
        <path d="M86.5 34 l4 4 7 -8" stroke="#FFFDF5" strokeWidth={2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </motion.g>
    </svg>
  );
}

/** Tilt ghost: ~30°, hold a beat, return — gold arc, green tick on return. */
function TiltCoach({
  reduced,
  loop,
}: {
  reduced: boolean;
  loop?: { duration: number; repeat: number; times: number[]; ease: "easeInOut" };
}) {
  return (
    <svg viewBox="0 0 120 110" className="h-24 w-24" aria-hidden>
      {/* gold arc tracing the tilt path */}
      <motion.path
        d="M60 88 A 52 52 0 0 1 24 44"
        fill="none"
        stroke={GOLD}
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
        <rect x={47} y={26} width={26} height={46} rx={7} fill="none" stroke={GHOST} strokeWidth={3} strokeDasharray="5 4" opacity={0.9} />
        <circle cx={60} cy={64} r={3} fill={GHOST} opacity={0.9} />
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
        <circle cx={92} cy={30} r={11} fill={LEAF} />
        <path d="M86.5 30 l4 4 7 -8" stroke={INK} strokeWidth={2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </motion.g>
    </svg>
  );
}
