import { describe, expect, it } from 'vitest';

import {
  DEFAULT_INTERACTION_MODE,
  DEFAULT_TARGET_MOVEMENTS,
  MOVEMENT_REFRACTORY_MS,
} from '@/lib/constants';
import type { MovementEvent } from '@/lib/types';
import { clampTarget, createQuestEngine } from '@/server/quest/engine';

function makeEngine(overrides: Partial<Parameters<typeof createQuestEngine>[0]> = {}) {
  let nowMs = 100_000;
  const engine = createQuestEngine({
    sessionId: 's1',
    now: () => nowMs,
    ...overrides,
  });
  return {
    engine,
    advance(ms: number) {
      nowMs += ms;
    },
    now: () => nowMs,
  };
}

function movement(seq: number, ts: number, overrides: Partial<MovementEvent> = {}): MovementEvent {
  return {
    type: 'movement',
    seq,
    mode: 'explore',
    ts,
    inputSource: 'live',
    meta: { tiltDeg: 32, durationMs: 1500 },
    ...overrides,
  };
}

/** Drive an engine to a named state via legal moves only. */
function driveTo(engine: ReturnType<typeof createQuestEngine>, target: 'idle' | 'active' | 'paused' | 'completed' | 'stopped') {
  if (target === 'idle') return;
  engine.start();
  if (target === 'active') return;
  if (target === 'paused') {
    engine.pause();
    return;
  }
  if (target === 'stopped') {
    engine.end();
    return;
  }
  // completed: count up to target
  const { target: goal } = engine.getState();
  for (let i = 1; i <= goal; i += 1) {
    engine.countMovement(movement(i, i * (MOVEMENT_REFRACTORY_MS + 100)));
  }
}

describe('clampTarget', () => {
  it('clamps into 1..5 and defaults non-finite to 3', () => {
    expect(clampTarget(0)).toBe(1);
    expect(clampTarget(-3)).toBe(1);
    expect(clampTarget(2.7)).toBe(3);
    expect(clampTarget(99)).toBe(5);
    expect(clampTarget(Number.NaN)).toBe(DEFAULT_TARGET_MOVEMENTS);
  });
});

describe('interaction mode', () => {
  it('defaults to the explore mode and carries it through transitions', () => {
    const { engine } = makeEngine();
    expect(engine.getState().interactionMode).toBe(DEFAULT_INTERACTION_MODE);
    engine.start();
    expect(engine.getState().interactionMode).toBe('explore');
    engine.pause();
    expect(engine.getState().interactionMode).toBe('explore');
  });

  it('carries an explicitly created mode on every emitted state', () => {
    const { engine } = makeEngine({ interactionMode: 'tilt' });
    expect(engine.getState().interactionMode).toBe('tilt');
    engine.start();
    const counted = engine.countMovement(movement(1, 10_000));
    expect(counted.state.interactionMode).toBe('tilt');
  });

  it('setInteractionMode re-keys while idle without touching progress', () => {
    const { engine } = makeEngine({ interactionMode: 'explore' });
    const result = engine.setInteractionMode('tilt');
    expect(result.ok).toBe(true);
    expect(result.state.interactionMode).toBe('tilt');
    expect(result.state.state).toBe('idle');
    expect(result.state.progress).toBe(0);
  });

  it('setInteractionMode to the same mode is an ok no-op', () => {
    const { engine } = makeEngine({ interactionMode: 'tilt' });
    const result = engine.setInteractionMode('tilt');
    expect(result.ok).toBe(true);
    expect(result.state.interactionMode).toBe('tilt');
  });

  it('setInteractionMode is illegal (no-op, never throws) outside idle', () => {
    for (const from of ['active', 'paused', 'completed', 'stopped'] as const) {
      const { engine } = makeEngine();
      driveTo(engine, from);
      const before = engine.getState().interactionMode;
      const result = engine.setInteractionMode(from === 'active' ? 'explore' : 'tilt');
      expect(result.ok).toBe(false);
      expect(typeof result.reason).toBe('string');
      expect(result.reason).toContain('interaction_mode');
      expect(engine.getState().interactionMode).toBe(before);
    }
  });
});

describe('legal transitions', () => {
  it('idle → active on start', () => {
    const { engine } = makeEngine();
    const result = engine.start();
    expect(result.ok).toBe(true);
    expect(result.state.state).toBe('active');
  });

  it('active → paused → active (pause/resume)', () => {
    const { engine } = makeEngine();
    engine.start();
    const paused = engine.pause();
    expect(paused.ok).toBe(true);
    expect(paused.state.state).toBe('paused');
    const resumed = engine.resume();
    expect(resumed.ok).toBe(true);
    expect(resumed.state.state).toBe('active');
  });

  it('active → completed when the target is reached', () => {
    const { engine } = makeEngine();
    engine.start();
    engine.countMovement(movement(1, 10_000));
    engine.countMovement(movement(2, 20_000));
    const third = engine.countMovement(movement(3, 30_000));
    expect(third.counted).toBe(true);
    expect(third.state.state).toBe('completed');
    expect(third.state.progress).toBe(3);
  });

  it('active → stopped and paused → stopped on end', () => {
    const a = makeEngine().engine;
    a.start();
    expect(a.end().state.state).toBe('stopped');

    const b = makeEngine().engine;
    b.start();
    b.pause();
    expect(b.end().state.state).toBe('stopped');
  });

  it('completed → idle and stopped → idle on reset, with progress cleared', () => {
    const done = makeEngine().engine;
    driveTo(done, 'completed');
    const resetDone = done.reset();
    expect(resetDone.ok).toBe(true);
    expect(resetDone.state.state).toBe('idle');
    expect(resetDone.state.progress).toBe(0);

    const stopped = makeEngine().engine;
    driveTo(stopped, 'stopped');
    const resetStopped = stopped.reset();
    expect(resetStopped.ok).toBe(true);
    expect(resetStopped.state.state).toBe('idle');
  });

  it('a reset quest can run again from seq 1 (bookkeeping cleared)', () => {
    const { engine } = makeEngine();
    driveTo(engine, 'completed');
    engine.reset();
    engine.start();
    const first = engine.countMovement(movement(1, 500_000));
    expect(first.counted).toBe(true);
    expect(first.state.progress).toBe(1);
  });
});

describe('illegal transitions are no-ops (never throw)', () => {
  const cases: Array<{
    from: 'idle' | 'active' | 'paused' | 'completed' | 'stopped';
    attempt: 'start' | 'pause' | 'resume' | 'end' | 'reset';
  }> = [
    { from: 'idle', attempt: 'pause' },
    { from: 'idle', attempt: 'resume' },
    { from: 'idle', attempt: 'end' },
    { from: 'idle', attempt: 'reset' },
    { from: 'active', attempt: 'start' },
    { from: 'active', attempt: 'resume' },
    { from: 'active', attempt: 'reset' },
    { from: 'paused', attempt: 'start' },
    { from: 'paused', attempt: 'pause' },
    { from: 'paused', attempt: 'reset' },
    { from: 'completed', attempt: 'start' },
    { from: 'completed', attempt: 'pause' },
    { from: 'completed', attempt: 'resume' },
    { from: 'completed', attempt: 'end' },
    { from: 'stopped', attempt: 'start' },
    { from: 'stopped', attempt: 'pause' },
    { from: 'stopped', attempt: 'resume' },
    { from: 'stopped', attempt: 'end' },
  ];

  for (const { from, attempt } of cases) {
    it(`${attempt} from ${from} → ok:false with reason, state unchanged`, () => {
      const { engine } = makeEngine();
      driveTo(engine, from);
      const before = engine.getState();
      const result = engine[attempt]();
      expect(result.ok).toBe(false);
      expect(typeof result.reason).toBe('string');
      expect(result.state.state).toBe(before.state);
      expect(result.state.progress).toBe(before.progress);
      expect(result.state.target).toBe(before.target);
      // Engine itself is untouched.
      expect(engine.getState().state).toBe(before.state);
    });
  }
});

describe('countMovement gating per state', () => {
  it('counts in active only', () => {
    const { engine } = makeEngine();
    engine.start();
    const result = engine.countMovement(movement(1, 10_000));
    expect(result.ok).toBe(true);
    expect(result.counted).toBe(true);
    expect(result.state.progress).toBe(1);
  });

  it('idle counts nothing', () => {
    const { engine } = makeEngine();
    const result = engine.countMovement(movement(1, 10_000));
    expect(result.ok).toBe(false);
    expect(result.counted).toBe(false);
    expect(result.reason).toBe('not-active');
    expect(result.state.progress).toBe(0);
  });

  it('paused counts nothing (server double-gate, F-D5)', () => {
    const { engine } = makeEngine();
    engine.start();
    engine.countMovement(movement(1, 10_000));
    engine.pause();
    const result = engine.countMovement(movement(2, 20_000));
    expect(result.ok).toBe(false);
    expect(result.counted).toBe(false);
    expect(result.reason).toBe('not-active');
    expect(result.state.progress).toBe(1);
  });

  it('stopped and completed count nothing', () => {
    const stopped = makeEngine().engine;
    driveTo(stopped, 'stopped');
    expect(stopped.countMovement(movement(9, 90_000)).counted).toBe(false);

    const completed = makeEngine().engine;
    driveTo(completed, 'completed');
    const extra = completed.countMovement(movement(9, 90_000));
    expect(extra.counted).toBe(false);
    expect(extra.state.progress).toBe(3);
  });
});

describe('seq monotonic', () => {
  it('rejects duplicate and out-of-order seq', () => {
    const { engine } = makeEngine();
    engine.start();
    expect(engine.countMovement(movement(5, 10_000)).counted).toBe(true);
    const dup = engine.countMovement(movement(5, 20_000));
    expect(dup.ok).toBe(false);
    expect(dup.reason).toBe('non-monotonic-seq');
    const old = engine.countMovement(movement(3, 30_000));
    expect(old.reason).toBe('non-monotonic-seq');
    expect(engine.countMovement(movement(6, 40_000)).counted).toBe(true);
  });

  it('a rejected (refractory) movement does not consume its seq', () => {
    const { engine } = makeEngine();
    engine.start();
    engine.countMovement(movement(1, 10_000));
    const tooSoon = engine.countMovement(movement(2, 10_500));
    expect(tooSoon.reason).toBe('refractory');
    // Same seq arrives later with honest spacing — accepted.
    expect(engine.countMovement(movement(2, 20_000)).counted).toBe(true);
  });
});

describe('refractory window', () => {
  it(`rejects movements within ${MOVEMENT_REFRACTORY_MS}ms of the last counted one`, () => {
    const { engine } = makeEngine();
    engine.start();
    engine.countMovement(movement(1, 10_000));
    const inside = engine.countMovement(movement(2, 10_000 + MOVEMENT_REFRACTORY_MS - 1));
    expect(inside.ok).toBe(false);
    expect(inside.counted).toBe(false);
    expect(inside.reason).toBe('refractory');
    const outside = engine.countMovement(movement(3, 10_000 + MOVEMENT_REFRACTORY_MS + 100));
    expect(outside.counted).toBe(true);
    expect(outside.state.progress).toBe(2);
  });

  it('applies identically regardless of event mode (mode-agnostic counting)', () => {
    const { engine } = makeEngine({ interactionMode: 'explore' });
    engine.start();
    engine.countMovement(movement(1, 10_000, { mode: 'explore', meta: { durationMs: 3500 } }));
    const inside = engine.countMovement(movement(2, 11_000, { mode: 'explore', meta: { durationMs: 3600 } }));
    expect(inside.reason).toBe('refractory');
    const outside = engine.countMovement(movement(3, 15_000, { mode: 'explore', meta: { durationMs: 3400 } }));
    expect(outside.counted).toBe(true);
  });
});

describe('suppressed events (F-D5)', () => {
  it('are accepted but not counted, and keep the seq stream monotonic', () => {
    const { engine } = makeEngine();
    engine.start();
    engine.pause();
    const suppressed = engine.countMovement(movement(1, 10_000, { suppressed: true }));
    expect(suppressed.ok).toBe(true);
    expect(suppressed.counted).toBe(false);
    expect(suppressed.reason).toBe('suppressed');
    expect(suppressed.state.progress).toBe(0);

    // The suppressed seq is consumed: a replay with the same seq is rejected.
    const replay = engine.countMovement(movement(1, 20_000, { suppressed: true }));
    expect(replay.reason).toBe('non-monotonic-seq');
  });

  it('a suppressed candidate while active is still not counted', () => {
    const { engine } = makeEngine();
    engine.start();
    const result = engine.countMovement(movement(1, 10_000, { suppressed: true }));
    expect(result.counted).toBe(false);
    expect(result.state.progress).toBe(0);
  });
});

describe('setTarget', () => {
  it('updates the target in idle/active/paused and clamps', () => {
    const { engine } = makeEngine();
    expect(engine.setTarget(5).state.target).toBe(5);
    engine.start();
    expect(engine.setTarget(0).state.target).toBe(1);
    engine.pause();
    expect(engine.setTarget(4).state.target).toBe(4);
  });

  it('completes an active quest when the new target is already met', () => {
    const { engine } = makeEngine();
    engine.start();
    engine.countMovement(movement(1, 10_000));
    engine.countMovement(movement(2, 20_000));
    const result = engine.setTarget(2);
    expect(result.ok).toBe(true);
    expect(result.state.state).toBe('completed');
  });

  it('is illegal from terminal states', () => {
    const { engine } = makeEngine();
    driveTo(engine, 'stopped');
    const result = engine.setTarget(2);
    expect(result.ok).toBe(false);
    expect(engine.getState().target).toBe(DEFAULT_TARGET_MOVEMENTS);
  });
});

describe('state object hygiene', () => {
  it('returns fresh QuestState objects that cannot mutate the engine', () => {
    const { engine } = makeEngine();
    engine.start();
    const a = engine.getState();
    const b = engine.getState();
    expect(a).not.toBe(b);
    a.progress = 99;
    a.state = 'completed';
    expect(engine.getState().progress).toBe(0);
    expect(engine.getState().state).toBe('active');
  });

  it('stamps updatedAt from the injected clock', () => {
    const { engine, advance } = makeEngine();
    advance(500);
    engine.start();
    expect(engine.getState().updatedAt).toBe(100_500);
  });
});
