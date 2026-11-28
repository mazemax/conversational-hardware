import { beforeEach, describe, expect, it } from 'vitest';
import type { RepEvent } from '@/lib/types';
import {
  avgTempo,
  bestStreak,
  createSession,
  deleteSession,
  formScore,
  getSession,
  recordRep,
  resetSessionStore,
  updateSession,
} from '@/server/session-store';

function rep(count: number, tempoMs: number, rom = 0.9, ts = count * 2000): RepEvent {
  return { type: 'rep', exercise: 'squat', count, tempoMs, rom, ts };
}

describe('pure stat functions', () => {
  it('avgTempo returns 0 for no reps and rounds the mean', () => {
    expect(avgTempo([])).toBe(0);
    expect(avgTempo([rep(1, 2000), rep(2, 3000)])).toBe(2500);
    expect(avgTempo([rep(1, 2001), rep(2, 2001), rep(3, 2002)])).toBe(2001);
  });

  it('bestStreak counts consecutive reps within ±15% of target', () => {
    const target = 2000;
    // 2000✓ 2100✓ (10%) 4000✗ 1900✓ (5%) 2000✓ → best run is 2
    const events = [rep(1, 2000), rep(2, 2100), rep(3, 4000), rep(4, 1900), rep(5, 2000)];
    expect(bestStreak(events, target)).toBe(2);
    expect(bestStreak([], target)).toBe(0);
    expect(bestStreak([rep(1, 4000)], target)).toBe(0);
    // exact ±15% boundary counts as on-tempo
    expect(bestStreak([rep(1, 2300), rep(2, 1700)], target)).toBe(2);
    // just outside the boundary breaks the streak
    expect(bestStreak([rep(1, 2301), rep(2, 2000)], target)).toBe(1);
    // degenerate target
    expect(bestStreak([rep(1, 2000)], 0)).toBe(0);
  });

  it('formScore blends tempo regularity (60%) and ROM (40%)', () => {
    const target = 2000;
    // all on-tempo, avg rom 0.9 → 100 * (0.6*1 + 0.4*0.9) = 96
    expect(
      formScore([rep(1, 2000, 0.9), rep(2, 2100, 0.9), rep(3, 1900, 0.9)], target),
    ).toBe(96);
    // 2/3 on-tempo, rom 1.0 → 100 * (0.6*(2/3) + 0.4*1) = 80
    expect(formScore([rep(1, 2000, 1), rep(2, 2000, 1), rep(3, 4000, 1)], target)).toBe(80);
    // no reps → clean 100
    expect(formScore([], target)).toBe(100);
  });
});

describe('session store CRUD', () => {
  beforeEach(() => resetSessionStore());

  const input = {
    id: 's1',
    channelName: 'reproroar-test',
    requesterId: '1000',
    personaId: 'sergeant' as const,
    exercise: 'squat',
    goal: 10,
    tempoMsTarget: 2000,
  };

  it('creates and reads a starting session', () => {
    const session = createSession(input);
    expect(session.status).toBe('starting');
    expect(session.reps).toBe(0);
    expect(session.agentId).toBeNull();
    expect(getSession('s1')).toEqual(session);
  });

  it('updates sessions immutably-ish and preserves id', () => {
    createSession(input);
    const updated = updateSession('s1', { agentId: 'a1', status: 'running' });
    expect(updated.agentId).toBe('a1');
    expect(updated.status).toBe('running');
    expect(getSession('s1')?.status).toBe('running');
    expect(() => updateSession('nope', {})).toThrow('Unknown session');
  });

  it('recordRep appends history and bumps the count', () => {
    const session = createSession(input);
    const after = recordRep(session, rep(1, 2000));
    expect(after.reps).toBe(1);
    expect(after.repEvents).toHaveLength(1);
    const after2 = recordRep(after, rep(2, 2100));
    expect(after2.reps).toBe(2);
    expect(after2.repEvents).toHaveLength(2);
  });

  it('deletes sessions', () => {
    createSession(input);
    expect(deleteSession('s1')).toBe(true);
    expect(deleteSession('s1')).toBe(false);
    expect(getSession('s1')).toBeUndefined();
  });
});
