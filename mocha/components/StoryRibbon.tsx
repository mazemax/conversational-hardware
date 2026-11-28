"use client";

import { motion, useReducedMotion } from "framer-motion";
import type { InteractionMode } from "@/lib/types";
import { cn } from "@/lib/cn";

/**
 * Story ribbon (UX spec §5-S1): three micro-animated, mode-aware steps
 * teaching the adventure before it starts. Each loops a 2.4s illustration,
 * staggered 400ms; hover lifts the card 4px (§7). Reduced motion → static.
 *
 * explore: a walking device ghost ("walk gently with me"), an ear ("tell
 * Mocha if you need a rest"), a landmark popping in ("discover the park").
 * tilt: a tilting wheel ghost, an ear, a gate cracking open with light.
 */

interface StoryRibbonProps {
  mode?: InteractionMode;
  className?: string;
}

const GHOST = "#4A90D9";
const GOLD = "#F4B860";
const GOLD_HOT = "#FFD98E";
const LEAF = "#4E9B6B";

export default function StoryRibbon({
  mode = "explore",
  className,
}: StoryRibbonProps) {
  const reduced = useReducedMotion() ?? false;

  const steps =
    mode === "explore"
      ? [
          { label: "Walk gently", art: <WalkGhost reduced={reduced} /> },
          { label: "Rest any time", art: <EarAsk reduced={reduced} /> },
          { label: "Discover the park", art: <LandmarkPop reduced={reduced} /> },
        ]
      : [
          { label: "Tilt gently", art: <TiltGhost reduced={reduced} /> },
          { label: "Rest any time", art: <EarAsk reduced={reduced} /> },
          { label: "Open the garden", art: <GateCrack reduced={reduced} /> },
        ];

  return (
    <ol className={cn("flex items-stretch gap-3", className)}>
      {steps.map((step, i) => (
        <motion.li
          key={step.label}
          whileHover={reduced ? undefined : { y: -4 }}
          transition={{ type: "spring", stiffness: 420, damping: 20, mass: 0.9 }}
          className="flex flex-1 flex-col items-center gap-2 rounded-2xl border border-ink/10 bg-panel/70 px-3 py-3 shadow-panel"
        >
          <svg viewBox="-24 -24 48 48" className="h-12 w-12" aria-hidden>
            <motion.g
              animate={reduced ? undefined : { opacity: [0, 1, 1] }}
              transition={{ duration: 0.4, delay: i * 0.4 }}
            >
              {step.art}
            </motion.g>
          </svg>
          <span className="text-center text-[13px] font-bold uppercase tracking-[0.08em] text-muted">
            {step.label}
          </span>
        </motion.li>
      ))}
    </ol>
  );
}

/** Walking device ghost — "walk gently with me". */
function WalkGhost({ reduced }: { reduced: boolean }) {
  return (
    <g>
      <motion.g
        animate={reduced ? undefined : { x: [-4, 4, -4], y: [0, -3, 0] }}
        transition={{ duration: 2.4, repeat: Infinity, times: [0, 0.5, 1], ease: "easeInOut" }}
      >
        <rect x={-9} y={-14} width={18} height={28} rx={5} fill="none" stroke={GHOST} strokeWidth={2.5} strokeDasharray="4 3" />
        <circle cx={0} cy={9} r={2.2} fill={GHOST} />
      </motion.g>
      <motion.path
        d="M-16 16 C -8 12 8 12 16 15"
        fill="none"
        stroke={GOLD}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeDasharray="1 6"
        animate={reduced ? undefined : { pathLength: [0.3, 1, 0.3], opacity: [0.4, 1, 0.4] }}
        transition={{ duration: 2.4, repeat: Infinity, times: [0, 0.5, 1] }}
      />
    </g>
  );
}

/** Tilting wheel ghost. */
function TiltGhost({ reduced }: { reduced: boolean }) {
  return (
    <motion.g
      animate={reduced ? undefined : { rotate: [0, -26, -26, 0, 0] }}
      transition={{ duration: 2.4, repeat: Infinity, times: [0, 0.3, 0.5, 0.8, 1] }}
      style={{ transformBox: "fill-box", transformOrigin: "50% 80%" }}
    >
      <rect x={-11} y={-18} width={22} height={36} rx={5} fill="none" stroke={GHOST} strokeWidth={2.5} />
      <circle cx={0} cy={12} r={2.4} fill={GHOST} />
    </motion.g>
  );
}

/** An ear with sound arcs — "tell Mocha if you need a rest". */
function EarAsk({ reduced }: { reduced: boolean }) {
  return (
    <g>
      <path
        d="M-4 8 C -14 -2 -10 -16 2 -18 C 12 -14 12 2 4 8 Z"
        fill="none"
        stroke={GOLD}
        strokeWidth={2.5}
      />
      {[0, 1].map((i) => (
        <motion.path
          key={i}
          d={`M${10 + i * 6} -6 a${8 + i * 5} ${8 + i * 5} 0 0 1 0 12`}
          fill="none"
          stroke={GOLD}
          strokeWidth={2}
          strokeLinecap="round"
          animate={reduced ? undefined : { opacity: [0.2, 1, 0.2] }}
          transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.3 }}
        />
      ))}
    </g>
  );
}

/** A landmark popping out of the ground — "discover the park". */
function LandmarkPop({ reduced }: { reduced: boolean }) {
  return (
    <g>
      <motion.g
        animate={reduced ? { scale: 1 } : { scale: [0, 1.15, 1, 1, 0.9], y: [8, 0, 0, 0, 8] }}
        transition={{ duration: 2.4, repeat: Infinity, times: [0, 0.25, 0.4, 0.85, 1], ease: "easeOut" }}
        style={{ transformBox: "fill-box", transformOrigin: "50% 100%" }}
      >
        <rect x={-2.5} y={-6} width={5} height={10} rx={2} fill="#8A6238" />
        <circle cx={0} cy={-10} r={8} fill={LEAF} />
        <circle cx={-5} cy={-6} r={5} fill="#6FB97C" />
        <circle cx={5} cy={-6} r={5} fill="#6FB97C" />
      </motion.g>
      <motion.g
        animate={reduced ? undefined : { opacity: [0, 0.8, 0.8, 0] }}
        transition={{ duration: 2.4, repeat: Infinity, times: [0, 0.3, 0.8, 1] }}
      >
        <circle cx={-12} cy={8} r={1.6} fill={GOLD} />
        <circle cx={12} cy={10} r={1.3} fill={GOLD} />
        <circle cx={0} cy={13} r={1.5} fill={GOLD_HOT} />
      </motion.g>
    </g>
  );
}

/** Gate panels cracking open with light — tilt's "open the garden". */
function GateCrack({ reduced }: { reduced: boolean }) {
  return (
    <g>
      <motion.rect
        x={-16}
        y={-14}
        width={13}
        height={28}
        rx={2}
        fill="none"
        stroke={GOLD}
        strokeWidth={2.5}
        animate={reduced ? undefined : { scaleX: [1, 0.55, 0.55, 1] }}
        transition={{ duration: 2.4, repeat: Infinity, times: [0, 0.4, 0.6, 1] }}
        style={{ transformBox: "fill-box", transformOrigin: "0% 50%" }}
      />
      <motion.rect
        x={3}
        y={-14}
        width={13}
        height={28}
        rx={2}
        fill="none"
        stroke={GOLD}
        strokeWidth={2.5}
        animate={reduced ? undefined : { scaleX: [1, 0.55, 0.55, 1] }}
        transition={{ duration: 2.4, repeat: Infinity, times: [0, 0.4, 0.6, 1] }}
        style={{ transformBox: "fill-box", transformOrigin: "100% 50%" }}
      />
      <motion.polygon
        points="-3,-12 3,-12 8,14 -8,14"
        fill={GOLD_HOT}
        animate={reduced ? undefined : { opacity: [0.15, 0.7, 0.7, 0.15] }}
        transition={{ duration: 2.4, repeat: Infinity, times: [0, 0.4, 0.6, 1] }}
      />
    </g>
  );
}
