/**
 * Quest engine — the server-authoritative state machine (PRD F-B3).
 *
 * PURE and framework-free: no I/O, no Next.js, no Agora. The clock is
 * injectable so tests are deterministic. Every transition returns a fresh
 * QuestState object; illegal transitions are no-ops returning
 * { ok: false, reason } — never throw, because voice tools call these at
 * awkward times.
 *
 * Counting semantics are mode-agnostic: one validated movement event per
 * real movement, active-only, seq-monotonic, refractory-gated — identical
 * for tilt (tilt-and-return, the PRD's challenge) and explore (walk bouts,
 * experimental). The interaction mode is carried on the state for the
 * persona/trigger skin and the telemetry mode check, never for counting.
 *
 * Transition table:
 *   idle ──start──► active ──target reached──► completed
 *   active ──pause──► paused ──resume──► active
 *   active|paused ──end──► stopped
 *   completed|stopped ──reset──► idle
 *   idle ──set interaction_mode──► idle (re-keyed — the only state from
 *   which the interaction mode may change)
 */
import {
  DEFAULT_INTERACTION_MODE,
  DEFAULT_TARGET_MOVEMENTS,
  MAX_TARGET_MOVEMENTS,
  MIN_TARGET_MOVEMENTS,
  MOVEMENT_REFRACTORY_MS,
} from '@/lib/constants';
import type {
  AudioPath,
  InputSource,
  InteractionMode,
  MovementEvent,
  QuestState,
  QuestStateName,
} from '@/lib/types';

export type TransitionEvent = 'start' | 'pause' | 'resume' | 'end' | 'reset';

export interface TransitionResult {
  ok: boolean;
  reason?: string;
  /** Fresh QuestState — the current state even when the transition was a no-op. */
  state: QuestState;
}

export interface CountResult {
  /** Well-formed and accepted for processing (counted OR suppressed). */
  ok: boolean;
  /** True only when progress actually advanced. */
  counted: boolean;
  reason?: 'not-active' | 'non-monotonic-seq' | 'refractory' | 'suppressed';
  /** Fresh QuestState after the decision. */
  state: QuestState;
}

export interface QuestEngineOptions {
  sessionId: string;
  target?: number;
  interactionMode?: InteractionMode;
  inputSource?: InputSource;
  audioPath?: AudioPath;
  /** Injectable clock (ms). Defaults to Date.now. */
  now?: () => number;
  /** Injectable refractory window (ms). Defaults to MOVEMENT_REFRACTORY_MS. */
  refractoryMs?: number;
}

export interface QuestEngine {
  getState(): QuestState;
  start(): TransitionResult;
  pause(): TransitionResult;
  resume(): TransitionResult;
  end(): TransitionResult;
  reset(): TransitionResult;
  setTarget(target: number): TransitionResult;
  /** Mode switch — legal only while idle; re-keys the story skin. */
  setInteractionMode(mode: InteractionMode): TransitionResult;
  setInputSource(source: InputSource): QuestState;
  setAudioPath(path: AudioPath): QuestState;
  countMovement(event: MovementEvent): CountResult;
}

/** Legal transitions: state → event → next state. Anything absent is illegal. */
const TRANSITIONS: Readonly<
  Record<QuestStateName, Partial<Record<TransitionEvent, QuestStateName>>>
> = {
  idle: { start: 'active' },
  active: { pause: 'paused', end: 'stopped' },
  paused: { resume: 'active', end: 'stopped' },
  completed: { reset: 'idle' },
  stopped: { reset: 'idle' },
};

export function clampTarget(target: number): number {
  if (!Number.isFinite(target)) return DEFAULT_TARGET_MOVEMENTS;
  return Math.min(
    MAX_TARGET_MOVEMENTS,
    Math.max(MIN_TARGET_MOVEMENTS, Math.round(target)),
  );
}

export function createQuestEngine(options: QuestEngineOptions): QuestEngine {
  const now = options.now ?? (() => Date.now());
  const refractoryMs = options.refractoryMs ?? MOVEMENT_REFRACTORY_MS;
  const createdAt = now();

  let state: QuestState = {
    sessionId: options.sessionId,
    state: 'idle',
    interactionMode: options.interactionMode ?? DEFAULT_INTERACTION_MODE,
    progress: 0,
    target: clampTarget(options.target ?? DEFAULT_TARGET_MOVEMENTS),
    inputSource: options.inputSource ?? 'live',
    audioPath: options.audioPath ?? 'web',
    createdAt,
    updatedAt: createdAt,
  };

  /** Highest movement seq accepted so far (counted or suppressed). */
  let lastSeq: number | null = null;
  /** Device-reported ts of the last counted movement (refractory reference). */
  let lastCountedTs: number | null = null;

  /** Fresh copy so callers can never mutate engine internals. */
  function snapshot(patch: Partial<QuestState> = {}): QuestState {
    state = { ...state, ...patch, updatedAt: now() };
    return { ...state };
  }

  function current(): QuestState {
    return { ...state };
  }

  function transition(event: TransitionEvent): TransitionResult {
    const next = TRANSITIONS[state.state][event];
    if (!next) {
      return {
        ok: false,
        reason: `illegal transition: ${event} from ${state.state}`,
        state: current(),
      };
    }
    const patch: Partial<QuestState> = { state: next };
    // reset returns the quest to a clean idle: progress, seq and refractory
    // bookkeeping all start over so a new run can't inherit stale counts.
    if (event === 'reset') {
      patch.progress = 0;
      patch.lastEventAt = undefined;
      lastSeq = null;
      lastCountedTs = null;
    }
    return { ok: true, state: snapshot(patch) };
  }

  function countMovement(event: MovementEvent): CountResult {
    // 1. Monotonic seq — a repeated or out-of-order seq is a retransmission
    //    (F-D8 resync) and must never double-count.
    if (lastSeq !== null && event.seq <= lastSeq) {
      return {
        ok: false,
        counted: false,
        reason: 'non-monotonic-seq',
        state: current(),
      };
    }

    // 2. Device-suppressed candidate (F-D5): accepted so the seq stream stays
    //    monotonic, but never counted — the server double-gates paused/stopped.
    if (event.suppressed === true) {
      lastSeq = event.seq;
      return {
        ok: true,
        counted: false,
        reason: 'suppressed',
        state: snapshot({ lastEventAt: now() }),
      };
    }

    // 3. Server-side state gate — only `active` counts (F-B3).
    if (state.state !== 'active') {
      return {
        ok: false,
        counted: false,
        reason: 'not-active',
        state: current(),
      };
    }

    // 4. Refractory window between counted movements, measured on the device's
    //    event timestamps so a buffered burst (F-D8) keeps real spacing.
    if (lastCountedTs !== null && event.ts - lastCountedTs < refractoryMs) {
      return {
        ok: false,
        counted: false,
        reason: 'refractory',
        state: current(),
      };
    }

    // 5. Count it.
    lastSeq = event.seq;
    lastCountedTs = event.ts;
    const progress = state.progress + 1;
    const reachedTarget = progress >= state.target;
    const next = snapshot({
      progress,
      lastEventAt: now(),
      ...(reachedTarget ? { state: 'completed' as const } : {}),
    });
    return { ok: true, counted: true, state: next };
  }

  function setTarget(target: number): TransitionResult {
    if (state.state === 'completed' || state.state === 'stopped') {
      return {
        ok: false,
        reason: `illegal transition: set_target from ${state.state}`,
        state: current(),
      };
    }
    const clamped = clampTarget(target);
    const reachedTarget =
      state.state === 'active' && state.progress >= clamped;
    return {
      ok: true,
      state: snapshot({
        target: clamped,
        ...(reachedTarget ? { state: 'completed' as const } : {}),
      }),
    };
  }

  function setInteractionMode(mode: InteractionMode): TransitionResult {
    // The mode is chosen at session start and may only change while idle —
    // never mid-activity. Progress and event bookkeeping are
    // untouched either way.
    if (state.state !== 'idle') {
      return {
        ok: false,
        reason: `illegal transition: set interaction_mode from ${state.state}`,
        state: current(),
      };
    }
    if (mode === state.interactionMode) return { ok: true, state: current() };
    return { ok: true, state: snapshot({ interactionMode: mode }) };
  }

  function setInputSource(source: InputSource): QuestState {
    if (source === state.inputSource) return current();
    return snapshot({ inputSource: source });
  }

  function setAudioPath(path: AudioPath): QuestState {
    if (path === state.audioPath) return current();
    return snapshot({ audioPath: path });
  }

  return {
    getState: current,
    start: () => transition('start'),
    pause: () => transition('pause'),
    resume: () => transition('resume'),
    end: () => transition('end'),
    reset: () => transition('reset'),
    setTarget,
    setInteractionMode,
    setInputSource,
    setAudioPath,
    countMovement,
  };
}
