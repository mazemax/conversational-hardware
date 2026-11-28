/**
 * Quest engine — the server-authoritative state machine (PRD F-B3).
 *
 * PURE and framework-free: no I/O, no Next.js, no Agora. The clock is
 * injectable so tests are deterministic. Every transition returns a fresh
 * QuestState object; illegal transitions are no-ops returning
 * { ok: false, reason } — never throw, because voice tools call these at
 * awkward times.
 *
 * Transition table:
 *   idle ──start──► active ──target reached──► completed
 *   active ──pause──► paused ──resume──► active
 *   active|paused ──end──► stopped
 *   completed|stopped ──reset──► idle
 */
import {
  CYCLE_REFRACTORY_MS,
  DEFAULT_TARGET_CYCLES,
  MAX_TARGET_CYCLES,
  MIN_TARGET_CYCLES,
} from '@/lib/constants';
import type {
  AudioPath,
  CycleEvent,
  InputSource,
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
  inputSource?: InputSource;
  audioPath?: AudioPath;
  /** Injectable clock (ms). Defaults to Date.now. */
  now?: () => number;
  /** Injectable refractory window (ms). Defaults to CYCLE_REFRACTORY_MS. */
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
  setInputSource(source: InputSource): QuestState;
  setAudioPath(path: AudioPath): QuestState;
  countCycle(event: CycleEvent): CountResult;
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
  if (!Number.isFinite(target)) return DEFAULT_TARGET_CYCLES;
  return Math.min(
    MAX_TARGET_CYCLES,
    Math.max(MIN_TARGET_CYCLES, Math.round(target)),
  );
}

export function createQuestEngine(options: QuestEngineOptions): QuestEngine {
  const now = options.now ?? (() => Date.now());
  const refractoryMs = options.refractoryMs ?? CYCLE_REFRACTORY_MS;
  const createdAt = now();

  let state: QuestState = {
    sessionId: options.sessionId,
    state: 'idle',
    progress: 0,
    target: clampTarget(options.target ?? DEFAULT_TARGET_CYCLES),
    inputSource: options.inputSource ?? 'live',
    audioPath: options.audioPath ?? 'web',
    createdAt,
    updatedAt: createdAt,
  };

  /** Highest cycle seq accepted so far (counted or suppressed). */
  let lastSeq: number | null = null;
  /** Device-reported ts of the last counted cycle (refractory reference). */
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

  function countCycle(event: CycleEvent): CountResult {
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

    // 4. Refractory window between counted cycles, measured on the device's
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
    setInputSource,
    setAudioPath,
    countCycle,
  };
}
