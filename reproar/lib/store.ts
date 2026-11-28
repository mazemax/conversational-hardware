/**
 * RepRoar dashboard store (zustand). The server session store in
 * server/session-store.ts remains the source of truth for the workout — this
 * client mirror is fed by:
 *   - POST /api/session/start (bootstrap bundle)
 *   - GET  /api/events?sessionId=… (SSE: rep / device / state — see lib/sse.ts)
 *   - the AgoraVoiceAI toolkit (agent state, transcript, metrics, errors —
 *     see components/WorkoutSession.tsx)
 *
 * createRepRoarStore() is exported separately from the singleton hook so
 * tests get a fresh isolated store per case.
 */

import { create } from 'zustand';
import type {
  PersonaId,
  RepEvent,
  SessionSnapshot,
  TelemetryStateEvent,
} from '@/lib/types';
import { DEFAULT_EXERCISE, DEFAULT_TEMPO_MS } from '@/lib/constants';
import type {
  AgentUiState,
  ConnectionHealth,
  SessionBootstrap,
  SessionStats,
  TranscriptTurn,
} from '@/lib/client-types';
import { REP_GOAL } from '@/lib/client-types';
import { liveStreak } from '@/lib/stats';
import { sound } from '@/lib/sound';

const MAX_TURNS = 3;
const MAX_METRICS = 8;

export interface RepRoarState {
  // --- Persona + setup (S1/S2) ---
  personaId: PersonaId | null;
  exercise: string;
  goal: number;
  tempoTarget: number;
  micConfirmed: boolean;
  /** Bumped on every theme morph so ThemeWipe replays its 700ms sweep. */
  wipeKey: number;

  // --- Live session (S3) ---
  bootstrap: SessionBootstrap | null;
  sessionId: string | null;
  sessionStartTs: number | null;
  reps: number;
  repEvents: RepEvent[];
  /** performance.now()-ish stamp of the latest rep — drives the +1 fly-in. */
  lastRepAt: number | null;
  /** Increments per rep so chip/confetti effects retrigger. */
  repFlyKey: number;
  streak: number;
  formScore: number;
  avgTempoMs: number;
  bestStreak: number;
  paused: boolean;
  connection: ConnectionHealth;
  wifiRssi: number | null;
  offlineFallback: boolean;
  agentConnected: boolean;
  agentState: AgentUiState | null;
  turns: TranscriptTurn[];
  error: string | null;
  /** One-tap retry for the toast, when the failing action exposes one. */
  errorRetry: (() => void) | null;
  /** Dev-panel metric lines (raw toolkit payloads, JSON-encoded). */
  metrics: string[];
  muted: boolean;

  // --- Results retention (S4) ---
  lastStats: SessionStats | null;

  // --- Actions ---
  setPersona: (personaId: PersonaId, opts?: { wipe?: boolean }) => void;
  setWorkoutConfig: (config: { exercise: string; goal: number; tempoTarget: number }) => void;
  setMicConfirmed: (confirmed: boolean) => void;
  setMuted: (muted: boolean) => void;
  beginSession: (bootstrap: SessionBootstrap) => void;
  applyRepEvent: (rep: RepEvent, receivedAt?: number) => void;
  applySnapshot: (snapshot: SessionSnapshot) => void;
  applyDeviceEvent: (event: TelemetryStateEvent) => void;
  setConnection: (connection: ConnectionHealth) => void;
  setAgentConnected: (connected: boolean) => void;
  setAgentState: (state: AgentUiState | null) => void;
  replaceTranscript: (turns: TranscriptTurn[]) => void;
  reportError: (message: string, retry?: () => void) => void;
  clearError: () => void;
  pushMetric: (line: string) => void;
  endSession: () => void;
  reset: () => void;
}

function deriveConnection(
  offline: boolean | undefined,
  rssi: number | null,
  current: ConnectionHealth,
): ConnectionHealth {
  if (offline === true) return 'offline';
  if (current === 'offline' && offline !== false) return current;
  if (rssi !== null && rssi < -75) return 'degraded';
  return 'healthy';
}

export function createRepRoarStore() {
  return create<RepRoarState>()((set, get) => ({
    personaId: null,
    exercise: DEFAULT_EXERCISE,
    goal: REP_GOAL.default,
    tempoTarget: DEFAULT_TEMPO_MS,
    micConfirmed: false,
    wipeKey: 0,

    bootstrap: null,
    sessionId: null,
    sessionStartTs: null,
    reps: 0,
    repEvents: [],
    lastRepAt: null,
    repFlyKey: 0,
    streak: 0,
    formScore: 100,
    avgTempoMs: 0,
    bestStreak: 0,
    paused: false,
    connection: 'healthy',
    wifiRssi: null,
    offlineFallback: false,
    agentConnected: false,
    agentState: null,
    turns: [],
    error: null,
    errorRetry: null,
    metrics: [],
    muted: false,

    lastStats: null,

    setPersona: (personaId, opts) =>
      set((s) => ({
        personaId,
        wipeKey: opts?.wipe === false ? s.wipeKey : s.wipeKey + 1,
      })),

    setWorkoutConfig: (config) =>
      set({
        exercise: config.exercise,
        goal: config.goal,
        tempoTarget: config.tempoTarget,
      }),

    setMicConfirmed: (micConfirmed) => set({ micConfirmed }),

    setMuted: (muted) => {
      sound.setMuted(muted);
      set({ muted });
    },

    beginSession: (bootstrap) =>
      set({
        bootstrap,
        sessionId: bootstrap.sessionId,
        sessionStartTs: Date.now(),
        personaId: bootstrap.personaId,
        reps: 0,
        repEvents: [],
        lastRepAt: null,
        repFlyKey: 0,
        streak: 0,
        formScore: 100,
        avgTempoMs: 0,
        bestStreak: 0,
        paused: false,
        connection: 'healthy',
        wifiRssi: null,
        offlineFallback: false,
        agentConnected: false,
        agentState: null,
        turns: [],
        error: null,
        errorRetry: null,
        metrics: [],
      }),

    applyRepEvent: (rep, receivedAt) => {
      const { repEvents, tempoTarget } = get();
      const next = [...repEvents, rep];
      set({
        reps: rep.count,
        repEvents: next,
        lastRepAt: receivedAt ?? (typeof performance !== 'undefined' ? performance.now() : Date.now()),
        repFlyKey: get().repFlyKey + 1,
        streak: liveStreak(next, tempoTarget),
      });
    },

    applySnapshot: (snapshot) =>
      set({
        reps: snapshot.reps,
        formScore: snapshot.formScore,
        avgTempoMs: snapshot.avgTempoMs,
        bestStreak: snapshot.bestStreak,
        paused: snapshot.paused,
        personaId: snapshot.personaId,
      }),

    applyDeviceEvent: (event) =>
      set((s) => ({
        connection: deriveConnection(event.offline, event.wifiRssi ?? s.wifiRssi, s.connection),
        wifiRssi: event.wifiRssi ?? s.wifiRssi,
        offlineFallback: s.offlineFallback || event.offline === true,
        ...(typeof event.paused === 'boolean' ? { paused: event.paused } : {}),
      })),

    setConnection: (connection) => set({ connection }),

    setAgentConnected: (agentConnected) => set({ agentConnected }),

    setAgentState: (agentState) => set({ agentState }),

    replaceTranscript: (turns) => set({ turns: turns.slice(-MAX_TURNS) }),

    reportError: (message, retry) => set({ error: message, errorRetry: retry ?? null }),

    clearError: () => set({ error: null, errorRetry: null }),

    pushMetric: (line) => set((s) => ({ metrics: [...s.metrics, line].slice(-MAX_METRICS) })),

    endSession: () => {
      const s = get();
      set({
        lastStats: {
          personaId: s.personaId ?? s.bootstrap?.personaId ?? 'sergeant',
          exercise: s.exercise,
          goal: s.bootstrap ? s.goal : null,
          tempoTarget: s.tempoTarget,
          reps: s.reps,
          formScore: s.formScore,
          avgTempoMs: s.avgTempoMs,
          bestStreak: s.bestStreak,
          repEvents: s.repEvents.map((e) => ({
            count: e.count,
            tempoMs: e.tempoMs,
            rom: e.rom,
          })),
          offlineFallback: s.offlineFallback,
        },
      });
    },

    reset: () =>
      set({
        personaId: null,
        exercise: DEFAULT_EXERCISE,
        goal: REP_GOAL.default,
        tempoTarget: DEFAULT_TEMPO_MS,
        micConfirmed: false,
        bootstrap: null,
        sessionId: null,
        sessionStartTs: null,
        reps: 0,
        repEvents: [],
        lastRepAt: null,
        repFlyKey: 0,
        streak: 0,
        formScore: 100,
        avgTempoMs: 0,
        bestStreak: 0,
        paused: false,
        connection: 'healthy',
        wifiRssi: null,
        offlineFallback: false,
        agentConnected: false,
        agentState: null,
        turns: [],
        error: null,
        errorRetry: null,
        metrics: [],
        lastStats: null,
      }),
  }));
}

export const useRepRoarStore = createRepRoarStore();
