import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { DEFAULT_EXERCISE, DEFAULT_TEMPO_MS } from '@/lib/constants';
import type { StartSessionRequest, StartSessionResponse } from '@/lib/types';
import { getPersona, isPersonaId } from '@/server/personas';
import { buildAgent, startAgent } from '@/server/agora/agent';
import {
  buildClientToken,
  generateChannelName,
  generateUid,
  requireAgoraCredentials,
} from '@/server/agora/tokens';
import { createSession, updateSession } from '@/server/session-store';

/**
 * POST /api/session/start — body { personaId, exercise?, goal? }
 *
 * Creates channel + RTC/RTM token, starts the ConvoAI agent for the persona,
 * and returns the client bundle. Status note: we do NOT poll the SDK after
 * start — session.start() resolving means the agent is RUNNING, and true
 * "agent is in the channel" confirmation is the client-side RTC user-joined
 * event driving the UI (per implementation plan Phase 2.4).
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as StartSessionRequest | null;
    const personaId = body?.personaId;

    if (!isPersonaId(personaId)) {
      return NextResponse.json(
        { error: `Unknown personaId: ${String(personaId)}. Expected "sergeant" or "physio".` },
        { status: 400 },
      );
    }

    const exercise =
      typeof body?.exercise === 'string' && body.exercise.length > 0
        ? body.exercise
        : DEFAULT_EXERCISE;
    const goal =
      typeof body?.goal === 'number' && Number.isFinite(body.goal)
        ? Math.max(1, Math.round(body.goal))
        : null;

    // Fail fast with a clear error when credentials are missing.
    requireAgoraCredentials();

    const uid = generateUid();
    const channel = generateChannelName();
    const { token } = buildClientToken({ uid, channel });

    const sessionId = randomUUID();
    createSession({
      id: sessionId,
      channelName: channel,
      requesterId: uid.toString(),
      personaId,
      exercise,
      goal,
      tempoMsTarget: DEFAULT_TEMPO_MS,
    });

    let agentId: string;
    try {
      const agent = buildAgent(getPersona(personaId));
      agentId = await startAgent(agent, {
        channel,
        requesterId: uid.toString(),
      });
      updateSession(sessionId, { agentId, status: 'running' });
    } catch (error) {
      updateSession(sessionId, {
        status: 'error',
        lastError: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }

    const response: StartSessionResponse = {
      sessionId,
      channel,
      token,
      uid: uid.toString(),
      agentId,
      personaId,
    };
    return NextResponse.json(response);
  } catch (error) {
    console.error('Error starting session:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'Failed to start session',
      },
      { status: 500 },
    );
  }
}
