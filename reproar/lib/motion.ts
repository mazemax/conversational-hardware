/**
 * Motion tokens from UX spec §3 — consumed by framer-motion at runtime.
 * Animate transform/opacity only. Reduced-motion swaps are handled per
 * component via useReducedMotionRepRoar + REDUCED_FADE.
 */

import type { Transition } from 'framer-motion';

export const SPRING_POP: Transition = { type: 'spring', stiffness: 400, damping: 22, mass: 0.9 };
export const SPRING_SOFT: Transition = { type: 'spring', stiffness: 260, damping: 26, mass: 1.1 };
export const SPRING_ORB: Transition = { type: 'spring', stiffness: 120, damping: 14, mass: 1.4 };

export const EASE_OUT = [0.22, 1, 0.36, 1] as const;
export const EASE_SNAP = [0.83, 0, 0.17, 1] as const;

export const DUR_MICRO = 0.2;
export const DUR_CHOREO = 0.9;

/** Theme morph duration (UX spec §5.8): 700ms. */
export const THEME_MORPH_MS = 700;
/** Milestone shockwave bloom (§5.1): 400ms. */
export const BLOOM_MS = 400;
/** Rep tick budget (§3): number lands in ~180ms. */
export const REP_TICK_S = 0.18;
/** Typewriter reveal rate (§5.6): ~40ms per character. */
export const TYPEWRITER_MS = 40;

/** Reduced-motion replacement for springs (§3): 120ms fades. */
export const REDUCED_FADE: Transition = { duration: 0.12, ease: 'easeOut' };

/** Stagger helper (§3): 40–70ms per item, cascading outward. */
export function staggerOut(index: number, stepMs = 55): number {
  return index * stepMs / 1000;
}
