import { describe, expect, it } from "vitest";

import {
  AGENT_NAME_PREFIX,
  AGENT_START_WATCHDOG_MS,
  CHANNEL_PREFIX,
  DEFAULT_INTERACTION_MODE,
  DEFAULT_TARGET_MOVEMENTS,
  EXPLORE_HOLD_MS,
  EXPLORE_MOVEMENT_THRESHOLD,
  EXPLORE_REFRACTORY_MS,
  EXPLORE_STILL_MS,
  IDLE_NUDGE_MS,
  MAX_TARGET_MOVEMENTS,
  MIN_TARGET_MOVEMENTS,
  MOVEMENT_REFRACTORY_MS,
  SSE_HEARTBEAT_MS,
} from "@/lib/constants";

describe("scaffold constants", () => {
  it("keeps the default target within the allowed range", () => {
    expect(DEFAULT_TARGET_MOVEMENTS).toBe(3);
    expect(DEFAULT_TARGET_MOVEMENTS).toBeGreaterThanOrEqual(MIN_TARGET_MOVEMENTS);
    expect(DEFAULT_TARGET_MOVEMENTS).toBeLessThanOrEqual(MAX_TARGET_MOVEMENTS);
    expect(MIN_TARGET_MOVEMENTS).toBe(1);
    expect(MAX_TARGET_MOVEMENTS).toBe(5);
  });

  it("defaults to the tilt interaction mode (the PRD's challenge)", () => {
    expect(DEFAULT_INTERACTION_MODE).toBe("explore");
  });

  it("ships the explore recognition reference constants", () => {
    expect(EXPLORE_MOVEMENT_THRESHOLD).toBeGreaterThan(0);
    expect(EXPLORE_HOLD_MS).toBe(3000);
    expect(EXPLORE_STILL_MS).toBe(1000);
    expect(EXPLORE_REFRACTORY_MS).toBe(4000);
    // The refractory must exceed one natural gait cycle so one walk can't
    // double-count.
    expect(EXPLORE_REFRACTORY_MS).toBeGreaterThan(EXPLORE_STILL_MS);
  });

  it("uses the agreed timing constants", () => {
    expect(MOVEMENT_REFRACTORY_MS).toBe(1500);
    expect(AGENT_START_WATCHDOG_MS).toBe(15000);
    expect(SSE_HEARTBEAT_MS).toBe(15000);
    expect(IDLE_NUDGE_MS).toBe(20000);
  });

  it("namespaces channels and agent names", () => {
    expect(CHANNEL_PREFIX).toBe("mocha-quest-");
    expect(AGENT_NAME_PREFIX).toBe("mocha_");
  });
});
