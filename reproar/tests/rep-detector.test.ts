import { describe, expect, it } from 'vitest';
import type { RepEvent } from '@/lib/types';
import slowConsistent from '../device/traces/slow-consistent.json';
import steady from '../device/traces/steady.json';
import fastShallow from '../device/traces/fast-shallow.json';
import {
  DEFAULT_CONFIG,
  EXERCISE_PRESETS,
  RepDetector,
  classifyExercise,
  generateSyntheticTrace,
  gaussian,
  mulberry32,
  type ImuSample,
} from '@/lib/rep-detector';

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

interface TraceFixture {
  name: string;
  reps: number;
  tempoMs: number;
  rom: number;
  samples: ImuSample[];
}

const FIXTURES: TraceFixture[] = [
  { name: 'slow-consistent', reps: 12, tempoMs: 2600, rom: 0.75, samples: slowConsistent.samples },
  { name: 'steady', reps: 16, tempoMs: 2000, rom: 0.8, samples: steady.samples },
  { name: 'fast-shallow', reps: 18, tempoMs: 1500, rom: 0.55, samples: fastShallow.samples },
];

function runDetector(samples: ImuSample[], config = {}): RepEvent[] {
  return new RepDetector({ exercise: 'squat', ...config }).ingestAll(samples);
}

describe('rep detection on the Phase-7 calibration fixtures', () => {
  // PRD G1: >=90% count accuracy. On synthetic traces the bar is effectively
  // 100% — every rep, and no phantom reps.
  for (const fixture of FIXTURES) {
    describe(fixture.name, () => {
      const events = runDetector(fixture.samples);

      it(`counts exactly ${fixture.reps} reps`, () => {
        expect(events).toHaveLength(fixture.reps);
        expect(events.map((e) => e.count)).toEqual(
          Array.from({ length: fixture.reps }, (_, i) => i + 1),
        );
      });

      it(`average tempo within 5% of the ${fixture.tempoMs}ms target`, () => {
        const tempos = events.slice(1).map((e) => e.tempoMs);
        expect(Math.abs(mean(tempos) - fixture.tempoMs) / fixture.tempoMs).toBeLessThanOrEqual(0.05);
      });

      it('emits well-formed RepEvents', () => {
        for (const e of events) {
          expect(e.type).toBe('rep');
          expect(e.exercise).toBe('squat');
          expect(e.ts).toEqual(expect.any(Number));
          expect(e.rom).toBeGreaterThan(0);
          expect(e.rom).toBeLessThanOrEqual(1);
        }
        // first rep has no predecessor — tempoMs is 0 by contract
        expect(events[0].tempoMs).toBe(0);
      });
    });
  }

  it('rom is monotonically sane: fast-shallow reads lower than steady', () => {
    const shallowRom = mean(runDetector(fastShallow.samples).map((e) => e.rom));
    const steadyRom = mean(runDetector(steady.samples).map((e) => e.rom));
    expect(shallowRom).toBeLessThan(steadyRom - 0.1);
    expect(steadyRom).toBeGreaterThan(0.7);
    expect(steadyRom).toBeLessThan(0.95);
  });
});

describe('debounce window', () => {
  // A "shoulder" — a second, smaller thrust 120ms after each main peak, with a
  // real dip below the exit threshold in between. Both excursions clear the
  // dynamic threshold on their own; only the 350ms debounce window keeps the
  // shoulder from double-counting. (A sine's own shoulder rides ON the main
  // lobe and merges with it — this crafted bump pair is what actually
  // exercises the window.)
  function shoulderRippleTrace(repCount: number): ImuSample[] {
    const rng = mulberry32(11);
    const noise = 0.03;
    const bump = (t: number, center: number, amp: number, sigma: number) =>
      amp * Math.exp(-(((t - center) / sigma) ** 2));
    const samples: ImuSample[] = [];
    for (let t = 0; t <= 1000 + repCount * 2000 + 500; t += 20) {
      let signal = 0;
      for (let k = 0; k < repCount; k++) {
        const c = 1500 + k * 2000;
        signal += bump(t, c, 0.4, 35); // main peak
        signal -= bump(t, c + 60, 0.2, 20); // deceleration dip between thrusts
        signal += bump(t, c + 120, 0.25, 35); // shoulder 120ms later, still above threshold
      }
      samples.push({
        t,
        ax: gaussian(rng) * noise,
        ay: gaussian(rng) * noise,
        az: 1 + signal + gaussian(rng) * noise,
      });
    }
    return samples;
  }

  it('does not double-count sub-debounce shoulder ripples', () => {
    expect(runDetector(shoulderRippleTrace(10))).toHaveLength(10);
  });

  it('positive control: with a 100ms window the shoulders DO count (they are real excursions)', () => {
    const events = runDetector(shoulderRippleTrace(10), { debounceMs: 100 });
    expect(events).toHaveLength(20);
    expect(events[1].tempoMs).toBeGreaterThanOrEqual(100); // peak-to-peak, shoulder included
  });

  it('live-tuning debounce mid-stream changes what is accepted', () => {
    // Six peaks 300ms apart: debounce 350 accepts every other peak.
    const bump = (t: number): ImuSample[] =>
      Array.from({ length: 11 }, (_, i) => {
        const x = -100 + i * 20;
        return { t: t + x, ax: 0, ay: 0, az: 1 + 0.4 * Math.exp(-((x / 45) ** 2)) };
      });
    const quiet = (t: number): ImuSample => ({ t, ax: 0, ay: 0, az: 1 });

    const detector = new RepDetector({ exercise: 'squat', debounceMs: 350, settleMs: 0 });
    const feed = (from: number, to: number) => {
      for (let p = from; p < to; p++) {
        for (const s of bump(1000 + p * 300)) detector.ingest(s);
        detector.ingest(quiet(1150 + (to - 1) * 300)); // settle so the excursion confirms
      }
    };
    feed(0, 6);
    expect(detector.getCount()).toBe(3);

    detector.updateConfig({ debounceMs: 250 }); // telemetry `thresholds` lands here
    feed(6, 12);
    expect(detector.getCount()).toBe(9);
  });
});

describe('adaptive baseline and threshold', () => {
  it('ignores 5s of slow baseline drift before the set', () => {
    const rng = mulberry32(42);
    const samples: ImuSample[] = [];
    // device slowly tilts +0.3g over 5s, then 8 clean reps on the new orientation
    for (let t = 0; t <= 5000; t += 20) {
      samples.push({
        t,
        ax: gaussian(rng) * 0.03,
        ay: gaussian(rng) * 0.03,
        az: 1 + 0.3 * (t / 5000) + gaussian(rng) * 0.03,
      });
    }
    const amplitudeG = 0.8 * DEFAULT_CONFIG.calibrationMaxG;
    for (let k = 0; k < 8; k++) {
      for (let j = 0; j < 100; j++) {
        const t = 5000 + k * 2000 + j * 20;
        samples.push({
          t,
          ax: gaussian(rng) * 0.03,
          ay: gaussian(rng) * 0.03,
          az: 1.3 + amplitudeG * Math.sin((2 * Math.PI * (t - 5000)) / 2000) + gaussian(rng) * 0.03,
        });
      }
    }
    expect(runDetector(samples)).toHaveLength(8);
  });

  it('threshold adapts down when the user switches to smaller-amplitude reps', () => {
    const bump = (center: number, amp: number): ImuSample[] =>
      Array.from({ length: 21 }, (_, i) => {
        const t = center - 200 + i * 20;
        return { t, ax: 0, ay: 0, az: 1 + amp * Math.exp(-(((t - center) / 90) ** 2)) };
      });
    const detector = new RepDetector({ exercise: 'squat', debounceMs: 500, settleMs: 0 });
    for (let k = 0; k < 4; k++) for (const s of bump(1000 + k * 1000, 0.4)) detector.ingest(s);
    const thresholdAfterBig = detector.getState().thresholdG;

    for (let k = 4; k < 8; k++) for (const s of bump(6000 + (k - 4) * 1000, 0.2)) detector.ingest(s);
    const thresholdAfterSmall = detector.getState().thresholdG;

    expect(detector.getCount()).toBe(8); // small reps still counted — adaptivity works
    expect(thresholdAfterSmall).toBeLessThan(thresholdAfterBig);
    expect(thresholdAfterBig).toBeGreaterThan(DEFAULT_CONFIG.minThresholdG);
  });
});

describe('exercise presets and config', () => {
  it('applies the per-exercise debounce presets', () => {
    expect(new RepDetector({ exercise: 'squat' }).getConfig().debounceMs).toBe(350);
    expect(new RepDetector({ exercise: 'curl' }).getConfig().debounceMs).toBe(500);
    expect(new RepDetector({ exercise: 'row' }).getConfig().debounceMs).toBe(600);
    expect(EXERCISE_PRESETS.curl.targetTempoMs).toBe(2500);
  });

  it('explicit config overrides the preset', () => {
    expect(new RepDetector({ exercise: 'squat', debounceMs: 900 }).getConfig().debounceMs).toBe(900);
  });

  it('reports live-tunable thresholds in getState()', () => {
    const detector = new RepDetector({ exercise: 'squat' });
    detector.updateConfig({ sensitivity: 0.9, debounceMs: 700 });
    const state = detector.getState();
    expect(state.config.sensitivity).toBe(0.9);
    expect(state.config.debounceMs).toBe(700);
    expect(state.thresholdG).toBeGreaterThan(0);
  });
});

describe('synthetic trace generator', () => {
  it('is deterministic for a fixed seed', () => {
    const a = generateSyntheticTrace('squat', 5, 2000, 0.8, 0.05, { seed: 99 });
    const b = generateSyntheticTrace('squat', 5, 2000, 0.8, 0.05, { seed: 99 });
    expect(a.samples).toEqual(b.samples);
  });

  it('differs across seeds', () => {
    const a = generateSyntheticTrace('squat', 5, 2000, 0.8, 0.05, { seed: 1 });
    const b = generateSyntheticTrace('squat', 5, 2000, 0.8, 0.05, { seed: 2 });
    expect(a.samples).not.toEqual(b.samples);
  });

  it('samples a 50Hz stream covering warmup + reps + cooldown', () => {
    const trace = generateSyntheticTrace('squat', 12, 2600, 0.75, 0.03, { seed: 101 });
    expect(trace.sampleRateHz).toBe(50);
    expect(trace.samples.length).toBe(Math.round(((1000 + 12 * 2600 + 800) / 1000) * 50) + 1);
  });
});

describe('classifyExercise (documented stub)', () => {
  it('has a stable signature and fails loudly until implemented', () => {
    expect(() => classifyExercise([])).toThrow(/not implemented/);
  });
});
