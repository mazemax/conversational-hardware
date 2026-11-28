import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mock the agent lifecycle module — zero network, zero Agora credentials.
vi.mock('@/server/agora/agent', () => {
  class AgentError extends Error {
    readonly code: string;
    readonly watchdog: boolean;
    constructor(code: string, message: string, watchdog = false) {
      super(message);
      this.name = 'AgentError';
      this.code = code;
      this.watchdog = watchdog;
    }
  }
  return {
    AgentError,
    startAgent: vi.fn(async () => ({ agentId: 'agent-1', agentName: 'mocha_abcd1234' })),
    stopAgent: vi.fn(async () => 'stopped' as const),
    speak: vi.fn(async () => undefined),
    status: vi.fn(async () => 'RUNNING'),
  };
});

import { AgentError, startAgent, stopAgent } from '@/server/agora/agent';
import { DELETE, POST } from '@/app/api/session/route';
import { GET as getSessionState, PATCH } from '@/app/api/session/[id]/route';
import { getPersona } from '@/server/persona';
import {
  getCurrentSession,
  getSession,
  resetSessionStore,
} from '@/server/session-store';
import { resetHub } from '@/server/telemetry-hub';

const startAgentMock = vi.mocked(startAgent);
const stopAgentMock = vi.mocked(stopAgent);

function jsonRequest(url: string, body: unknown, method = 'POST'): Request {
  return new Request(`http://localhost${url}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function idContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

async function startSession(body: unknown = {}): Promise<{
  res: Response;
  json: Record<string, unknown>;
}> {
  const res = await POST(jsonRequest('/api/session', body));
  return { res, json: await res.json() };
}

async function patchSession(id: string, body: unknown): Promise<Response> {
  return PATCH(
    jsonRequest(`/api/session/${id}`, body, 'PATCH'),
    idContext(id),
  );
}

beforeEach(() => {
  // 32-hex dummy credentials — agora-token requires that format.
  process.env.AGORA_APP_ID = '0123456789abcdef0123456789abcdef';
  process.env.AGORA_APP_CERTIFICATE = 'abcdef0123456789abcdef0123456789';
  delete process.env.MOCHA_PUBLIC_BASE_URL;
  resetSessionStore();
  resetHub();
  vi.clearAllMocks();
});

describe('POST /api/session', () => {
  it('returns the full client bundle and activates the quest', async () => {
    const { res, json } = await startSession({ target_movements: 3 });
    expect(res.status).toBe(200);

    expect(typeof json.sessionId).toBe('string');
    expect(json.channel).toMatch(/^mocha-quest-[0-9a-f]{8}$/);
    expect(typeof json.uid).toBe('number');
    expect(typeof json.rtcToken).toBe('string');
    expect((json.rtcToken as string).length).toBeGreaterThan(20);
    // One buildTokenWithRtm token serves both RTC and RTM.
    expect(json.rtmToken).toBe(json.rtcToken);
    expect(json.rtmUserId).toBe(String(json.uid));
    expect(json.agentId).toBe('agent-1');
    expect(json.persona).toBe('Mocha');
    expect(json.target).toBe(3);
    // Default interaction mode is explore (the brief's preferred interaction;
    // the hardware decision gate passed on the real device).
    expect(json.interactionMode).toBe('explore');

    const stored = getSession(json.sessionId as string);
    expect(stored?.agentId).toBe('agent-1');
    expect(stored?.engine.getState().state).toBe('active');
    expect(stored?.engine.getState().interactionMode).toBe('explore');
  });

  it('accepts an explicit interaction_mode + target_movements', async () => {
    const { res, json } = await startSession({
      interaction_mode: 'explore',
      target_movements: 2,
    });
    expect(res.status).toBe(200);
    expect(json.interactionMode).toBe('explore');
    expect(json.target).toBe(2);

    const stored = getSession(json.sessionId as string);
    expect(stored?.engine.getState().interactionMode).toBe('explore');

    // The agent starts with the explicitly requested explore persona
    // (explore is also the post-gate default; tilt remains the fallback).
    expect(startAgentMock).toHaveBeenCalledTimes(1);
    const personaArg = startAgentMock.mock.calls[0][1];
    expect(personaArg.systemPrompt).toBe(getPersona('explore').systemPrompt);
    expect(personaArg.greeting).toBe(getPersona('explore').greeting);
    expect(personaArg.greeting).not.toBe(getPersona('tilt').greeting);
  });

  it('400s on an invalid interaction_mode', async () => {
    const { res, json } = await startSession({ interaction_mode: 'hopscotch' });
    expect(res.status).toBe(400);
    expect(json.code).toBe('INVALID_REQUEST');
    expect(getCurrentSession()).toBeUndefined();
  });

  it('clamps target_movements into 1..5 and defaults to 3', async () => {
    expect((await startSession({ target_movements: 99 })).json.target).toBe(5);
    expect((await startSession({ target_movements: 0 })).json.target).toBe(1);
    expect((await startSession({ target_movements: -2 })).json.target).toBe(1);
    expect((await startSession({ target_movements: 2.6 })).json.target).toBe(3);
    expect((await startSession({})).json.target).toBe(3);
    expect((await startSession()).json.target).toBe(3);
  });

  it('registers quest tools with the agent when a public base URL is set', async () => {
    process.env.MOCHA_PUBLIC_BASE_URL = 'https://mocha.example.com';
    const { json } = await startSession({});
    expect(startAgentMock).toHaveBeenCalledTimes(1);
    const options = startAgentMock.mock.calls[0][2];
    expect(options?.tools).toHaveLength(4);
    for (const tool of options?.tools ?? []) {
      expect(tool.server.url).toBe('https://mocha.example.com/api/tools/quest');
      expect(tool.server.body.session_id).toBe(json.sessionId);
    }
  });

  it('starts without tools (but starts) when no public base URL is set', async () => {
    const { res } = await startSession({});
    expect(res.status).toBe(200);
    expect(startAgentMock.mock.calls[0][2]?.tools).toBeUndefined();
  });

  it('502s with AGENT_START_FAILED when the agent watchdog fails, leaving no session', async () => {
    startAgentMock.mockRejectedValueOnce(
      new AgentError('AGENT_START_FAILED', 'agent did not reach RUNNING within 15000ms', true),
    );
    const { res, json } = await startSession({});
    expect(res.status).toBe(502);
    expect(json.code).toBe('AGENT_START_FAILED');
    expect(json.error).toContain('RUNNING');
    expect(getCurrentSession()).toBeUndefined();
  });
});

describe('DELETE /api/session', () => {
  it('stops the agent BEFORE releasing the session (reverse-order cleanup)', async () => {
    const { json } = await startSession({});
    const sessionId = json.sessionId as string;

    let sessionExistedAtStop = false;
    stopAgentMock.mockImplementation(async () => {
      sessionExistedAtStop = getSession(sessionId) !== undefined;
      return 'stopped';
    });

    const res = await DELETE(
      new Request(`http://localhost/api/session?sessionId=${sessionId}`, { method: 'DELETE' }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, agentStop: 'stopped' });

    expect(stopAgentMock).toHaveBeenCalledWith('agent-1');
    expect(sessionExistedAtStop).toBe(true);
    expect(getSession(sessionId)).toBeUndefined();
  });

  it('is idempotent — deleting twice still succeeds', async () => {
    const { json } = await startSession({});
    const sessionId = json.sessionId as string;
    const url = `http://localhost/api/session?sessionId=${sessionId}`;

    expect((await DELETE(new Request(url, { method: 'DELETE' }))).status).toBe(200);
    const second = await DELETE(new Request(url, { method: 'DELETE' }));
    expect(second.status).toBe(200);
    expect((await second.json()).ok).toBe(true);
    expect(stopAgentMock).toHaveBeenCalledTimes(1);
  });

  it('400s without a sessionId', async () => {
    const res = await DELETE(new Request('http://localhost/api/session', { method: 'DELETE' }));
    expect(res.status).toBe(400);
  });
});

describe('GET /api/session/[id]', () => {
  it('returns the live QuestState', async () => {
    const { json } = await startSession({ target_movements: 4 });
    const res = await getSessionState(
      new Request(`http://localhost/api/session/${json.sessionId}`),
      idContext(json.sessionId as string),
    );
    expect(res.status).toBe(200);
    const state = await res.json();
    expect(state.state).toBe('active');
    expect(state.target).toBe(4);
    expect(state.progress).toBe(0);
    expect(state.interactionMode).toBe('explore');
  });

  it('404s on an unknown id', async () => {
    const res = await getSessionState(
      new Request('http://localhost/api/session/ghost'),
      idContext('ghost'),
    );
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe('UNKNOWN_SESSION');
  });
});

describe('PATCH /api/session/[id]', () => {
  it('pause → resume → end drive the engine and return fresh state', async () => {
    const { json } = await startSession({});
    const id = json.sessionId as string;
    const url = `http://localhost/api/session/${id}`;

    const paused = await PATCH(jsonRequest(url, { action: 'pause' }, 'PATCH'), idContext(id));
    expect(paused.status).toBe(200);
    expect((await paused.json()).state).toBe('paused');

    const resumed = await PATCH(jsonRequest(url, { action: 'resume' }, 'PATCH'), idContext(id));
    expect((await resumed.json()).state).toBe('active');

    const ended = await PATCH(jsonRequest(url, { action: 'end' }, 'PATCH'), idContext(id));
    expect((await ended.json()).state).toBe('stopped');
  });

  it('409s on illegal transitions', async () => {
    const { json } = await startSession({});
    const id = json.sessionId as string;
    const url = `http://localhost/api/session/${id}`;

    // Already active — resume is illegal.
    const resume = await PATCH(jsonRequest(url, { action: 'resume' }, 'PATCH'), idContext(id));
    expect(resume.status).toBe(409);
    expect((await resume.json()).code).toBe('ILLEGAL_TRANSITION');

    await PATCH(jsonRequest(url, { action: 'pause' }, 'PATCH'), idContext(id));
    const pauseAgain = await PATCH(jsonRequest(url, { action: 'pause' }, 'PATCH'), idContext(id));
    expect(pauseAgain.status).toBe(409);
  });

  it('set_target clamps and validates', async () => {
    const { json } = await startSession({});
    const id = json.sessionId as string;
    const url = `http://localhost/api/session/${id}`;

    const ok = await PATCH(jsonRequest(url, { action: 'set_target', target: 5 }, 'PATCH'), idContext(id));
    expect(ok.status).toBe(200);
    expect((await ok.json()).target).toBe(5);

    const missing = await PATCH(jsonRequest(url, { action: 'set_target' }, 'PATCH'), idContext(id));
    expect(missing.status).toBe(400);
  });

  it('400s on unknown actions and 404s on unknown sessions', async () => {
    const { json } = await startSession({});
    const id = json.sessionId as string;

    const bad = await PATCH(
      jsonRequest(`http://localhost/api/session/${id}`, { action: 'explode' }, 'PATCH'),
      idContext(id),
    );
    expect(bad.status).toBe(400);

    const ghost = await PATCH(
      jsonRequest('http://localhost/api/session/ghost', { action: 'pause' }, 'PATCH'),
      idContext('ghost'),
    );
    expect(ghost.status).toBe(404);
  });

  it('reset returns a terminal quest to idle (and 409s from active)', async () => {
    const { json } = await startSession({});
    const id = json.sessionId as string;

    const tooEarly = await patchSession(id, { action: 'reset' });
    expect(tooEarly.status).toBe(409);

    await patchSession(id, { action: 'end' });
    const reset = await patchSession(id, { action: 'reset' });
    expect(reset.status).toBe(200);
    const state = await reset.json();
    expect(state.state).toBe('idle');
    expect(state.progress).toBe(0);
  });

  it('400s when neither action nor interaction_mode is present', async () => {
    const { json } = await startSession({});
    const id = json.sessionId as string;
    const res = await patchSession(id, { target: 3 });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('INVALID_REQUEST');
  });
});

describe('PATCH /api/session/[id] — mode switch', () => {
  /** A started session is active; land it back in idle via end → reset. */
  async function idleSession(body: unknown = {}) {
    const { json } = await startSession(body);
    const id = json.sessionId as string;
    await patchSession(id, { action: 'end' });
    const reset = await patchSession(id, { action: 'reset' });
    expect((await reset.json()).state).toBe('idle');
    return id;
  }

  it('re-keys the mode while idle without touching activity state', async () => {
    const id = await idleSession();

    const res = await patchSession(id, { interaction_mode: 'tilt' });
    expect(res.status).toBe(200);
    const state = await res.json();
    expect(state.interactionMode).toBe('tilt');
    expect(state.state).toBe('idle');
    expect(state.progress).toBe(0);

    // The re-keyed mode is what a restarted activity carries.
    const engine = getSession(id)!.engine;
    engine.start();
    expect(engine.getState().interactionMode).toBe('tilt');
  });

  it('is rejected with 409 while the activity is active (or paused)', async () => {
    const { json } = await startSession({});
    const id = json.sessionId as string;

    const active = await patchSession(id, { interaction_mode: 'tilt' });
    expect(active.status).toBe(409);
    expect((await active.json()).code).toBe('ILLEGAL_TRANSITION');
    expect(getSession(id)?.engine.getState().interactionMode).toBe('explore');

    await patchSession(id, { action: 'pause' });
    const paused = await patchSession(id, { interaction_mode: 'tilt' });
    expect(paused.status).toBe(409);
    expect(getSession(id)?.engine.getState().interactionMode).toBe('explore');
  });

  it('is rejected with 409 from terminal states', async () => {
    const { json } = await startSession({});
    const id = json.sessionId as string;
    await patchSession(id, { action: 'end' }); // stopped — terminal, no reset

    const res = await patchSession(id, { interaction_mode: 'tilt' });
    expect(res.status).toBe(409);
    expect(getSession(id)?.engine.getState().interactionMode).toBe('explore');
  });

  it('400s on an invalid interaction_mode', async () => {
    const id = await idleSession();
    const res = await patchSession(id, { interaction_mode: 'warp' });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('INVALID_REQUEST');
    expect(getSession(id)?.engine.getState().interactionMode).toBe('explore');
  });

  it('404s on an unknown session', async () => {
    const res = await patchSession('ghost', { interaction_mode: 'tilt' });
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe('UNKNOWN_SESSION');
  });
});
