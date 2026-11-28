/**
 * Mocha bench simulator — stands in for the ESP-Mosaico when hardware isn't
 * on the desk. By default every message carries input_source: 'simulator',
 * so the UI's honesty layer (PRD §8/F-W7) shows the amber SIMULATOR badge
 * and the full server loop — validation, mode match, seq monotonicity,
 * refractory, triggers — is still exercised end-to-end.
 *
 * `--as-live` switches the stream to input_source: 'live' to emulate the
 * device wire protocol exactly (for protocol-compatibility testing). That
 * stream lights the LIVE DEVICE badge: never present it in front of judges.
 *
 *   pnpm sim -- --url http://localhost:3000 --mode explore --count 3
 *   pnpm sim -- --mode tilt --count 3      # tilt-and-return cycles
 *   pnpm sim -- --jostle                   # sub-threshold noise, zero events
 *   pnpm sim -- --state                    # one state message with thresholds
 *   pnpm sim -- --as-live                  # emulate the device wire protocol
 *
 * Explore mode emits realistic movement bouts: a walk phase (orientation
 * wobble above threshold for ≥ EXPLORE_HOLD_MS), a stillness exit
 * (EXPLORE_STILL_MS), then exactly one movement event with
 * meta.durationMs — with EXPLORE_REFRACTORY_MS of stillness between bouts.
 * Tilt mode emits the proven ramp → stability-hold → return profile with one
 * movement event (meta.tiltDeg) per tilt. Both share one monotonic seq.
 */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import {
  EXPLORE_HOLD_MS,
  EXPLORE_REFRACTORY_MS,
  EXPLORE_STILL_MS,
} from '@/lib/constants';
import type { InputSource, InteractionMode } from '@/lib/types';

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

export interface SimOptions {
  url: string;
  mode: InteractionMode;
  count: number;
  session?: string;
  jostle: boolean;
  state: boolean;
  tiltDeg: number;
  hz: number;
  source: InputSource;
  /** First seq to emit — bump when re-running against the same session (F-D8). */
  seqStart?: number;
}

export const SIM_USAGE = `Usage: pnpm sim -- [options]
  --url <url>       Base URL of the Mocha app (default http://localhost:3000)
  --mode <mode>     Interaction mode to simulate: explore | tilt (default explore)
  --count <n>       Number of movement bouts/tilts to emit (default 3)
  --session <id>    Route telemetry to this session (default: current session)
  --seq-start <n>   First seq to emit (default 1) — bump above the last seq
                    the session already saw, or the engine rejects replays
  --jostle          Send sub-threshold orientation noise, zero movement events
  --state           Send one device state message (thresholds) and exit
  --tilt <deg>      Peak tilt of each tilt cycle (default 32)
  --hz <n>          Orientation sample rate (default 10)
  --as-live         Tag every message input_source: 'live' (device wire
                    protocol emulation — never present this as real hardware)`;

export function parseArgs(argv: string[]): SimOptions {
  const options: SimOptions = {
    url: 'http://localhost:3000',
    mode: 'explore',
    count: 3,
    jostle: false,
    state: false,
    tiltDeg: 32,
    hz: 10,
    source: 'simulator',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    // pnpm forwards the `--` separator verbatim — skip it.
    if (arg === '--') continue;
    switch (arg) {
      case '--url':
        options.url = requireValue(argv, ++i, '--url');
        break;
      case '--mode':
        options.mode = parseMode(requireValue(argv, ++i, '--mode'));
        break;
      case '--count':
        options.count = parsePositiveInt(requireValue(argv, ++i, '--count'), '--count');
        break;
      case '--session':
        options.session = requireValue(argv, ++i, '--session');
        break;
      case '--seq-start':
        options.seqStart = parsePositiveInt(requireValue(argv, ++i, '--seq-start'), '--seq-start');
        break;
      case '--jostle':
        options.jostle = true;
        break;
      case '--state':
        options.state = true;
        break;
      case '--tilt':
        options.tiltDeg = parsePositiveInt(requireValue(argv, ++i, '--tilt'), '--tilt');
        break;
      case '--hz':
        options.hz = parsePositiveInt(requireValue(argv, ++i, '--hz'), '--hz');
        break;
      case '--as-live':
        options.source = 'live';
        break;
      case '--help':
      case '-h':
        console.log(SIM_USAGE);
        process.exit(0);
      default:
        throw new Error(`Unknown argument: ${arg}\n${SIM_USAGE}`);
    }
  }
  return options;
}

function parseMode(value: string): InteractionMode {
  if (value !== 'explore' && value !== 'tilt') {
    throw new Error(`--mode must be "explore" or "tilt", got: ${value}\n${SIM_USAGE}`);
  }
  return value;
}

function requireValue(argv: string[], index: number, flag: string): string {
  const value = argv[index];
  if (value === undefined || value.startsWith('--')) {
    throw new Error(`${flag} requires a value\n${SIM_USAGE}`);
  }
  return value;
}

function parsePositiveInt(value: string, flag: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${flag} must be a positive integer, got: ${value}`);
  }
  return parsed;
}

// ---------------------------------------------------------------------------
// Messages (the device wire protocol)
// ---------------------------------------------------------------------------

export interface OrientationMessage {
  type: 'orientation';
  pitchDeg: number;
  rollDeg: number;
  ts: number;
  inputSource: InputSource;
}

export interface MovementMessage {
  type: 'movement';
  seq: number;
  mode: InteractionMode;
  ts: number;
  inputSource: InputSource;
  meta: { durationMs: number; tiltDeg?: number };
}

export interface StateMessage {
  type: 'state';
  ts: number;
  inputSource: InputSource;
  audioPath: 'web';
  wifiRssi: number;
  batteryPct: number;
  thresholds: {
    tiltDeg: number;
    stabilityMs: number;
    returnMs: number;
    refractoryMs: number;
  };
}

export type SimMessage = OrientationMessage | MovementMessage | StateMessage;

// ---------------------------------------------------------------------------
// Profiles (pure, testable)
// ---------------------------------------------------------------------------

const RAMP_MS = 600;
const HOLD_MS = 300;
const RETURN_MS = 600;
const GAP_MS = 400;

/** A walk stays above threshold a little past the hold window, then exits
 * through a full stillness window — the shape the firmware detector emits. */
const WALK_MS = EXPLORE_HOLD_MS + 500;

/** Deterministic walking sway: gait-frequency oscillation well above the
 * jostle noise floor (±8°), plus small hand tremor. */
function gaitPitch(sample: number): number {
  return Math.sin(sample * 0.9) * 11;
}

function gaitRoll(sample: number): number {
  return Math.cos(sample * 0.7) * 9;
}

/**
 * Explore mode: per bout — WALK_MS of walking sway, EXPLORE_STILL_MS of
 * stillness, then exactly one movement event (meta.durationMs = bout length),
 * then EXPLORE_REFRACTORY_MS of stillness before the next bout. One monotonic
 * seq across all bouts, mirroring F-D8 resync safety.
 */
export function buildExploreProfile(options: {
  count: number;
  hz: number;
  startTs: number;
  seqStart?: number;
  walkMs?: number;
  refractoryMs?: number;
  source?: InputSource;
}): SimMessage[] {
  const { count, hz, startTs } = options;
  const seqStart = options.seqStart ?? 1;
  const walkMs = options.walkMs ?? WALK_MS;
  const refractoryMs = options.refractoryMs ?? EXPLORE_REFRACTORY_MS;
  const source = options.source ?? 'simulator';
  const stepMs = 1000 / hz;
  const messages: SimMessage[] = [];
  let t = startTs;

  for (let bout = 0; bout < count; bout += 1) {
    const walkSamples = Math.max(1, Math.round(walkMs / stepMs));
    const stillSamples = Math.max(1, Math.round(EXPLORE_STILL_MS / stepMs));
    let sample = 0;
    for (let s = 0; s < walkSamples; s += 1, sample += 1) {
      messages.push({
        type: 'orientation',
        pitchDeg: round1(gaitPitch(sample)),
        rollDeg: round1(gaitRoll(sample)),
        ts: t,
        inputSource: source,
      });
      t += stepMs;
    }
    for (let s = 0; s < stillSamples; s += 1, sample += 1) {
      messages.push({
        type: 'orientation',
        pitchDeg: round1(wobble(t)),
        rollDeg: round1(wobble(t + 1)),
        ts: t,
        inputSource: source,
      });
      t += stepMs;
    }

    messages.push({
      type: 'movement',
      seq: seqStart + bout,
      mode: 'explore',
      ts: t,
      inputSource: source,
      meta: { durationMs: walkMs },
    });

    // Refractory: the detector rests before the next bout can count.
    if (bout < count - 1) {
      const restSamples = Math.max(1, Math.round(refractoryMs / stepMs));
      for (let s = 0; s < restSamples; s += 1) {
        messages.push({
          type: 'orientation',
          pitchDeg: round1(wobble(t)),
          rollDeg: round1(wobble(t + 1)),
          ts: t,
          inputSource: source,
        });
        t += stepMs;
      }
    }
  }

  return messages;
}

/** Realistic tilt-and-return: ramp to peak, stability hold, ramp home —
 * then exactly one movement event at return-to-neutral. */
export function buildTiltProfile(options: {
  count: number;
  tiltDeg: number;
  hz: number;
  startTs: number;
  seqStart?: number;
  source?: InputSource;
}): SimMessage[] {
  const { count, tiltDeg, hz, startTs } = options;
  const seqStart = options.seqStart ?? 1;
  const source = options.source ?? 'simulator';
  const stepMs = 1000 / hz;
  const messages: SimMessage[] = [];
  let t = startTs;

  for (let tilt = 0; tilt < count; tilt += 1) {
    const tiltStart = t;
    const phases: Array<{ durationMs: number; pitchAt: (frac: number) => number }> = [
      { durationMs: RAMP_MS, pitchAt: (f) => tiltDeg * f },
      { durationMs: HOLD_MS, pitchAt: () => tiltDeg },
      { durationMs: RETURN_MS, pitchAt: (f) => tiltDeg * (1 - f) },
    ];

    for (const phase of phases) {
      const samples = Math.max(1, Math.round(phase.durationMs / stepMs));
      for (let s = 0; s < samples; s += 1) {
        messages.push({
          type: 'orientation',
          pitchDeg: round1(phase.pitchAt(s / samples)),
          rollDeg: round1(wobble(t)),
          ts: t,
          inputSource: source,
        });
        t += stepMs;
      }
    }

    messages.push({
      type: 'movement',
      seq: seqStart + tilt,
      mode: 'tilt',
      ts: t,
      inputSource: source,
      meta: { durationMs: t - tiltStart, tiltDeg },
    });

    // Neutral gap between tilts (also clears the server refractory window).
    if (tilt < count - 1) {
      const gapSamples = Math.max(1, Math.round(GAP_MS / stepMs));
      for (let s = 0; s < gapSamples; s += 1) {
        messages.push({
          type: 'orientation',
          pitchDeg: round1(wobble(t)),
          rollDeg: round1(wobble(t + 1)),
          ts: t,
          inputSource: source,
        });
        t += stepMs;
      }
    }
  }

  return messages;
}

/** Sub-threshold noise: fidgeting that must NEVER produce a movement event. */
export function buildJostleProfile(options: {
  durationMs: number;
  hz: number;
  startTs: number;
  source?: InputSource;
}): OrientationMessage[] {
  const stepMs = 1000 / options.hz;
  const count = Math.round(options.durationMs / stepMs);
  const source = options.source ?? 'simulator';
  const messages: OrientationMessage[] = [];
  for (let i = 0; i < count; i += 1) {
    const ts = options.startTs + i * stepMs;
    messages.push({
      type: 'orientation',
      // ±8° — well under the ~30° recognition threshold.
      pitchDeg: round1(Math.sin(i * 1.7) * 8),
      rollDeg: round1(Math.cos(i * 2.3) * 8),
      ts,
      inputSource: source,
    });
  }
  return messages;
}

export function buildStateMessage(
  startTs: number,
  tiltDeg: number,
  source: InputSource = 'simulator',
): StateMessage {
  return {
    type: 'state',
    ts: startTs,
    inputSource: source,
    audioPath: 'web',
    wifiRssi: -55,
    batteryPct: 87,
    thresholds: {
      tiltDeg,
      stabilityMs: HOLD_MS,
      returnMs: 2000,
      refractoryMs: 1500,
    },
  };
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Small deterministic hand-tremor so the gauge doesn't look frozen. */
function wobble(t: number): number {
  return Math.sin(t / 180) * 1.5;
}

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function post(url: string, session: string | undefined, message: SimMessage): Promise<boolean> {
  const body = session ? { ...message, sessionId: session } : message;
  try {
    const res = await fetch(`${url}/api/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      console.error(`  ✗ ${message.type} → HTTP ${res.status} ${text}`);
      return false;
    }
    return true;
  } catch (error) {
    console.error(
      `  ✗ ${message.type} → ${error instanceof Error ? error.message : String(error)}`,
    );
    return false;
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const url = options.url.replace(/\/+$/, '');
  const startTs = Date.now();

  if (options.source === 'live') {
    console.warn(
      '⚠ --as-live: this stream is tagged input_source "live" and will light the LIVE DEVICE badge. Bench/protocol testing only — NEVER present it as real hardware (PRD §8/F-W7).',
    );
  }

  if (options.state) {
    const message = buildStateMessage(startTs, options.tiltDeg, options.source);
    console.log(`→ state thresholds tilt=${message.thresholds.tiltDeg}° refractory=${message.thresholds.refractoryMs}ms`);
    const ok = await post(url, options.session, message);
    process.exit(ok ? 0 : 1);
  }

  const messages = options.jostle
    ? buildJostleProfile({ durationMs: 5000, hz: options.hz, startTs, source: options.source })
    : options.mode === 'explore'
      ? buildExploreProfile({ count: options.count, hz: options.hz, startTs, source: options.source, seqStart: options.seqStart })
      : buildTiltProfile({
          count: options.count,
          tiltDeg: options.tiltDeg,
          hz: options.hz,
          startTs,
          source: options.source,
          seqStart: options.seqStart,
        });

  console.log(
    options.jostle
      ? `Simulating jostle: ${messages.length} orientation samples, zero movement events → ${url}`
      : options.mode === 'explore'
        ? `Simulating ${options.count} explore walk bout(s) → ${url}${options.session ? ` (session ${options.session})` : ' (current session)'}`
        : `Simulating ${options.count} tilt-and-return movement(s) → ${url}${options.session ? ` (session ${options.session})` : ' (current session)'}`,
  );

  const stepMs = 1000 / options.hz;
  let failures = 0;
  for (const message of messages) {
    const ok = await post(url, options.session, message);
    if (!ok) failures += 1;
    if (message.type === 'movement') {
      const meta = message.meta.tiltDeg !== undefined
        ? ` tilt=${message.meta.tiltDeg}°`
        : '';
      console.log(`→ movement seq=${message.seq} mode=${message.mode} duration=${Math.round(message.meta.durationMs)}ms${meta}`);
    }
    // Real-time pacing (~10Hz) so server-side refractory windows see honest
    // spacing and the movement gauge animates like the real device.
    await sleep(message.type === 'movement' ? 0 : stepMs);
  }

  const movements = messages.filter((m) => m.type === 'movement').length;
  console.log(`Done: ${messages.length} messages, ${movements} movement event(s), ${failures} failure(s).`);
  process.exit(failures > 0 ? 1 : 0);
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(fs.realpathSync(entry)).href;
  } catch {
    return false;
  }
}

if (isMainModule()) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
