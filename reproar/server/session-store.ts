/**
 * In-memory session store (hackathon scope: 1 device + 1 agent per session).
 * CRUD lives here; the pure stat functions below are deliberately I/O-free so
 * they can be unit-tested against hand-built rep events.
 */
import type { RepEvent, SessionState } from '@/lib/types';

/** Consecutive-rep window counted as "on tempo" (UX spec §5.3 ±15%). */
export const TEMPO_TOLERANCE = 0.15;

/** Cap stored rep events so a long demo can't grow memory unbounded. */
const MAX_STORED_EVENTS = 500;

// ---------------------------------------------------------------------------
// Pure stat functions (no I/O, exported separately for testing)
// ---------------------------------------------------------------------------

export function avgTempo(events: RepEvent[]): number {
  if (events.length === 0) return 0;
  const total = events.reduce((sum, e) => sum + e.tempoMs, 0);
  return Math.round(total / events.length);
}

/** Longest run of consecutive reps whose tempo is within ±15% of target. */
export function bestStreak(events: RepEvent[], tempoMsTarget: number): number {
  if (tempoMsTarget <= 0) return 0;
  let best = 0;
  let current = 0;
  for (const e of events) {
    if (Math.abs(e.tempoMs - tempoMsTarget) / tempoMsTarget <= TEMPO_TOLERANCE) {
      current += 1;
      if (current > best) best = current;
    } else {
      current = 0;
    }
  }
  return best;
}

/**
 * Form score 0–100: tempo regularity vs target (60%) + average ROM (40%).
 * No reps yet → 100 (no data, no fault — the gauge starts clean).
 */
export function formScore(events: RepEvent[], tempoMsTarget: number): number {
  if (events.length === 0 || tempoMsTarget <= 0) return 100;
  const inTempo = events.filter(
    (e) => Math.abs(e.tempoMs - tempoMsTarget) / tempoMsTarget <= TEMPO_TOLERANCE,
  ).length;
  const tempoScore = inTempo / events.length;
  const avgRom =
    events.reduce((sum, e) => sum + Math.min(1, Math.max(0, e.rom)), 0) /
    events.length;
  return Math.round(100 * (0.6 * tempoScore + 0.4 * avgRom));
}

// ---------------------------------------------------------------------------
// Store CRUD
// ---------------------------------------------------------------------------

const sessions = new Map<string, SessionState>();

export interface CreateSessionInput {
  id: string;
  channelName: string;
  requesterId: string;
  personaId: SessionState['personaId'];
  exercise: string;
  goal: number | null;
  tempoMsTarget: number;
}

export function createSession(input: CreateSessionInput): SessionState {
  const session: SessionState = {
    ...input,
    agentId: null,
    status: 'starting',
    reps: 0,
    repEvents: [],
    paused: false,
    createdAt: Date.now(),
    lastError: null,
  };
  sessions.set(input.id, session);
  return session;
}

export function getSession(id: string): SessionState | undefined {
  return sessions.get(id);
}

export function updateSession(
  id: string,
  patch: Partial<SessionState>,
): SessionState {
  const session = sessions.get(id);
  if (!session) throw new Error(`Unknown session: ${id}`);
  const updated = { ...session, ...patch, id: session.id };
  sessions.set(id, updated);
  return updated;
}

/** Record a rep event onto a session: bumps count, appends (capped) history. */
export function recordRep(session: SessionState, event: RepEvent): SessionState {
  const repEvents = [...session.repEvents, event].slice(-MAX_STORED_EVENTS);
  return updateSession(session.id, {
    repEvents,
    reps: event.count,
  });
}

export function deleteSession(id: string): boolean {
  return sessions.delete(id);
}

export function allSessions(): SessionState[] {
  return [...sessions.values()];
}

/** Test-only: reset the store between test cases. */
export function resetSessionStore(): void {
  sessions.clear();
}
