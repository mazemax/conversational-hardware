import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mock the Agora SDK + token builder — no network, no real credentials.
vi.mock('agora-agents', () => {
  const mockSessions: Array<{
    start: ReturnType<typeof vi.fn>;
    say: ReturnType<typeof vi.fn>;
    interrupt: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  }> = [];

  class Agent {
    withStt() {
      return this;
    }
    withLlm() {
      return this;
    }
    withTts() {
      return this;
    }
    createSession() {
      const session = {
        start: vi.fn(async () => 'mock-agent-1'),
        say: vi.fn(async () => undefined),
        interrupt: vi.fn(async () => undefined),
        stop: vi.fn(async () => undefined),
      };
      mockSessions.push(session);
      return session;
    }
  }

  class AgoraClient {
    stopAgent = vi.fn(async () => undefined);
  }

  return {
    Agent,
    AgoraClient,
    Area: { US: 'US', EU: 'EU', AP: 'AP' },
    DeepgramSTT: class DeepgramSTT {},
    OpenAI: class OpenAI {},
    MiniMaxTTS: class MiniMaxTTS {},
    ExpiresIn: { hours: (h: number) => h * 3600 },
    __mockSessions: mockSessions,
  };
});

vi.mock('agora-token', () => ({
  RtcTokenBuilder: {
    buildTokenWithRtm: vi.fn(() => 'mock-token'),
  },
  RtcRole: { PUBLISHER: 1 },
}));

import { POST as startSession } from '@/app/api/session/start/route';
import { POST as postTelemetry } from '@/app/api/telemetry/route';
import { GET as getEvents } from '@/app/api/events/route';
import { closeSession } from '@/server/telemetry-hub';
import { createSession, getSession, resetSessionStore } from '@/server/session-store';

interface MockAgentSession {
  say: ReturnType<typeof vi.fn>;
}

function jsonRequest(url: string, body: unknown, method = 'POST'): Request {
  return new Request(`http://localhost${url}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function mockSessions(): Promise<MockAgentSession[]> {
  const mod = (await import('agora-agents')) as unknown as {
    __mockSessions: MockAgentSession[];
  };
  return mod.__mockSessions;
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_AGORA_APP_ID = 'test-app-id';
  process.env.NEXT_AGORA_APP_CERTIFICATE = 'test-app-certificate';
  resetSessionStore();
});

describe('POST /api/session/start', () => {
  it('rejects an unknown personaId with 400', async () => {
    const res = await startSession(
      jsonRequest('/api/session/start', { personaId: 'ada' }),
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('Unknown personaId');
  });

  it('returns the full client bundle for a valid persona', async () => {
    const res = await startSession(
      jsonRequest('/api/session/start', { personaId: 'sergeant', exercise: 'squat', goal: 10 }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(typeof body.sessionId).toBe('string');
    expect(body.channel).toMatch(/^reproroar-/);
    expect(body.token).toBe('mock-token');
    expect(typeof body.uid).toBe('string');
    expect(body.agentId).toBe('mock-agent-1');
    expect(body.personaId).toBe('sergeant');

    const stored = getSession(body.sessionId);
    expect(stored?.status).toBe('running');
    expect(stored?.agentId).toBe('mock-agent-1');
  });
});

describe('POST /api/telemetry', () => {
  it('rejects an unknown sessionId with 404', async () => {
    const res = await postTelemetry(
      jsonRequest('/api/telemetry', {
        sessionId: 'no-such-session',
        type: 'rep',
        exercise: 'squat',
        count: 1,
        tempoMs: 2000,
        rom: 0.9,
        ts: Date.now(),
      }),
    );
    expect(res.status).toBe(404);
  });

  it('drives the agent speak path on a milestone rep', async () => {
    const startRes = await startSession(
      jsonRequest('/api/session/start', { personaId: 'sergeant' }),
    );
    const { sessionId } = await startRes.json();

    const res = await postTelemetry(
      jsonRequest('/api/telemetry', {
        sessionId,
        type: 'rep',
        exercise: 'squat',
        count: 5,
        tempoMs: 2000,
        rom: 0.9,
        ts: Date.now(),
      }),
    );
    expect(res.status).toBe(204);

    const sessions = await mockSessions();
    expect(sessions.length).toBeGreaterThan(0);
    const current = sessions[sessions.length - 1];
    expect(current.say).toHaveBeenCalledWith(
      expect.stringContaining('FIVE'),
      { priority: 'APPEND' },
    );
  });
});

describe('GET /api/events', () => {
  it('returns an SSE stream for a known session', async () => {
    createSession({
      id: 'evt-session',
      channelName: 'reproroar-evt',
      requesterId: '1000',
      personaId: 'physio',
      exercise: 'squat',
      goal: null,
      tempoMsTarget: 2000,
    });

    const res = await getEvents(
      new Request('http://localhost/api/events?sessionId=evt-session'),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/event-stream');

    await res.body?.cancel();
    closeSession('evt-session');
  });

  it('rejects an unknown sessionId with 404', async () => {
    const res = await getEvents(
      new Request('http://localhost/api/events?sessionId=missing'),
    );
    expect(res.status).toBe(404);
  });
});
