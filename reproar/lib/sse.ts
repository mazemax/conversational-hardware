/**
 * SSE client for GET /api/events?sessionId=… (server/telemetry-hub.ts).
 *
 * Wire format (written by the hub):
 *   event: rep    data: RepEvent
 *   event: device data: TelemetryStateEvent
 *   event: state  data: SessionSnapshot   (also seeded to every new subscriber)
 *   : hb\n\n      — heartbeat comments; EventSource ignores comment frames.
 *
 * Reconnect: on stream error we close and retry with exponential backoff
 * (1s → 15s cap). Every reconnect re-subscribes, and the hub re-seeds the
 * current snapshot, so a reconnected dashboard converges immediately.
 */

import type { RepEvent, SessionSnapshot, TelemetryStateEvent } from '@/lib/types';

export interface SessionEventHandlers {
  onRep: (rep: RepEvent) => void;
  onDevice: (event: TelemetryStateEvent) => void;
  onState: (snapshot: SessionSnapshot) => void;
}

const BASE_DELAY_MS = 1000;
const MAX_DELAY_MS = 15000;

export interface SessionEventsSubscription {
  close: () => void;
}

/**
 * Subscribe to a session's event stream. Returns a handle whose close()
 * tears the stream down permanently (no reconnect after an explicit close).
 */
export function subscribeSessionEvents(
  sessionId: string,
  handlers: SessionEventHandlers,
): SessionEventsSubscription {
  if (typeof window === 'undefined' || typeof window.EventSource === 'undefined') {
    return { close: () => {} };
  }

  let closed = false;
  let source: EventSource | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let attempt = 0;

  const open = () => {
    if (closed) return;
    const url = `/api/events?sessionId=${encodeURIComponent(sessionId)}`;
    const es = new EventSource(url);
    source = es;

    es.addEventListener('rep', (e) => {
      try {
        handlers.onRep(JSON.parse((e as MessageEvent).data as string) as RepEvent);
      } catch {
        // Malformed frame — skip, the next state snapshot self-heals.
      }
    });
    es.addEventListener('device', (e) => {
      try {
        handlers.onDevice(
          JSON.parse((e as MessageEvent).data as string) as TelemetryStateEvent,
        );
      } catch {
        // ignore malformed frame
      }
    });
    es.addEventListener('state', (e) => {
      try {
        handlers.onState(JSON.parse((e as MessageEvent).data as string) as SessionSnapshot);
      } catch {
        // ignore malformed frame
      }
    });

    es.onopen = () => {
      attempt = 0;
    };

    es.onerror = () => {
      es.close();
      source = null;
      if (closed) return;
      const delay = Math.min(BASE_DELAY_MS * Math.pow(2, attempt), MAX_DELAY_MS);
      attempt += 1;
      retryTimer = setTimeout(open, delay);
    };
  };

  open();

  return {
    close() {
      closed = true;
      if (retryTimer !== null) clearTimeout(retryTimer);
      source?.close();
      source = null;
    },
  };
}
