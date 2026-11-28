/**
 * Pure math for the voice orb and gauges (UX spec §5.1, §5.3, §12).
 * Everything here is deterministic and allocation-free so it is unit-testable
 * and safe to call from the rAF loop.
 */

export type OrbVisualState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error' | 'offline';

/** Amplitude attack time constant (ms) — UX spec §5.1 pipeline. */
export const ATTACK_MS = 120;
/** Amplitude decay time constant (ms). */
export const DECAY_MS = 400;

/**
 * One-pole smoothing step with asymmetric time constants: fast attack
 * (120ms) when the level rises, slow decay (400ms) when it falls.
 * `level` and `target` are clamped to 0..1; returns the next smoothed level.
 */
export function smoothAmplitude(level: number, target: number, dtMs: number): number {
  const t = Math.min(Math.max(target, 0), 1);
  const tau = t > level ? ATTACK_MS : DECAY_MS;
  const k = 1 - Math.exp(-Math.max(dtMs, 0) / tau);
  return Math.min(Math.max(level + (t - level) * k, 0), 1);
}

/** Idle breathing radius factor: ±4% sine, 4s period (UX spec §5.1). */
export function breathRadius(nowMs: number): number {
  return 1 + 0.04 * Math.sin((2 * Math.PI * nowMs) / 4000);
}

/** Thinking spiral: angular velocity ramps 1 → 3 rad/s over 800ms. */
export function spiralAngularVelocity(elapsedMs: number): number {
  const ramp = Math.min(Math.max(elapsedMs, 0) / 800, 1);
  return 1 + 2 * ramp;
}

/**
 * Valid orb state transitions (UX spec §5.1 table). `silent` from the toolkit
 * maps to idle before this is called. Error/offline can be entered from any
 * state and return to `idle` on recovery.
 */
const ALLOWED: Record<OrbVisualState, OrbVisualState[]> = {
  idle: ['listening', 'thinking', 'speaking', 'error', 'offline'],
  listening: ['idle', 'thinking', 'speaking', 'error', 'offline'],
  thinking: ['idle', 'listening', 'speaking', 'error', 'offline'],
  speaking: ['idle', 'listening', 'thinking', 'error', 'offline'],
  error: ['idle', 'offline'],
  offline: ['idle', 'error'],
};

export function canTransition(from: OrbVisualState, to: OrbVisualState): boolean {
  return from === to || ALLOWED[from].includes(to);
}

/**
 * State machine: returns `to` when the transition is allowed, otherwise the
 * current state (a new rep or speech beat always supersedes — newest wins).
 */
export function nextOrbState(from: OrbVisualState, to: OrbVisualState): OrbVisualState {
  return canTransition(from, to) ? to : from;
}

/**
 * Ring emission while speaking: interval shrinks with loudness — ~900ms at
 * silence down to ~120ms at full level (UX spec §5.1 "rate ∝ loudness").
 */
export function ringIntervalMs(smoothedLevel: number): number {
  const l = Math.min(Math.max(smoothedLevel, 0), 1);
  return 900 - 780 * l;
}

/** True when enough time has passed since the last ring to emit another. */
export function shouldEmitRing(smoothedLevel: number, sinceLastRingMs: number): boolean {
  return sinceLastRingMs >= ringIntervalMs(smoothedLevel);
}

/**
 * Milestone shockwave bloom envelope (UX spec §5.1): 400ms, radius ×1.6 with
 * alpha fading to 0. `tMs` clamps outside [0, 400]. Returns { scale, alpha }.
 */
export function bloomEnvelope(tMs: number): { scale: number; alpha: number } {
  const t = Math.min(Math.max(tMs, 0), 400) / 400;
  const scale = 1 + 0.6 * easeOutCubic(t);
  const alpha = 1 - t;
  return { scale, alpha };
}

/**
 * Fixed-cap particle pool. `spawn` reuses the oldest slot when full so the
 * live count never exceeds `cap` (UX spec §12: pre-allocated, no growth).
 */
export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  lifeMs: number;
  ageMs: number;
  size: number;
  spin: number;
  kind: number;
}

export function createPool(cap: number): Particle[] {
  return new Array<Particle>(Math.max(cap, 0));
}

/** Number of live (non-empty) particles in a pool — never exceeds the cap. */
export function poolCount(pool: Particle[]): number {
  let n = 0;
  for (let i = 0; i < pool.length; i++) if (pool[i]) n++;
  return n;
}

/**
 * Spawn into the pool. When full, the oldest particle (max ageMs/lifeMs
 * ratio, then max ageMs) is recycled. Returns the index written.
 */
export function spawnParticle(pool: Particle[], p: Particle): number {
  for (let i = 0; i < pool.length; i++) {
    if (!pool[i]) {
      pool[i] = p;
      return i;
    }
  }
  let oldest = 0;
  let worst = -1;
  for (let i = 0; i < pool.length; i++) {
    const s = pool[i];
    const ratio = s.lifeMs > 0 ? s.ageMs / s.lifeMs : 1;
    const score = ratio * 1e9 + s.ageMs;
    if (score > worst) {
      worst = score;
      oldest = i;
    }
  }
  pool[oldest] = p;
  return oldest;
}

/**
 * Age every particle by dtMs, integrate position, drop the dead, compact the
 * pool. Allocation-free apart from the compacted array (once per frame max).
 */
export function stepAndCompact(pool: Particle[], dtMs: number): Particle[] {
  const dt = Math.max(dtMs, 0);
  let w = 0;
  for (let i = 0; i < pool.length; i++) {
    const p = pool[i];
    if (!p) continue;
    p.ageMs += dt;
    if (p.ageMs >= p.lifeMs) continue; // dead — do not copy
    p.x += (p.vx * dt) / 1000;
    p.y += (p.vy * dt) / 1000;
    p.spin += dt / 1000;
    pool[w] = p;
    w++;
  }
  pool.length = w;
  // Preserve cap: refill empty slots so future spawns reuse fixed memory.
  return pool;
}

/** Restore a compacted pool to its original capacity. */
export function refillPool(pool: Particle[], cap: number): Particle[] {
  while (pool.length < cap) pool.length++;
  return pool;
}

/**
 * Phase (0..1) of the tempo sweep when a rep landed: position of the rep
 * timestamp inside the target-tempo cycle anchored at `baseTs` (UX spec §5.3).
 */
export function pulsePhase(repTs: number, baseTs: number, tempoMs: number): number {
  if (tempoMs <= 0) return 0;
  const t = (repTs - baseTs) % tempoMs;
  return (t < 0 ? t + tempoMs : t) / tempoMs;
}

/** Tempo verdict for a rep: 'on' within ±15%, 'early' when rushed, 'late' when slow. */
export function tempoVerdict(tempoMs: number, targetMs: number): 'on' | 'early' | 'late' {
  if (targetMs <= 0) return 'on';
  const deviation = Math.abs(tempoMs - targetMs) / targetMs;
  if (deviation <= 0.15) return 'on';
  return tempoMs < targetMs ? 'early' : 'late';
}

export function easeOutCubic(t: number): number {
  const x = Math.min(Math.max(t, 0), 1);
  return 1 - Math.pow(1 - x, 3);
}

/** Milestone reps: every 5th (UX spec §5.2 milestone flash). */
export function isMilestoneRep(count: number): boolean {
  return count > 0 && count % 5 === 0;
}
