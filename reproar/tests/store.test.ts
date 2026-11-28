import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createRepRoarStore, useRepRoarStore } from '@/lib/store';
import type { RepEvent, SessionSnapshot } from '@/lib/types';
import type { TranscriptTurn } from '@/lib/client-types';

function rep(count: number, tempoMs = 2000, rom = 0.9): RepEvent {
  return { type: 'rep', exercise: 'squat', count, tempoMs, rom, ts: count * 2000 };
}

function turn(turnId: number, text = `turn ${turnId}`, role: TranscriptTurn['role'] = 'agent'): TranscriptTurn {
  return { turnId, role, text, status: 'done' };
}

const BOOTSTRAP = {
  sessionId: 'sess-1',
  channel: 'ch-1',
  token: 'tok',
  uid: '1001',
  agentId: 'agent-1',
  personaId: 'sergeant' as const,
};

describe('createRepRoarStore (isolated instances for tests)', () => {
  it('starts clean and independent', () => {
    const a = createRepRoarStore();
    const b = createRepRoarStore();
    a.getState().applyRepEvent(rep(1));
    expect(a.getState().reps).toBe(1);
    expect(b.getState().reps).toBe(0);
  });
});

describe('beginSession', () => {
  let store: ReturnType<typeof createRepRoarStore>;
  beforeEach(() => {
    store = createRepRoarStore();
  });

  it('stores the bootstrap bundle and resets counters', () => {
    store.getState().beginSession(BOOTSTRAP);
    const s = store.getState();
    expect(s.sessionId).toBe('sess-1');
    expect(s.bootstrap?.channel).toBe('ch-1');
    expect(s.personaId).toBe('sergeant');
    expect(s.reps).toBe(0);
    expect(s.connection).toBe('healthy');
    expect(s.sessionStartTs).not.toBeNull();
  });
});

describe('SSE dispatch: rep events', () => {
  let store: ReturnType<typeof createRepRoarStore>;
  beforeEach(() => {
    store = createRepRoarStore();
    store.getState().beginSession(BOOTSTRAP);
  });

  it('increments reps, appends the event, and bumps the fly-in flag', () => {
    const before = store.getState().repFlyKey;
    store.getState().applyRepEvent(rep(1), 1234);
    store.getState().applyRepEvent(rep(2), 1235);
    const s = store.getState();
    expect(s.reps).toBe(2);
    expect(s.repEvents).toHaveLength(2);
    expect(s.repFlyKey).toBe(before + 2);
    expect(s.lastRepAt).toBe(1235);
  });

  it('trusts the device cumulative count rather than inferring', () => {
    store.getState().applyRepEvent(rep(7), 1);
    expect(store.getState().reps).toBe(7);
  });

  it('tracks the live trailing streak with the ±15% rule', () => {
    store.getState().setWorkoutConfig({ exercise: 'squat', goal: 20, tempoTarget: 2000 });
    store.getState().applyRepEvent(rep(1, 2000));
    store.getState().applyRepEvent(rep(2, 2100));
    expect(store.getState().streak).toBe(2);
    store.getState().applyRepEvent(rep(3, 4000));
    expect(store.getState().streak).toBe(0);
    store.getState().applyRepEvent(rep(4, 1900));
    expect(store.getState().streak).toBe(1);
  });
});

describe('SSE dispatch: state snapshots + persona switch', () => {
  it('applies derived stats and snapshot persona (switch updates theme)', () => {
    const store = createRepRoarStore();
    store.getState().beginSession(BOOTSTRAP);
    const snapshot = {
      id: 'sess-1',
      channelName: 'ch-1',
      requesterId: '1001',
      personaId: 'physio' as const,
      agentId: 'agent-1',
      status: 'running' as const,
      reps: 12,
      repEvents: [],
      tempoMsTarget: 2000,
      exercise: 'squat',
      goal: 20,
      paused: false,
      createdAt: Date.now(),
      lastError: null,
      formScore: 88,
      avgTempoMs: 2050,
      bestStreak: 6,
    } satisfies SessionSnapshot;
    store.getState().applySnapshot(snapshot);
    const s = store.getState();
    expect(s.formScore).toBe(88);
    expect(s.avgTempoMs).toBe(2050);
    expect(s.bestStreak).toBe(6);
    expect(s.reps).toBe(12);
    expect(s.personaId).toBe('physio'); // theme morph follows the snapshot
  });

  it('setPersona updates the persona and bumps the wipe key', () => {
    const store = createRepRoarStore();
    const w0 = store.getState().wipeKey;
    store.getState().setPersona('physio');
    expect(store.getState().personaId).toBe('physio');
    expect(store.getState().wipeKey).toBe(w0 + 1);
  });
});

describe('SSE dispatch: device telemetry → connection transitions', () => {
  let store: ReturnType<typeof createRepRoarStore>;
  beforeEach(() => {
    store = createRepRoarStore();
    store.getState().beginSession(BOOTSTRAP);
  });

  it('offline flag drives the connection to offline and records the fallback', () => {
    store.getState().applyDeviceEvent({ type: 'state', offline: true, wifiRssi: -40 });
    expect(store.getState().connection).toBe('offline');
    expect(store.getState().offlineFallback).toBe(true);
    store.getState().applyDeviceEvent({ type: 'state', offline: false, wifiRssi: -40 });
    expect(store.getState().connection).toBe('healthy');
  });

  it('weak RSSI degrades without going offline', () => {
    store.getState().applyDeviceEvent({ type: 'state', wifiRssi: -82 });
    expect(store.getState().connection).toBe('degraded');
    store.getState().applyDeviceEvent({ type: 'state', wifiRssi: -45 });
    expect(store.getState().connection).toBe('healthy');
  });

  it('reflects pause/resume from the device', () => {
    store.getState().applyDeviceEvent({ type: 'state', paused: true });
    expect(store.getState().paused).toBe(true);
    store.getState().applyDeviceEvent({ type: 'state', paused: false });
    expect(store.getState().paused).toBe(false);
  });
});

describe('transcript replace + trim', () => {
  it('keeps at most the last 3 turns (replace, never append)', () => {
    const store = createRepRoarStore();
    store.getState().replaceTranscript([turn(1), turn(2), turn(3)]);
    expect(store.getState().turns.map((t) => t.turnId)).toEqual([1, 2, 3]);
    store.getState().replaceTranscript([turn(1), turn(2), turn(3), turn(4)]);
    expect(store.getState().turns.map((t) => t.turnId)).toEqual([2, 3, 4]);
  });
});

describe('errors, metrics, end session', () => {
  it('reportError stores a retry and clearError clears both', () => {
    const store = createRepRoarStore();
    const retry = vi.fn();
    store.getState().reportError('Persona switch failed.', retry);
    expect(store.getState().error).toBe('Persona switch failed.');
    expect(store.getState().errorRetry).toBe(retry);
    store.getState().clearError();
    expect(store.getState().error).toBeNull();
    expect(store.getState().errorRetry).toBeNull();
  });

  it('pushMetric keeps only the last 8 lines', () => {
    const store = createRepRoarStore();
    for (let i = 0; i < 10; i++) store.getState().pushMetric(`m${i}`);
    expect(store.getState().metrics).toHaveLength(8);
    expect(store.getState().metrics[7]).toBe('m9');
  });

  it('endSession retains a stats snapshot for the results screen', () => {
    const store = createRepRoarStore();
    store.getState().beginSession(BOOTSTRAP);
    store.getState().applyRepEvent(rep(1, 2000, 0.85));
    store.getState().applyRepEvent(rep(2, 2100, 0.9));
    store.getState().endSession();
    const stats = store.getState().lastStats;
    expect(stats?.reps).toBe(2);
    expect(stats?.personaId).toBe('sergeant');
    expect(stats?.repEvents).toHaveLength(2);
  });
});

describe('singleton hook sanity (the app uses this instance)', () => {
  it('exposes the same actions', () => {
    useRepRoarStore.getState().reset();
    useRepRoarStore.getState().setPersona('physio');
    expect(useRepRoarStore.getState().personaId).toBe('physio');
    useRepRoarStore.getState().reset();
  });
});
