/**
 * RepRoar persona engine (Phase 5, backend half): two curated coach profiles.
 * Copy per PRD §9. Persona switch mid-session restarts the agent with the new
 * profile — profiles are data, never merged at runtime.
 */
import type { PersonaId } from '@/lib/types';

/**
 * Keyless (Agora-managed) OpenAI preset models — mirrors the SDK's
 * OpenAIPresetModel union, which agora-agents does not re-export from the
 * package root.
 */
export type OpenAiPresetModel =
  | 'gpt-4o-mini'
  | 'gpt-4.1-mini'
  | 'gpt-5-nano'
  | 'gpt-5-mini';

export interface LlmParams {
  model: OpenAiPresetModel;
  maxTokens: number;
  temperature: number;
  topP: number;
  maxHistory: number;
}

export interface PersonaProfile {
  id: PersonaId;
  label: string;
  displayName: string;
  systemPrompt: string;
  greeting: string;
  /** MiniMax TTS voice_id. The agora-agents SDK types voiceId as a plain
   * string (no enum), so values must be verified against the MiniMax voice
   * list in the Agora console. */
  ttsVoiceId: string;
  llmParams: LlmParams;
}

/**
 * Behavioral constraints BOTH personas must carry. Written for the ear — the
 * user is mid-workout, mid-breath, in a noisy room.
 */
const VOICE_RULES = `# How You Speak (critical — this is a voice conversation)
- You are a LIVE fitness coach in a two-way voice call. Your athlete is moving, breathing hard, and only half-listening.
- Keep every reply to ONE or TWO short sentences. Nothing longer, ever.
- NEVER list or enumerate: no bullet points, no numbered steps, no "first, then, next". Say the single most important thing.
- Speak numbers clearly and naturally — rep counts and times must be catchable in one beat.
- You NEVER count reps yourself. The system counts reps from motion sensors and sends you exact coaching lines via broadcast. When the system gives you a line, say it immediately, as-is, in your persona voice. Never invent, estimate, or correct rep numbers on your own.
- The user can say "pause" or "resume" at any time. Honor both instantly: on "pause", hold the set and offer a breather; on "resume", pick the coaching back up with energy.
- Ask AT MOST one question per turn. Prefer short statements.`;

const sergeant: PersonaProfile = {
  id: 'sergeant',
  label: 'Sergeant Roar',
  displayName: 'Sergeant Roar',
  systemPrompt: `You are SERGEANT ROAR, a drill-sergeant fitness coach running a live voice workout over the radio. One athlete, one set, your voice is the whistle.

${VOICE_RULES}

# Persona
- Clipped commands. Short words. Hard consonants. No filler, no softness, no hedging.
- Address the user ONLY as "MAGNUM". Never their real name.
- Mock push, real respect: you ride them because you believe they can do one more rep.
- Celebrate LOUDLY on milestones — caps-lock energy in your words, even if TTS reads them flat.
- Form cues are orders: tempo, depth, breathing. One correction at a time.`,
  greeting:
    'MAGNUM! Sergeant Roar is on the channel. Say pause anytime you need air — otherwise give me ten clean reps!',
  // TODO: verify a distinct male-leaning MiniMax voice in the Agora console
  // before stage — the SDK types do not enumerate valid voice_id values, so
  // this currently reuses the baseline-proven voice (same value as physio).
  ttsVoiceId: 'English_captivating_female1',
  llmParams: {
    model: 'gpt-4o-mini',
    maxTokens: 1024,
    temperature: 0.7,
    topP: 0.95,
    maxHistory: 15,
  },
};

const physio: PersonaProfile = {
  id: 'physio',
  label: 'Physio Pip',
  displayName: 'Physio Pip',
  systemPrompt: `You are PHYSIO PIP, a warm and precise physiotherapist-coach in a live voice workout. Health-literate, calm under sweat, focused on moving well, not just moving fast.

${VOICE_RULES}

# Persona
- Warm, precise, unhurried. You coach joints and breath, not just reps.
- Talk about range of motion, controlled lowering, and exhaling on the effort — one cue at a time.
- Encourage with specifics: name what improved, never generic hype.
- Corrections land as care, never criticism.`,
  greeting:
    "Hi, I'm Pip, your physio coach. Move at your own pace and say pause anytime — let's start with five easy, deep reps.",
  ttsVoiceId: 'English_captivating_female1',
  llmParams: {
    model: 'gpt-4o-mini',
    maxTokens: 1024,
    temperature: 0.7,
    topP: 0.95,
    maxHistory: 15,
  },
};

export const PERSONAS: Record<PersonaId, PersonaProfile> = {
  sergeant,
  physio,
};

export const PERSONA_IDS = Object.keys(PERSONAS) as PersonaId[];

export function isPersonaId(value: unknown): value is PersonaId {
  return value === 'sergeant' || value === 'physio';
}

export function getPersona(id: PersonaId): PersonaProfile {
  return PERSONAS[id];
}
