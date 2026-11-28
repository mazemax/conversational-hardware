import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IDLE_NUDGE_MS } from '@/lib/constants';
import type { InteractionMode } from '@/lib/types';
import { getStorySkin } from '@/server/persona';
import { createQuestTriggers } from '@/server/quest/triggers';

function setup(mode: InteractionMode = 'tilt') {
  const speak = vi.fn<(text: string, priority: string) => void>();
  const triggers = createQuestTriggers({
    speak,
    idleNudgeMs: IDLE_NUDGE_MS,
    getMode: () => mode,
  });
  return { speak, triggers };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('per-movement acknowledgment + story-beat milestones', () => {
  it('speaks an APPEND line naming the progress on each counted movement', () => {
    const { speak, triggers } = setup('tilt');
    triggers.onMovementCounted(1, 3, false);
    expect(speak).toHaveBeenCalledTimes(1);
    const [text, priority] = speak.mock.calls[0];
    expect(priority).toBe('APPEND');
    expect(text).toBe(getStorySkin('tilt').ackLine(1, 3, 0));
    expect(text).toContain('One');
    expect(text.toLowerCase()).toContain('gate');
  });

  it('explore mode speaks the Park Wander register', () => {
    const { speak, triggers } = setup('explore');
    triggers.onMovementCounted(1, 3, false);
    const [text, priority] = speak.mock.calls[0];
    expect(priority).toBe('APPEND');
    expect(text).toBe(getStorySkin('explore').ackLine(1, 3, 0));
    expect(text.toLowerCase()).toContain('exploring');
    // Never the tilt register.
    expect(text.toLowerCase()).not.toContain('gate');
  });

  it('fires a distinct milestone line per beat increment', () => {
    const { speak, triggers } = setup('tilt');
    triggers.onMovementCounted(1, 3, false);
    triggers.onMovementCounted(2, 3, false);
    expect(speak).toHaveBeenCalledTimes(2);
    const first = speak.mock.calls[0][0];
    const second = speak.mock.calls[1][0];
    expect(first).not.toBe(second);
    expect(second).toContain('Two');
  });

  it('rotates line variants so repeated movements do not sound scripted', () => {
    const skin = getStorySkin('tilt');
    const a = skin.ackLine(1, 5, 0);
    const b = skin.ackLine(1, 5, 1);
    expect(a).not.toBe(b);
    expect(skin.ackLine(1, 5, 2)).toBe(a);
  });

  it('target-1 quests jump straight to the completion line', () => {
    const { speak, triggers } = setup('tilt');
    triggers.onMovementCounted(1, 1, true);
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak.mock.calls[0][0]).toBe(getStorySkin('tilt').completionLine(0));
  });

  it('resolves the skin live, so a mode re-key changes the register', () => {
    let mode: InteractionMode = 'explore';
    const speak = vi.fn<(text: string, priority: string) => void>();
    const triggers = createQuestTriggers({
      speak,
      idleNudgeMs: IDLE_NUDGE_MS,
      getMode: () => mode,
    });

    triggers.onMovementCounted(1, 3, false);
    const exploreText = speak.mock.calls[0][0];

    mode = 'tilt';
    triggers.onMovementCounted(2, 3, false);
    const tiltText = speak.mock.calls[1][0];

    expect(exploreText).toBe(getStorySkin('explore').ackLine(1, 3, 0));
    expect(tiltText).toBe(getStorySkin('tilt').ackLine(2, 3, 1));
    expect(exploreText).not.toBe(tiltText);
  });
});

describe('completion', () => {
  it('speaks the completion line with INTERRUPT priority on the target movement', () => {
    const { speak, triggers } = setup('tilt');
    triggers.onMovementCounted(3, 3, true);
    expect(speak).toHaveBeenCalledTimes(1);
    const [text, priority] = speak.mock.calls[0];
    expect(priority).toBe('INTERRUPT');
    expect(text).toContain('GARDEN');

    const explore = setup('explore');
    explore.triggers.onMovementCounted(3, 3, true);
    expect(explore.speak.mock.calls[0][0]).toContain('POND');
  });

  it('completion cancels any pending idle nudge', () => {
    const { speak, triggers } = setup('tilt');
    triggers.onQuestStarted();
    triggers.onMovementCounted(3, 3, true);
    speak.mockClear();
    vi.advanceTimersByTime(IDLE_NUDGE_MS * 3);
    expect(speak).not.toHaveBeenCalled();
  });
});

describe('idle nudge', () => {
  it('fires one gentle APPEND line after a quiet spell', () => {
    const { speak, triggers } = setup('explore');
    triggers.onQuestStarted();
    vi.advanceTimersByTime(IDLE_NUDGE_MS - 1);
    expect(speak).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(speak).toHaveBeenCalledTimes(1);
    const [text, priority] = speak.mock.calls[0];
    expect(priority).toBe('APPEND');
    expect(text).toBe(getStorySkin('explore').idleNudgeLine(0));
  });

  it('the nudge register is mode-specific', () => {
    const { speak, triggers } = setup('tilt');
    triggers.onQuestStarted();
    vi.advanceTimersByTime(IDLE_NUDGE_MS);
    const [text] = speak.mock.calls[0];
    expect(text).toBe(getStorySkin('tilt').idleNudgeLine(0));
    expect(text).not.toBe(getStorySkin('explore').idleNudgeLine(0));
  });

  it('fires at most once per quiet spell', () => {
    const { speak, triggers } = setup('tilt');
    triggers.onQuestStarted();
    vi.advanceTimersByTime(IDLE_NUDGE_MS * 5);
    expect(speak).toHaveBeenCalledTimes(1);
  });

  it('a counted movement starts a new quiet spell (nudge can fire again)', () => {
    const { speak, triggers } = setup('tilt');
    triggers.onQuestStarted();
    vi.advanceTimersByTime(IDLE_NUDGE_MS); // nudge 1
    triggers.onMovementCounted(1, 3, false); // ack + re-arm
    vi.advanceTimersByTime(IDLE_NUDGE_MS); // nudge 2
    const skin = getStorySkin('tilt');
    const nudges = speak.mock.calls.filter(
      ([text]) => text === skin.idleNudgeLine(0) || text === skin.idleNudgeLine(1),
    );
    expect(nudges).toHaveLength(2);
  });

  it('is cancelled by pause and re-armed by resume', () => {
    const { speak, triggers } = setup('tilt');
    triggers.onQuestStarted();
    vi.advanceTimersByTime(IDLE_NUDGE_MS / 2);
    triggers.onPaused();
    vi.advanceTimersByTime(IDLE_NUDGE_MS * 2);
    expect(speak).not.toHaveBeenCalled();

    triggers.onResumed();
    vi.advanceTimersByTime(IDLE_NUDGE_MS);
    expect(speak).toHaveBeenCalledTimes(1);
  });

  it('is cancelled by end', () => {
    const { speak, triggers } = setup('tilt');
    triggers.onQuestStarted();
    triggers.onEnded();
    vi.advanceTimersByTime(IDLE_NUDGE_MS * 2);
    expect(speak).not.toHaveBeenCalled();
  });
});

describe('silence rules', () => {
  it('pause/end/resume/start hooks themselves never speak', () => {
    const { speak, triggers } = setup('tilt');
    triggers.onQuestStarted();
    triggers.onPaused();
    triggers.onResumed();
    triggers.onEnded();
    expect(speak).not.toHaveBeenCalled();
  });

  it('dispose silences everything, including a pending nudge', () => {
    const { speak, triggers } = setup('tilt');
    triggers.onQuestStarted();
    triggers.dispose();
    vi.advanceTimersByTime(IDLE_NUDGE_MS * 2);
    triggers.onMovementCounted(1, 3, false);
    expect(speak).not.toHaveBeenCalled();
  });

  it('a throwing speak implementation never breaks the trigger layer', () => {
    const speak = vi.fn(() => {
      throw new Error('agent gone');
    });
    const triggers = createQuestTriggers({
      speak,
      idleNudgeMs: IDLE_NUDGE_MS,
      getMode: () => 'tilt',
    });
    expect(() => triggers.onMovementCounted(1, 3, false)).not.toThrow();
  });

  it('a rejecting speak promise is swallowed', async () => {
    const speak = vi.fn(() => Promise.reject(new Error('network')));
    const triggers = createQuestTriggers({
      speak,
      idleNudgeMs: IDLE_NUDGE_MS,
      getMode: () => 'tilt',
    });
    triggers.onMovementCounted(1, 3, false);
    // Allow the rejection handler to run — an unhandled rejection would fail
    // the test run.
    await Promise.resolve();
    expect(speak).toHaveBeenCalledTimes(1);
  });
});
