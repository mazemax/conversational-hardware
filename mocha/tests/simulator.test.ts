import { describe, expect, it } from 'vitest';

import {
  buildJostleProfile,
  buildStateMessage,
  buildTiltProfile,
  parseArgs,
  type CycleMessage,
  type OrientationMessage,
  type SimMessage,
} from '@/scripts/simulate-device';

describe('parseArgs', () => {
  it('applies defaults', () => {
    expect(parseArgs([])).toEqual({
      url: 'http://localhost:3000',
      cycles: 3,
      session: undefined,
      jostle: false,
      state: false,
      tiltDeg: 32,
      hz: 10,
    });
  });

  it('parses flags', () => {
    const options = parseArgs([
      '--url',
      'http://192.168.1.20:3000',
      '--cycles',
      '5',
      '--session',
      'abc-123',
      '--tilt',
      '28',
      '--hz',
      '20',
    ]);
    expect(options.url).toBe('http://192.168.1.20:3000');
    expect(options.cycles).toBe(5);
    expect(options.session).toBe('abc-123');
    expect(options.tiltDeg).toBe(28);
    expect(options.hz).toBe(20);
  });

  it('parses mode flags', () => {
    expect(parseArgs(['--jostle']).jostle).toBe(true);
    expect(parseArgs(['--state']).state).toBe(true);
  });

  it('rejects unknown flags, missing values, and bad numbers', () => {
    expect(() => parseArgs(['--warp'])).toThrow(/Unknown argument/);
    expect(() => parseArgs(['--cycles'])).toThrow(/requires a value/);
    expect(() => parseArgs(['--cycles', 'lots'])).toThrow(/positive integer/);
    expect(() => parseArgs(['--cycles', '-2'])).toThrow(/positive integer/);
  });
});

describe('buildTiltProfile', () => {
  it('emits one cycle per tilt with a monotonic seq', () => {
    const messages = buildTiltProfile({ cycles: 3, tiltDeg: 32, hz: 10, startTs: 1000 });
    const cycles = messages.filter((m): m is CycleMessage => m.type === 'cycle');
    expect(cycles).toHaveLength(3);
    expect(cycles.map((c) => c.seq)).toEqual([1, 2, 3]);
    for (const c of cycles) {
      expect(c.tiltDeg).toBe(32);
      expect(c.durationMs).toBeGreaterThanOrEqual(1400);
      expect(c.durationMs).toBeLessThanOrEqual(1700);
    }
  });

  it('marks every message as simulator input (honesty requirement)', () => {
    const messages = buildTiltProfile({ cycles: 2, tiltDeg: 30, hz: 10, startTs: 0 });
    expect(messages.length).toBeGreaterThan(0);
    for (const m of messages) {
      expect(m.inputSource).toBe('simulator');
    }
  });

  it('spaces orientation samples at the requested rate', () => {
    const messages = buildTiltProfile({ cycles: 1, tiltDeg: 30, hz: 10, startTs: 0 });
    const orientations = messages.filter(
      (m): m is OrientationMessage => m.type === 'orientation',
    );
    for (let i = 1; i < orientations.length; i += 1) {
      expect(orientations[i].ts - orientations[i - 1].ts).toBe(100);
    }
    // The tilt actually reaches its peak during the hold phase.
    expect(Math.max(...orientations.map((o) => o.pitchDeg))).toBe(30);
  });

  it('honors seqStart for resuming a session', () => {
    const messages = buildTiltProfile({ cycles: 2, tiltDeg: 30, hz: 10, startTs: 0, seqStart: 7 });
    const seqs = messages.filter((m) => m.type === 'cycle').map((m) => m.seq);
    expect(seqs).toEqual([7, 8]);
  });
});

describe('buildJostleProfile', () => {
  it('emits sub-threshold noise with zero cycle events', () => {
    const messages: SimMessage[] = buildJostleProfile({ durationMs: 5000, hz: 10, startTs: 0 });
    expect(messages).toHaveLength(50);
    for (const m of messages) {
      expect(m.type).toBe('orientation');
      if (m.type === 'orientation') {
        expect(Math.abs(m.pitchDeg)).toBeLessThanOrEqual(8);
        expect(Math.abs(m.rollDeg)).toBeLessThanOrEqual(8);
      }
      expect(m.inputSource).toBe('simulator');
    }
    expect(messages.some((m) => m.type === 'cycle')).toBe(false);
  });
});

describe('buildStateMessage', () => {
  it('carries thresholds and the simulator source tag', () => {
    const message = buildStateMessage(1000, 30);
    expect(message.type).toBe('state');
    expect(message.inputSource).toBe('simulator');
    expect(message.thresholds).toEqual({
      tiltDeg: 30,
      stabilityMs: 300,
      returnMs: 2000,
      refractoryMs: 1500,
    });
  });
});
