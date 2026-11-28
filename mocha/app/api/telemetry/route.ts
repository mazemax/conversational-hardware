/**
 * POST /api/telemetry — device ingest (PRD F-B4).
 * Body: TelemetryMessage & { sessionId?: string }. Without a sessionId the
 * message routes to the current (latest non-terminal) session.
 * 400 on validation failure; 202 { ok: true, counted, questState } on success.
 * The firmware parses questState from the response body to mirror pause/stop
 * on its screen and motor (F-D5).
 *
 * NOTE(hackathon scope): ingest is not authenticated — anything on the venue
 * LAN that knows a sessionId can post. Fine for the demo; add a per-device
 * shared secret before any real deployment.
 */
import { NextResponse } from 'next/server';
import type { ApiError } from '@/lib/types';
import { ingestTelemetry, validateTelemetryMessage } from '@/server/telemetry-hub';

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { error: 'body must be a JSON object', code: 'INVALID_TELEMETRY' } as ApiError,
        { status: 400 },
      );
    }

    const sessionId = body.sessionId;
    if (sessionId !== undefined && typeof sessionId !== 'string') {
      return NextResponse.json(
        { error: 'sessionId must be a string', code: 'INVALID_TELEMETRY' } as ApiError,
        { status: 400 },
      );
    }

    const rawMessage = { ...body };
    delete rawMessage.sessionId;
    const validation = validateTelemetryMessage(rawMessage);
    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.reason, code: 'INVALID_TELEMETRY' } as ApiError,
        { status: 400 },
      );
    }

    const result = ingestTelemetry(validation.message, sessionId);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code } as ApiError,
        { status: result.status },
      );
    }

    return NextResponse.json(
      { ok: true, counted: result.counted, questState: result.questState },
      { status: 202 },
    );
  } catch (error) {
    console.error('Error ingesting telemetry:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'Failed to ingest telemetry',
      } as ApiError,
      { status: 500 },
    );
  }
}
