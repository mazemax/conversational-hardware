/**
 * Client-side workout stats — pure derivations from RepEvent history that
 * mirror the server store's rules (lib/server/session-store.ts) so the
 * dashboard can render live streaks and per-rep form without waiting for a
 * snapshot round-trip. Kept separate from orb-physics (which is canvas math).
 */

import type { RepEvent } from '@/lib/types';

/** Trailing streak of consecutive in-tempo reps (±15% of target), matching
 * the server bestStreak rule applied to the tail of the event list. */
export function liveStreak(events: RepEvent[], tempoTarget: number): number {
  if (tempoTarget <= 0) return 0;
  let streak = 0;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (Math.abs(e.tempoMs - tempoTarget) / tempoTarget <= 0.15) {
      streak++;
    } else {
      break;
    }
  }
  return streak;
}

/**
 * Per-rep form approximation for the results sparkline — the server's
 * aggregate blend (60% tempo regularity / 40% ROM) evaluated on a single rep.
 */
export function perRepFormScore(rep: RepEvent, tempoTarget: number): number {
  if (tempoTarget <= 0) return 0;
  const onTempo = Math.abs(rep.tempoMs - tempoTarget) / tempoTarget <= 0.15 ? 1 : 0;
  const rom = Math.min(Math.max(rep.rom, 0), 1);
  return Math.round(100 * (0.6 * onTempo + 0.4 * rom));
}

/** Average tempo of the whole set, rounded like the server (0 when empty). */
export function avgTempoMs(events: RepEvent[]): number {
  if (events.length === 0) return 0;
  const sum = events.reduce((acc, e) => acc + e.tempoMs, 0);
  return Math.round(sum / events.length);
}

/** True when recent reps are consistently rushing (<85% of target). */
export function isRushing(events: RepEvent[], tempoTarget: number, window = 3): boolean {
  if (tempoTarget <= 0 || events.length < window) return false;
  const recent = events.slice(-window);
  const mean = recent.reduce((acc, e) => acc + e.tempoMs, 0) / recent.length;
  return mean < tempoTarget * 0.85;
}
