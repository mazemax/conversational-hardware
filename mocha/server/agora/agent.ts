/**
 * ConvoAI agent lifecycle — shape copied from the proven quickstart:
 *  - start: quickstart-nextjs/app/api/invite-agent/route.ts (agora-agents SDK,
 *    Deepgram STT → OpenAI LLM → MiniMax TTS, turnDetection.config,
 *    advancedFeatures.enable_rtm + enable_tools, parameters.data_channel 'rtm',
 *    enable_metrics + enable_error_message).
 *  - stop:  quickstart-nextjs/app/api/stop-conversation/route.ts (idempotent —
 *    already-stopping/stopped agents don't throw).
 *
 * Auth is token-only: AgoraClient is constructed with appId + appCertificate
 * and the SDK signs every REST call with a ConvoAI token
 * (`Authorization: agora token=…`), never Basic Auth. The agent's channel
 * token is minted explicitly in server/agora/tokens.ts and passed to
 * createSession, so no Basic credential ever appears.
 *
 * Every public function throws typed AgentError subclasses — the API layer
 * maps them to ApiError responses and never leaks stack traces.
 */
import { randomUUID } from 'crypto';
import '@/server/agora/token-compat';
import {
  AgoraClient,
  Agent,
  Area,
  DeepgramSTT,
  ExpiresIn,
  MiniMaxTTS,
  OpenAI,
  type AgentSession,
  type SpeakPriority,
} from 'agora-agents';
import { AGENT_NAME_PREFIX, AGENT_START_WATCHDOG_MS } from '@/lib/constants';
import { getAgoraAppCertificate, getAgoraAppId } from '@/lib/env';
import type { MochaPersona } from '@/server/persona';
import type { QuestSession } from '@/server/session-store';
import { buildAgentToken } from '@/server/agora/tokens';
import type { QuestToolDefinition } from '@/server/quest/tools';

/** agent_rtc_uid — the string "0" sentinel (quickstart AGENTS.md gotcha). */
export const AGENT_RTC_UID = '0';

const WATCHDOG_POLL_MS = 1000;

// ---------------------------------------------------------------------------
// Typed errors
// ---------------------------------------------------------------------------

export type AgentErrorCode =
  | 'AGENT_START_FAILED'
  | 'AGENT_STOP_FAILED'
  | 'AGENT_SPEAK_FAILED'
  | 'AGENT_STATUS_FAILED'
  | 'AGENT_NOT_LIVE';

export class AgentError extends Error {
  readonly code: AgentErrorCode;
  /** True when the start watchdog expired before the agent reached RUNNING. */
  readonly watchdog: boolean;

  constructor(code: AgentErrorCode, message: string, watchdog = false) {
    super(message);
    this.name = 'AgentError';
    this.code = code;
    this.watchdog = watchdog;
  }
}

// ---------------------------------------------------------------------------
// Live session registry (agentId → SDK AgentSession, for speak/status)
// ---------------------------------------------------------------------------

const liveSessions = new Map<string, AgentSession>();

function requireLiveSession(agentId: string): AgentSession {
  const session = liveSessions.get(agentId);
  if (!session) {
    throw new AgentError(
      'AGENT_NOT_LIVE',
      `No live agent session for agentId: ${agentId}`,
    );
  }
  return session;
}

function toAgentError(
  code: AgentErrorCode,
  prefix: string,
  error: unknown,
): AgentError {
  const detail = error instanceof Error ? error.message : String(error);
  return new AgentError(code, `${prefix}: ${detail}`);
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

function newAgoraClient(): AgoraClient {
  return new AgoraClient({
    area: Area.US,
    appId: getAgoraAppId(),
    appCertificate: getAgoraAppCertificate(),
  });
}

/**
 * Build the ConvoAI pipeline for Mocha. Provider blocks come from the persona
 * and mirror the quickstart's proven keyless (Agora-managed) preset config.
 */
export function buildAgent(
  persona: MochaPersona,
  options?: { tools?: QuestToolDefinition[] },
): Agent {
  const client = newAgoraClient();

  return new Agent({
    client,
    instructions: persona.systemPrompt,
    greeting: persona.greeting,
    failureMessage: persona.failureMessage,
    maxHistory: 50,
    // VAD controls how the agent detects the start and end of a user's turn.
    turnDetection: {
      config: {
        speech_threshold: 0.5,
        start_of_speech: {
          mode: 'vad',
          vad_config: {
            interrupt_duration_ms: 160, // ms of speech before interruption triggers
            prefix_padding_ms: 300, // audio captured before speech is detected
          },
        },
        end_of_speech: {
          mode: 'vad',
          vad_config: {
            silence_duration_ms: 480, // ms of silence before turn ends
          },
        },
      },
    },
    // RTM is required for transcript events in the browser client.
    // enable_tools is required for LLM tool invocation.
    advancedFeatures: { enable_rtm: true, enable_tools: true },
    // Required for browser RTM events:
    // - data_channel: 'rtm' enables RTM delivery path for state/metrics/errors
    // - enable_error_message emits AGENT_ERROR payloads
    // - enable_metrics emits AGENT_METRICS latency payloads
    parameters: {
      audio_scenario: 'chorus',
      data_channel: 'rtm',
      enable_error_message: true,
      enable_metrics: true,
    },
  })
    .withStt(
      new DeepgramSTT({
        model: persona.stt.model,
        language: persona.stt.language,
      }),
    )
    .withLlm(
      new OpenAI({
        model: persona.llm.model,
        greetingMessage: persona.greeting,
        failureMessage: persona.failureMessage,
        maxHistory: persona.llm.maxHistory,
        params: {
          max_tokens: persona.llm.maxTokens,
          temperature: persona.llm.temperature,
          top_p: persona.llm.topP,
        },
        // Inline synchronous REST tools executed by the ConvoAI engine
        // against our own /api/tools/quest endpoint (see server/quest/tools.ts).
        ...(options?.tools?.length ? { tools: options.tools } : {}),
      }),
    )
    .withTts(
      new MiniMaxTTS({
        model: persona.tts.model,
        voiceId: persona.tts.voiceId,
      }),
    );
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

export interface StartAgentResult {
  agentId: string;
  agentName: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Watchdog (AGENT_START_WATCHDOG_MS): poll the agent until it reports RUNNING.
 * session.start() resolving only means the start request was accepted — the
 * demo treats "agent is actually RUNNING" as the live signal. FAILED or
 * timeout returns a structured AgentStartError, never a raw SDK exception.
 */
async function waitForRunning(
  session: AgentSession,
  timeoutMs: number,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    let status: string | undefined;
    try {
      const info = await session.getInfo();
      status = info.status;
    } catch (error) {
      throw toAgentError(
        'AGENT_START_FAILED',
        'failed to poll agent status',
        error,
      );
    }
    if (status === 'RUNNING') return;
    if (status === 'FAILED' || status === 'STOPPED') {
      throw new AgentError(
        'AGENT_START_FAILED',
        `agent entered ${status} before reaching RUNNING`,
      );
    }
    if (Date.now() >= deadline) {
      throw new AgentError(
        'AGENT_START_FAILED',
        `agent did not reach RUNNING within ${timeoutMs}ms (last status: ${status ?? 'unknown'})`,
        true,
      );
    }
    await sleep(WATCHDOG_POLL_MS);
  }
}

/**
 * Start the Mocha agent for a session: build pipeline, createSession with the
 * proven quickstart shape, start, then hold the RUNNING watchdog.
 */
export async function startAgent(
  session: Pick<QuestSession, 'channel'>,
  persona: MochaPersona,
  options?: { tools?: QuestToolDefinition[] },
): Promise<StartAgentResult> {
  const agentName = `${AGENT_NAME_PREFIX}${randomUUID().slice(0, 8)}`;
  let agentSession: AgentSession;
  let agentId: string;
  try {
    const agent = buildAgent(persona, { tools: options?.tools });
    agentSession = agent.createSession({
      name: agentName,
      channel: session.channel,
      token: buildAgentToken({ channel: session.channel, agentUid: AGENT_RTC_UID }),
      agentUid: AGENT_RTC_UID, // string "0" — never a number
      remoteUids: ['*'],
      idleTimeout: 30,
      expiresIn: ExpiresIn.hours(1),
      debug: false, // enable debug to show restful API calls in the console
    });
    agentId = await agentSession.start();
  } catch (error) {
    throw toAgentError('AGENT_START_FAILED', 'failed to start agent', error);
  }

  try {
    await waitForRunning(agentSession, AGENT_START_WATCHDOG_MS);
  } catch (error) {
    // Best-effort cleanup so a wedged agent doesn't hold a channel slot.
    try {
      await agentSession.stop();
    } catch {
      // ignored — the agent may never have reached a stoppable state
    }
    throw error instanceof AgentError
      ? error
      : toAgentError('AGENT_START_FAILED', 'agent start watchdog failed', error);
  }

  liveSessions.set(agentId, agentSession);
  return { agentId, agentName };
}

/** Error shape from AgoraClient.stopAgent — copied from the quickstart's stop route. */
function isAgentAlreadyStoppingOrStopped(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;

  const maybeErr = error as {
    statusCode?: number;
    body?: { detail?: string; reason?: string };
    message?: string;
  };

  const statusCode = maybeErr.statusCode;
  const reason = maybeErr.body?.reason?.toLowerCase();
  const detail =
    maybeErr.body?.detail?.toLowerCase() ?? maybeErr.message?.toLowerCase() ?? '';

  if (statusCode === 404) return true;
  if (
    reason === 'invalidrequest' &&
    detail.includes('already in the process of shutting down')
  ) {
    return true;
  }
  return false;
}

/** Stop an agent; idempotent — already-stopping/stopped agents don't throw. */
export async function stopAgent(
  agentId: string,
): Promise<'stopped' | 'already-stopping'> {
  try {
    await newAgoraClient().stopAgent(agentId);
  } catch (error) {
    if (isAgentAlreadyStoppingOrStopped(error)) {
      liveSessions.delete(agentId);
      return 'already-stopping';
    }
    throw toAgentError('AGENT_STOP_FAILED', 'failed to stop agent', error);
  }

  liveSessions.delete(agentId);
  return 'stopped';
}

/**
 * Speak a line through the agent's TTS (SDK session.say path).
 * INTERRUPT for the completion celebration, APPEND for per-movement
 * acknowledgments, IGNORE for low-priority chatter.
 */
export async function speak(
  agentId: string,
  text: string,
  priority: SpeakPriority,
): Promise<void> {
  try {
    await requireLiveSession(agentId).say(text, { priority });
  } catch (error) {
    throw error instanceof AgentError
      ? error
      : toAgentError('AGENT_SPEAK_FAILED', 'failed to speak', error);
  }
}

/** Current agent process status (IDLE/STARTING/RUNNING/STOPPING/STOPPED/FAILED). */
export async function status(agentId: string): Promise<string> {
  try {
    const info = await requireLiveSession(agentId).getInfo();
    return info.status ?? 'UNKNOWN';
  } catch (error) {
    throw error instanceof AgentError
      ? error
      : toAgentError('AGENT_STATUS_FAILED', 'failed to get agent status', error);
  }
}

/** Test-only: drop a session from the live map without calling Agora. */
export function forgetAgentSession(agentId: string): void {
  liveSessions.delete(agentId);
}
