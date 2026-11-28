import { describe, expect, it } from "vitest";

import {
  AGENT_NAME_PREFIX,
  AGENT_START_WATCHDOG_MS,
  CHANNEL_PREFIX,
  CYCLE_REFRACTORY_MS,
  DEFAULT_TARGET_CYCLES,
  IDLE_NUDGE_MS,
  MAX_TARGET_CYCLES,
  MIN_TARGET_CYCLES,
  SSE_HEARTBEAT_MS,
} from "@/lib/constants";

describe("scaffold constants", () => {
  it("keeps the default target within the allowed range", () => {
    expect(DEFAULT_TARGET_CYCLES).toBe(3);
    expect(DEFAULT_TARGET_CYCLES).toBeGreaterThanOrEqual(MIN_TARGET_CYCLES);
    expect(DEFAULT_TARGET_CYCLES).toBeLessThanOrEqual(MAX_TARGET_CYCLES);
    expect(MIN_TARGET_CYCLES).toBe(1);
    expect(MAX_TARGET_CYCLES).toBe(5);
  });

  it("uses the agreed timing constants", () => {
    expect(CYCLE_REFRACTORY_MS).toBe(1500);
    expect(AGENT_START_WATCHDOG_MS).toBe(15000);
    expect(SSE_HEARTBEAT_MS).toBe(15000);
    expect(IDLE_NUDGE_MS).toBe(20000);
  });

  it("namespaces channels and agent names", () => {
    expect(CHANNEL_PREFIX).toBe("mocha-quest-");
    expect(AGENT_NAME_PREFIX).toBe("mocha_");
  });
});
