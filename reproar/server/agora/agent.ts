/**
 * ConvoAI agent lifecycle — thin wrapper over the agora-agents SDK, copied in
 * shape from quickstart-nextjs/app/api/invite-agent/route.ts (pipeline config)
 * and app/api/stop-conversation/route.ts (idempotent stop).
 *
 * Speak/interrupt path: the SDK's AgentSession exposes `say(text, { priority })`
 * and `interrupt()` (verified in node_modules/agora-agents type definitions), so
 * no raw REST fallback is needed for either.
 */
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
import type { PersonaProfile } from '@/server/personas';
import { requireAgoraCredentials } from '@/server/agora/tokens';

// agentUid identifies the AI in the RTC channel (same default as the quickstart).
const AGENT_UID = '123456';

/**
 * Live Agent instances kept so the telemetry trigger layer can speak mid-set.
 * Keyed by agentId (returned from session.start()).
 */
const liveSessions = new Map<string, AgentSession>();

/** Build the ConvoAI pipeline for a persona (Deepgram STT → OpenAI LLM → MiniMax TTS). */
export function buildAgent(persona: PersonaProfile): Agent {
  const { appId, appCertificate } = requireAgoraCredentials();

  // AgoraClient authenticates API calls to the Agora Conversational AI service.
  // area: change to Area.EU or Area.AP for European or Asia-Pacific deployments.
  const client = new AgoraClient({
    area: Area.US,
    appId,
    appCertificate,
  });

  const agent = new Agent({
    client,
    instructions: persona.systemPrompt,
    greeting: persona.greeting,
    failureMessage: 'Please wait a moment.',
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
    // RTM is required for transcript/state events in the browser client;
    // enable_tools is required for tool invocation.
    advancedFeatures: { enable_rtm: true, enable_tools: true },
    // data_channel: 'rtm' enables RTM delivery for state/metrics/errors;
    // enable_error_message emits AGENT_ERROR payloads;
    // enable_metrics emits AGENT_METRICS latency payloads.
    parameters: {
      audio_scenario: 'chorus',
      data_channel: 'rtm',
      enable_error_message: true,
      enable_metrics: true,
    },
  })
    .withStt(
      new DeepgramSTT({
        model: 'nova-3',
        language: 'en',
      }),
    )
    .withLlm(
      new OpenAI({
        model: persona.llmParams.model,
        greetingMessage: persona.greeting,
        failureMessage: 'Please wait a moment.',
        maxHistory: persona.llmParams.maxHistory,
        params: {
          max_tokens: persona.llmParams.maxTokens,
          temperature: persona.llmParams.temperature,
          top_p: persona.llmParams.topP,
        },
      }),
    )
    .withTts(
      new MiniMaxTTS({
        model: 'speech_2_6_turbo',
        voiceId: persona.ttsVoiceId,
      }),
    );

  return agent;
}

export interface StartAgentInput {
  channel: string;
  requesterId: string;
}

/** createSession + session.start(); returns the agentId and keeps the session for speak(). */
export async function startAgent(
  agent: Agent,
  input: StartAgentInput,
): Promise<string> {
  const session = agent.createSession({
    channel: input.channel,
    agentUid: AGENT_UID,
    remoteUids: [input.requesterId],
    idleTimeout: 30,
    expiresIn: ExpiresIn.hours(1),
    debug: false, // enable debug to show restful API calls in the console
  });

  const agentId = await session.start();
  liveSessions.set(agentId, session);
  return agentId;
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
export async function stopAgent(agentId: string): Promise<'stopped' | 'already-stopping'> {
  const { appId, appCertificate } = requireAgoraCredentials();

  const client = new AgoraClient({
    area: Area.US,
    appId,
    appCertificate,
  });

  try {
    await client.stopAgent(agentId);
  } catch (error) {
    if (isAgentAlreadyStoppingOrStopped(error)) {
      liveSessions.delete(agentId);
      return 'already-stopping';
    }
    throw error;
  }

  liveSessions.delete(agentId);
  return 'stopped';
}

/**
 * Broadcast a coaching line through the agent's TTS.
 * Uses the SDK session.say() path with the given speak priority
 * (INTERRUPT for urgent form cues, APPEND for milestones, IGNORE for chatter).
 */
export async function speak(
  agentId: string,
  text: string,
  priority: SpeakPriority,
): Promise<void> {
  const session = liveSessions.get(agentId);
  if (!session) {
    throw new Error(`No live agent session for agentId: ${agentId}`);
  }
  await session.say(text, { priority });
}

/** Barge-in: cut off the agent mid-sentence (SDK session.interrupt() path). */
export async function interruptAgent(agentId: string): Promise<void> {
  const session = liveSessions.get(agentId);
  if (!session) {
    throw new Error(`No live agent session for agentId: ${agentId}`);
  }
  await session.interrupt();
}

/** Test-only: drop a session from the live map without calling Agora. */
export function forgetAgentSession(agentId: string): void {
  liveSessions.delete(agentId);
}
