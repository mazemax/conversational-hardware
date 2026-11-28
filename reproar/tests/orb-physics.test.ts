import { describe, expect, it } from 'vitest';
import {
  bloomEnvelope,
  breathRadius,
  canTransition,
  createPool,
  isMilestoneRep,
  nextOrbState,
  poolCount,
  pulsePhase,
  refillPool,
  ringIntervalMs,
  shouldEmitRing,
  smoothAmplitude,
  spawnParticle,
  spiralAngularVelocity,
  stepAndCompact,
  tempoVerdict,
  type Particle,
} from '@/lib/orb-physics';

function p(overrides: Partial<Particle> = {}): Particle {
  return {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    lifeMs: 1000,
    ageMs: 0,
    size: 1,
    spin: 0,
    kind: 0,
    ...overrides,
  };
}

describe('smoothAmplitude (§5.1 pipeline: 120ms attack / 400ms decay)', () => {
  it('starts at the current level and moves toward the target', () => {
    expect(smoothAmplitude(0.5, 1, 0)).toBeCloseTo(0.5);
    const up = smoothAmplitude(0, 1, 120);
    expect(up).toBeGreaterThan(0.5);
    expect(up).toBeLessThan(1);
  });

  it('attack is faster than decay for the same step', () => {
    const up = smoothAmplitude(0, 1, 120);
    const down = smoothAmplitude(1, 0, 120);
    expect(up).toBeGreaterThan(1 - down); // rose more than fell
    expect(smoothAmplitude(0, 1, 120)).toBeCloseTo(1 - Math.exp(-1), 5);
    expect(smoothAmplitude(1, 0, 400)).toBeCloseTo(Math.exp(-1), 5);
  });

  it('clamps target and level to 0..1', () => {
    expect(smoothAmplitude(0, 5, 120)).toBeLessThanOrEqual(1);
    expect(smoothAmplitude(0, -5, 120)).toBeGreaterThanOrEqual(0);
  });
});

describe('breathRadius (§5.1 idle breathing)', () => {
  it('stays within ±4% and has a 4s period', () => {
    for (let t = 0; t <= 4000; t += 100) {
      const r = breathRadius(t);
      expect(r).toBeGreaterThanOrEqual(0.96);
      expect(r).toBeLessThanOrEqual(1.04);
    }
    expect(breathRadius(0)).toBeCloseTo(1, 5);
    expect(breathRadius(1000)).toBeCloseTo(1.04, 2);
    expect(breathRadius(2000)).toBeCloseTo(1, 2);
    expect(breathRadius(3000)).toBeCloseTo(0.96, 2);
  });
});

describe('spiralAngularVelocity (§5.1 thinking)', () => {
  it('ramps 1 → 3 rad/s over 800ms and clamps after', () => {
    expect(spiralAngularVelocity(0)).toBe(1);
    expect(spiralAngularVelocity(400)).toBeCloseTo(2);
    expect(spiralAngularVelocity(800)).toBe(3);
    expect(spiralAngularVelocity(5000)).toBe(3);
  });
});

describe('state machine (§5.1)', () => {
  it('allows the documented transitions and rejects invalid ones', () => {
    expect(canTransition('idle', 'listening')).toBe(true);
    expect(canTransition('speaking', 'thinking')).toBe(true);
    expect(canTransition('error', 'speaking')).toBe(false);
    expect(nextOrbState('error', 'speaking')).toBe('error');
    expect(nextOrbState('idle', 'listening')).toBe('listening');
    expect(nextOrbState('speaking', 'offline')).toBe('offline');
    expect(nextOrbState('offline', 'idle')).toBe('idle');
  });
});

describe('ring emission (§5.1: rate ∝ loudness)', () => {
  it('interval shrinks with level and silence gates emission', () => {
    expect(ringIntervalMs(0)).toBe(900);
    expect(ringIntervalMs(1)).toBe(120);
    expect(ringIntervalMs(0.5)).toBeCloseTo(510);
    expect(shouldEmitRing(0, 899)).toBe(false);
    expect(shouldEmitRing(0, 900)).toBe(true);
    expect(shouldEmitRing(1, 119)).toBe(false);
    expect(shouldEmitRing(1, 120)).toBe(true);
  });
});

describe('bloomEnvelope (§5.1 milestone: 400ms, ×1.6, alpha → 0)', () => {
  it('hits the spec endpoints', () => {
    const start = bloomEnvelope(0);
    expect(start.scale).toBe(1);
    expect(start.alpha).toBe(1);
    const end = bloomEnvelope(400);
    expect(end.scale).toBeCloseTo(1.6);
    expect(end.alpha).toBe(0);
  });

  it('is monotonic and clamps outside [0, 400]', () => {
    let lastScale = 0;
    let lastAlpha = 1;
    for (let t = 0; t <= 400; t += 40) {
      const { scale, alpha } = bloomEnvelope(t);
      expect(scale).toBeGreaterThanOrEqual(lastScale);
      expect(alpha).toBeLessThanOrEqual(lastAlpha);
      lastScale = scale;
      lastAlpha = alpha;
    }
    expect(bloomEnvelope(-50)).toEqual(bloomEnvelope(0));
    expect(bloomEnvelope(9999)).toEqual(bloomEnvelope(400));
  });
});

describe('particle pooling (§12: pre-allocated, capped, no growth)', () => {
  it('never exceeds the cap, reusing the oldest slot when full', () => {
    const pool = createPool(4);
    for (let i = 0; i < 4; i++) spawnParticle(pool, p({ ageMs: i * 100 }));
    expect(poolCount(pool)).toBe(4);

    // 5th spawn must recycle, not grow.
    const idx = spawnParticle(pool, p({ ageMs: 0 }));
    expect(poolCount(pool)).toBe(4);
    expect(pool.length).toBe(4);
    // Oldest (ageMs 300) got recycled.
    expect(pool[idx].ageMs).toBe(0);
    expect(pool.some((s) => s && s.ageMs === 300)).toBe(false);
  });

  it('stepAndCompact kills dead particles and integrates position', () => {
    const pool = createPool(3);
    spawnParticle(pool, p({ x: 0, vx: 100, lifeMs: 500 }));
    spawnParticle(pool, p({ x: 0, lifeMs: 100, ageMs: 99 }));
    stepAndCompact(pool, 100);
    expect(poolCount(pool)).toBe(1);
    expect(pool[0].x).toBeCloseTo(10);
    refillPool(pool, 3);
    expect(pool.length).toBe(3);
    expect(poolCount(pool)).toBe(1);
  });
});

describe('tempo helpers (§5.3)', () => {
  it('pulsePhase wraps into 0..1 against the tempo cycle', () => {
    expect(pulsePhase(1000, 0, 2000)).toBe(0.5);
    expect(pulsePhase(2000, 0, 2000)).toBe(0);
    expect(pulsePhase(2500, 1000, 2000)).toBe(0.75);
    expect(pulsePhase(0, 0, 0)).toBe(0); // degenerate target
  });

  it('tempoVerdict marks ±15% as on, rushing early, dragging late', () => {
    expect(tempoVerdict(2000, 2000)).toBe('on');
    expect(tempoVerdict(2300, 2000)).toBe('on');
    expect(tempoVerdict(1700, 2000)).toBe('on');
    expect(tempoVerdict(2301, 2000)).toBe('late');
    expect(tempoVerdict(1699, 2000)).toBe('early');
  });

  it('milestone reps are every 5th', () => {
    expect(isMilestoneRep(5)).toBe(true);
    expect(isMilestoneRep(10)).toBe(true);
    expect(isMilestoneRep(12)).toBe(false);
    expect(isMilestoneRep(0)).toBe(false);
  });
});
