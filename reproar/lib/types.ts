/**
 * Shared RepRoar types (lib/ in the implementation-plan tree).
 */

export type PersonaId = 'sergeant' | 'physio';

/** Agent speech priority for ConvoAI /speak (mirrors agora-agents SpeakPriority). */
export type SpeakPriority = 'INTERRUPT' | 'APPEND' | 'IGNORE';

/** One counted repetition, emitted by the device IMU pipeline. */
export interface RepEvent {
  type: 'rep';
  exercise: string;
  /** Device-reported cumulative rep count. */
  count: number;
  /** Peak-to-peak interval in ms. */
  tempoMs: number;
  /** Range-of-motion estimate, 0..1. */
  rom: number;
  /** Device clock timestamp (ms epoch). */
  ts: number;
}

/** Device/session health telemetry. */
export interface TelemetryStateEvent {
  type: 'state';
  wifiRssi?: number;
  agentAudio?: boolean;
  offline?: boolean;
  paused?: boolean;
  thresholds?: Record<string, number>;
}

export type TelemetryEvent = RepEvent | TelemetryStateEvent;

export type SessionStatus = 'starting' | 'running' | 'stopped' | 'error';

export interface SessionState {
  id: string;
  channelName: string;
  requesterId: string;
  personaId: PersonaId;
  agentId: string | null;
  status: SessionStatus;
  reps: number;
  repEvents: RepEvent[];
  /** Target tempo in ms for the current exercise. */
  tempoMsTarget: number;
  exercise: string;
  /** Rep goal for the set, if configured. */
  goal: number | null;
  paused: boolean;
  createdAt: number;
  lastError: string | null;
}

/** What the dashboard needs to render live — stored state plus derived stats. */
export interface SessionSnapshot extends SessionState {
  formScore: number;
  avgTempoMs: number;
  bestStreak: number;
}

/** Start-session request body (POST /api/session/start). */
export interface StartSessionRequest {
  personaId: PersonaId;
  exercise?: string;
  goal?: number;
}

/** Client bundle returned by POST /api/session/start. */
export interface StartSessionResponse {
  sessionId: string;
  channel: string;
  token: string;
  uid: string;
  agentId: string;
  personaId: PersonaId;
}
