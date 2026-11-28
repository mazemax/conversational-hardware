import { describe, expect, it } from 'vitest';
import type { RepEvent, SessionState } from '@/lib/types';
import { getPersona } from '@/server/personas';
import { idleEncouragement, nextTrigger } from '@/server/triggers';

function rep(count: number, tempoMs: number, ts = count * 2000): RepEvent {
  return { type: 'rep', exercise: 'squat', count, tempoMs, rom: 0.9, ts };
}

function makeSession(overrides: Partial<SessionState> = {}): SessionState {
  return {
    id: 's1',
    channelName: 'reproroar-test',
    requesterId: '1000',
    personaId: 'sergeant',
    agentId: 'a1',
    status: 'running',
    reps: 0,
    repEvents: [],
    tempoMsTarget: 2000,
    exercise: 'squat',
    goal: null,
    paused: false,
    createdAt: 0,
    lastError: null,
    ...overrides,
  };
}

const sergeant = getPersona('sergeant');
const physio = getPersona('physio');

describe('milestone cadence', () => {
  it('fires every 5 reps with APPEND priority', () => {
    const events = [1, 2, 3, 4, 5].map((n) => rep(n, 2000));
    const state = makeSession({ repEvents: events, reps: 5 });
    const result = nextTrigger(state, rep(5, 2000), sergeant);
    expect(result).not.toBeNull();
    expect(result?.reason).toBe('milestone');
    expect(result?.priority).toBe('APPEND');
    expect(result?.text).toContain('FIVE');
  });

  it('does not fire on non-milestone reps', () => {
    for (const count of [1, 2, 3, 4, 6, 7]) {
      const events = Array.from({ length: count }, (_, i) => rep(i + 1, 2000));
      const state = makeSession({ repEvents: events, reps: count });
      expect(nextTrigger(state, rep(count, 2000), sergeant)).toBeNull();
    }
  });

  it('fires again at 10', () => {
    const events = Array.from({ length: 10 }, (_, i) => rep(i + 1, 2000));
    const state = makeSession({ repEvents: events, reps: 10 });
    const result = nextTrigger(state, rep(10, 2000), sergeant);
    expect(result?.reason).toBe('milestone');
    expect(result?.text).toContain('TEN');
  });
});

describe('tempo rush', () => {
  const FAST = 1500; // 25% faster than the 2000ms target

  it('fires INTERRUPT after 3 consecutive fast reps', () => {
    const events = [rep(1, FAST), rep(2, FAST), rep(3, FAST)];
    const state = makeSession({ repEvents: events, reps: 3 });
    const result = nextTrigger(state, rep(3, FAST), sergeant);
    expect(result?.reason).toBe('tempo-rush');
    expect(result?.priority).toBe('INTERRUPT');
  });

  it('does not fire with only 2 fast reps', () => {
    const events = [rep(1, FAST), rep(2, FAST)];
    const state = makeSession({ repEvents: events, reps: 2 });
    expect(nextTrigger(state, rep(2, FAST), sergeant)).toBeNull();
  });

  it('is edge-triggered — does not refire on the 4th consecutive fast rep', () => {
    const events = [rep(1, FAST), rep(2, FAST), rep(3, FAST), rep(4, FAST)];
    const state = makeSession({ repEvents: events, reps: 4 });
    expect(nextTrigger(state, rep(4, FAST), sergeant)).toBeNull();
  });

  it('refires after a rep back on tempo resets the streak', () => {
    const events = [rep(1, 2000), rep(2, FAST), rep(3, FAST), rep(4, FAST)];
    const state = makeSession({ repEvents: events, reps: 4 });
    const result = nextTrigger(state, rep(4, FAST), sergeant);
    expect(result?.reason).toBe('tempo-rush');
  });

  it('does not fire for slow reps', () => {
    const events = [rep(1, 3000), rep(2, 3000), rep(3, 3000)];
    const state = makeSession({ repEvents: events, reps: 3 });
    expect(nextTrigger(state, rep(3, 3000), sergeant)).toBeNull();
  });
});

describe('idle encouragement', () => {
  it('fires after 10s without a rep mid-set', () => {
    const state = makeSession({ repEvents: [rep(1, 2000, 0)], reps: 1 });
    const result = idleEncouragement(state, 10_500, sergeant);
    expect(result?.reason).toBe('idle');
    expect(result?.priority).toBe('APPEND');
  });

  it('does not fire before 10s', () => {
    const state = makeSession({ repEvents: [rep(1, 2000, 0)], reps: 1 });
    expect(idleEncouragement(state, 9_999, sergeant)).toBeNull();
  });

  it('does not fire when paused, empty, or goal reached', () => {
    const withRep = { repEvents: [rep(1, 2000, 0)], reps: 1 };
    expect(
      idleEncouragement(makeSession({ ...withRep, paused: true }), 20_000, sergeant),
    ).toBeNull();
    expect(idleEncouragement(makeSession(), 20_000, sergeant)).toBeNull();
    expect(
      idleEncouragement(makeSession({ ...withRep, goal: 1 }), 20_000, sergeant),
    ).toBeNull();
  });
});

describe('set complete', () => {
  it('fires a results line when the count reaches the goal', () => {
    const events = Array.from({ length: 10 }, (_, i) => rep(i + 1, 2000));
    const state = makeSession({ repEvents: events, reps: 10, goal: 10 });
    const result = nextTrigger(state, rep(10, 2000), sergeant);
    expect(result?.reason).toBe('set-complete');
    expect(result?.priority).toBe('APPEND');
    expect(result?.text).toContain('SET COMPLETE');
    expect(result?.text).toContain('10');
  });

  it('does not fire before the goal', () => {
    const events = Array.from({ length: 9 }, (_, i) => rep(i + 1, 2000));
    const state = makeSession({ repEvents: events, reps: 9, goal: 10 });
    expect(nextTrigger(state, rep(9, 2000), sergeant)).toBeNull();
  });
});

describe('persona flavor', () => {
  it('sergeant lines are clipped caps commands addressing MAGNUM', () => {
    const events = [1, 2, 3, 4, 5].map((n) => rep(n, 2000));
    const state = makeSession({ repEvents: events, reps: 5 });
    const result = nextTrigger(state, rep(5, 2000), sergeant);
    expect(result?.text).toBe(result?.text.toUpperCase());
    expect(result?.text).toContain('MAGNUM');
  });

  it('physio lines are warm and lowercase', () => {
    const events = [1, 2, 3, 4, 5].map((n) => rep(n, 2000));
    const state = makeSession({ repEvents: events, reps: 5 });
    const result = nextTrigger(state, rep(5, 2000), physio);
    expect(result?.text).toBe("That's five — strong, steady work.");
  });

  it('personas produce different text for the same rule', () => {
    const events = [1, 2, 3, 4, 5].map((n) => rep(n, 2000));
    const state = makeSession({ repEvents: events, reps: 5 });
    const s = nextTrigger(state, rep(5, 2000), sergeant);
    const p = nextTrigger(state, rep(5, 2000), physio);
    expect(s?.text).not.toBe(p?.text);
  });

  it('tempo cue differs by persona', () => {
    const events = [rep(1, 1500), rep(2, 1500), rep(3, 1500)];
    const state = makeSession({ repEvents: events, reps: 3 });
    const s = nextTrigger(state, rep(3, 1500), sergeant);
    const p = nextTrigger(state, rep(3, 1500), physio);
    expect(s?.text).not.toBe(p?.text);
    expect(s?.priority).toBe('INTERRUPT');
  });
});

describe('graceful silence', () => {
  it('returns null when no rule fires', () => {
    const state = makeSession({
      repEvents: [rep(1, 2000), rep(2, 2100), rep(3, 1900)],
      reps: 3,
    });
    expect(nextTrigger(state, rep(3, 1900), sergeant)).toBeNull();
    expect(nextTrigger(state, rep(3, 1900), physio)).toBeNull();
  });
});
