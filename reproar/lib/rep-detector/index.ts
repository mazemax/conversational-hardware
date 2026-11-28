/**
 * RepDetector — pure, framework-agnostic rep-detection engine (PRD §7.1 F-D1/F-D2).
 *
 * Pipeline per IMU sample:
 *   |a| → low-pass smoothing (configurable alpha) → deviation from an adaptive
 *   slow-moving baseline → peak detection against a dynamic threshold
 *   (adapts to recent accepted peak amplitudes; sensitivity-scaled) with a
 *   debounce window between reps.
 *
 * The class is deterministic and does no timing or I/O: the caller feeds
 * samples and receives a RepEvent (reusing lib/types) for every counted rep.
 * Thresholds are live-tunable via updateConfig() — the PRD §11 mitigation for
 * on-stage calibration (tunables also ride the telemetry channel as `thresholds`).
 */

import { RepEvent } from '../types';
import { BaselineTracker, clamp01, lowPass, magnitude } from './filters';
import { PeakDetector } from './peakdetect';
import {
  DEFAULT_CONFIG,
  EXERCISE_PRESETS,
  type Exercise,
  type ExerciseId,
  type ImuSample,
  type RepDetectorConfig,
  type RepDetectorConfigPatch,
} from './types';

export class RepDetector {
  private config: RepDetectorConfig;
  private readonly baseline: BaselineTracker;
  private readonly peaks: PeakDetector;
  private smoothedMag: number | null = null;
  private count = 0;
  private lastPeakT: number | null = null;
  private firstSampleT: number | null = null;

  /**
   * @param config exercise picks its preset debounce (squat 350ms, curl 500ms,
   *               row 600ms); any field overrides the preset.
   */
  constructor(config: RepDetectorConfigPatch = {}) {
    const exercise: Exercise = config.exercise ?? 'squat';
    const preset = EXERCISE_PRESETS[exercise as ExerciseId] ?? EXERCISE_PRESETS.squat;
    this.config = {
      exercise,
      debounceMs: config.debounceMs ?? preset.debounceMs,
      sensitivity: config.sensitivity ?? DEFAULT_CONFIG.sensitivity,
      targetTempoMs: config.targetTempoMs ?? preset.targetTempoMs,
      sampleRateHz: config.sampleRateHz ?? DEFAULT_CONFIG.sampleRateHz,
      smoothingAlpha: config.smoothingAlpha ?? DEFAULT_CONFIG.smoothingAlpha,
      baselineAlpha: config.baselineAlpha ?? DEFAULT_CONFIG.baselineAlpha,
      minThresholdG: config.minThresholdG ?? DEFAULT_CONFIG.minThresholdG,
      baselineGateG: config.baselineGateG ?? DEFAULT_CONFIG.baselineGateG,
      settleMs: config.settleMs ?? DEFAULT_CONFIG.settleMs,
      calibrationMaxG: config.calibrationMaxG ?? DEFAULT_CONFIG.calibrationMaxG,
    };
    this.baseline = new BaselineTracker(() => this.config.baselineAlpha);
    this.peaks = new PeakDetector({
      debounceMs: this.config.debounceMs,
      sensitivity: this.config.sensitivity,
      minThresholdG: this.config.minThresholdG,
    });
  }

  /** Live-tune thresholds mid-stream (telemetry `thresholds` maps 1:1 onto this patch). */
  updateConfig(patch: RepDetectorConfigPatch): void {
    this.config = { ...this.config, ...patch };
    this.peaks.updateConfig({
      ...(patch.debounceMs !== undefined ? { debounceMs: patch.debounceMs } : {}),
      ...(patch.sensitivity !== undefined ? { sensitivity: patch.sensitivity } : {}),
      ...(patch.minThresholdG !== undefined ? { minThresholdG: patch.minThresholdG } : {}),
    });
  }

  getConfig(): Readonly<RepDetectorConfig> {
    return this.config;
  }

  /** Feed one IMU sample; returns a RepEvent when a rep is counted, else null. */
  ingest(sample: ImuSample): RepEvent | null {
    const mag = magnitude(sample);
    const firstSample = this.smoothedMag === null;
    this.smoothedMag = firstSample ? mag : lowPass(this.smoothedMag!, mag, this.config.smoothingAlpha);

    // Gated baseline: the slow average only follows small deviations, so rep
    // swings never drag it down (which would rebound into a phantom rep at
    // the end of a set) while slow orientation drift passes through freely.
    let baseline: number;
    if (firstSample) {
      baseline = this.baseline.update(this.smoothedMag);
    } else if (Math.abs(this.smoothedMag - this.baseline.current) <= this.config.baselineGateG) {
      baseline = this.baseline.update(this.smoothedMag);
    } else {
      baseline = this.baseline.current;
    }
    const signal = this.smoothedMag - baseline;

    // Settling guard: let the filters converge after IMU startup/reset before
    // any rep can be emitted.
    if (this.firstSampleT === null) this.firstSampleT = sample.t;
    if (sample.t - this.firstSampleT < this.config.settleMs) return null;

    const peak = this.peaks.update(signal, sample.t);
    if (!peak) return null;

    this.count += 1;
    const tempoMs = this.lastPeakT === null ? 0 : peak.t - this.lastPeakT;
    this.lastPeakT = peak.t;
    return {
      type: 'rep',
      exercise: this.config.exercise,
      count: this.count,
      tempoMs,
      rom: clamp01(peak.amplitudeG / this.config.calibrationMaxG),
      ts: peak.t,
    };
  }

  /** Feed a batch (e.g. a recorded trace); returns only the rep events. */
  ingestAll(samples: ImuSample[]): RepEvent[] {
    const events: RepEvent[] = [];
    for (const sample of samples) {
      const event = this.ingest(sample);
      if (event) events.push(event);
    }
    return events;
  }

  /** Reset counters and adaptive state (new set / new participant). */
  reset(): void {
    this.count = 0;
    this.lastPeakT = null;
    this.smoothedMag = null;
    this.firstSampleT = null;
    this.baseline.reset();
    this.peaks.reset();
  }

  getCount(): number {
    return this.count;
  }

  /** Inspect internal state (tests, dashboard debug panel). */
  getState(): {
    count: number;
    lastPeakT: number | null;
    smoothedMag: number;
    baseline: number;
    thresholdG: number;
    peakEmaG: number;
    config: Readonly<RepDetectorConfig>;
  } {
    return {
      count: this.count,
      lastPeakT: this.lastPeakT,
      smoothedMag: this.smoothedMag ?? 0,
      baseline: this.baseline.current,
      thresholdG: this.peaks.thresholdG,
      peakEmaG: this.peaks.peakEma,
      config: this.config,
    };
  }
}

export { PeakDetector } from './peakdetect';
export { classifyExercise, generateSyntheticTrace, DEFAULT_SEED } from './synth';
export { BaselineTracker, clamp01, lowPass, magnitude } from './filters';
export { mulberry32, gaussian } from './rng';
export {
  DEFAULT_CONFIG,
  EXERCISE_PRESETS,
  type AcceptedPeak,
  type Exercise,
  type ExerciseId,
  type ExercisePreset,
  type ImuSample,
  type RepDetectorConfig,
  type RepDetectorConfigPatch,
  type SyntheticTrace,
  type SyntheticTraceOptions,
} from './types';
