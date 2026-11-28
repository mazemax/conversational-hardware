import { NextResponse } from 'next/server';
import type { TelemetryEvent } from '@/lib/types';
import { ingest } from '@/server/telemetry-hub';
import { getSession } from '@/server/session-store';

/**
 * POST /api/telemetry — device ingest. Body: { sessionId, type: 'rep'|'state', ... }.
 *
 * NOTE(hackathon scope): ingest is not authenticated — anything on the venue
 * LAN that knows a sessionId can post. Fine for the demo; add a per-device
 * shared secret before any real deployment.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | ({ sessionId?: unknown } & Partial<TelemetryEvent>)
      | null;

    if (!body || typeof body.sessionId !== 'string' || body.sessionId.length === 0) {
      return NextResponse.json({ error: 'sessionId is required' }, { status: 400 });
    }
    if (body.type !== 'rep' && body.type !== 'state') {
      return NextResponse.json({ error: 'type must be "rep" or "state"' }, { status: 400 });
    }
    if (!getSession(body.sessionId)) {
      return NextResponse.json({ error: 'Unknown sessionId' }, { status: 404 });
    }

    ingest(body.sessionId, body as TelemetryEvent);
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error('Error ingesting telemetry:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'Failed to ingest telemetry',
      },
      { status: 500 },
    );
  }
}
