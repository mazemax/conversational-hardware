/**
 * Rep-event → speech trigger rules. PURE functions: no I/O, no clock reads
 * (the idle rule takes nowMs explicitly). The telemetry hub calls these and
 * owns the agent speak() side effect.
 */
import type { PersonaProfile } from '@/server/personas';
import type { RepEvent, SessionState, SpeakPriority } from '@/lib/types';

export interface TriggerResult {
  text: string;
  priority: SpeakPriority;
  /** Which rule fired — useful for logs and tests. */
  reason: 'milestone' | 'tempo-rush' | 'idle' | 'set-complete';
}

export const MILESTONE_EVERY = 5;
export const RUSH_THRESHOLD = 0.2; // >20% faster than target
export const RUSH_CONSECUTIVE = 3;
export const IDLE_MS = 10_000;

const FAST_STREAK_LOOKBACK = RUSH_CONSECUTIVE + 1;

function isFastRep(event: RepEvent, tempoMsTarget: number): boolean {
  return tempoMsTarget > 0 && event.tempoMs < tempoMsTarget * (1 - RUSH_THRESHOLD);
}

// ---------------------------------------------------------------------------
// Persona-flavored line copy
// ---------------------------------------------------------------------------

function milestoneLine(count: number, persona: PersonaProfile): string {
  if (persona.id === 'sergeant') {
    switch (count) {
      case 5:
        return 'FIVE DOWN! MAGNUM IS MOVING!';
      case 10:
        return 'TEN! MAGNUM IS A MACHINE!';
      case 15:
        return 'FIFTEEN! THEY SAID IT COULD NOT BE DONE!';
      default:
        return `${count} REPS! KEEP IT ROLLING, MAGNUM!`;
    }
  }
  switch (count) {
    case 5:
      return "That's five — strong, steady work.";
    case 10:
      return 'Ten reps — your tempo is lovely.';
    case 15:
      return 'Fifteen — your control is excellent.';
    default:
      return `That's ${count} reps — beautifully consistent.`;
  }
}

function tempoLine(persona: PersonaProfile): string {
  return persona.id === 'sergeant'
    ? 'TOO FAST, MAGNUM! CONTROL THE DOWN!'
    : 'Ease back a touch — control the lowering phase.';
}

function idleLine(persona: PersonaProfile): string {
  return persona.id === 'sergeant'
    ? 'MAGNUM! TEN SECONDS OF NOTHING! BACK ON IT!'
    : "Ten seconds of rest — breathe in, and begin when you're ready.";
}

function setCompleteLine(count: number, persona: PersonaProfile): string {
  return persona.id === 'sergeant'
    ? `SET COMPLETE! ${count} REPS! MAGNUM DELIVERS! SAY PAUSE IF YOU NEED AIR!`
    : `Set complete — ${count} reps, beautifully done. Say pause anytime.`;
}

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

/**
 * Evaluate the event-driven rules for one rep event:
 *   1. set complete (count reached goal)
 *   2. tempo rush (>20% faster than target for 3 consecutive reps — edge-triggered)
 *   3. milestone (every 5 reps)
 * Returns null when no rule fires so the hub can stay silent (graceful silence).
 */
export function nextTrigger(
  state: SessionState,
  event: RepEvent,
  persona: PersonaProfile,
): TriggerResult | null {
  // 1. Set complete — results line wins over everything else.
  if (state.goal !== null && event.count >= state.goal) {
    return {
      text: setCompleteLine(event.count, persona),
      priority: 'APPEND',
      reason: 'set-complete',
    };
  }

  // 2. Tempo rush — fire at the moment the fast streak hits 3, not on every
  //    subsequent fast rep (edge-triggered via the lookback rep).
  const events = state.repEvents;
  const last = events.slice(-RUSH_CONSECUTIVE);
  if (last.length === RUSH_CONSECUTIVE && last.every((e) => isFastRep(e, state.tempoMsTarget))) {
    const before = events[events.length - FAST_STREAK_LOOKBACK];
    if (!before || !isFastRep(before, state.tempoMsTarget)) {
      return { text: tempoLine(persona), priority: 'INTERRUPT', reason: 'tempo-rush' };
    }
  }

  // 3. Milestone every 5 reps.
  if (event.count > 0 && event.count % MILESTONE_EVERY === 0) {
    return {
      text: milestoneLine(event.count, persona),
      priority: 'APPEND',
      reason: 'milestone',
    };
  }

  return null;
}

/**
 * Time-driven rule: no rep for IDLE_MS mid-set (reps > 0, not paused, goal
 * not yet reached). The hub is responsible for edge-triggering (fire at most
 * once per gap) and for calling this on a timer.
 */
export function idleEncouragement(
  state: SessionState,
  nowMs: number,
  persona: PersonaProfile,
): TriggerResult | null {
  if (state.paused || state.repEvents.length === 0) return null;
  if (state.goal !== null && state.reps >= state.goal) return null;

  const lastRepTs = state.repEvents[state.repEvents.length - 1].ts;
  if (nowMs - lastRepTs < IDLE_MS) return null;

  return { text: idleLine(persona), priority: 'APPEND', reason: 'idle' };
}
