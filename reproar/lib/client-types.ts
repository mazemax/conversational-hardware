/**
 * UI-only types for the RepRoar dashboard. Shared backend/agent types live in
 * lib/types.ts — import those for SessionState, RepEvent, PersonaId, etc.
 */

import type { PersonaId } from '@/lib/types';

/** Agent activity as rendered by the dashboard (UX spec §5.1). */
export type AgentUiState = 'idle' | 'listening' | 'thinking' | 'speaking';

/**
 * Connection health for the top-bar glyph (UX spec §5.7): green <150ms RTT,
 * amber degraded, red offline. The dashboard derives this from device
 * telemetry (offline flag / Wi-Fi RSSI) plus RTC state fed by the session.
 */
export type ConnectionHealth = 'healthy' | 'degraded' | 'offline';

/** One visible transcript turn (max 3 kept in the store, UX spec §5.6). */
export interface TranscriptTurn {
  /** Toolkit turn id — stable across streaming updates of one turn. */
  turnId: number;
  role: 'agent' | 'user';
  text: string;
  status: 'in-progress' | 'done' | 'interrupted';
}

/** One landed tempo dot on the TempoGauge (derived from a RepEvent). */
export interface TempoDot {
  /** Angle of the sweep pulse when the rep landed, 0..1 (fraction of a turn). */
  phase: number;
  /** Rep tempo deviation vs target: 'on' within ±15%, else 'early' / 'late'. */
  verdict: 'on' | 'early' | 'late';
  key: number;
}

/** Client-side bundle kept after POST /api/session/start succeeds. */
export interface SessionBootstrap {
  sessionId: string;
  channel: string;
  token: string;
  uid: string;
  agentId: string;
  personaId: PersonaId;
}

/** Stats snapshot retained for the results screen after the session ends. */
export interface SessionStats {
  personaId: PersonaId;
  exercise: string;
  goal: number | null;
  tempoTarget: number;
  reps: number;
  formScore: number;
  avgTempoMs: number;
  bestStreak: number;
  /** Per-rep tempo + rom for the sparkline. */
  repEvents: Array<{ count: number; tempoMs: number; rom: number }>;
  offlineFallback: boolean;
}

export interface PersonaMeta {
  id: PersonaId;
  label: string;
  badge: string;
  headline: string;
  copy: [string, string, string];
  sampleLine: string;
}

export const PERSONAS: Record<PersonaId, PersonaMeta> = {
  sergeant: {
    id: 'sergeant',
    label: 'Sergeant Roar',
    badge: 'SGT',
    headline: 'DROP AND GIVE ME TEN.',
    copy: [
      'Clipped commands. Zero fluff.',
      'Every rep counted like a drill.',
      'Celebrates loud. Corrects louder.',
    ],
    sampleLine: 'Drop and give me ten, recruit. Now!',
  },
  physio: {
    id: 'physio',
    label: 'Physio Pip',
    badge: 'PIP',
    headline: "Let's move well, together.",
    copy: [
      'Warm, precise, joint-smart cues.',
      'Range and rhythm over ego.',
      'Breathes with you, rep by rep.',
    ],
    sampleLine: "Let's move well, together. Nice and easy.",
  },
};

export const EXERCISES = [
  {
    id: 'squat',
    label: 'Squat',
    hint: 'Full depth, drive up.',
  },
  {
    id: 'curl',
    label: 'Curl',
    hint: 'Elbows pinned, squeeze.',
  },
  {
    id: 'row',
    label: 'Row',
    hint: 'Pull strong, control down.',
  },
] as const;

export type ExerciseId = (typeof EXERCISES)[number]['id'];

/** Target tempo chips (UX spec §4 S2). */
export const TEMPO_CHIPS = [
  { id: 'slow', label: 'Slow', tempoMs: 2600 },
  { id: 'steady', label: 'Steady', tempoMs: 2000 },
  { id: 'beast', label: 'Beast', tempoMs: 1500 },
] as const;

export const REP_GOAL = { min: 5, max: 30, default: 10 } as const;
