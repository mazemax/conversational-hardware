import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ArgError,
  DEFAULTS,
  buildRepBody,
  buildStateBody,
  parseArgs,
  postWithRetry,
  runSimulation,
  type SimDeps,
  type WireRepBody,
  type WireStateBody,
} from '../device/simulator';

const BASE_ARGS = ['--sessionId', 'sess-1'];

describe('parseArgs', () => {
  it('requires --sessionId', () => {
    expect(() => parseArgs([])).toThrow(ArgError);
    expect(() => parseArgs(['--reps', '5'])).toThrow(/--sessionId is required/);
  });

  it('applies defaults for every other option', () => {
    const opts = parseArgs(BASE_ARGS);
    expect(opts).toEqual({ sessionId: 'sess-1', ...DEFAULTS });
  });

  it('parses all overrides', () => {
    const opts = parseArgs([
      ...BASE_ARGS,
      '--url', 'http://localhost:3100/',
      '--exercise', 'curl',
      '--reps', '12',
      '--tempo', '1800',
      '--rom', '0.7',
      '--noise', '0.02',
      '--speed', '4',
      '--seed', '7',
      '--offline-drill',
    ]);
    expect(opts.url).toBe('http://localhost:3100'); // trailing slash stripped
    expect(opts.exercise).toBe('curl');
    expect(opts.reps).toBe(12);
    expect(opts.tempo).toBe(1800);
    expect(opts.rom).toBe(0.7);
    expect(opts.noise).toBe(0.02);
    expect(opts.speed).toBe(4);
    expect(opts.seed).toBe(7);
    expect(opts.offlineDrill).toBe(true);
  });

  it('rejects unknown flags, missing values, and bad numbers', () => {
    expect(() => parseArgs([...BASE_ARGS, '--bogus'])).toThrow(/unknown argument/);
    expect(() => parseArgs([...BASE_ARGS, '--reps'])).toThrow(/missing value/);
    expect(() => parseArgs([...BASE_ARGS, '--reps', '--speed'])).toThrow(/missing value/);
    expect(() => parseArgs([...BASE_ARGS, '--reps', 'abc'])).toThrow(/invalid number/);
    expect(() => parseArgs([...BASE_ARGS, '--tempo', '100'])).toThrow(/--tempo must be >= 200/);
    expect(() => parseArgs([...BASE_ARGS, '--rom', '1.5'])).toThrow(/--rom must be in/);
    expect(() => parseArgs([...BASE_ARGS, '--speed', '0'])).toThrow(/--speed must be > 0/);
  });

  it('rejects exercises outside the preset set', () => {
    expect(() => parseArgs([...BASE_ARGS, '--exercise', 'burpee'])).toThrow(/unknown exercise/);
  });
});

describe('event body shaping', () => {
  it('buildRepBody matches the Phase-4 rep protocol with sessionId', () => {
    const rep = { type: 'rep' as const, exercise: 'squat', count: 5, tempoMs: 2012, rom: 0.81, ts: 1732774800123 };
    expect(buildRepBody('sess-9', rep)).toEqual({
      sessionId: 'sess-9',
      type: 'rep',
      exercise: 'squat',
      count: 5,
      tempoMs: 2012,
      rom: 0.81,
      ts: 1732774800123,
    });
  });

  it('buildStateBody matches the Phase-4 state protocol (snake_case, thresholds)', () => {
    const body = buildStateBody('sess-9', {
      wifiRssi: -61,
      agentAudio: true,
      offline: false,
      thresholds: { debounceMs: 350, sensitivity: 0.5 },
    });
    expect(body).toEqual({
      sessionId: 'sess-9',
      type: 'state',
      wifi_rssi: -61,
      agent_audio: true,
      offline: false,
      thresholds: { debounceMs: 350, sensitivity: 0.5 },
    });
  });
});

/** Collect fetch calls; fake-timer-friendly deps. */
function makeDeps() {
  const calls: { url: string; body: unknown }[] = [];
  const logs: string[] = [];
  const fetchImpl = vi.fn(async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response(null, { status: 200 });
  });
  const deps: SimDeps = {
    fetchImpl: fetchImpl as unknown as typeof fetch,
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    log: (line) => logs.push(line),
  };
  return { deps, calls, logs, fetchImpl };
}

const repPosts = (calls: { url: string; body: unknown }[]) =>
  calls.filter((c) => (c.body as { type: string }).type === 'rep') as unknown as {
    url: string;
    body: WireRepBody;
  }[];
const statePosts = (calls: { url: string; body: unknown }[]) =>
  calls.filter((c) => (c.body as { type: string }).type === 'state') as unknown as {
    url: string;
    body: WireStateBody;
  }[];

describe('runSimulation (fake timers, stubbed fetch — no network)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('posts every rep with the protocol body and prints one line per rep', async () => {
    const { deps, calls, logs } = makeDeps();
    const opts = parseArgs([...BASE_ARGS, '--reps', '5', '--tempo', '400', '--speed', '20']);

    const done = runSimulation(opts, deps);
    await vi.advanceTimersByTimeAsync(60_000);
    await done;

    const reps = repPosts(calls);
    expect(reps).toHaveLength(5);
    expect(reps.map((r) => r.body.count)).toEqual([1, 2, 3, 4, 5]);
    for (const r of reps) {
      expect(r.url).toBe('http://localhost:3000/api/telemetry');
      expect(r.body.sessionId).toBe('sess-1');
      expect(r.body.type).toBe('rep');
      expect(r.body.exercise).toBe('squat');
      if (r.body.count > 1) expect(r.body.tempoMs).toBeGreaterThan(0);
      expect(r.body.ts).toEqual(expect.any(Number));
    }
    const repLogs = logs.filter((l) => /^rep \d+\/5 tempo \d+ms rom 0\.\d+$/.test(l));
    expect(repLogs).toHaveLength(5);
    expect(repLogs[0]).toBe(logs.find((l) => l.startsWith('rep 1/')));
  });

  it('posts a state heartbeat every 2s of simulated time with live thresholds', async () => {
    const { deps, calls } = makeDeps();
    // sim span ≈ 1000 warmup + 8×1000 + 800 = 9800ms → heartbeats at 0,2000,...,8000
    const opts = parseArgs([...BASE_ARGS, '--reps', '8', '--tempo', '1000', '--speed', '50']);

    const done = runSimulation(opts, deps);
    await vi.advanceTimersByTimeAsync(60_000);
    await done;

    const states = statePosts(calls);
    expect(states.length).toBe(5); // t = 0, 2000, 4000, 6000, 8000
    for (const s of states) {
      expect(s.body.type).toBe('state');
      expect(s.body.wifi_rssi).toBeLessThanOrEqual(-55);
      expect(s.body.agent_audio).toBe(true);
      expect(s.body.offline).toBe(false);
      expect(s.body.thresholds).toEqual({ debounceMs: 350, sensitivity: 0.5 });
    }
  });

  it('offline drill: rep 10 flags offline, holds rep posts 5s, resumes with offline:false', async () => {
    const { deps, calls, logs } = makeDeps();
    // 15 reps @1500ms, speed 1: drill starts ~14.8s (real), lifts ~19.8s;
    // reps 11–13 fall inside the gap (dropped, F-D6), reps 14–15 resume.
    const opts = parseArgs([...BASE_ARGS, '--reps', '15', '--tempo', '1500', '--offline-drill']);

    const done = runSimulation(opts, deps);
    await vi.advanceTimersByTimeAsync(45_000);
    await done;

    const reps = repPosts(calls);
    expect(reps.map((r) => r.body.count)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 14, 15]);

    // an offline:true state right after rep 10, an offline:false state at resume
    const rep10Idx = calls.findIndex((c) => (c.body as WireRepBody).count === 10);
    const rep14Idx = calls.findIndex((c) => (c.body as WireRepBody).count === 14);
    const offlineIdx = calls.findIndex(
      (c) => (c.body as WireStateBody).type === 'state' && (c.body as WireStateBody).offline === true,
    );
    expect(offlineIdx).toBeGreaterThan(rep10Idx);
    const resumeIdx = calls.findIndex(
      (c, i) =>
        i > offlineIdx &&
        (c.body as WireStateBody).type === 'state' &&
        (c.body as WireStateBody).offline === false,
    );
    expect(resumeIdx).toBeGreaterThan(offlineIdx);
    expect(resumeIdx).toBeLessThan(rep14Idx);

    // heartbeats keep flowing while offline, all flagged offline:true
    const gapStates = calls.slice(rep10Idx + 1, resumeIdx);
    expect(gapStates.length).toBeGreaterThan(0);
    for (const c of gapStates) {
      expect((c.body as WireStateBody).type).toBe('state');
      expect((c.body as WireStateBody).offline).toBe(true);
    }
    // narration
    expect(logs.some((l) => l.includes('Wi-Fi lost'))).toBe(true);
    expect(logs.some((l) => l.includes('link restored'))).toBe(true);
    expect(logs.filter((l) => l.includes('not posted'))).toHaveLength(3); // reps 11–13
  });

  it('retries a failed POST 4 times with backoff, then rejects', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('fetch failed'); // connection refused shape
    });
    const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

    const attempt = postWithRetry('http://x/api/telemetry', { a: 1 }, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      sleep,
    });
    const assertDone = vi.advanceTimersByTimeAsync(10_000).then(() => attempt);
    attempt.catch(() => {}); // keep the rejection handled; assertDone carries the assertion
    await expect(assertDone).rejects.toThrow(/failed after 4 attempts/);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });
});
