import { NextResponse } from 'next/server';
import { allSessions } from '@/server/session-store';

/**
 * GET /api/session — diagnostics list of in-memory sessions (UX spec §5.7
 * diagnostics strip). Hackathon scope: no auth; returns non-secret fields only.
 */
export async function GET() {
  const sessions = allSessions().map((s) => ({
    sessionId: s.id,
    channelName: s.channelName,
    personaId: s.personaId,
    status: s.status,
    agentId: s.agentId,
    reps: s.reps,
    exercise: s.exercise,
    goal: s.goal,
    lastError: s.lastError ?? null,
    createdAt: s.createdAt,
  }));
  return NextResponse.json({ sessions });
}
