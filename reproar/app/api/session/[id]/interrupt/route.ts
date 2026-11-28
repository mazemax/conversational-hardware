import { NextResponse } from 'next/server';
import { interruptAgent } from '@/server/agora/agent';
import { getSession } from '@/server/session-store';

/** POST /api/session/[id]/interrupt — barge-in: cut off the agent mid-speech. */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const session = getSession(id);
    if (!session) {
      return NextResponse.json({ error: 'Unknown session' }, { status: 404 });
    }
    if (!session.agentId) {
      return NextResponse.json(
        { error: 'Session has no live agent' },
        { status: 400 },
      );
    }

    await interruptAgent(session.agentId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error interrupting agent:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'Failed to interrupt agent',
      },
      { status: 500 },
    );
  }
}
