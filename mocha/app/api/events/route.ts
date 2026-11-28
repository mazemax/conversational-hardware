/**
 * GET /api/events?sessionId=… — SSE stream (PRD F-B8).
 *
 * With a sessionId: hello + quest/agent/health/device events for that
 * session. Without: the global device-preview channel (hello + device
 * orientation/source/connected) for the attract screen. Heartbeat comment
 * every SSE_HEARTBEAT_MS keeps proxies from buffering.
 */
import { NextResponse } from 'next/server';
import type { ApiError } from '@/lib/types';
import { getSession } from '@/server/session-store';
import { subscribeEvents } from '@/server/telemetry-hub';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const sessionId = searchParams.get('sessionId') ?? undefined;

  if (sessionId && !getSession(sessionId)) {
    return NextResponse.json(
      { error: `Unknown sessionId: ${sessionId}`, code: 'UNKNOWN_SESSION' } as ApiError,
      { status: 404 },
    );
  }

  const stream = subscribeEvents(sessionId);
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
