/**
 * Telemetry hub (PRD F-B4/F-B8/F-B10): device messages in → validation →
 * quest engine → SSE fan-out + speech triggers.
 *
 * - validateTelemetryMessage: hand-rolled guards (no zod); rejects missing or
 *   invalid inputSource, unknown types, non-finite numbers, and movement
 *   events without a valid mode tag. The honesty fields are load-bearing: a
 *   movement event without input_source is not a movement event.
 * - ingestTelemetry: stamps server time, routes to the explicit sessionId or
 *   the current-session pointer, enforces the mode match (a movement
 *   event whose mode disagrees with the session mode is rejected whole — no
 *   state change, no SSE, no trigger), feeds the engine, broadcasts
 *   ServerEvents, and fires triggers for counted movements only.
 * - subscribeEvents: SSE streams — per-session (quest/agent/health/device)
 *   plus a global channel (device preview) when no sessionId is given.
 *
 * Server time is the authority: QuestState timestamps come from the hub clock,
 * never from device-supplied ts (device ts is used only inside the engine's
 * refractory window, where real movement spacing matters).
 */
import { IDLE_NUDGE_MS, SSE_HEARTBEAT_MS } from '@/lib/constants';
import type {
  InputSource,
  InteractionMode,
  QuestState,
  QuestStateName,
  ServerEvent,
  TelemetryMessage,
} from '@/lib/types';
import { speak } from '@/server/agora/agent';
import { createQuestTriggers, type QuestTriggers } from '@/server/quest/triggers';
import {
  getCurrentSession,
  getSession,
  type QuestSession,
} from '@/server/session-store';

const DEVICE_CONNECTED_WINDOW_MS = 5000;
const DEVICE_WATCH_MS = 1000;

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export type ValidationResult =
  | { ok: true; message: TelemetryMessage }
  | { ok: false; reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isInputSource(value: unknown): value is InputSource {
  return value === 'live' || value === 'simulator';
}

function isInteractionMode(value: unknown): value is InteractionMode {
  return value === 'explore' || value === 'tilt';
}

export function validateTelemetryMessage(raw: unknown): ValidationResult {
  if (!isRecord(raw)) {
    return { ok: false, reason: 'message must be an object' };
  }
  // Honesty gate (F-B10): no source tag, no ingest.
  if (!isInputSource(raw.inputSource)) {
    return { ok: false, reason: 'inputSource must be "live" or "simulator"' };
  }

  switch (raw.type) {
    case 'movement': {
      if (!Number.isInteger(raw.seq) || (raw.seq as number) < 0) {
        return { ok: false, reason: 'movement.seq must be a non-negative integer' };
      }
      // Mode match: every movement event announces its recognition mode; the hub
      // checks it against the session mode at ingest time.
      if (!isInteractionMode(raw.mode)) {
        return { ok: false, reason: 'movement.mode must be "explore" or "tilt"' };
      }
      if (!isFiniteNumber(raw.ts)) {
        return { ok: false, reason: 'movement.ts must be a finite number' };
      }
      if (raw.suppressed !== undefined && typeof raw.suppressed !== 'boolean') {
        return { ok: false, reason: 'movement.suppressed must be a boolean' };
      }
      if (raw.meta !== undefined) {
        const meta = raw.meta;
        if (!isRecord(meta)) {
          return { ok: false, reason: 'movement.meta must be an object' };
        }
        if (
          meta.durationMs !== undefined &&
          (!isFiniteNumber(meta.durationMs) || meta.durationMs < 0)
        ) {
          return { ok: false, reason: 'movement.meta.durationMs must be a non-negative finite number' };
        }
        if (meta.tiltDeg !== undefined && !isFiniteNumber(meta.tiltDeg)) {
          return { ok: false, reason: 'movement.meta.tiltDeg must be a finite number' };
        }
      }
      return { ok: true, message: raw as unknown as TelemetryMessage };
    }
    case 'orientation': {
      if (!isFiniteNumber(raw.pitchDeg) || !isFiniteNumber(raw.rollDeg)) {
        return { ok: false, reason: 'orientation pitch/roll must be finite numbers' };
      }
      if (!isFiniteNumber(raw.ts)) {
        return { ok: false, reason: 'orientation.ts must be a finite number' };
      }
      return { ok: true, message: raw as unknown as TelemetryMessage };
    }
    case 'state': {
      if (!isFiniteNumber(raw.ts)) {
        return { ok: false, reason: 'state.ts must be a finite number' };
      }
      if (
        raw.audioPath !== undefined &&
        raw.audioPath !== 'device' &&
        raw.audioPath !== 'web'
      ) {
        return { ok: false, reason: 'state.audioPath must be "device" or "web"' };
      }
      if (raw.thresholds !== undefined) {
        const t = raw.thresholds;
        if (
          !isRecord(t) ||
          !isFiniteNumber(t.tiltDeg) ||
          !isFiniteNumber(t.stabilityMs) ||
          !isFiniteNumber(t.returnMs) ||
          !isFiniteNumber(t.refractoryMs)
        ) {
          return { ok: false, reason: 'state.thresholds must be finite numbers' };
        }
      }
      return { ok: true, message: raw as unknown as TelemetryMessage };
    }
    default:
      return { ok: false, reason: `unknown telemetry type: ${String(raw.type)}` };
  }
}

// ---------------------------------------------------------------------------
// SSE fan-out
// ---------------------------------------------------------------------------

type Controller = ReadableStreamDefaultController<Uint8Array>;

/** sessionId → subscriber controllers. */
const sessionSubscribers = new Map<string, Set<Controller>>();
/** Global channel: device preview for streams opened without a sessionId. */
const globalSubscribers = new Set<Controller>();
const encoder = new TextEncoder();

function encodeEvent(event: ServerEvent): Uint8Array {
  return encoder.encode(
    `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`,
  );
}

function enqueue(set: Set<Controller>, frame: Uint8Array): void {
  for (const controller of set) {
    try {
      controller.enqueue(frame);
    } catch {
      // Stale controller — drop it.
      set.delete(controller);
    }
  }
}

/** Broadcast a ServerEvent. sessionId null → global device-preview channel. */
export function broadcastServerEvent(
  sessionId: string | null,
  event: ServerEvent,
): void {
  const frame = encodeEvent(event);
  if (sessionId === null) {
    enqueue(globalSubscribers, frame);
    return;
  }
  const set = sessionSubscribers.get(sessionId);
  if (set) enqueue(set, frame);
}

function broadcastDevice(event: ServerEvent, sessionId: string | null): void {
  broadcastServerEvent(null, event);
  if (sessionId) broadcastServerEvent(sessionId, event);
}

export function subscribeEvents(sessionId?: string): ReadableStream<Uint8Array> {
  let controller: Controller;
  const set = sessionId
    ? (sessionSubscribers.get(sessionId) ??
      sessionSubscribers.set(sessionId, new Set()).get(sessionId)!)
    : globalSubscribers;

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
      set.add(controller);
      controller.enqueue(encodeEvent({ type: 'hello', ts: Date.now() }));
      // Seed session streams with the current quest so late joiners render
      // the real state immediately instead of waiting for the next delta.
      if (sessionId) {
        const session = getSession(sessionId);
        if (session) {
          controller.enqueue(
            encodeEvent({ type: 'quest', quest: session.engine.getState() }),
          );
        }
      }
    },
    cancel() {
      set.delete(controller);
    },
  });

  return stream;
}

/** Close all SSE streams for a session and dispose its triggers (on DELETE). */
export function closeSessionStreams(sessionId: string): void {
  const set = sessionSubscribers.get(sessionId);
  if (set) {
    for (const controller of set) {
      try {
        controller.close();
      } catch {
        // already closed
      }
    }
    sessionSubscribers.delete(sessionId);
  }
  const triggers = sessionTriggers.get(sessionId);
  if (triggers) {
    triggers.dispose();
    sessionTriggers.delete(sessionId);
  }
}

const heartbeatTimer = setInterval(() => {
  // Heartbeat as a real `hello` event, not an SSE comment: comment frames
  // never reach EventSource listeners, so browser-side staleness watchdogs
  // cannot tell a quiet-but-alive stream from a silently dead one. The
  // contract's hello event exists for exactly this.
  const frame = encodeEvent({ type: 'hello', ts: Date.now() });
  for (const set of sessionSubscribers.values()) enqueue(set, frame);
  enqueue(globalSubscribers, frame);
}, SSE_HEARTBEAT_MS);
heartbeatTimer.unref?.();

// ---------------------------------------------------------------------------
// Device tracking (orientation/source/connected preview)
// ---------------------------------------------------------------------------

interface DeviceTracker {
  lastSeenAt: number;
  inputSource?: InputSource;
  audioPath?: 'device' | 'web';
  orientation?: { pitchDeg: number; rollDeg: number };
}

const device: DeviceTracker = { lastSeenAt: 0 };
let deviceWasConnected = false;

function deviceConnected(now: number): boolean {
  return device.lastSeenAt > 0 && now - device.lastSeenAt <= DEVICE_CONNECTED_WINDOW_MS;
}

function deviceEvent(now: number): ServerEvent {
  return {
    type: 'device',
    connected: deviceConnected(now),
    inputSource: device.inputSource,
    audioPath: device.audioPath,
    orientation: device.orientation,
    ts: now,
  };
}

// Connected → disconnected edge: tell every listener the device went quiet
// instead of letting the preview freeze on stale data.
const deviceWatchTimer = setInterval(() => {
  const now = Date.now();
  const connected = deviceConnected(now);
  if (deviceWasConnected && !connected) {
    broadcastServerEvent(null, deviceEvent(now));
    for (const sessionId of sessionSubscribers.keys()) {
      broadcastServerEvent(sessionId, deviceEvent(now));
    }
  }
  deviceWasConnected = connected;
}, DEVICE_WATCH_MS);
deviceWatchTimer.unref?.();

// ---------------------------------------------------------------------------
// Triggers
// ---------------------------------------------------------------------------

const sessionTriggers = new Map<string, QuestTriggers>();

function getTriggers(session: QuestSession): QuestTriggers {
  let triggers = sessionTriggers.get(session.id);
  if (!triggers) {
    triggers = createQuestTriggers({
      idleNudgeMs: IDLE_NUDGE_MS,
      // Resolve the skin lazily so a mode re-key (legal while idle)
      // is reflected without rebuilding the cached triggers.
      getMode: () => session.engine.getState().interactionMode,
      speak: (text, priority) => {
        const agentId = getSession(session.id)?.agentId;
        if (!agentId) return; // no live agent — the dashboard still shows progress
        return speak(agentId, text, priority).catch((error) => {
          console.error(
            `[telemetry-hub] trigger speak failed for session ${session.id}:`,
            error instanceof Error ? error.message : error,
          );
        });
      },
    });
    sessionTriggers.set(session.id, triggers);
  }
  return triggers;
}

/**
 * Fan out + trigger hooks for engine transitions driven by the API (PATCH
 * pause/resume/end/set_target, session start, tool calls). `prev` is the
 * QuestState before the transition; the engine holds the fresh one.
 */
export function handleQuestTransition(session: QuestSession, prev: QuestState): void {
  const next = session.engine.getState();
  broadcastServerEvent(session.id, { type: 'quest', quest: next });
  const triggers = getTriggers(session);

  if (prev.state !== next.state) {
    if (next.state === 'active' && prev.state === 'idle') triggers.onQuestStarted();
    else if (next.state === 'active' && prev.state === 'paused') triggers.onResumed();
    else if (next.state === 'paused') triggers.onPaused();
    else if (next.state === 'stopped' || next.state === 'completed') triggers.onEnded();
    else if (next.state === 'idle') triggers.onEnded();
  }
}

// ---------------------------------------------------------------------------
// Ingest
// ---------------------------------------------------------------------------

export type IngestResult =
  | { ok: true; counted: boolean; sessionId: string | null; questState?: QuestStateName }
  | { ok: false; status: number; code: string; error: string };

function resolveSession(
  sessionId: string | undefined,
): { session?: QuestSession; error?: IngestResult } {
  if (sessionId !== undefined) {
    const session = getSession(sessionId);
    if (!session) {
      return {
        error: { ok: false, status: 404, code: 'UNKNOWN_SESSION', error: `Unknown sessionId: ${sessionId}` },
      };
    }
    return { session };
  }
  return { session: getCurrentSession() };
}

/** Reflect the message's honesty fields into the quest state when they
 * change, so the dashboard badge always tells the truth. Returns true when
 * the quest state changed and was broadcast. */
function syncHonestyFields(
  session: QuestSession,
  inputSource: InputSource,
  audioPath: 'device' | 'web' | undefined,
): void {
  const engine = session.engine;
  const before = engine.getState();
  let after = engine.setInputSource(inputSource);
  if (audioPath) after = engine.setAudioPath(audioPath);
  if (
    before.inputSource !== after.inputSource ||
    before.audioPath !== after.audioPath
  ) {
    broadcastServerEvent(session.id, { type: 'quest', quest: after });
  }
}

export function ingestTelemetry(
  message: TelemetryMessage,
  sessionId?: string,
): IngestResult {
  const now = Date.now();
  const { session, error } = resolveSession(sessionId);
  if (error) return error;

  // Mode-match gate — BEFORE any side effect. A movement event whose mode
  // disagrees with the session mode is rejected whole: no engine touch, no
  // device-tracker update, no SSE, no trigger — only a logged reason.
  if (message.type === 'movement' && session) {
    const sessionMode = session.engine.getState().interactionMode;
    if (message.mode !== sessionMode) {
      const reason = `movement mode "${message.mode}" disagrees with session mode "${sessionMode}"`;
      console.warn(
        `[telemetry-hub] rejecting movement event (mode mismatch): ${reason} (session ${session.id})`,
      );
      return { ok: false, status: 409, code: 'MODE_MISMATCH', error: reason };
    }
  }

  // Device liveness + preview fields update on every valid message.
  device.lastSeenAt = now;
  device.inputSource = message.inputSource;
  if (message.type === 'orientation') {
    device.orientation = { pitchDeg: message.pitchDeg, rollDeg: message.rollDeg };
  }
  if (message.type === 'state' && message.audioPath) {
    device.audioPath = message.audioPath;
  }
  deviceWasConnected = true;

  if (session) {
    syncHonestyFields(session, message.inputSource, message.type === 'state' ? message.audioPath : undefined);
  }

  switch (message.type) {
    case 'movement': {
      if (!session) {
        return {
          ok: false,
          status: 404,
          code: 'NO_ACTIVE_SESSION',
          error: 'No active session to route the movement to',
        };
      }
      const result = session.engine.countMovement(message);
      if (result.counted) {
        broadcastServerEvent(session.id, { type: 'quest', quest: result.state });
        getTriggers(session).onMovementCounted(
          result.state.progress,
          result.state.target,
          result.state.state === 'completed',
        );
      }
      broadcastDevice(deviceEvent(now), session.id);
      return {
        ok: true,
        counted: result.counted,
        sessionId: session.id,
        // The device firmware parses this to mirror pause/stop on its screen
        // and motor (F-D5); without it the handheld never learns the state.
        questState: result.state.state,
      };
    }
    case 'orientation':
    case 'state': {
      broadcastDevice(deviceEvent(now), session?.id ?? null);
      return {
        ok: true,
        counted: false,
        sessionId: session?.id ?? null,
        questState: session?.engine.getState().state,
      };
    }
  }
}

/** Test-only: stop timers and drop all subscriber/trigger/device state. */
export function resetHub(): void {
  clearInterval(heartbeatTimer);
  clearInterval(deviceWatchTimer);
  sessionSubscribers.clear();
  globalSubscribers.clear();
  for (const triggers of sessionTriggers.values()) triggers.dispose();
  sessionTriggers.clear();
  device.lastSeenAt = 0;
  device.inputSource = undefined;
  device.audioPath = undefined;
  device.orientation = undefined;
  deviceWasConnected = false;
}
