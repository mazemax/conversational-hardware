/**
 * Telemetry hub: device events in → session store update + trigger evaluation
 * (agent speak) + SSE fan-out to dashboards.
 *
 * - subscribe(sessionId) returns a web ReadableStream for the SSE route.
 * - ingest(sessionId, event) is called by POST /api/telemetry.
 * Trigger failures are swallowed and logged — telemetry never crashes on a
 * coaching line.
 */
import type {
  RepEvent,
  SessionSnapshot,
  SessionState,
  TelemetryEvent,
} from '@/lib/types';
import { getPersona } from '@/server/personas';
import {
  avgTempo,
  bestStreak,
  formScore,
  getSession,
  recordRep,
  updateSession,
} from '@/server/session-store';
import { idleEncouragement, nextTrigger } from '@/server/triggers';
import { speak } from '@/server/agora/agent';

const HEARTBEAT_MS = 15_000;
const IDLE_TICK_MS = 2_000;

type Controller = ReadableStreamDefaultController<Uint8Array>;

const subscribers = new Map<string, Set<Controller>>();
const encoder = new TextEncoder();

/** Timestamp (ms) of the last rep each session's idle cue fired after. */
const idleCueAnchor = new Map<string, number>();

function formatEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

function snapshot(session: SessionState): SessionSnapshot {
  return {
    ...session,
    formScore: formScore(session.repEvents, session.tempoMsTarget),
    avgTempoMs: avgTempo(session.repEvents),
    bestStreak: bestStreak(session.repEvents, session.tempoMsTarget),
  };
}

function broadcast(sessionId: string, event: string, data: unknown): void {
  const set = subscribers.get(sessionId);
  if (!set) return;
  const frame = encoder.encode(formatEvent(event, data));
  for (const controller of set) {
    try {
      controller.enqueue(frame);
    } catch {
      // Stale controller — drop it.
      set.delete(controller);
    }
  }
}

export function broadcastState(sessionId: string): void {
  const session = getSession(sessionId);
  if (session) broadcast(sessionId, 'state', snapshot(session));
}

// ---------------------------------------------------------------------------
// SSE subscription
// ---------------------------------------------------------------------------

export function subscribe(sessionId: string): ReadableStream<Uint8Array> {
  let controller: Controller;

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
      let set = subscribers.get(sessionId);
      if (!set) {
        set = new Set();
        subscribers.set(sessionId, set);
      }
      set.add(controller);
      // Seed the new dashboard with the current snapshot.
      const session = getSession(sessionId);
      if (session) {
        controller.enqueue(encoder.encode(formatEvent('state', snapshot(session))));
      }
    },
    cancel() {
      subscribers.get(sessionId)?.delete(controller);
    },
  });

  return stream;
}

/** Close all SSE streams for a session (called on session stop). */
export function closeSession(sessionId: string): void {
  const set = subscribers.get(sessionId);
  if (set) {
    for (const controller of set) {
      try {
        controller.close();
      } catch {
        // already closed
      }
    }
    subscribers.delete(sessionId);
  }
  idleCueAnchor.delete(sessionId);
}

// ---------------------------------------------------------------------------
// Ingest
// ---------------------------------------------------------------------------

/**
 * Fire a trigger line at the agent. Errors are logged and swallowed — a failed
 * speak must never break telemetry ingestion.
 */
function speakTrigger(sessionId: string, agentId: string | null, text: string, priority: 'INTERRUPT' | 'APPEND' | 'IGNORE'): void {
  if (!agentId) return;
  speak(agentId, text, priority).catch((error) => {
    console.error(
      `[telemetry-hub] trigger speak failed for session ${sessionId}:`,
      error instanceof Error ? error.message : error,
    );
  });
}

export function ingest(sessionId: string, event: TelemetryEvent): void {
  const session = getSession(sessionId);
  if (!session) throw new Error(`Unknown session: ${sessionId}`);

  if (event.type === 'rep') {
    const updated = recordRep(session, event as RepEvent);
    broadcast(sessionId, 'rep', event);
    broadcastState(sessionId);

    const trigger = nextTrigger(updated, event as RepEvent, getPersona(updated.personaId));
    if (trigger) {
      speakTrigger(sessionId, updated.agentId, trigger.text, trigger.priority);
    }
    return;
  }

  // Device/session health event — reflect pause into the store, pass the rest
  // through so the dashboard can render connection health / offline banner.
  if (typeof event.paused === 'boolean' && event.paused !== session.paused) {
    updateSession(sessionId, { paused: event.paused });
  }
  broadcast(sessionId, 'device', event);
  broadcastState(sessionId);
}

// ---------------------------------------------------------------------------
// Idle trigger + heartbeat timers
// ---------------------------------------------------------------------------

const idleTimer = setInterval(() => {
  const now = Date.now();
  for (const [sessionId] of subscribers) {
    const session = getSession(sessionId);
    if (!session || session.status !== 'running' || !session.agentId) continue;
    const result = idleEncouragement(session, now, getPersona(session.personaId));
    if (!result) continue;
    const lastRepTs = session.repEvents[session.repEvents.length - 1]?.ts ?? 0;
    // Edge-trigger: at most one cue per gap between reps.
    if ((idleCueAnchor.get(sessionId) ?? 0) >= lastRepTs) continue;
    idleCueAnchor.set(sessionId, now);
    speakTrigger(sessionId, session.agentId, result.text, result.priority);
  }
}, IDLE_TICK_MS);
idleTimer.unref?.();

const heartbeatTimer = setInterval(() => {
  const frame = encoder.encode(`: hb\n\n`);
  for (const set of subscribers.values()) {
    for (const controller of set) {
      try {
        controller.enqueue(frame);
      } catch {
        set.delete(controller);
      }
    }
  }
}, HEARTBEAT_MS);
heartbeatTimer.unref?.();

/** Test-only: stop timers and drop all subscriber state. */
export function resetHub(): void {
  clearInterval(idleTimer);
  clearInterval(heartbeatTimer);
  subscribers.clear();
  idleCueAnchor.clear();
}
