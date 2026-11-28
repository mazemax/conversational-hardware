/**
 * LLM tool calling for the quest (PRD F-B6).
 *
 * Mechanism: the agora-agents SDK exposes inline synchronous REST tools on the
 * LLM vendor options (`tools?: LlmTool[]`, gated by advancedFeatures
 * enable_tools). When the managed LLM decides to call a tool, the ConvoAI
 * engine itself executes the configured HTTP request and feeds the JSON
 * response back into the model context. Each tool below POSTs to our own
 * /api/tools/quest route with the session id baked into the body template, so
 * tool effects land in the same server-side quest engine the dashboard reads.
 * No custom-LLM proxy is required — the managed pipeline stays intact.
 *
 * Handlers are pure: they map (tool, sessionId) onto the quest engine via an
 * injected engine resolver and return JSON-serializable results. The HTTP
 * route is a thin shell over executeQuestTool.
 */
import type {
  AudioPath,
  InputSource,
  QuestState,
  QuestStateName,
} from '@/lib/types';
import type { QuestEngine } from '@/server/quest/engine';

export const QUEST_TOOL_NAMES = [
  'pause_quest',
  'resume_quest',
  'end_quest',
  'get_quest_state',
] as const;

export type QuestToolName = (typeof QUEST_TOOL_NAMES)[number];

export function isQuestToolName(value: unknown): value is QuestToolName {
  return (
    typeof value === 'string' &&
    (QUEST_TOOL_NAMES as readonly string[]).includes(value)
  );
}

// ---------------------------------------------------------------------------
// Tool definitions (structurally compatible with the SDK's LlmTool)
// ---------------------------------------------------------------------------

export interface QuestToolDefinition {
  type: 'function';
  function: {
    name: QuestToolName;
    description: string;
    parameters: {
      type: 'object';
      properties: Record<string, unknown>;
      required?: string[];
    };
  };
  execution: { mode: 'sync' };
  server: {
    method: 'POST';
    url: string;
    body: Record<string, unknown>;
    timeout_ms: number;
  };
}

const TOOL_DESCRIPTIONS: Record<QuestToolName, string> = {
  pause_quest:
    'Pause the activity. Call this FIRST when the participant asks to pause, rest, says they are tired, or needs a break — then confirm warmly in your own words. While paused, movement does not advance progress.',
  resume_quest:
    'Resume the activity after a pause. Call this FIRST when the participant asks to resume, continue, or says they are ready — then greet them like a friend returning.',
  end_quest:
    'End the activity early. Call this FIRST when the participant asks to stop, quit, or end the activity — then thank them warmly. Ending early is always okay; never pressure them to continue.',
  get_quest_state:
    'Get the live activity state: current state, movements completed, target, and movements remaining. Call this whenever the participant asks about progress ("how many left?"). Never guess or invent numbers.',
};

/**
 * Build the four tool definitions for one session. The ConvoAI engine calls
 * baseUrl/api/tools/quest from Agora's cloud, so baseUrl must be publicly
 * reachable (deployment URL or tunnel); the session id is baked into the body
 * template as a constant so no template variables are needed.
 */
export function buildQuestToolDefinitions(
  baseUrl: string,
  sessionId: string,
): QuestToolDefinition[] {
  const url = `${baseUrl.replace(/\/+$/, '')}/api/tools/quest`;
  return QUEST_TOOL_NAMES.map((name) => ({
    type: 'function',
    function: {
      name,
      description: TOOL_DESCRIPTIONS[name],
      parameters: { type: 'object', properties: {} },
    },
    execution: { mode: 'sync' },
    server: {
      method: 'POST',
      url,
      body: { session_id: sessionId, tool: name },
      timeout_ms: 5000,
    },
  }));
}

// ---------------------------------------------------------------------------
// Pure handlers
// ---------------------------------------------------------------------------

export interface QuestToolStateView {
  state: QuestStateName;
  progress: number;
  target: number;
  remaining: number;
  inputSource: InputSource;
  audioPath: AudioPath;
}

export interface QuestToolResult {
  ok: boolean;
  tool: QuestToolName;
  /** Present when the engine refused the transition, or the call was an
   * idempotent no-op (e.g. pausing an already-paused quest). */
  reason?: string;
  state: QuestToolStateView;
}

export interface QuestToolDeps {
  getEngine: (sessionId: string) => QuestEngine | undefined;
}

function view(state: QuestState): QuestToolStateView {
  return {
    state: state.state,
    progress: state.progress,
    target: state.target,
    remaining: Math.max(0, state.target - state.progress),
    inputSource: state.inputSource,
    audioPath: state.audioPath,
  };
}

/**
 * Execute one tool call against the live engine. Returns null when the
 * session id is unknown (the route maps that to 404). Never throws — voice
 * tools fire at awkward times, and the model needs a JSON answer either way.
 *
 * Idempotence: pause on an already-paused quest, resume on an already-active
 * one, and end on an already-ended one all succeed with a `reason` note —
 * a participant repeating themselves must never produce a tool error.
 */
export function executeQuestTool(
  tool: QuestToolName,
  sessionId: string,
  deps: QuestToolDeps,
): QuestToolResult | null {
  const engine = deps.getEngine(sessionId);
  if (!engine) return null;

  switch (tool) {
    case 'pause_quest': {
      const result = engine.pause();
      if (!result.ok && result.state.state === 'paused') {
        return { ok: true, tool, reason: 'already paused', state: view(result.state) };
      }
      return { ok: result.ok, tool, reason: result.reason, state: view(result.state) };
    }
    case 'resume_quest': {
      const result = engine.resume();
      if (!result.ok && result.state.state === 'active') {
        return { ok: true, tool, reason: 'already active', state: view(result.state) };
      }
      return { ok: result.ok, tool, reason: result.reason, state: view(result.state) };
    }
    case 'end_quest': {
      const result = engine.end();
      if (!result.ok) {
        const s = result.state.state;
        if (s === 'stopped' || s === 'completed') {
          return { ok: true, tool, reason: `already ${s}`, state: view(result.state) };
        }
      }
      return { ok: result.ok, tool, reason: result.reason, state: view(result.state) };
    }
    case 'get_quest_state': {
      return { ok: true, tool, state: view(engine.getState()) };
    }
  }
}
