import type { Transition } from "framer-motion";

/**
 * Motion language tokens (UX spec §3). Named springs/durations are
 * deliverables — components import these instead of inventing values.
 */

/** Paw stamps, count ticks, button presses. */
export const springPop: Transition = {
  type: "spring",
  stiffness: 420,
  damping: 20,
  mass: 0.9,
};

/** Panel entrances, overlay slides. */
export const springSoft: Transition = {
  type: "spring",
  stiffness: 240,
  damping: 26,
  mass: 1.1,
};

/** Mocha's body parts — loose, organic, alive. */
export const springCharacter: Transition = {
  type: "spring",
  stiffness: 110,
  damping: 13,
  mass: 1.3,
};

/** Gate swing — heavy, slow, with a small overshoot "settle". */
export const springGate: Transition = {
  type: "spring",
  stiffness: 60,
  damping: 11,
  mass: 1.8,
};

/** Path draw-on and landmark pop — unhurried, growing (§3). */
export const springPath: Transition = {
  type: "spring",
  stiffness: 70,
  damping: 14,
  mass: 1.6,
};

/** Micro interactions: hover, focus, press (140–240ms). */
export const durMicro = 0.18;

/** Choreography: gate stages, screen transitions, celebration (700–1400ms). */
export const durChoreo = 1.1;

/** Entering elements. */
export const easeStory = [0.22, 1, 0.36, 1] as const;

/** Gate swing — slow start, heavy middle. */
export const easeCreak = [0.6, 0.05, 0.3, 1] as const;

/** Landmark pop-ins with a small overshoot — things growing out of the ground. */
export const easeRoot = [0.34, 1.3, 0.5, 1] as const;

/**
 * Chip/pop keyframes — three-stop overshoot (1 → 1.08 → 1) as a TWEEN.
 * framer-motion springs support only two keyframes, so multi-stop pops use
 * easeRoot (whose built-in overshoot reads as springy). Never pair a 3+
 * keyframe array with springPop — it throws and unmounts the page.
 */
export const popTween: Transition = {
  type: "tween",
  duration: 0.38,
  times: [0, 0.45, 1],
  ease: [...easeRoot],
};

/** Page-turn transition duration (§5). */
export const pageTurnDuration = 0.7;

/** Hard requirement (PRD G1/F-W5): validated movement → first visible pixel. */
export const CYCLE_PAINT_BUDGET_MS = 300;
