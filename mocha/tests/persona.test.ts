import { describe, expect, it } from 'vitest';

import type { InteractionMode } from '@/lib/types';
import {
  getPersona,
  getStorySkin,
  STORY_SKINS,
  type StorySkin,
} from '@/server/persona';

const MODES: InteractionMode[] = ['explore', 'tilt'];

function expectNonEmpty(value: string) {
  expect(typeof value).toBe('string');
  expect(value.trim().length).toBeGreaterThan(0);
}

describe('story skins', () => {
  it('exist for both interaction modes', () => {
    expect(STORY_SKINS.explore.mode).toBe('explore');
    expect(STORY_SKINS.tilt.mode).toBe('tilt');
  });

  for (const mode of MODES) {
    describe(`${mode} skin`, () => {
      const skin: StorySkin = getStorySkin(mode);

      it('has a story title and a non-empty invite', () => {
        expectNonEmpty(skin.storyTitle);
        expectNonEmpty(skin.invite);
      });

      it('returns non-empty copy for every beat (ack/milestone/pause/complete/early-end/nudge)', () => {
        for (let progress = 1; progress <= 5; progress += 1) {
          for (const rotation of [0, 1]) {
            expectNonEmpty(skin.ackLine(progress, 5, rotation));
          }
        }
        expectNonEmpty(skin.ackLine(1, 3, 0)); // first-beat ack register
        expectNonEmpty(skin.ackLine(2, 3, 0)); // mid-quest milestone register
        expectNonEmpty(skin.completionLine(0));
        expectNonEmpty(skin.completionLine(1));
        expectNonEmpty(skin.pauseLine(0));
        expectNonEmpty(skin.earlyEndLine(0));
        expectNonEmpty(skin.idleNudgeLine(0));
      });

      it('rotates between variants per beat', () => {
        expect(skin.ackLine(1, 3, 0)).not.toBe(skin.ackLine(1, 3, 1));
        expect(skin.completionLine(0)).not.toBe(skin.completionLine(1));
        expect(skin.idleNudgeLine(0)).not.toBe(skin.idleNudgeLine(1));
        // Rotation is stable: every second call repeats.
        expect(skin.ackLine(1, 3, 2)).toBe(skin.ackLine(1, 3, 0));
      });

      it('ackLine at progress === target returns the completion line', () => {
        expect(skin.ackLine(3, 3, 0)).toBe(skin.completionLine(0));
      });
    });
  }

  it('explore and tilt return distinct copy for every beat', () => {
    const explore = getStorySkin('explore');
    const tilt = getStorySkin('tilt');
    expect(explore.storyTitle).not.toBe(tilt.storyTitle);
    expect(explore.invite).not.toBe(tilt.invite);
    for (const rotation of [0, 1]) {
      expect(explore.ackLine(1, 3, rotation)).not.toBe(tilt.ackLine(1, 3, rotation));
      expect(explore.completionLine(rotation)).not.toBe(tilt.completionLine(rotation));
      expect(explore.idleNudgeLine(rotation)).not.toBe(tilt.idleNudgeLine(rotation));
      expect(explore.earlyEndLine(rotation)).not.toBe(tilt.earlyEndLine(rotation));
    }
  });

  it('explore copy uses the PRD §10 Park Wander register', () => {
    const skin = getStorySkin('explore');
    expect(skin.invite).toContain('carry me exploring');
    expect(skin.ackLine(1, 3, 0)).toContain('exploring');
    expect(skin.completionLine(0)).toContain('POND');
    expect(skin.pauseLine(0)).toContain('resume');
  });

  it('tilt copy uses the Royal Quest register', () => {
    const skin = getStorySkin('tilt');
    expect(skin.invite).toContain('royal garden gates');
    expect(skin.ackLine(1, 3, 0)).toContain('gate');
    expect(skin.completionLine(0)).toContain('GARDEN');
  });
});

describe('persona per mode', () => {
  it('greets with the mode invite and names Mocha', () => {
    for (const mode of MODES) {
      const persona = getPersona(mode);
      expect(persona.name).toBe('Mocha');
      expect(persona.greeting).toBe(getStorySkin(mode).invite);
    }
  });

  it('system prompts carry the pace-inclusion rule (PRD §10.8)', () => {
    for (const mode of MODES) {
      const prompt = getPersona(mode).systemPrompt;
      expect(prompt).toContain('Pace inclusion');
      expect(prompt).toContain('praise moving, never speed');
      expect(prompt.toLowerCase()).toContain('how fast or slow');
    }
  });

  it('system prompts carry the tool-discipline rule (tool BEFORE confirming)', () => {
    for (const mode of MODES) {
      const prompt = getPersona(mode).systemPrompt;
      expect(prompt).toContain('call the pause_quest tool FIRST');
      expect(prompt).toContain('call the resume_quest tool first');
      expect(prompt).toContain('call the end_quest tool first');
      expect(prompt).toContain('Words alone change nothing');
    }
  });

  it('system prompts forbid invented numbers (get_quest_state is the source)', () => {
    for (const mode of MODES) {
      const prompt = getPersona(mode).systemPrompt;
      expect(prompt).toContain('NEVER invent');
      expect(prompt).toContain('get_quest_state');
    }
  });

  it('system prompt tells the mode story', () => {
    expect(getPersona('explore').systemPrompt).toContain('park');
    expect(getPersona('tilt').systemPrompt).toContain('royal garden gates');
    // The two prompts are genuinely different skins.
    expect(getPersona('explore').systemPrompt).not.toBe(
      getPersona('tilt').systemPrompt,
    );
  });

  it('voice pipeline blocks are identical across modes (one proven config)', () => {
    const explore = getPersona('explore');
    const tilt = getPersona('tilt');
    expect(explore.stt).toEqual(tilt.stt);
    expect(explore.llm).toEqual(tilt.llm);
    expect(explore.tts).toEqual(tilt.tts);
  });
});
