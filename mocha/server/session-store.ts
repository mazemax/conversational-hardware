/**
 * In-memory session store (hackathon scope: 1 device + 1 agent per session,
 * PRD F-B9). Holds the session record plus its quest engine, and tracks the
 * "current" session pointer so telemetry without a sessionId still routes
 * somewhere sensible.
 */
import type { QuestEngine } from '@/server/quest/engine';

export interface QuestSession {
  id: string;
  /** Agora RTC/RTM channel, mocha-quest-{uuid8}. */
  channel: string;
  /** Numeric RTC uid for the browser client. */
  uid: number;
  /** RTM user id — must equal the token subject (String(uid)). */
  rtmUserId: string;
  /** ConvoAI agent instance id once started; null before/after. */
  agentId: string | null;
  /** Unique agent instance name, mocha_{uuid8}. */
  agentName: string;
  engine: QuestEngine;
  /** Stops the agent health poller; set by the session route. */
  stopHealthWatch: (() => void) | null;
  createdAt: number;
}

const sessions = new Map<string, QuestSession>();

export function createSession(
  input: Omit<QuestSession, 'createdAt' | 'agentId' | 'stopHealthWatch'>,
): QuestSession {
  const session: QuestSession = {
    ...input,
    agentId: null,
    stopHealthWatch: null,
    createdAt: Date.now(),
  };
  sessions.set(input.id, session);
  return session;
}

export function getSession(id: string): QuestSession | undefined {
  return sessions.get(id);
}

function isTerminal(session: QuestSession): boolean {
  const s = session.engine.getState().state;
  return s === 'completed' || s === 'stopped';
}

/**
 * Latest non-terminal session — telemetry messages without a sessionId route
 * here. Terminal (completed/stopped) sessions stay queryable by id but no
 * longer capture unaddressed device traffic.
 */
export function getCurrentSession(): QuestSession | undefined {
  let latest: QuestSession | undefined;
  for (const session of sessions.values()) {
    if (isTerminal(session)) continue;
    if (!latest || session.createdAt >= latest.createdAt) latest = session;
  }
  return latest;
}

export function updateSession(
  id: string,
  patch: Partial<Pick<QuestSession, 'agentId' | 'stopHealthWatch'>>,
): QuestSession {
  const session = sessions.get(id);
  if (!session) throw new Error(`Unknown session: ${id}`);
  Object.assign(session, patch);
  return session;
}

export function deleteSession(id: string): boolean {
  return sessions.delete(id);
}

export function allSessions(): QuestSession[] {
  return [...sessions.values()];
}

/** Test-only: reset the store between test cases. */
export function resetSessionStore(): void {
  sessions.clear();
}
