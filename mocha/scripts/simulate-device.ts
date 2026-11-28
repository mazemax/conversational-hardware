/**
 * Mocha bench simulator — stands in for the ESP-Mosaico when hardware isn't
 * on the desk. Emits the same telemetry contract the firmware speaks:
 *
 *   pnpm sim -- --url http://localhost:3000 --cycles 3 [--session <id>]
 *   pnpm sim -- --jostle        # sub-threshold noise, zero cycle events
 *   pnpm sim -- --state         # one state message with thresholds
 *
 * HONESTY (PRD F-B10): every message this script sends carries
 * inputSource: 'simulator' — always, no flag to override. Simulated events
 * must never be presented as live hardware input.
 *
 * A tilt profile is ~10Hz orientation samples (ramp up → stability hold →
 * ramp back) followed by exactly one cycle event per completed tilt, with a
 * monotonic seq — the same shape the real recognition pipeline produces.
 */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

export interface SimOptions {
  url: string;
  cycles: number;
  session?: string;
  jostle: boolean;
  state: boolean;
  tiltDeg: number;
  hz: number;
}

export const SIM_USAGE = `Usage: pnpm sim -- [options]
  --url <url>       Base URL of the Mocha app (default http://localhost:3000)
  --cycles <n>      Number of tilt-and-return cycles to emit (default 3)
  --session <id>    Route telemetry to this session (default: current session)
  --jostle          Send sub-threshold orientation noise, zero cycle events
  --state           Send one device state message (thresholds) and exit
  --tilt <deg>      Peak tilt of each cycle (default 32)
  --hz <n>          Orientation sample rate (default 10)`;

export function parseArgs(argv: string[]): SimOptions {
  const options: SimOptions = {
    url: 'http://localhost:3000',
    cycles: 3,
    jostle: false,
    state: false,
    tiltDeg: 32,
    hz: 10,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    // pnpm forwards the `--` separator verbatim — skip it.
    if (arg === '--') continue;
    switch (arg) {
      case '--url':
        options.url = requireValue(argv, ++i, '--url');
        break;
      case '--cycles':
        options.cycles = parsePositiveInt(requireValue(argv, ++i, '--cycles'), '--cycles');
        break;
      case '--session':
        options.session = requireValue(argv, ++i, '--session');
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
// Profiles (pure, testable)
// ---------------------------------------------------------------------------

export interface OrientationMessage {
  type: 'orientation';
  pitchDeg: number;
  rollDeg: number;
  ts: number;
  inputSource: 'simulator';
}

export interface CycleMessage {
  type: 'cycle';
  seq: number;
  tiltDeg: number;
  durationMs: number;
  ts: number;
  inputSource: 'simulator';
}

export interface StateMessage {
  type: 'state';
  ts: number;
  inputSource: 'simulator';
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

export type SimMessage = OrientationMessage | CycleMessage | StateMessage;

const RAMP_MS = 600;
const HOLD_MS = 300;
const RETURN_MS = 600;
const GAP_MS = 400;

/** Realistic tilt-and-return: ramp to peak, stability hold, ramp home —
 * then exactly one cycle event at return-to-neutral. */
export function buildTiltProfile(options: {
  cycles: number;
  tiltDeg: number;
  hz: number;
  startTs: number;
  seqStart?: number;
}): SimMessage[] {
  const { cycles, tiltDeg, hz, startTs } = options;
  const seqStart = options.seqStart ?? 1;
  const stepMs = 1000 / hz;
  const messages: SimMessage[] = [];
  let t = startTs;

  for (let cycle = 0; cycle < cycles; cycle += 1) {
    const cycleStart = t;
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
          inputSource: 'simulator',
        });
        t += stepMs;
      }
    }

    messages.push({
      type: 'cycle',
      seq: seqStart + cycle,
      tiltDeg,
      durationMs: t - cycleStart,
      ts: t,
      inputSource: 'simulator',
    });

    // Neutral gap between cycles (also clears the server refractory window).
    const gapSamples = Math.round(GAP_MS / stepMs);
    for (let s = 0; s < gapSamples; s += 1) {
      messages.push({
        type: 'orientation',
        pitchDeg: round1(wobble(t)),
        rollDeg: round1(wobble(t + 1)),
        ts: t,
        inputSource: 'simulator',
      });
      t += stepMs;
    }
  }

  return messages;
}

/** Sub-threshold noise: fidgeting that must NEVER produce a cycle event. */
export function buildJostleProfile(options: {
  durationMs: number;
  hz: number;
  startTs: number;
}): OrientationMessage[] {
  const stepMs = 1000 / options.hz;
  const count = Math.round(options.durationMs / stepMs);
  const messages: OrientationMessage[] = [];
  for (let i = 0; i < count; i += 1) {
    const ts = options.startTs + i * stepMs;
    messages.push({
      type: 'orientation',
      // ±8° — well under the ~30° recognition threshold.
      pitchDeg: round1(Math.sin(i * 1.7) * 8),
      rollDeg: round1(Math.cos(i * 2.3) * 8),
      ts,
      inputSource: 'simulator',
    });
  }
  return messages;
}

export function buildStateMessage(startTs: number, tiltDeg: number): StateMessage {
  return {
    type: 'state',
    ts: startTs,
    inputSource: 'simulator',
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

  if (options.state) {
    const message = buildStateMessage(startTs, options.tiltDeg);
    console.log(`→ state thresholds tilt=${message.thresholds.tiltDeg}° refractory=${message.thresholds.refractoryMs}ms`);
    const ok = await post(url, options.session, message);
    process.exit(ok ? 0 : 1);
  }

  const messages = options.jostle
    ? buildJostleProfile({ durationMs: 5000, hz: options.hz, startTs })
    : buildTiltProfile({
        cycles: options.cycles,
        tiltDeg: options.tiltDeg,
        hz: options.hz,
        startTs,
      });

  console.log(
    options.jostle
      ? `Simulating jostle: ${messages.length} orientation samples, zero cycles → ${url}`
      : `Simulating ${options.cycles} tilt-and-return cycle(s) → ${url}${options.session ? ` (session ${options.session})` : ' (current session)'}`,
  );

  const stepMs = 1000 / options.hz;
  let failures = 0;
  for (const message of messages) {
    const ok = await post(url, options.session, message);
    if (!ok) failures += 1;
    if (message.type === 'cycle') {
      console.log(`→ cycle seq=${message.seq} tilt=${message.tiltDeg}° duration=${Math.round(message.durationMs)}ms`);
    }
    // Real-time pacing (~10Hz) so server-side refractory windows see honest
    // spacing and the tilt gauge animates like the real device.
    await sleep(message.type === 'cycle' ? 0 : stepMs);
  }

  const cycles = messages.filter((m) => m.type === 'cycle').length;
  console.log(`Done: ${messages.length} messages, ${cycles} cycle event(s), ${failures} failure(s).`);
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
