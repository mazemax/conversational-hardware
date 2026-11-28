/**
 * GET   /api/session/[id] — current QuestState (404 if unknown).
 * PATCH /api/session/[id] — SessionPatchRequest:
 *         { action: pause|resume|end|reset|set_target } → fresh QuestState;
 *         illegal transitions → 409 ApiError.
 *         { interaction_mode } → mode switch, legal ONLY while idle —
 *         re-keys the story skin without touching activity state; illegal →
 *         409 ApiError. Invalid mode values → 400.
 */
import { NextResponse } from 'next/server';
import type { ApiError, SessionPatchRequest } from '@/lib/types';
import { getSession } from '@/server/session-store';
import { handleQuestTransition } from '@/server/telemetry-hub';

function apiError(status: number, error: string, code?: string) {
  return NextResponse.json({ error, ...(code ? { code } : {}) } as ApiError, {
    status,
  });
}

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  const session = getSession(id);
  if (!session) {
    return apiError(404, `Unknown sessionId: ${id}`, 'UNKNOWN_SESSION');
  }
  return NextResponse.json(session.engine.getState());
}

export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const session = getSession(id);
    if (!session) {
      return apiError(404, `Unknown sessionId: ${id}`, 'UNKNOWN_SESSION');
    }

    const body = (await request.json().catch(() => null)) as SessionPatchRequest | null;
    if (!body || typeof body !== 'object') {
      return apiError(400, 'request body is required', 'INVALID_REQUEST');
    }

    const engine = session.engine;
    const prev = engine.getState();

    // Mode switch — its own branch, independent of the action table.
    // Legal only while idle: the hardware-check decision lands here and
    // re-keys the persona/story skin without touching activity state.
    if (body.interaction_mode !== undefined) {
      if (body.interaction_mode !== 'explore' && body.interaction_mode !== 'tilt') {
        return apiError(
          400,
          'interaction_mode must be "explore" or "tilt"',
          'INVALID_REQUEST',
        );
      }
      const result = engine.setInteractionMode(body.interaction_mode);
      if (!result.ok) {
        return apiError(409, result.reason ?? 'illegal transition', 'ILLEGAL_TRANSITION');
      }
      // Broadcast the re-keyed state so the dashboard skin flips with it; no
      // trigger hooks fire (the activity state name did not change).
      handleQuestTransition(session, prev);
      return NextResponse.json(result.state);
    }

    if (typeof body.action !== 'string') {
      return apiError(400, 'action is required', 'INVALID_REQUEST');
    }

    let result;
    switch (body.action) {
      case 'pause':
        result = engine.pause();
        break;
      case 'resume':
        result = engine.resume();
        break;
      case 'end':
        result = engine.end();
        break;
      case 'reset':
        result = engine.reset();
        break;
      case 'set_target': {
        if (typeof body.target !== 'number' || !Number.isFinite(body.target)) {
          return apiError(400, 'set_target requires a numeric target', 'INVALID_REQUEST');
        }
        result = engine.setTarget(body.target);
        break;
      }
      default:
        return apiError(
          400,
          `unknown action: ${String(body.action)}`,
          'INVALID_REQUEST',
        );
    }

    if (!result.ok) {
      return apiError(409, result.reason ?? 'illegal transition', 'ILLEGAL_TRANSITION');
    }

    handleQuestTransition(session, prev);
    return NextResponse.json(result.state);
  } catch (error) {
    console.error('Error patching session:', error);
    return apiError(
      500,
      error instanceof Error ? error.message : 'Failed to patch session',
    );
  }
}
