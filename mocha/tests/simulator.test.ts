import { describe, expect, it } from 'vitest';

import { EXPLORE_HOLD_MS, EXPLORE_REFRACTORY_MS } from '@/lib/constants';
import {
  buildExploreProfile,
  buildJostleProfile,
  buildStateMessage,
  buildTiltProfile,
  parseArgs,
  type MovementMessage,
  type OrientationMessage,
  type SimMessage,
} from '@/scripts/simulate-device';

describe('parseArgs', () => {
  it('applies defaults (explore mode, 3 bouts)', () => {
    expect(parseArgs([])).toEqual({
      url: 'http://localhost:3000',
      mode: 'explore',
      count: 3,
      session: undefined,
      jostle: false,
      state: false,
      tiltDeg: 32,
      hz: 10,
      source: 'simulator',
    });
  });

  it('parses flags', () => {
    const options = parseArgs([
      '--url',
      'http://192.168.1.20:3000',
      '--mode',
      'tilt',
      '--count',
      '5',
      '--session',
      'abc-123',
      '--tilt',
      '28',
      '--hz',
      '20',
    ]);
    expect(options.url).toBe('http://192.168.1.20:3000');
    expect(options.mode).toBe('tilt');
    expect(options.count).toBe(5);
    expect(options.session).toBe('abc-123');
    expect(options.tiltDeg).toBe(28);
    expect(options.hz).toBe(20);
  });

  it('parses mode flags', () => {
    expect(parseArgs(['--jostle']).jostle).toBe(true);
    expect(parseArgs(['--state']).state).toBe(true);
  });

  it('defaults to the simulator source tag and honors --as-live', () => {
    expect(parseArgs([]).source).toBe('simulator');
    expect(parseArgs(['--as-live']).source).toBe('live');
  });

  it('rejects unknown flags, missing values, bad numbers and bad modes', () => {
    expect(() => parseArgs(['--warp'])).toThrow(/Unknown argument/);
    expect(() => parseArgs(['--count'])).toThrow(/requires a value/);
    expect(() => parseArgs(['--count', 'lots'])).toThrow(/positive integer/);
    expect(() => parseArgs(['--count', '-2'])).toThrow(/positive integer/);
    expect(() => parseArgs(['--mode', 'hopscotch'])).toThrow(/"explore" or "tilt"/);
  });
});

describe('buildTiltProfile', () => {
  it('emits one movement per tilt with a monotonic seq', () => {
    const messages = buildTiltProfile({ count: 3, tiltDeg: 32, hz: 10, startTs: 1000 });
    const movements = messages.filter((m): m is MovementMessage => m.type === 'movement');
    expect(movements).toHaveLength(3);
    expect(movements.map((m) => m.seq)).toEqual([1, 2, 3]);
    for (const m of movements) {
      expect(m.mode).toBe('tilt');
      expect(m.meta.tiltDeg).toBe(32);
      expect(m.meta.durationMs).toBeGreaterThanOrEqual(1400);
      expect(m.meta.durationMs).toBeLessThanOrEqual(1700);
    }
  });

  it('tags every message simulator by default (honesty contract, PRD §8/F-W7)', () => {
    const messages = buildTiltProfile({ count: 2, tiltDeg: 30, hz: 10, startTs: 0 });
    expect(messages.length).toBeGreaterThan(0);
    for (const m of messages) {
      expect(m.inputSource).toBe('simulator');
    }
  });

  it('tags every message live when source: "live" (device wire protocol emulation)', () => {
    const messages = buildTiltProfile({ count: 2, tiltDeg: 30, hz: 10, startTs: 0, source: 'live' });
    expect(messages.length).toBeGreaterThan(0);
    for (const m of messages) {
      expect(m.inputSource).toBe('live');
    }
  });

  it('spaces orientation samples at the requested rate', () => {
    const messages = buildTiltProfile({ count: 1, tiltDeg: 30, hz: 10, startTs: 0 });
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
    const messages = buildTiltProfile({ count: 2, tiltDeg: 30, hz: 10, startTs: 0, seqStart: 7 });
    const seqs = messages.filter((m) => m.type === 'movement').map((m) => m.seq);
    expect(seqs).toEqual([7, 8]);
  });
});

describe('buildExploreProfile', () => {
  it('emits N bouts, each one movement event with an explore duration meta', () => {
    const messages = buildExploreProfile({ count: 3, hz: 10, startTs: 1000 });
    const movements = messages.filter((m): m is MovementMessage => m.type === 'movement');
    expect(movements).toHaveLength(3);
    expect(movements.map((m) => m.seq)).toEqual([1, 2, 3]);
    for (const m of movements) {
      expect(m.mode).toBe('explore');
      // The bout stayed above threshold at least EXPLORE_HOLD_MS.
      expect(m.meta.durationMs).toBeGreaterThanOrEqual(EXPLORE_HOLD_MS);
      expect(m.meta.tiltDeg).toBeUndefined();
    }
  });

  it('spaces consecutive movement events at least EXPLORE_REFRACTORY_MS apart', () => {
    const messages = buildExploreProfile({ count: 4, hz: 10, startTs: 0 });
    const events = messages.filter((m): m is MovementMessage => m.type === 'movement');
    for (let i = 1; i < events.length; i += 1) {
      expect(events[i].ts - events[i - 1].ts).toBeGreaterThanOrEqual(EXPLORE_REFRACTORY_MS);
    }
  });

  it('streams walking sway during the bout and stillness around the event', () => {
    const messages = buildExploreProfile({ count: 1, hz: 10, startTs: 0 });
    const orientations = messages.filter(
      (m): m is OrientationMessage => m.type === 'orientation',
    );
    expect(orientations.length).toBeGreaterThan(0);
    // Walk-phase sway clearly exceeds the jostle noise floor (±8°).
    expect(Math.max(...orientations.map((o) => Math.abs(o.pitchDeg)))).toBeGreaterThan(8);
    for (const m of messages) {
      expect(m.inputSource).toBe('simulator');
    }
  });

  it('spaces orientation samples at the requested rate', () => {
    const messages = buildExploreProfile({ count: 2, hz: 20, startTs: 0 });
    const orientations = messages.filter(
      (m): m is OrientationMessage => m.type === 'orientation',
    );
    for (let i = 1; i < orientations.length; i += 1) {
      expect(orientations[i].ts - orientations[i - 1].ts).toBe(50);
    }
  });

  it('honors seqStart for resuming a session', () => {
    const messages = buildExploreProfile({ count: 2, hz: 10, startTs: 0, seqStart: 7 });
    const seqs = messages.filter((m) => m.type === 'movement').map((m) => m.seq);
    expect(seqs).toEqual([7, 8]);
  });
});

describe('buildJostleProfile', () => {
  it('emits sub-threshold noise with zero movement events', () => {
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
    expect(messages.some((m) => m.type === 'movement')).toBe(false);
  });
});

describe('buildStateMessage', () => {
  it('carries thresholds and the simulator source tag by default', () => {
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
