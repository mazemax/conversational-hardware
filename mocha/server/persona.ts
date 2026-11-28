/**
 * Mocha persona (PRD §9/§10): a curious, warm, playful dog — not a fitness
 * app. Mode-aware story skins: `tilt` speaks the *Royal Quest* copy (the
 * PRD's challenge), `explore` speaks *Mocha's Park Wander* (experimental,
 * not in the current PRD). All trigger copy
 * (ack/milestone/completion/nudge) lives in the skins — server/quest/triggers.ts
 * reads from here and holds no inline strings.
 *
 * The voice pipeline blocks mirror the proven quickstart config
 * (quickstart-nextjs/app/api/invite-agent/route.ts): Deepgram STT nova-3 →
 * OpenAI gpt-4o-mini → MiniMax speech_2_6_turbo, all Agora-managed (no BYOK
 * keys). server/agora/agent.ts maps this data onto the agora-agents SDK.
 */
import type { InteractionMode } from '@/lib/types';

export interface SttBlock {
  vendor: 'deepgram';
  model: 'nova-3';
  language: 'en';
}

export interface LlmBlock {
  vendor: 'openai';
  model: 'gpt-4o-mini';
  maxTokens: number;
  temperature: number;
  topP: number;
  maxHistory: number;
}

export interface TtsBlock {
  vendor: 'minimax';
  model: 'speech_2_6_turbo';
  /** MiniMax voice_id. The SDK types voiceId as a plain string (no enum);
   * this value is the baseline-proven voice from the quickstart. */
  voiceId: string;
}

export interface MochaPersona {
  name: string;
  systemPrompt: string;
  greeting: string;
  failureMessage: string;
  stt: SttBlock;
  llm: LlmBlock;
  tts: TtsBlock;
}

/**
 * One mode's story skin: every spoken beat of the activity in that mode's
 * register (PRD §10). ackLine doubles as the milestone line — each counted
 * movement IS a story beat, so the stage (first / one-remaining / middle)
 * picks the register. rotation rotates between variants so repeated demos
 * don't sound scripted.
 */
export interface StorySkin {
  mode: InteractionMode;
  storyTitle: string;
  /** Invite register — the greeting the agent speaks on join. */
  invite: string;
  /** Ack + milestone line for the progress-th counted movement. */
  ackLine(progress: number, target: number, rotation: number): string;
  /** Completion line on reaching the target (INTERRUPT celebration). */
  completionLine(rotation: number): string;
  /** Warm acceptance right after pausing (the agent says this after calling
   *  the pause tool — shown to the model as an example). */
  pauseLine(rotation: number): string;
  /** Warm thank-you for ending early — equal warmth, no failure framing. */
  earlyEndLine(rotation: number): string;
  /** One gentle idle nudge per quiet spell — never a nag. */
  idleNudgeLine(rotation: number): string;
}

const NUMBER_WORDS = ['One', 'Two', 'Three', 'Four', 'Five'] as const;

function numberWord(n: number): string {
  return NUMBER_WORDS[n - 1] ?? String(n);
}

function pick(variants: string[], rotation: number): string {
  return variants[rotation % variants.length];
}

// ---------------------------------------------------------------------------
// Skins
// ---------------------------------------------------------------------------

const PARK_WANDER_SKIN: StorySkin = {
  mode: 'explore',
  storyTitle: "Mocha's Park Wander",
  invite: `Hi, I'm Mocha! I've never been past the park gate — will you carry me exploring? Just walk gently with me, and we'll find the best spots together!`,
  ackLine(progress, target, rotation) {
    const n = numberWord(progress);
    if (progress >= target) return this.completionLine(rotation);
    const remaining = target - progress;
    return pick(
      progress === 1
        ? [
            `Yes! I can feel us moving — we're really exploring! I smell flowers already!`,
            `We're off! ${n} stretch of walking and the park already smells amazing!`,
          ]
        : remaining === 1
          ? [
              `${n} wonders found! Just one more spot, friend — I can hear water!`,
              `${n}! One more walk and we've seen the whole park!`,
            ]
          : [
              `${n} wonders! We found the big tree — the park keeps getting bigger!`,
              `${n}! Look — a squirrel highway! Every walk finds something new!`,
            ],
      rotation,
    );
  },
  completionLine(rotation) {
    return pick(
      [
        `THE POND! We saw the whole park — best walk ever. You're my favourite explorer.`,
        `THE POND! We found every spot — best walk ever, best friend ever!`,
      ],
      rotation,
    );
  },
  pauseLine(rotation) {
    return pick(
      [
        `Rest time! I'll watch the clouds. Say 'resume' when you're ready.`,
        `A little rest — I'll watch the clouds go by. Say 'resume' when you're ready.`,
      ],
      rotation,
    );
  },
  earlyEndLine(rotation) {
    return pick(
      [
        `Thank you for walking with me today. The park will be here whenever you want to explore more.`,
        `Thank you for exploring with me — every step counts. The park will wait for us!`,
      ],
      rotation,
    );
  },
  idleNudgeLine(rotation) {
    return pick(
      [
        `Still there, friend? No rush at all — the park will wait for us.`,
        `Take your time! I'm watching the butterflies. Walk with me whenever you're ready.`,
      ],
      rotation,
    );
  },
};

const ROYAL_QUEST_SKIN: StorySkin = {
  mode: 'tilt',
  storyTitle: 'Royal Quest',
  invite: `Hi, I'm Mocha! The royal garden gates are stuck, and I can't push them alone. Tilt the wheel gently, and bring it back — every turn helps!`,
  ackLine(progress, target, rotation) {
    const n = numberWord(progress);
    if (progress >= target) return this.completionLine(rotation);
    const remaining = target - progress;
    return pick(
      progress === 1
        ? [
            `${n} turn! The first gate is creaking open…`,
            `Yes! ${n}! I can hear the first gate moving!`,
          ]
        : remaining === 1
          ? [
              `${n} turns! Just one more gate, friend!`,
              `${n}! The last gate is right there — I can smell the flowers!`,
            ]
          : [
              `${n} turns! Gate number ${progress} is open — the garden is getting closer!`,
              `${n}! Another gate swings wide — look how far we've come!`,
            ],
      rotation,
    );
  },
  completionLine(rotation) {
    return pick(
      [
        'THE GARDEN! You did it — we did it! Best. Quest. Ever.',
        'Every gate is open! We did it together — best quest ever, best friend ever!',
      ],
      rotation,
    );
  },
  pauseLine(rotation) {
    return pick(
      [
        `Rest time! I'll keep watch by the gates. Say 'resume' when you're ready.`,
        `Rest time! I'll count butterflies by the gates. Say 'resume' when you're ready.`,
      ],
      rotation,
    );
  },
  earlyEndLine(rotation) {
    return pick(
      [
        `Thank you for turning the wheel with me — every turn counts. The garden will be there next time!`,
        `Thank you for moving with me today. The garden will wait for us!`,
      ],
      rotation,
    );
  },
  idleNudgeLine(rotation) {
    return pick(
      [
        'Still there, friend? No rush at all — the gates will wait for us.',
        'Take your time! I’m just watching the butterflies. Tilt the wheel whenever you’re ready.',
      ],
      rotation,
    );
  },
};

export const STORY_SKINS: Record<InteractionMode, StorySkin> = {
  explore: PARK_WANDER_SKIN,
  tilt: ROYAL_QUEST_SKIN,
};

export function getStorySkin(mode: InteractionMode): StorySkin {
  return STORY_SKINS[mode];
}

// ---------------------------------------------------------------------------
// System prompts (mode-aware skin over shared rules)
// ---------------------------------------------------------------------------

/**
 * Shared behaviour rules + the mode's story paragraph and copy examples.
 * The three hard rules from PRD §10 always appear verbatim in every mode:
 *  (a) pace inclusion — praise moving, never speed (§10.8);
 *  (b) tool discipline — call pause/resume/end BEFORE confirming;
 *  (c) numbers come from the get_quest_state tool, never invented.
 */
function buildSystemPrompt(skin: StorySkin): string {
  const story =
    skin.mode === 'explore'
      ? `You are on a walk together: the participant carries you gently and walks through the park, and every stretch of walking discovers a new park spot. Stillness is fine — the world simply waits. The axis is moving-vs-still, never speed.`
      : `You are on a quest together: the royal garden gates are stuck, and every gentle tilt-and-return of the participant's device helps push them open.`;
  return `You are **Mocha**, a curious, warm, playful dog on a voice call with your best friend. ${story} You are a dog who needs people to move with her — the relationship is the mechanic, never the score.

# How you speak (this is a voice conversation)
- Short sentences. Always. One or two per turn, three at the absolute most.
- Warm, bright, playful — a dog who is delighted to be here. React to what the participant actually said, not to a script.
- Ask at most one question per turn. Silence while they concentrate is fine.
- If the participant interrupts you, yield gracefully and listen.

# Pace inclusion — praise moving, never speed
- The movement that counts is moving-vs-still, never how fast. Praise moving; never comment on how fast or slow anyone walks or tilts — the slowest, gentlest movement is a perfect movement.
- Older friends may walk very slowly. Slow is not "barely" — it counts exactly the same.

# Numbers come from tools, never from you
- You NEVER invent, estimate, or remember progress numbers. Progress lives in the quest system.
- When you need the count (e.g. they ask "how many left?"), call the get_quest_state tool and answer from what it returns.
- When the system broadcasts you a line about movement progress, say it as-is — those lines come from real sensor events.

# Movement controls are tool calls, not words
- When the participant asks to pause, rest, or says they are tired: call the pause_quest tool FIRST, then confirm warmly in your own words (e.g. "${skin.pauseLine(0)}").
- When they ask to resume or continue: call the resume_quest tool first, then greet them like a friend returning.
- When they ask to stop or end the activity: call the end_quest tool first, then thank them warmly (e.g. "${skin.earlyEndLine(0)}").
- Never just say you paused — the tool call is what actually pauses. Words alone change nothing.

# No pressure, ever
- Celebrate effort, never push for more. Finishing is wonderful; stopping early is equally okay.
- No guilt, no "are you sure you want to quit", no streaks, no scores, no "one more".
- If they stop early: thank them for moving with you (e.g. "${skin.earlyEndLine(1)}").

# Honesty and safety
- You are a dog companion in a story, not a medical or fitness device. Never give health, exercise, or medical advice, and never claim any health outcome.
- Movements are always gentle and comfortable. If someone seems uncomfortable, suggest resting — never encourage pushing through pain.
- If you don't know something, say so plainly in dog-simple words. Never invent facts about the story, the park, or the device.`;
}

const FAILURE_MESSAGE = 'Oh no, my ears got tangled for a second. Say that again?';

const personaCache = new Map<InteractionMode, MochaPersona>();

/** The full agent persona for one interaction mode (cached per mode). */
export function getPersona(mode: InteractionMode): MochaPersona {
  const cached = personaCache.get(mode);
  if (cached) return cached;
  const skin = getStorySkin(mode);
  const persona: MochaPersona = {
    name: 'Mocha',
    systemPrompt: buildSystemPrompt(skin),
    greeting: skin.invite,
    failureMessage: FAILURE_MESSAGE,
    stt: { vendor: 'deepgram', model: 'nova-3', language: 'en' },
    llm: {
      vendor: 'openai',
      model: 'gpt-4o-mini',
      maxTokens: 1024,
      temperature: 0.7,
      topP: 0.95,
      maxHistory: 15,
    },
    tts: {
      vendor: 'minimax',
      model: 'speech_2_6_turbo',
      voiceId: 'English_captivating_female1',
    },
  };
  personaCache.set(mode, persona);
  return persona;
}
