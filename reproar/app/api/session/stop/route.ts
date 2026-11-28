import { NextResponse } from 'next/server';
import { stopAgent } from '@/server/agora/agent';
import { closeSession } from '@/server/telemetry-hub';
import { getSession, updateSession } from '@/server/session-store';

/** POST /api/session/stop — body { sessionId }. Reverse-order cleanup:
 * stop the agent first, then release the session and close its SSE streams. */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as { sessionId?: unknown } | null;
    const sessionId = body?.sessionId;

    if (typeof sessionId !== 'string' || sessionId.length === 0) {
      return NextResponse.json({ error: 'sessionId is required' }, { status: 400 });
    }

    const session = getSession(sessionId);
    if (!session) {
      return NextResponse.json({ error: 'Unknown sessionId' }, { status: 404 });
    }

    let state: 'stopped' | 'already-stopping' | 'no-agent' = 'no-agent';
    if (session.agentId) {
      try {
        state = await stopAgent(session.agentId);
      } catch (error) {
        // Log and continue — session teardown must not wedge on Agora.
        console.error('Error stopping agent:', error);
        state = 'no-agent';
      }
    }

    updateSession(sessionId, { status: 'stopped' });
    closeSession(sessionId);

    return NextResponse.json({ success: true, state });
  } catch (error) {
    console.error('Error stopping session:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'Failed to stop session',
      },
      { status: 500 },
    );
  }
}
