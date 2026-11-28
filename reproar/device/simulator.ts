/**
 * RepRoar device simulator (implementation plan, Phase 4).
 *
 * A Node-runnable TypeScript script that plays the role of the ESP-Mosaico
 * firmware on a laptop: it generates a synthetic IMU trace, runs it through
 * the on-device rep-detection engine (RepDetector), and streams the resulting
 * rep + state telemetry to the Next.js ingest endpoint (POST /api/telemetry)
 * in real time (scaled by --speed for demos/tests).
 *
 * Run it with tsx (no build step):
 *   pnpm dlx tsx device/simulator.ts --sessionId <id> [--url http://localhost:3000]
 *     [--exercise squat] [--reps 20] [--tempo 2000] [--rom 0.8] [--noise 0.05]
 *     [--speed 1] [--offline-drill]
 *
 * The rep/state wire shapes follow the Phase-4 telemetry protocol:
 *   { "sessionId", "type": "rep",   "exercise", "count", "tempoMs", "rom", "ts" }
 *   { "sessionId", "type": "state", "wifi_rssi", "agent_audio", "offline", "thresholds" }
 *
 * The runnable logic (arg parsing, body shaping, pacing, offline drill,
 * retry) is exported pure-ish with injectable deps so tests can drive it with
 * fake timers and a stubbed fetch — no network access in tests.
 */

import { pathToFileURL } from 'node:url';
import path from 'node:path';
import type { RepEvent } from '../lib/types';
import {
  EXERCISE_PRESETS,
  RepDetector,
  generateSyntheticTrace,
  mulberry32,
  type Exercise,
  type ExerciseId,
} from '../lib/rep-detector';

export interface SimOptions {
  sessionId: string;
  url: string;
  exercise: Exercise;
  reps: number;
  /** Peak-to-peak tempo of the synthetic set (ms). */
  tempo: number;
  rom: number;
  noise: number;
  /** Real-time compression factor: 4 makes a 40s set take ~10s. */
  speed: number;
  offlineDrill: boolean;
  seed: number;
}

export const DEFAULTS: Omit<SimOptions, 'sessionId'> = {
  url: 'http://localhost:3000',
  exercise: 'squat',
  reps: 20,
  tempo: 2000,
  rom: 0.8,
  noise: 0.05,
  speed: 1,
  offlineDrill: false,
  seed: 1337,
};

const USAGE = `Usage: tsx device/simulator.ts --sessionId <id> [options]

  --sessionId <id>       session to post telemetry into (required)
  --url <url>            base URL of the RepRoar app (default ${DEFAULTS.url})
  --exercise <name>      squat | curl | row (default ${DEFAULTS.exercise})
  --reps <n>             reps in the set (default ${DEFAULTS.reps})
  --tempo <ms>           peak-to-peak tempo (default ${DEFAULTS.tempo})
  --rom <0..1>           range-of-motion target (default ${DEFAULTS.rom})
  --noise <g>            IMU noise sigma (default ${DEFAULTS.noise})
  --speed <factor>       time compression for demos (default 1 = real time)
  --seed <n>             noise RNG seed (default ${DEFAULTS.seed})
  --offline-drill        after rep 10: flag offline, hold rep posts 5s, resume (F-D6)
`;

export class ArgError extends Error {}

/** Parse CLI argv (without node/script prefix) into SimOptions. Throws ArgError on bad input. */
export function parseArgs(argv: string[]): SimOptions {
  const opts: SimOptions = { sessionId: '', ...DEFAULTS };
  const takeValue = (flag: string, i: number): string => {
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new ArgError(`missing value for ${flag}\n\n${USAGE}`);
    }
    return value;
  };
  const numberFor = (flag: string, raw: string): number => {
    const value = Number(raw);
    if (!Number.isFinite(value)) throw new ArgError(`invalid number for ${flag}: "${raw}"`);
    return value;
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '--help':
      case '-h':
        throw new ArgError(USAGE);
      case '--sessionId':
        opts.sessionId = takeValue(arg, i);
        i++;
        break;
      case '--url':
        opts.url = takeValue(arg, i).replace(/\/$/, '');
        i++;
        break;
      case '--exercise': {
        const exercise = takeValue(arg, i);
        if (!(exercise in EXERCISE_PRESETS)) {
          throw new ArgError(`unknown exercise "${exercise}" — expected one of: squat, curl, row`);
        }
        opts.exercise = exercise;
        i++;
        break;
      }
      case '--reps':
        opts.reps = numberFor(arg, takeValue(arg, i));
        i++;
        break;
      case '--tempo':
        opts.tempo = numberFor(arg, takeValue(arg, i));
        i++;
        break;
      case '--rom':
        opts.rom = numberFor(arg, takeValue(arg, i));
        i++;
        break;
      case '--noise':
        opts.noise = numberFor(arg, takeValue(arg, i));
        i++;
        break;
      case '--speed':
        opts.speed = numberFor(arg, takeValue(arg, i));
        i++;
        break;
      case '--seed':
        opts.seed = numberFor(arg, takeValue(arg, i));
        i++;
        break;
      case '--offline-drill':
        opts.offlineDrill = true;
        break;
      default:
        throw new ArgError(`unknown argument: ${arg}\n\n${USAGE}`);
    }
  }

  if (!opts.sessionId) throw new ArgError(`--sessionId is required\n\n${USAGE}`);
  if (!Number.isInteger(opts.reps) || opts.reps < 1) throw new ArgError('--reps must be a positive integer');
  if (opts.tempo < 200) throw new ArgError('--tempo must be >= 200ms');
  if (opts.rom <= 0 || opts.rom > 1) throw new ArgError('--rom must be in (0, 1]');
  if (opts.noise < 0) throw new ArgError('--noise must be >= 0');
  if (opts.speed <= 0) throw new ArgError('--speed must be > 0');
  return opts;
}

/** Wire body for a rep event (Phase-4 telemetry protocol). */
export interface WireRepBody extends RepEvent {
  sessionId: string;
}

export function buildRepBody(sessionId: string, rep: RepEvent): WireRepBody {
  return { sessionId, ...rep };
}

/** Wire body for a state event. snake_case per the Phase-4 protocol JSON. */
export interface WireStateBody {
  sessionId: string;
  type: 'state';
  wifi_rssi: number;
  agent_audio: boolean;
  offline: boolean;
  thresholds: { debounceMs: number; sensitivity: number };
}

export function buildStateBody(
  sessionId: string,
  state: {
    wifiRssi: number;
    agentAudio: boolean;
    offline: boolean;
    thresholds: { debounceMs: number; sensitivity: number };
  },
): WireStateBody {
  return {
    sessionId,
    type: 'state',
    wifi_rssi: state.wifiRssi,
    agent_audio: state.agentAudio,
    offline: state.offline,
    thresholds: state.thresholds,
  };
}

/** Injectable dependencies so tests can drive pacing with fake timers. */
export interface SimDeps {
  fetchImpl: typeof fetch;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  log: (line: string) => void;
}

export const defaultDeps: SimDeps = {
  fetchImpl: (...args) => fetch(...args),
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  log: (line) => console.log(line),
};

const MAX_POST_ATTEMPTS = 4;
const BACKOFF_BASE_MS = 500;
/** State heartbeat interval in simulated time (ms). */
const STATE_INTERVAL_MS = 2000;
/** Offline-drill: hold rep posts this long (real ms, matches the F-D6 5s watchdog). */
const OFFLINE_HOLD_MS = 5000;
/** Drill kicks in after this many posted reps. */
const DRILL_REP = 10;

/** POST JSON with retry + exponential backoff. Throws after MAX_POST_ATTEMPTS. */
export async function postWithRetry(
  url: string,
  body: unknown,
  deps: Pick<SimDeps, 'fetchImpl' | 'sleep'>,
): Promise<void> {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= MAX_POST_ATTEMPTS; attempt++) {
    try {
      const res = await deps.fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
      return;
    } catch (err) {
      lastError = err;
      if (attempt < MAX_POST_ATTEMPTS) {
        await deps.sleep(BACKOFF_BASE_MS * 2 ** (attempt - 1)); // 500, 1000, 2000
      }
    }
  }
  const detail = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(`POST ${url} failed after ${MAX_POST_ATTEMPTS} attempts: ${detail}`);
}

/**
 * Run a simulated set: detect reps off the synthetic trace, then replay the
 * events against a real clock (compressed by opts.speed), posting rep + state
 * telemetry. Rejects when posting gives up (caller maps to a non-zero exit).
 */
export async function runSimulation(opts: SimOptions, deps: SimDeps = defaultDeps): Promise<void> {
  const detector = new RepDetector({ exercise: opts.exercise as ExerciseId });
  const trace = generateSyntheticTrace(opts.exercise, opts.reps, opts.tempo, opts.rom, opts.noise, {
    seed: opts.seed,
  });
  const repEvents = detector.ingestAll(trace.samples);
  const endT = trace.samples[trace.samples.length - 1].t;
  const url = `${opts.url}/api/telemetry`;
  const start = deps.now();
  const rssi = -55 - Math.floor(mulberry32(opts.seed)() * 10);

  const post = (body: unknown) => postWithRetry(url, body, deps);
  const waitUntil = async (simT: number) => {
    const delay = start + simT / opts.speed - deps.now();
    if (delay > 0) await deps.sleep(delay);
  };

  let offline = false;
  let offlineUntil = 0;
  const postState = () =>
    post(
      buildStateBody(opts.sessionId, {
        wifiRssi: rssi,
        agentAudio: !offline,
        offline,
        thresholds: {
          debounceMs: detector.getConfig().debounceMs,
          sensitivity: detector.getConfig().sensitivity,
        },
      }),
    );

  let nextStateAt = 0; // first heartbeat lands at sim t=0, before the first rep

  for (const rep of repEvents) {
    while (nextStateAt <= rep.ts) {
      await waitUntil(nextStateAt);
      await postState();
      nextStateAt += STATE_INTERVAL_MS;
    }
    await waitUntil(rep.ts);

    if (offline) {
      if (deps.now() < offlineUntil) {
        deps.log(`[offline-drill] rep ${rep.count} detected on-device, not posted (canned coaching)`);
        continue;
      }
      offline = false;
      deps.log('[offline-drill] link restored after 5s — resuming telemetry');
      await postState();
    }

    await post(buildRepBody(opts.sessionId, { ...rep, ts: deps.now() }));
    deps.log(`rep ${rep.count}/${opts.reps} tempo ${rep.tempoMs}ms rom ${rep.rom.toFixed(2)}`);

    if (opts.offlineDrill && rep.count === DRILL_REP && !offline) {
      offline = true;
      offlineUntil = deps.now() + OFFLINE_HOLD_MS;
      deps.log('[offline-drill] Wi-Fi lost — switching to local coaching (F-D6), holding rep posts for 5s');
      await postState();
    }
  }

  await waitUntil(endT);
}

async function main(): Promise<void> {
  let opts: SimOptions;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    if (err instanceof ArgError && err.message === USAGE) {
      console.log(err.message);
      return;
    }
    throw err;
  }
  await runSimulation(opts);
  console.log(`done — session ${opts.sessionId}: ${opts.reps} reps posted to ${opts.url}/api/telemetry`);
}

const isMain =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  main().catch((err: unknown) => {
    console.error(`simulator failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  });
}
