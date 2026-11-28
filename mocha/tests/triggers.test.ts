import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IDLE_NUDGE_MS } from '@/lib/constants';
import {
  completionLine,
  createQuestTriggers,
  idleNudgeLine,
  stageLine,
} from '@/server/quest/triggers';

function setup() {
  const speak = vi.fn<(text: string, priority: string) => void>();
  const triggers = createQuestTriggers({ speak, idleNudgeMs: IDLE_NUDGE_MS });
  return { speak, triggers };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('per-cycle acknowledgment + gate-stage milestones', () => {
  it('speaks an APPEND line naming the progress on each counted cycle', () => {
    const { speak, triggers } = setup();
    triggers.onCycleCounted(1, 3, false);
    expect(speak).toHaveBeenCalledTimes(1);
    const [text, priority] = speak.mock.calls[0];
    expect(priority).toBe('APPEND');
    expect(text).toContain('One');
    expect(text.toLowerCase()).toContain('gate');
  });

  it('fires a distinct milestone line per stage increment', () => {
    const { speak, triggers } = setup();
    triggers.onCycleCounted(1, 3, false);
    triggers.onCycleCounted(2, 3, false);
    expect(speak).toHaveBeenCalledTimes(2);
    const first = speak.mock.calls[0][0];
    const second = speak.mock.calls[1][0];
    expect(first).not.toBe(second);
    expect(second).toContain('Two');
  });

  it('rotates line variants so repeated cycles do not sound scripted', () => {
    const a = stageLine(1, 5, 0);
    const b = stageLine(1, 5, 1);
    expect(a).not.toBe(b);
    expect(stageLine(1, 5, 2)).toBe(a);
  });

  it('target-1 quests jump straight to the completion line', () => {
    const { speak, triggers } = setup();
    triggers.onCycleCounted(1, 1, true);
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak.mock.calls[0][0]).toBe(completionLine(0));
  });
});

describe('completion', () => {
  it('speaks the completion line with INTERRUPT priority on the target cycle', () => {
    const { speak, triggers } = setup();
    triggers.onCycleCounted(3, 3, true);
    expect(speak).toHaveBeenCalledTimes(1);
    const [text, priority] = speak.mock.calls[0];
    expect(priority).toBe('INTERRUPT');
    expect(text).toContain('GARDEN');
  });

  it('completion cancels any pending idle nudge', () => {
    const { speak, triggers } = setup();
    triggers.onQuestStarted();
    triggers.onCycleCounted(3, 3, true);
    speak.mockClear();
    vi.advanceTimersByTime(IDLE_NUDGE_MS * 3);
    expect(speak).not.toHaveBeenCalled();
  });
});

describe('idle nudge', () => {
  it('fires one gentle APPEND line after a quiet spell', () => {
    const { speak, triggers } = setup();
    triggers.onQuestStarted();
    vi.advanceTimersByTime(IDLE_NUDGE_MS - 1);
    expect(speak).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(speak).toHaveBeenCalledTimes(1);
    const [text, priority] = speak.mock.calls[0];
    expect(priority).toBe('APPEND');
    expect(text).toBe(idleNudgeLine(0));
  });

  it('fires at most once per quiet spell', () => {
    const { speak, triggers } = setup();
    triggers.onQuestStarted();
    vi.advanceTimersByTime(IDLE_NUDGE_MS * 5);
    expect(speak).toHaveBeenCalledTimes(1);
  });

  it('a counted cycle starts a new quiet spell (nudge can fire again)', () => {
    const { speak, triggers } = setup();
    triggers.onQuestStarted();
    vi.advanceTimersByTime(IDLE_NUDGE_MS); // nudge 1
    triggers.onCycleCounted(1, 3, false); // ack + re-arm
    vi.advanceTimersByTime(IDLE_NUDGE_MS); // nudge 2
    const nudges = speak.mock.calls.filter(
      ([text]) => text === idleNudgeLine(0) || text === idleNudgeLine(1),
    );
    expect(nudges).toHaveLength(2);
  });

  it('is cancelled by pause and re-armed by resume', () => {
    const { speak, triggers } = setup();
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
    const { speak, triggers } = setup();
    triggers.onQuestStarted();
    triggers.onEnded();
    vi.advanceTimersByTime(IDLE_NUDGE_MS * 2);
    expect(speak).not.toHaveBeenCalled();
  });
});

describe('silence rules', () => {
  it('pause/end/resume/start hooks themselves never speak', () => {
    const { speak, triggers } = setup();
    triggers.onQuestStarted();
    triggers.onPaused();
    triggers.onResumed();
    triggers.onEnded();
    expect(speak).not.toHaveBeenCalled();
  });

  it('dispose silences everything, including a pending nudge', () => {
    const { speak, triggers } = setup();
    triggers.onQuestStarted();
    triggers.dispose();
    vi.advanceTimersByTime(IDLE_NUDGE_MS * 2);
    triggers.onCycleCounted(1, 3, false);
    expect(speak).not.toHaveBeenCalled();
  });

  it('a throwing speak implementation never breaks the trigger layer', () => {
    const speak = vi.fn(() => {
      throw new Error('agent gone');
    });
    const triggers = createQuestTriggers({ speak, idleNudgeMs: IDLE_NUDGE_MS });
    expect(() => triggers.onCycleCounted(1, 3, false)).not.toThrow();
  });

  it('a rejecting speak promise is swallowed', async () => {
    const speak = vi.fn(() => Promise.reject(new Error('network')));
    const triggers = createQuestTriggers({ speak, idleNudgeMs: IDLE_NUDGE_MS });
    triggers.onCycleCounted(1, 3, false);
    // Allow the rejection handler to run — an unhandled rejection would fail
    // the test run.
    await Promise.resolve();
    expect(speak).toHaveBeenCalledTimes(1);
  });
});
