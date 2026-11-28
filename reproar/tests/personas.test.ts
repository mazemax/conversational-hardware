import { describe, expect, it } from 'vitest';
import {
  PERSONAS,
  PERSONA_IDS,
  getPersona,
  isPersonaId,
} from '@/server/personas';

describe('persona registry', () => {
  it('has exactly the sergeant and physio profiles', () => {
    expect(PERSONA_IDS.sort()).toEqual(['physio', 'sergeant']);
    expect(PERSONAS.sergeant.id).toBe('sergeant');
    expect(PERSONAS.physio.id).toBe('physio');
  });

  it('isPersonaId validates known ids only', () => {
    expect(isPersonaId('sergeant')).toBe(true);
    expect(isPersonaId('physio')).toBe(true);
    expect(isPersonaId('ada')).toBe(false);
    expect(isPersonaId(undefined)).toBe(false);
    expect(getPersona('sergeant').label).toBe('Sergeant Roar');
    expect(getPersona('physio').label).toBe('Physio Pip');
  });

  it('profiles have distinct greetings, prompts and display names', () => {
    const { sergeant, physio } = PERSONAS;
    expect(sergeant.greeting).not.toBe(physio.greeting);
    expect(sergeant.systemPrompt).not.toBe(physio.systemPrompt);
    expect(sergeant.displayName).not.toBe(physio.displayName);
    expect(sergeant.label).not.toBe(physio.label);
  });

  it('every profile carries a non-empty TTS voice id and LLM params', () => {
    for (const id of PERSONA_IDS) {
      const p = PERSONAS[id];
      expect(typeof p.ttsVoiceId).toBe('string');
      expect(p.ttsVoiceId.length).toBeGreaterThan(0);
      expect(p.llmParams.model).toBe('gpt-4o-mini');
      expect(p.llmParams.maxTokens).toBeGreaterThan(0);
      expect(p.llmParams.temperature).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('prompt behavioral constraints (PRD §9)', () => {
  for (const id of PERSONA_IDS) {
    const prompt = PERSONAS[id].systemPrompt;
    const lower = prompt.toLowerCase();

    it(`${id}: written for a live voice conversation`, () => {
      expect(lower).toContain('voice');
      expect(lower).toContain('live fitness coach');
    });

    it(`${id}: enforces 1-2 short sentences`, () => {
      expect(lower).toContain('one or two short sentences');
    });

    it(`${id}: forbids listing/enumerating`, () => {
      expect(lower).toContain('never list or enumerate');
    });

    it(`${id}: requires speaking numbers clearly`, () => {
      expect(lower).toContain('numbers clearly');
    });

    it(`${id}: never self-counts reps — system lines via broadcast only`, () => {
      expect(lower).toContain('never count reps');
      expect(lower).toContain('broadcast');
    });

    it(`${id}: handles pause and resume`, () => {
      expect(lower).toContain('pause');
      expect(lower).toContain('resume');
    });

    it(`${id}: at most one question per turn`, () => {
      expect(lower).toContain('at most one question');
    });
  }
});

describe('persona voice direction', () => {
  it('sergeant addresses the user as MAGNUM with clipped commands', () => {
    expect(PERSONAS.sergeant.systemPrompt).toContain('MAGNUM');
    expect(PERSONAS.sergeant.systemPrompt.toLowerCase()).toContain('clipped commands');
  });

  it('physio never uses the sergeant address and coaches range + breathing', () => {
    const lower = PERSONAS.physio.systemPrompt.toLowerCase();
    expect(PERSONAS.physio.systemPrompt).not.toContain('MAGNUM');
    expect(lower).toContain('range of motion');
    expect(lower).toContain('breath');
  });

  it('greetings are short and persona-distinct', () => {
    for (const id of PERSONA_IDS) {
      const g = PERSONAS[id].greeting;
      expect(g.length).toBeGreaterThan(10);
      expect(g.length).toBeLessThan(160);
      expect(g).toContain('pause');
    }
  });
});
