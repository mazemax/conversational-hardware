/**
 * Framework-agnostic rep-detection engine types (RepRoar device firmware model).
 *
 * The detector mirrors what the ESP-Mosaico firmware does on-device (PRD §7.1
 * F-D1/F-D2): raw IMU samples in, counted reps out. It is pure — no timers,
 * no I/O. The caller (device firmware, Node simulator, tests) feeds samples
 * and consumes RepEvents.
 */

import type { RepEvent } from '../types';

/** One raw IMU sample. Acceleration in g, gyro (when present) in deg/s, t in ms (device clock). */
export interface ImuSample {
  ax: number;
  ay: number;
  az: number;
  gx?: number;
  gy?: number;
  gz?: number;
  t: number;
}

/** Built-in exercises with tuned presets (PRD risk table: thresholds must be live-tunable). */
export type ExerciseId = 'squat' | 'curl' | 'row';

export type Exercise = ExerciseId | (string & {});

export interface RepDetectorConfig {
  /** Exercise name — selects the debounce preset at construction time. */
  exercise: Exercise;
  /** Minimum interval between accepted reps (ms). Live-tunable via updateConfig(). */
  debounceMs: number;
  /**
   * Detection sensitivity 0..1. Higher = more sensitive (accepts smaller
   * peaks). Maps inversely to the adaptive threshold multiplier.
   */
  sensitivity: number;
  /** Target tempo for the exercise (ms). Informational — reported in telemetry. */
  targetTempoMs: number;
  /** Expected IMU sample rate (Hz). Informational; the engine is rate-agnostic. */
  sampleRateHz: number;
  /** Low-pass smoothing coefficient for |a| (0..1, per-sample EMA). */
  smoothingAlpha: number;
  /** Adaptive baseline EMA coefficient (0..1). Smaller = slower baseline. */
  baselineAlpha: number;
  /** Absolute threshold floor in g — peaks below this never count. */
  minThresholdG: number;
  /**
   * Baseline update gate (g): the slow baseline only follows the signal while
   * |deviation| stays below this, so rep swings don't drag it (and rebound
   * after a set can't forge a phantom rep). Slow drift passes the gate freely.
   */
  baselineGateG: number;
  /**
   * Filter settling guard (ms): no reps are emitted for this long after the
   * first sample (or reset()) — the smoothing/baseline filters need a moment
   * to converge after IMU startup, and an unlucky first reading would
   * otherwise look like a rep.
   */
  settleMs: number;
  /** Peak amplitude (g) that maps to rom = 1.0. Calibration max (F-D2 rom_estimate). */
  calibrationMaxG: number;
}

export type RepDetectorConfigPatch = Partial<Omit<RepDetectorConfig, 'exercise'>> & {
  exercise?: Exercise;
};

/** Per-exercise factory presets. */
export interface ExercisePreset {
  debounceMs: number;
  targetTempoMs: number;
}

export const EXERCISE_PRESETS: Record<ExerciseId, ExercisePreset> = {
  squat: { debounceMs: 350, targetTempoMs: 2000 },
  curl: { debounceMs: 500, targetTempoMs: 2500 },
  row: { debounceMs: 600, targetTempoMs: 2200 },
};

export const DEFAULT_CONFIG: Omit<RepDetectorConfig, 'exercise' | 'debounceMs' | 'targetTempoMs'> = {
  sensitivity: 0.5,
  sampleRateHz: 50,
  smoothingAlpha: 0.35,
  baselineAlpha: 0.02,
  minThresholdG: 0.04,
  baselineGateG: 0.08,
  settleMs: 500,
  calibrationMaxG: 0.5,
};

/** Options for generateSyntheticTrace(). */
export interface SyntheticTraceOptions {
  /** Seed for the noise RNG (mulberry32). Fixed default keeps fixtures/tests reproducible. */
  seed?: number;
  /** Sample rate in Hz (default 50 — the F-D1 minimum). */
  sampleRateHz?: number;
  /** Quiet lead-in before the first rep peak (ms). */
  warmupMs?: number;
  /** Quiet tail after the last rep peak (ms). */
  cooldownMs?: number;
}

/** A generated trace plus its provenance (committed fixtures carry this header). */
export interface SyntheticTrace {
  exercise: Exercise;
  reps: number;
  tempoMs: number;
  rom: number;
  noise: number;
  sampleRateHz: number;
  seed: number;
  samples: ImuSample[];
}

export type { RepEvent };

/** A rep accepted by the peak detector (internal, before RepEvent shaping). */
export interface AcceptedPeak {
  /** Device timestamp of the signal peak (ms). */
  t: number;
  /** Signal amplitude at the peak, in g above the adaptive baseline. */
  amplitudeG: number;
}
