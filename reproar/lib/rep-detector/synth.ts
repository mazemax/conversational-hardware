/**
 * Deterministic synthetic IMU trace generator.
 *
 * Produces a sine-modulated acceleration signal (one full sine cycle per rep,
 * peak amplitude = rom × calibrationMax) plus seeded gaussian noise, shaped per
 * exercise around the dominant movement axis. Used by the unit tests AND the
 * device simulator, and the source of the committed device/traces fixtures.
 */

import { DEFAULT_CONFIG } from './types';
import type { Exercise, ExerciseId, ImuSample, SyntheticTrace, SyntheticTraceOptions } from './types';
import { gaussian, mulberry32 } from './rng';

/** Dominant movement axis mix per exercise (how the sine signal projects onto accel axes). */
const AXIS_MIX: Record<ExerciseId, { ax: number; ay: number; az: number }> = {
  squat: { ax: 0.15, ay: 0.1, az: 1 },
  curl: { ax: 1, ay: 0.1, az: 0.2 },
  row: { ax: 0.2, ay: 1, az: 0.15 },
};

export const DEFAULT_SEED = 1337;

/**
 * Generate a deterministic IMU trace.
 *
 * @param exercise   selects axis mix + debounce preset context
 * @param reps       number of rep cycles
 * @param tempoMs    peak-to-peak interval (ms) — one sine cycle per rep
 * @param rom        range-of-motion target 0..1 — scales peak amplitude (rom × calibrationMaxG)
 * @param noise      gaussian noise sigma per accel axis (g)
 */
export function generateSyntheticTrace(
  exercise: Exercise,
  reps: number,
  tempoMs: number,
  rom: number,
  noise: number,
  options: SyntheticTraceOptions = {},
): SyntheticTrace {
  const seed = options.seed ?? DEFAULT_SEED;
  const sampleRateHz = options.sampleRateHz ?? DEFAULT_CONFIG.sampleRateHz;
  const warmupMs = options.warmupMs ?? 1000;
  const cooldownMs = options.cooldownMs ?? 800;
  const mix = AXIS_MIX[(exercise in AXIS_MIX ? exercise : 'squat') as ExerciseId];
  const amplitudeG = rom * DEFAULT_CONFIG.calibrationMaxG;
  const activeMs = reps * tempoMs;
  const totalMs = warmupMs + activeMs + cooldownMs;
  const count = Math.round((totalMs / 1000) * sampleRateHz) + 1;
  const rng = mulberry32(seed);

  const samples: ImuSample[] = [];
  for (let i = 0; i < count; i++) {
    const t = Math.round((i * 1000) / sampleRateHz);
    let signal = 0;
    if (t >= warmupMs && t < warmupMs + activeMs) {
      const cycleTime = (t - warmupMs) % tempoMs;
      signal = amplitudeG * Math.sin((2 * Math.PI * cycleTime) / tempoMs);
    }
    samples.push({
      t,
      ax: mix.ax * signal + gaussian(rng) * noise,
      ay: mix.ay * signal + gaussian(rng) * noise,
      az: 1 + mix.az * signal + gaussian(rng) * noise,
    });
  }

  return { exercise, reps, tempoMs, rom, noise, sampleRateHz, seed, samples };
}

/**
 * Future use (post-hackathon): classify the exercise from a short IMU window.
 *
 * Planned approach — dominant-axis energy ratio over the high-passed signal
 * (squat = az dominance, curl = ax, row = ay) plus a spectral cadence check.
 * The demo always has the exercise chosen in the UI, so callers pass it
 * explicitly; this stays a documented stub until calibration data exists.
 *
 * @returns the inferred ExerciseId
 * @throws always, until implemented — do not call in production paths
 */
export function classifyExercise(_samples: ImuSample[]): Exercise {
  void _samples; // reserved for the post-hackathon windowed classifier
  throw new Error('classifyExercise: not implemented — pass the exercise explicitly (UI-selected)');
}
