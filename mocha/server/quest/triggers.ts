/**
 * Speech triggers (PRD F-B5): validated quest events → Mocha's voice.
 *
 * The `speak` function is injected, so this module stays pure and testable —
 * the telemetry hub wires it to server/agora/agent.ts#speak in production and
 * tests wire a vi.fn(). Only VALIDATED, COUNTED cycles ever reach
 * onCycleCounted (the engine/hub filter suppressed and rejected events before
 * this), so Mocha never celebrates movement that didn't really happen.
 *
 * Copy register per PRD §9: short, warm, dog; names the real progress;
 * celebrates effort, never pressures.
 */

/** Structurally identical to the SDK's SpeakPriority — kept SDK-free so the
 * trigger layer stays pure. */
export type TriggerSpeakPriority = 'APPEND' | 'INTERRUPT' | 'IGNORE';

export interface TriggerDeps {
  speak: (text: string, priority: TriggerSpeakPriority) => void | Promise<void>;
  /** Idle nudge delay; defaults to IDLE_NUDGE_MS (injected by the hub). */
  idleNudgeMs: number;
}

export interface QuestTriggers {
  /** Quest became active (session start). Arms the idle nudge. */
  onQuestStarted(): void;
  /** A cycle was validated and counted; state is the fresh QuestState. */
  onCycleCounted(progress: number, target: number, completed: boolean): void;
  /** Quest paused — idle nudge cancelled (rest is honoured, never nagged). */
  onPaused(): void;
  /** Quest resumed — a fresh quiet spell begins. */
  onResumed(): void;
  /** Quest ended or completed — all pending speech cancelled. */
  onEnded(): void;
  /** Tear down (session deleted). */
  dispose(): void;
}

const NUMBER_WORDS = ['One', 'Two', 'Three', 'Four', 'Five'] as const;

function numberWord(n: number): string {
  return NUMBER_WORDS[n - 1] ?? String(n);
}

/** Per-cycle acknowledgment + gate-stage milestone in one line (each counted
 * cycle IS a gate stage). Two rotating variants per stage so repeated demos
 * don't sound scripted. */
export function stageLine(progress: number, target: number, rotation: number): string {
  const n = numberWord(progress);
  if (progress >= target) return completionLine(rotation);
  const remaining = target - progress;
  const variants =
    progress === 1
      ? [
          `${n} turn! The first gate is creaking open…`,
          `Yes! ${n}! I can hear the first gate moving!`,
        ]
      : remaining === 1
        ? [
            `${n} turns! Just one more gate, friend!`,
            `${n}! The last gate is right there — I can smell the flowers!`,
          ]
        : [
            `${n} turns! Gate number ${progress} is open — the garden is getting closer!`,
            `${n}! Another gate swings wide — look how far we've come!`,
          ];
  return variants[rotation % variants.length];
}

/** Completion line on target (PRD §9 register). */
export function completionLine(rotation: number): string {
  const variants = [
    'THE GARDEN! You did it — we did it! Best. Quest. Ever.',
    'Every gate is open! We did it together — best quest ever, best friend ever!',
  ];
  return variants[rotation % variants.length];
}

/** One gentle idle nudge per quiet spell — never a nag. */
export function idleNudgeLine(rotation: number): string {
  const variants = [
    'Still there, friend? No rush at all — the gates will wait for us.',
    'Take your time! I’m just watching the butterflies. Tilt the wheel whenever you’re ready.',
  ];
  return variants[rotation % variants.length];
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
      // cycle, a resume, or a start — never by the nudge itself.
      say(idleNudgeLine(nudgeRotation), 'APPEND');
      nudgeRotation += 1;
    }, deps.idleNudgeMs);
  }

  return {
    onQuestStarted() {
      armIdleTimer();
    },

    onCycleCounted(progress, target, completed) {
      if (completed) {
        clearIdleTimer();
        say(completionLine(rotation), 'INTERRUPT');
      } else {
        say(stageLine(progress, target, rotation), 'APPEND');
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
