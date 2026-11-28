import { NextResponse } from 'next/server';
import { getPersona, isPersonaId } from '@/server/personas';
import { buildAgent, startAgent, stopAgent } from '@/server/agora/agent';
import { getSession, updateSession } from '@/server/session-store';

/**
 * POST /api/session/[id]/persona — body { personaId }
 *
 * Mid-session persona switch: stop the current agent (idempotent), start a new
 * agent with the new persona on the SAME channel. The client stays joined —
 * only the agent re-joins, so audio/RTM survive the flip.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const session = getSession(id);
    if (!session) {
      return NextResponse.json({ error: 'Unknown session' }, { status: 404 });
    }

    const body = (await request.json().catch(() => null)) as { personaId?: unknown } | null;
    if (!isPersonaId(body?.personaId)) {
      return NextResponse.json(
        { error: `Unknown personaId: ${String(body?.personaId)}. Expected "sergeant" or "physio".` },
        { status: 400 },
      );
    }
    const personaId = body.personaId;

    if (session.agentId) {
      try {
        await stopAgent(session.agentId);
      } catch (error) {
        // Idempotent stop — a failure here shouldn't block the new agent.
        console.error('Error stopping agent during persona switch:', error);
      }
    }

    const agent = buildAgent(getPersona(personaId));
    const agentId = await startAgent(agent, {
      channel: session.channelName,
      requesterId: session.requesterId,
    });

    updateSession(id, { personaId, agentId, status: 'running', lastError: null });

    return NextResponse.json({ success: true, personaId, agentId });
  } catch (error) {
    console.error('Error switching persona:', error);
    try {
      const { id } = await params;
      updateSession(id, {
        status: 'error',
        lastError: error instanceof Error ? error.message : String(error),
      });
    } catch {
      // Session vanished mid-switch — nothing more to record.
    }
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'Failed to switch persona',
      },
      { status: 500 },
    );
  }
}
