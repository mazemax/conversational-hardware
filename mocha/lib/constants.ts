import type { InteractionMode } from '@/lib/types';

export const DEFAULT_INTERACTION_MODE: InteractionMode = 'tilt';

// Recognition reference constants for the experimental explore mode
// (carry-and-walk bouts — not part of the current PRD). The device would
// enforce these; the engine re-checks refractory.
export const EXPLORE_MOVEMENT_THRESHOLD = 0.5; // std-dev of high-passed |a|, m/s²
export const EXPLORE_HOLD_MS = 3000;
export const EXPLORE_STILL_MS = 1000;
export const EXPLORE_REFRACTORY_MS = 4000;

export const DEFAULT_TARGET_MOVEMENTS = 3;
export const MIN_TARGET_MOVEMENTS = 1;
export const MAX_TARGET_MOVEMENTS = 5;
/** Server-side refractory double-check on device event timestamps (F-B4). */
export const MOVEMENT_REFRACTORY_MS = 1500;
export const AGENT_START_WATCHDOG_MS = 15000;
export const SSE_HEARTBEAT_MS = 15000;
export const IDLE_NUDGE_MS = 20000;
export const CHANNEL_PREFIX = "mocha-quest-";
export const AGENT_NAME_PREFIX = "mocha_";
