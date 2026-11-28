/**
 * Speech triggers (PRD F-B5): validated movement events → Mocha's voice.
 *
 * The `speak` function is injected, so this module stays pure and testable —
 * the telemetry hub wires it to server/agora/agent.ts#speak in production and
 * tests wire a vi.fn(). Only VALIDATED, COUNTED movements ever reach
 * onMovementCounted (the engine/hub filter suppressed and rejected events
 * before this), so Mocha never celebrates movement that didn't really happen.
 *
 * All copy comes from the mode's story skin (server/persona.ts) — there are
 * no inline copy strings here. The skin is resolved lazily through getSkin so
 * a mode re-key while idle is honoured without rebuilding triggers.
 *
 * Copy register per PRD §9/§10: short, warm, dog; names the real progress;
 * celebrates effort, never pressures.
 */
import type { InteractionMode } from '@/lib/types';
import { getStorySkin } from '@/server/persona';

/** Structurally identical to the SDK's SpeakPriority — kept SDK-free so the
 * trigger layer stays pure. */
export type TriggerSpeakPriority = 'APPEND' | 'INTERRUPT' | 'IGNORE';

export interface TriggerDeps {
  speak: (text: string, priority: TriggerSpeakPriority) => void | Promise<void>;
  /** Idle nudge delay; defaults to IDLE_NUDGE_MS (injected by the hub). */
  idleNudgeMs: number;
  /** Current interaction mode — re-keyed live so a mode switch is
   *  reflected without rebuilding the triggers. */
  getMode?: () => InteractionMode;
}

export interface QuestTriggers {
  /** Quest became active (session start). Arms the idle nudge. */
  onQuestStarted(): void;
  /** A movement was validated and counted; state is the fresh QuestState. */
  onMovementCounted(progress: number, target: number, completed: boolean): void;
  /** Quest paused — idle nudge cancelled (rest is honoured, never nagged). */
  onPaused(): void;
  /** Quest resumed — a fresh quiet spell begins. */
  onResumed(): void;
  /** Quest ended or completed — all pending speech cancelled. */
  onEnded(): void;
  /** Tear down (session deleted). */
  dispose(): void;
}

export function createQuestTriggers(deps: TriggerDeps): QuestTriggers {
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let rotation = 0;
  let nudgeRotation = 0;
  let disposed = false;

  function say(text: string, priority: TriggerSpeakPriority): void {
    if (disposed) return;
    try {
      const result = deps.speak(text, priority);
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch((error) => {
          console.error('[triggers] speak failed:', error);
        });
      }
    } catch (error) {
      // A failed line must never break quest logic.
      console.error('[triggers] speak failed:', error);
    }
  }

  function clearIdleTimer(): void {
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  }

  /** Arm exactly one nudge for the current quiet spell. */
  function armIdleTimer(): void {
    clearIdleTimer();
    idleTimer = setTimeout(() => {
      idleTimer = null;
      // Max one nudge per quiet spell: the timer is only re-armed by a new
      // movement, a resume, or a start — never by the nudge itself.
      const skin = getStorySkin(deps.getMode?.() ?? 'explore');
      say(skin.idleNudgeLine(nudgeRotation), 'APPEND');
      nudgeRotation += 1;
    }, deps.idleNudgeMs);
  }

  return {
    onQuestStarted() {
      armIdleTimer();
    },

    onMovementCounted(progress, target, completed) {
      const skin = getStorySkin(deps.getMode?.() ?? 'explore');
      if (completed) {
        clearIdleTimer();
        say(skin.completionLine(rotation), 'INTERRUPT');
      } else {
        say(skin.ackLine(progress, target, rotation), 'APPEND');
        armIdleTimer();
      }
      rotation += 1;
    },

    onPaused() {
      clearIdleTimer();
    },

    onResumed() {
      armIdleTimer();
    },

    onEnded() {
      clearIdleTimer();
    },

    dispose() {
      disposed = true;
      clearIdleTimer();
    },
  };
}
