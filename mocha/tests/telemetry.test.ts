import { beforeEach, describe, expect, it, vi } from 'vitest';

// Zero network: the agent module is mocked — speak is a spy, lifecycle unused.
vi.mock('@/server/agora/agent', () => ({
  speak: vi.fn(async () => undefined),
  stopAgent: vi.fn(async () => 'stopped'),
  status: vi.fn(async () => 'RUNNING'),
}));

import { speak } from '@/server/agora/agent';
import { POST as postTelemetry } from '@/app/api/telemetry/route';
import type { CycleEvent } from '@/lib/types';
import { createQuestEngine } from '@/server/quest/engine';
import {
  createSession,
  getCurrentSession,
  resetSessionStore,
  updateSession,
} from '@/server/session-store';
import {
  ingestTelemetry,
  resetHub,
  subscribeEvents,
  validateTelemetryMessage,
} from '@/server/telemetry-hub';

const speakMock = vi.mocked(speak);

function jsonRequest(body: unknown): Request {
  return new Request('http://localhost/api/telemetry', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function makeSession(id: string, options: { active?: boolean } = {}) {
  const engine = createQuestEngine({ sessionId: id });
  if (options.active !== false) engine.start();
  const session = createSession({
    id,
    channel: `mocha-quest-${id}`,
    uid: 4321,
    rtmUserId: '4321',
    agentName: 'mocha_test',
    engine,
  });
  // The hub's trigger wrapper only speaks through a live agentId.
  updateSession(id, { agentId: 'agent-test-1' });
  return session;
}

function cycleMessage(seq: number, ts: number, extra: Record<string, unknown> = {}) {
  return {
    type: 'cycle',
    seq,
    tiltDeg: 32,
    durationMs: 1500,
    ts,
    inputSource: 'live',
    ...extra,
  };
}

async function readUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  predicate: (accumulated: string) => boolean,
  timeoutMs = 3000,
): Promise<string> {
  const decoder = new TextDecoder();
  let accumulated = '';
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const { value, done } = await reader.read();
    if (done) break;
    accumulated += decoder.decode(value, { stream: true });
    if (predicate(accumulated)) return accumulated;
  }
  throw new Error(`SSE predicate not met within ${timeoutMs}ms. Got:\n${accumulated}`);
}

beforeEach(() => {
  resetSessionStore();
  resetHub();
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Validation matrix
// ---------------------------------------------------------------------------

describe('validateTelemetryMessage', () => {
  const validCycle = cycleMessage(1, 1000);

  it('accepts well-formed cycle/orientation/state messages', () => {
    expect(validateTelemetryMessage(validCycle).ok).toBe(true);
    expect(
      validateTelemetryMessage({
        type: 'orientation',
        pitchDeg: 12.5,
        rollDeg: -3,
        ts: 1000,
        inputSource: 'simulator',
      }).ok,
    ).toBe(true);
    expect(
      validateTelemetryMessage({
        type: 'state',
        ts: 1000,
        inputSource: 'live',
        audioPath: 'device',
        thresholds: { tiltDeg: 30, stabilityMs: 300, returnMs: 2000, refractoryMs: 1500 },
      }).ok,
    ).toBe(true);
  });

  it('rejects missing or invalid inputSource (honesty gate, F-B10)', () => {
    const noSource = { ...validCycle } as Record<string, unknown>;
    delete noSource.inputSource;
    expect(validateTelemetryMessage(noSource).ok).toBe(false);
    expect(validateTelemetryMessage({ ...validCycle, inputSource: 'hardware' }).ok).toBe(false);
    expect(validateTelemetryMessage({ ...validCycle, inputSource: 1 }).ok).toBe(false);
  });

  it('rejects unknown types and non-objects', () => {
    expect(validateTelemetryMessage({ ...validCycle, type: 'jump' }).ok).toBe(false);
    expect(validateTelemetryMessage(null).ok).toBe(false);
    expect(validateTelemetryMessage('cycle').ok).toBe(false);
    expect(validateTelemetryMessage([validCycle]).ok).toBe(false);
  });

  it('rejects non-finite numbers', () => {
    expect(validateTelemetryMessage({ ...validCycle, tiltDeg: Number.NaN }).ok).toBe(false);
    expect(validateTelemetryMessage({ ...validCycle, durationMs: Number.POSITIVE_INFINITY }).ok).toBe(false);
    expect(validateTelemetryMessage({ ...validCycle, ts: Number.NaN }).ok).toBe(false);
    expect(
      validateTelemetryMessage({
        type: 'orientation',
        pitchDeg: Number.NaN,
        rollDeg: 0,
        ts: 1,
        inputSource: 'live',
      }).ok,
    ).toBe(false);
  });

  it('rejects malformed cycle fields', () => {
    expect(validateTelemetryMessage({ ...validCycle, seq: -1 }).ok).toBe(false);
    expect(validateTelemetryMessage({ ...validCycle, seq: 1.5 }).ok).toBe(false);
    expect(validateTelemetryMessage({ ...validCycle, durationMs: -5 }).ok).toBe(false);
    expect(validateTelemetryMessage({ ...validCycle, suppressed: 'yes' }).ok).toBe(false);
  });

  it('rejects malformed state fields', () => {
    expect(
      validateTelemetryMessage({ type: 'state', ts: 1, inputSource: 'live', audioPath: 'carrier-pigeon' }).ok,
    ).toBe(false);
    expect(
      validateTelemetryMessage({
        type: 'state',
        ts: 1,
        inputSource: 'live',
        thresholds: { tiltDeg: 30 },
      }).ok,
    ).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------------

describe('routing', () => {
  it('routes to the explicit sessionId', async () => {
    makeSession('a');
    makeSession('b');
    const res = await postTelemetry(jsonRequest(cycleMessage(1, 1000, { sessionId: 'b' })));
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ ok: true, counted: true });
  });

  it('falls back to the current session when sessionId is omitted', async () => {
    makeSession('older');
    const res = await postTelemetry(jsonRequest(cycleMessage(1, 1000)));
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ ok: true, counted: true });
  });

  it('the current pointer skips terminal sessions', () => {
    const older = makeSession('older');
    older.engine.end(); // stopped → terminal
    makeSession('newer');
    expect(getCurrentSession()?.id).toBe('newer');
  });

  it('404s on an unknown explicit sessionId', async () => {
    makeSession('a');
    const res = await postTelemetry(jsonRequest(cycleMessage(1, 1000, { sessionId: 'ghost' })));
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe('UNKNOWN_SESSION');
  });

  it('404s a cycle when no session exists at all', async () => {
    const res = await postTelemetry(jsonRequest(cycleMessage(1, 1000)));
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe('NO_ACTIVE_SESSION');
  });

  it('accepts orientation with no session (device preview only)', async () => {
    const res = await postTelemetry(
      jsonRequest({ type: 'orientation', pitchDeg: 5, rollDeg: 1, ts: 1000, inputSource: 'simulator' }),
    );
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ ok: true, counted: false });
  });

  it('400s on validation failure', async () => {
    makeSession('a');
    const res = await postTelemetry(jsonRequest({ type: 'cycle', seq: 1 }));
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('INVALID_TELEMETRY');
  });
});

// ---------------------------------------------------------------------------
// Engine gating through the full ingest path
// ---------------------------------------------------------------------------

describe('ingest gating', () => {
  it('a paused quest does not count movement (the scripted proof)', async () => {
    const session = makeSession('s');
    const engine = session.engine;
    engine.pause();

    const res = await postTelemetry(jsonRequest(cycleMessage(1, 1000, { sessionId: 's' })));
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ ok: true, counted: false });
    expect(engine.getState().progress).toBe(0);
    // Nothing validated-and-counted → Mocha stays silent.
    expect(speakMock).not.toHaveBeenCalled();
  });

  it('a suppressed candidate is accepted, not counted, and triggers nothing', async () => {
    makeSession('s');
    const res = await postTelemetry(
      jsonRequest(cycleMessage(1, 1000, { sessionId: 's', suppressed: true })),
    );
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ ok: true, counted: false });
    expect(speakMock).not.toHaveBeenCalled();
  });

  it('a refractory-rejected cycle returns counted:false', async () => {
    makeSession('s');
    await postTelemetry(jsonRequest(cycleMessage(1, 10_000, { sessionId: 's' })));
    const res = await postTelemetry(jsonRequest(cycleMessage(2, 10_500, { sessionId: 's' })));
    expect(await res.json()).toEqual({ ok: true, counted: false });
  });

  it('telemetry inputSource updates the quest honesty field', async () => {
    const session = makeSession('s');
    expect(session.engine.getState().inputSource).toBe('live');
    await postTelemetry(
      jsonRequest({ type: 'orientation', pitchDeg: 1, rollDeg: 1, ts: 1000, inputSource: 'simulator', sessionId: 's' }),
    );
    expect(session.engine.getState().inputSource).toBe('simulator');
  });
});

// ---------------------------------------------------------------------------
// SSE fan-out
// ---------------------------------------------------------------------------

describe('SSE fan-out', () => {
  it('subscribers receive hello, a quest seed, then the quest delta after a counted cycle', async () => {
    makeSession('s');
    const stream = subscribeEvents('s');
    const reader = stream.getReader();

    const opening = await readUntil(reader, (text) => text.includes('event: quest'));
    expect(opening).toContain('event: hello');
    expect(opening).toContain('"state":"active"');

    const res = await postTelemetry(jsonRequest(cycleMessage(1, 1000, { sessionId: 's' })));
    expect(res.status).toBe(202);

    const after = await readUntil(reader, (text) => text.includes('"progress":1'));
    expect(after).toContain('event: quest');
    expect(after).toContain('"progress":1');

    // The counted cycle also fired the spoken acknowledgment (APPEND) —
    // the hub calls speak(agentId, text, priority).
    expect(speakMock).toHaveBeenCalledTimes(1);
    expect(speakMock.mock.calls[0][2]).toBe('APPEND');

    await reader.cancel();
  });

  it('the global channel carries the device preview without a session', async () => {
    const stream = subscribeEvents();
    const reader = stream.getReader();
    await readUntil(reader, (text) => text.includes('event: hello'));

    ingestTelemetry({
      type: 'orientation',
      pitchDeg: 21.5,
      rollDeg: -4,
      ts: 1000,
      inputSource: 'simulator',
    });

    const text = await readUntil(reader, (t) => t.includes('event: device'));
    expect(text).toContain('"connected":true');
    expect(text).toContain('"pitchDeg":21.5');
    expect(text).toContain('"inputSource":"simulator"');

    await reader.cancel();
  });

  it('cycle events never reach the global channel', async () => {
    makeSession('s');
    const stream = subscribeEvents();
    const reader = stream.getReader();
    await readUntil(reader, (text) => text.includes('event: hello'));

    ingestTelemetry(
      { type: 'cycle', seq: 1, tiltDeg: 30, durationMs: 1200, ts: 1000, inputSource: 'live' } as CycleEvent,
      's',
    );

    // Give any erroneous broadcast a beat to arrive, then assert only the
    // device preview showed up (quest deltas are session-scoped).
    await new Promise((resolve) => setTimeout(resolve, 50));
    const text = await readUntil(reader, (t) => t.includes('event: device'));
    expect(text).not.toContain('event: quest');

    await reader.cancel();
  });
});
