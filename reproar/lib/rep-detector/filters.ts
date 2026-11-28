/**
 * Signal-conditioning primitives for the rep pipeline (F-D1):
 * smoothed acceleration magnitude + a slow adaptive baseline.
 */

import type { ImuSample } from './types';

/** Acceleration magnitude in g. */
export function magnitude(a: Pick<ImuSample, 'ax' | 'ay' | 'az'>): number {
  return Math.sqrt(a.ax * a.ax + a.ay * a.ay + a.az * a.az);
}

/**
 * Per-sample exponential low-pass: out += alpha * (in - out).
 * alpha 0..1 — higher follows the input faster.
 */
export function lowPass(prev: number, curr: number, alpha: number): number {
  return prev + alpha * (curr - prev);
}

/**
 * Slow-moving average that tracks the device's resting orientation.
 * The rep signal is the smoothed magnitude's deviation from this baseline.
 */
export class BaselineTracker {
  private value: number | null = null;

  /** Alpha is read through a getter so it stays live-tunable via updateConfig(). */
  constructor(private readonly alpha: () => number) {}

  update(sample: number): number {
    const a = this.alpha();
    this.value = this.value === null ? sample : lowPass(this.value, sample, a);
    return this.value;
  }

  get current(): number {
    return this.value ?? 0;
  }

  reset(): void {
    this.value = null;
  }
}

export function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
