/**
 * POST /api/tools/quest — quest tool execution endpoint.
 *
 * This is the URL the ConvoAI engine calls (server-to-server, from Agora's
 * cloud) when the managed LLM invokes one of the inline REST tools built in
 * server/quest/tools.ts. The session id and tool name arrive in the rendered
 * body template; effects land in the same server-side quest engine the
 * dashboard reads, and every accepted transition is fanned out over SSE so
 * the screen and the voice can never disagree.
 */
import { NextResponse } from 'next/server';
import type { ApiError } from '@/lib/types';
import {
  executeQuestTool,
  isQuestToolName,
} from '@/server/quest/tools';
import { getSession } from '@/server/session-store';
import { handleQuestTransition } from '@/server/telemetry-hub';

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as {
      session_id?: unknown;
      tool?: unknown;
    } | null;

    if (!body || typeof body.session_id !== 'string' || body.session_id.length === 0) {
      return NextResponse.json(
        { error: 'session_id is required', code: 'INVALID_TOOL_CALL' } as ApiError,
        { status: 400 },
      );
    }
    if (!isQuestToolName(body.tool)) {
      return NextResponse.json(
        { error: `unknown tool: ${String(body.tool)}`, code: 'UNKNOWN_TOOL' } as ApiError,
        { status: 400 },
      );
    }

    const session = getSession(body.session_id);
    if (!session) {
      return NextResponse.json(
        { error: `Unknown sessionId: ${body.session_id}`, code: 'UNKNOWN_SESSION' } as ApiError,
        { status: 404 },
      );
    }

    const prev = session.engine.getState();
    const result = executeQuestTool(body.tool, body.session_id, {
      getEngine: (id) => (id === body.session_id ? session.engine : undefined),
    });
    if (!result) {
      return NextResponse.json(
        { error: `Unknown sessionId: ${body.session_id}`, code: 'UNKNOWN_SESSION' } as ApiError,
        { status: 404 },
      );
    }

    // State-changing tools fan out so the dashboard moves with the voice;
    // get_quest_state is read-only and stays silent.
    if (result.ok && body.tool !== 'get_quest_state') {
      handleQuestTransition(session, prev);
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error('Error executing quest tool:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'Failed to execute quest tool',
      } as ApiError,
      { status: 500 },
    );
  }
}
