"use client";

import { useEffect } from "react";
import { SSE_HEARTBEAT_MS } from "./constants";
import { useMochaStore } from "./store";
import type { ServerEvent } from "./types";

/**
 * Subscribes to the server-sent events stream and feeds the zustand store.
 *
 * - With a sessionId: `/api/events?sessionId=…` (quest, agent, health, device).
 * - Without: the global device-preview stream (`device` events only) — used by
 *   S1's source badge and S2's calibration before a session exists.
 *
 * EventSource's built-in retry is replaced with explicit reconnect + backoff
 * so the UI can show the honest "reconnecting…" veil (F-W8): on any error the
 * stream closes, the store freezes on the last real state, and we retry with
 * exponential backoff. A watchdog also reconnects when the server heartbeat
 * (SSE_HEARTBEAT_MS) goes silent for too long.
 */

const BACKOFF_START_MS = 1000;
const BACKOFF_MAX_MS = 15000;
const STALE_AFTER_MS = SSE_HEARTBEAT_MS * 2 + 5000;

export function useEvents(sessionId?: string | null): void {
  const setQuest = useMochaStore((s) => s.setQuest);
  const setAgentState = useMochaStore((s) => s.setAgentState);
  const setHealth = useMochaStore((s) => s.setHealth);
  const patchDevice = useMochaStore((s) => s.patchDevice);
  const setConnection = useMochaStore((s) => s.setConnection);

  useEffect(() => {
    let source: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let watchdogTimer: ReturnType<typeof setInterval> | null = null;
    let backoff = BACKOFF_START_MS;
    let lastMessageAt = Date.now();
    let disposed = false;

    const url = sessionId
      ? `/api/events?sessionId=${encodeURIComponent(sessionId)}`
      : "/api/events";

    const clearTimers = () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (watchdogTimer) clearInterval(watchdogTimer);
      reconnectTimer = null;
      watchdogTimer = null;
    };

    const handleEvent = (event: ServerEvent) => {
      lastMessageAt = Date.now();
      switch (event.type) {
        case "quest":
          setQuest(event.quest);
          break;
        case "agent":
          setAgentState(event.agentState);
          break;
        case "health":
          setHealth({
            rttMs: event.rttMs,
            deviceRssi: event.deviceRssi,
            agentStatus: event.agentStatus,
            at: event.ts,
          });
          break;
        case "device":
          patchDevice({
            connected: event.connected,
            ...(event.inputSource !== undefined
              ? { inputSource: event.inputSource }
              : {}),
            ...(event.audioPath !== undefined
              ? { audioPath: event.audioPath }
              : {}),
            ...(event.orientation !== undefined
              ? { orientation: event.orientation, orientationAt: event.ts }
              : {}),
          });
          break;
        case "hello":
          break;
      }
    };

    const connect = () => {
      if (disposed) return;
      // Don't downgrade a visible "reconnecting" back to "connecting" on
      // every retry — the veil should hold steady through the backoff.
      if (useMochaStore.getState().connection !== "reconnecting") {
        setConnection("connecting");
      }
      source = new EventSource(url);

      source.onopen = () => {
        backoff = BACKOFF_START_MS;
        lastMessageAt = Date.now();
        setConnection("live");
      };

      const onData = (msg: MessageEvent) => {
        try {
          handleEvent(JSON.parse(msg.data) as ServerEvent);
        } catch {
          /* malformed frame — ignore, heartbeat watchdog still runs */
        }
      };
      // The server sends NAMED events (event: quest / agent / health /
      // device / hello) — onmessage only fires for unnamed ones, so each
      // type needs its own listener. onmessage stays as a fallback.
      source.onmessage = onData;
      for (const type of ["quest", "agent", "health", "device", "hello"]) {
        source.addEventListener(type, onData);
      }

      source.onerror = () => {
        if (disposed) return;
        source?.close();
        source = null;
        setConnection("reconnecting");
        clearTimers();
        reconnectTimer = setTimeout(connect, backoff);
        backoff = Math.min(backoff * 2, BACKOFF_MAX_MS);
      };

      // Stale-stream watchdog: heartbeats arrive every SSE_HEARTBEAT_MS; if
      // nothing has been heard for STALE_AFTER_MS the connection is silently
      // dead — tear down and reconnect rather than trusting frozen data.
      watchdogTimer = setInterval(() => {
        if (Date.now() - lastMessageAt > STALE_AFTER_MS) {
          source?.close();
          source = null;
          setConnection("reconnecting");
          clearTimers();
          reconnectTimer = setTimeout(connect, backoff);
          backoff = Math.min(backoff * 2, BACKOFF_MAX_MS);
        }
      }, 5000);
    };

    connect();

    return () => {
      disposed = true;
      clearTimers();
      source?.close();
      source = null;
    };
  }, [sessionId, setQuest, setAgentState, setHealth, patchDevice, setConnection]);
}
