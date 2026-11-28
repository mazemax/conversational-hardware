/**
 * Agent state bridging.
 *
 * Server-observable: the agent *process* status (IDLE/STARTING/RUNNING/
 * STOPPING/STOPPED/FAILED) via the ConvoAI REST API. This module polls it and
 * fans changes out as ServerEvent { type: 'health', agentStatus } payloads.
 *
 * NOT server-observable: the conversational agent state (AgentStateName —
 * idle/listening/thinking/speaking). Those transitions are RTM messages the
 * ConvoAI engine publishes into the channel; the browser receives them through
 * the agora-agent-client-toolkit (AGENT_STATE_CHANGED) and the frontend owns
 * rendering them. The server deliberately does NOT fabricate { type: 'agent' }
 * events it cannot witness — the client's RTM toolkit is the source of truth
 * for Mocha's listening/thinking/speaking embodiment.
 */
import type { ServerEvent } from '@/lib/types';

export const AGENT_STATUS_POLL_MS = 5000;

export type AgentProcessStatus =
  | 'IDLE'
  | 'STARTING'
  | 'RUNNING'
  | 'STOPPING'
  | 'STOPPED'
  | 'FAILED'
  | 'UNKNOWN';

export function normalizeAgentStatus(status: string | undefined): AgentProcessStatus {
  switch (status) {
    case 'IDLE':
    case 'STARTING':
    case 'RUNNING':
    case 'STOPPING':
    case 'STOPPED':
    case 'FAILED':
      return status;
    default:
      return 'UNKNOWN';
  }
}

export interface AgentHealthWatchOptions {
  sessionId: string;
  agentId: string;
  /** Injected status probe (server/agora/agent.ts#status in production). */
  getStatus: (agentId: string) => Promise<string>;
  /** Injected fan-out (telemetry hub broadcast in production). */
  emit: (sessionId: string, event: ServerEvent) => void;
  intervalMs?: number;
  now?: () => number;
}

/**
 * Poll the agent process status and emit a health event on every change
 * (plus once immediately). Returns a stop function. Poll failures emit a
 * health event with agentStatus 'UNKNOWN' rather than throwing — telemetry
 * and SSE must never crash on a status probe.
 */
export function startAgentHealthWatch(options: AgentHealthWatchOptions): () => void {
  const intervalMs = options.intervalMs ?? AGENT_STATUS_POLL_MS;
  const now = options.now ?? (() => Date.now());
  let lastStatus: AgentProcessStatus | null = null;
  let stopped = false;

  async function poll(): Promise<void> {
    let status: AgentProcessStatus;
    try {
      status = normalizeAgentStatus(await options.getStatus(options.agentId));
    } catch {
      status = 'UNKNOWN';
    }
    if (stopped || status === lastStatus) return;
    lastStatus = status;
    options.emit(options.sessionId, {
      type: 'health',
      agentStatus: status,
      ts: now(),
    });
  }

  void poll();
  const timer = setInterval(() => {
    void poll();
  }, intervalMs);
  timer.unref?.();

  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
