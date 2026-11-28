/**
 * Adaptive peak detector with debounce (F-D2 core).
 *
 * A rep is a local peak of the baseline-deviated signal whose amplitude clears
 * a dynamic threshold, confirmed on the descent, with a minimum interval
 * (debounce) between accepted reps so sub-debounce wiggles never double-count.
 *
 * The dynamic threshold adapts to recent accepted peak amplitudes (EMA), so it
 * tracks how hard the user is actually moving; `sensitivity` (0..1) scales it
 * inversely and `minThresholdG` is an absolute floor.
 */

import type { AcceptedPeak } from './types';

export interface PeakDetectorLiveConfig {
  debounceMs: number;
  /** 0..1, higher = more sensitive. */
  sensitivity: number;
  minThresholdG: number;
}

/** Prior for the peak-amplitude EMA before any rep has been accepted (g). */
const PEAK_EMA_PRIOR_G = 0.3;
/** EMA blend for accepted peak amplitudes. */
const PEAK_EMA_ALPHA = 0.3;
/** EMA blend for the noise-floor estimate (positive sub-threshold excursions). */
const NOISE_EMA_ALPHA = 0.02;
/** Noise floor prior before any data (g). */
const NOISE_EMA_PRIOR_G = 0.01;
/** The threshold is kept at least this multiple above the noise floor. */
const NOISE_FLOOR_MULT = 6;
/** Exit hysteresis: an excursion must fall below threshold × this to confirm. */
const EXIT_RATIO = 0.5;
/** Minimum consecutive above-threshold samples (anti single-blip) at 50Hz. */
const MIN_ABOVE_SAMPLES = 3;
/** Threshold multiplier at sensitivity 0 (most strict). */
const FACTOR_AT_ZERO = 0.6;
/** Threshold multiplier at sensitivity 1 (most loose). */
const FACTOR_AT_ONE = 0.15;

export class PeakDetector {
  private peakEmaG = PEAK_EMA_PRIOR_G;
  private noiseEmaG = NOISE_EMA_PRIOR_G;
  private lastAcceptedT: number | null = null;
  private above = false;
  private aboveSamples = 0;
  private candidateAmp = 0;
  private candidateT = 0;

  constructor(private live: PeakDetectorLiveConfig) {}

  /** Live-tune the window (PRD §11: thresholds tunable mid-demo over telemetry). */
  updateConfig(patch: Partial<PeakDetectorLiveConfig>): void {
    this.live = { ...this.live, ...patch };
  }

  get config(): Readonly<PeakDetectorLiveConfig> {
    return this.live;
  }

  /**
   * Current dynamic threshold in g — the maximum of:
   *  - an absolute floor (minThresholdG), and
   *  - a sensitivity-scaled fraction of the recent accepted-peak EMA, and
   *  - a noise-floor guard (NOISE_FLOOR_MULT × sub-threshold noise EMA), so
   *    noisy traces can't free-run into phantom reps.
   */
  get thresholdG(): number {
    const factor = FACTOR_AT_ZERO + (FACTOR_AT_ONE - FACTOR_AT_ZERO) * this.clampSensitivity();
    return Math.max(
      this.live.minThresholdG,
      factor * this.peakEmaG,
      NOISE_FLOOR_MULT * this.noiseEmaG,
    );
  }

  /** Feed one baseline-deviated signal sample. Returns a peak when a rep is accepted. */
  update(signalG: number, t: number): AcceptedPeak | null {
    // Track the noise floor from small positive excursions in a FIXED narrow
    // band (independent of the adaptive threshold — tying it to the threshold
    // creates a runaway where a rising threshold widens the band and pumps the
    // estimate). Sine flanks pass through briefly; negative lobes are excluded.
    const noiseBandG = this.live.minThresholdG * 1.5;
    if (signalG >= 0 && signalG <= noiseBandG) {
      this.noiseEmaG = this.noiseEmaG + NOISE_EMA_ALPHA * (signalG - this.noiseEmaG);
    }

    const entryThreshold = this.thresholdG;
    const exitThreshold = entryThreshold * EXIT_RATIO;

    if (signalG > entryThreshold) {
      if (!this.above) {
        this.above = true;
        this.aboveSamples = 1;
        this.candidateAmp = signalG;
        this.candidateT = t;
      } else {
        this.aboveSamples += 1;
        if (signalG > this.candidateAmp) {
          this.candidateAmp = signalG;
          this.candidateT = t;
        }
      }
      return null;
    }

    if (!this.above) return null;
    if (signalG > exitThreshold) return null; // hysteresis — flank wobble, stay armed

    // Confirmed descent below the exit level.
    this.above = false;
    if (this.aboveSamples < MIN_ABOVE_SAMPLES) {
      return null; // single-sample blip, not a rep
    }
    const peak: AcceptedPeak = { t: this.candidateT, amplitudeG: this.candidateAmp };
    this.candidateAmp = 0;
    this.aboveSamples = 0;

    if (this.lastAcceptedT !== null && peak.t - this.lastAcceptedT < this.live.debounceMs) {
      return null; // sub-debounce wiggle — swallowed by the window
    }
    this.lastAcceptedT = peak.t;
    this.peakEmaG =
      this.peakEmaG + PEAK_EMA_ALPHA * (peak.amplitudeG - this.peakEmaG);
    return peak;
  }

  get lastAcceptedAt(): number | null {
    return this.lastAcceptedT;
  }

  get peakEma(): number {
    return this.peakEmaG;
  }

  reset(): void {
    this.peakEmaG = PEAK_EMA_PRIOR_G;
    this.noiseEmaG = NOISE_EMA_PRIOR_G;
    this.lastAcceptedT = null;
    this.above = false;
    this.aboveSamples = 0;
    this.candidateAmp = 0;
  }

  get noiseEma(): number {
    return this.noiseEmaG;
  }

  private clampSensitivity(): number {
    const s = this.live.sensitivity;
    return s < 0 ? 0 : s > 1 ? 1 : s;
  }
}
