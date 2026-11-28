/**
 * POST   /api/session — create session: channel + tokens, start the Mocha
 *        agent (watchdog-held), activate the quest, return the client bundle.
 * DELETE /api/session?sessionId=… — reverse-order cleanup: stop the agent
 *        first, then release the session. Idempotent.
 */
import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { DEFAULT_INTERACTION_MODE, DEFAULT_TARGET_MOVEMENTS } from '@/lib/constants';
import type {
  ApiError,
  InteractionMode,
  StartSessionRequest,
  StartSessionResponse,
} from '@/lib/types';
import { AgentError, startAgent, status as agentStatus, stopAgent } from '@/server/agora/agent';
import { startAgentHealthWatch } from '@/server/agora/agent-state';
import { buildClientToken, generateChannelName, generateUid } from '@/server/agora/tokens';
import { getPersona } from '@/server/persona';
import { clampTarget, createQuestEngine } from '@/server/quest/engine';
import { buildQuestToolDefinitions } from '@/server/quest/tools';
import {
  createSession,
  deleteSession,
  getSession,
  updateSession,
} from '@/server/session-store';
import {
  broadcastServerEvent,
  closeSessionStreams,
  handleQuestTransition,
} from '@/server/telemetry-hub';

function apiError(status: number, error: string, code?: string) {
  return NextResponse.json({ error, ...(code ? { code } : {}) } as ApiError, {
    status,
  });
}

function isInteractionMode(value: unknown): value is InteractionMode {
  return value === 'explore' || value === 'tilt';
}

/**
 * Public base URL the ConvoAI engine can reach to execute quest tools
 * (deployment URL or tunnel). Optional: without it the agent still starts —
 * voice tool control is simply not registered, and we log why.
 */
function questTools(sessionId: string) {
  const baseUrl = process.env.MOCHA_PUBLIC_BASE_URL;
  if (!baseUrl) {
    console.warn(
      '[session] MOCHA_PUBLIC_BASE_URL not set — starting agent without quest tools (voice pause/resume/end disabled)',
    );
    return undefined;
  }
  return buildQuestToolDefinitions(baseUrl, sessionId);
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as StartSessionRequest;
    const target = clampTarget(
      typeof body?.target_movements === 'number'
        ? body.target_movements
        : DEFAULT_TARGET_MOVEMENTS,
    );
    // interaction_mode defaults to 'tilt' (the PRD's challenge); 'explore' is an experimental opt-in.
    const interactionMode = body?.interaction_mode;
    if (interactionMode !== undefined && !isInteractionMode(interactionMode)) {
      return apiError(
        400,
        'interaction_mode must be "explore" or "tilt"',
        'INVALID_REQUEST',
      );
    }
    const mode = interactionMode ?? DEFAULT_INTERACTION_MODE;
    const audioPath = body?.audioPath === 'device' ? 'device' : 'web';

    const sessionId = randomUUID();
    const channel = generateChannelName();
    const uid = generateUid();

    // Throws a plain Error with a clear message when credentials are missing.
    const { token, rtmUserId } = buildClientToken({ channel, uid });

    const engine = createQuestEngine({ sessionId, target, interactionMode: mode, audioPath });

    // Start the agent BEFORE registering the session: a failed start leaves
    // nothing behind to clean up. The watchdog inside startAgent holds the
    // request until the agent reports RUNNING (or fails structured).
    let agentId: string;
    let agentName: string;
    try {
      const started = await startAgent({ channel }, getPersona(mode), {
        tools: questTools(sessionId),
      });
      agentId = started.agentId;
      agentName = started.agentName;
    } catch (error) {
      if (error instanceof AgentError) {
        return apiError(502, error.message, 'AGENT_START_FAILED');
      }
      throw error;
    }

    const session = createSession({
      id: sessionId,
      channel,
      uid,
      rtmUserId,
      agentName,
      engine,
    });
    updateSession(sessionId, { agentId });

    // The quest goes live with the agent: idle → active, dashboard notified,
    // idle-nudge timer armed.
    const prev = engine.getState();
    engine.start();
    handleQuestTransition(session, prev);

    updateSession(sessionId, {
      stopHealthWatch: startAgentHealthWatch({
        sessionId,
        agentId,
        getStatus: agentStatus,
        emit: broadcastServerEvent,
      }),
    });

    const response: StartSessionResponse = {
      sessionId,
      channel,
      uid,
      rtcToken: token,
      rtmToken: token,
      rtmUserId,
      agentId,
      persona: getPersona(mode).name,
      interactionMode: mode,
      target,
      audioPath,
    };
    return NextResponse.json(response);
  } catch (error) {
    console.error('Error starting session:', error);
    return apiError(
      500,
      error instanceof Error ? error.message : 'Failed to start session',
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get('sessionId');
    if (!sessionId) {
      return apiError(400, 'sessionId query parameter is required', 'INVALID_REQUEST');
    }

    const session = getSession(sessionId);
    if (!session) {
      // Idempotent delete: a second DELETE (or one racing a completed quest)
      // is a success, not an error.
      return NextResponse.json({ ok: true, agentStop: 'unknown-session' });
    }

    // Reverse-order cleanup: the agent leaves the channel before the session
    // record and its streams go away. A stop failure is logged, not fatal —
    // teardown must never wedge on Agora.
    let agentStop: 'stopped' | 'already-stopping' | 'no-agent' | 'stop-failed' =
      'no-agent';
    if (session.agentId) {
      try {
        agentStop = await stopAgent(session.agentId);
      } catch (error) {
        console.error('Error stopping agent:', error);
        agentStop = 'stop-failed';
      }
    }

    session.stopHealthWatch?.();

    // Land the quest in a terminal state so any final subscriber sees the
    // honest end before the streams close.
    const questState = session.engine.getState().state;
    if (questState === 'active' || questState === 'paused') {
      const prev = session.engine.getState();
      session.engine.end();
      handleQuestTransition(session, prev);
    }

    closeSessionStreams(sessionId);
    deleteSession(sessionId);

    return NextResponse.json({ ok: true, agentStop });
  } catch (error) {
    console.error('Error stopping session:', error);
    return apiError(
      500,
      error instanceof Error ? error.message : 'Failed to stop session',
    );
  }
}
