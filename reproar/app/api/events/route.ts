import { NextResponse } from 'next/server';
import { subscribe } from '@/server/telemetry-hub';
import { getSession } from '@/server/session-store';

export const dynamic = 'force-dynamic';

/** GET /api/events?sessionId= — SSE stream of rep events + state snapshots. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const sessionId = searchParams.get('sessionId');

  if (!sessionId) {
    return NextResponse.json({ error: 'sessionId is required' }, { status: 400 });
  }
  if (!getSession(sessionId)) {
    return NextResponse.json({ error: 'Unknown sessionId' }, { status: 404 });
  }

  const stream = subscribe(sessionId);
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
