/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// React 19 act environment for state updates outside of React events.
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

import PersonaSelectPage from '@/app/page';
import { RepCounter } from '@/components/RepCounter';
import { TranscriptStream } from '@/components/TranscriptStream';
import { VoiceOrb } from '@/components/VoiceOrb';
import { useRepRoarStore } from '@/lib/store';
import type { RepEvent } from '@/lib/types';

function resetStore() {
  act(() => {
    useRepRoarStore.getState().reset();
  });
}

function rep(count: number, tempoMs = 2000): RepEvent {
  return { type: 'rep', exercise: 'squat', count, tempoMs, rom: 0.9, ts: count * 2000 };
}

afterEach(() => {
  cleanup();
  resetStore();
  vi.useRealTimers();
});

describe('S1 persona select', () => {
  beforeEach(resetStore);

  it('renders both personas with their micro-copy', () => {
    render(<PersonaSelectPage />);
    expect(screen.getByText('DROP AND GIVE ME TEN.')).toBeInTheDocument();
    expect(screen.getByText("Let's move well, together.")).toBeInTheDocument();
    expect(screen.getByText('SGT · SERGEANT ROAR')).toBeInTheDocument();
    expect(screen.getByText('PIP · PHYSIO PIP')).toBeInTheDocument();
    expect(screen.getAllByText('START SESSION')).toHaveLength(2);
  });

  it('selection fires the store persona action', () => {
    render(<PersonaSelectPage />);
    fireEvent.click(screen.getByRole('button', { name: /Start a session with Sergeant Roar/i }));
    expect(useRepRoarStore.getState().personaId).toBe('sergeant');
    expect(useRepRoarStore.getState().wipeKey).toBeGreaterThan(0);
  });

  it('both halves are real buttons (keyboard accessible)', () => {
    render(<PersonaSelectPage />);
    expect(screen.getByRole('button', { name: /Start a session with Sergeant Roar/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start a session with Physio Pip/i })).toBeInTheDocument();
  });
});

describe('RepCounter', () => {
  beforeEach(() => {
    resetStore();
    act(() => {
      useRepRoarStore.getState().setWorkoutConfig({ exercise: 'squat', goal: 20, tempoTarget: 2000 });
    });
  });

  it('ticks when the store receives a rep event', () => {
    render(<RepCounter />);
    expect(screen.getByTestId('rep-counter')).toHaveTextContent('0');
    act(() => {
      useRepRoarStore.getState().applyRepEvent(rep(1));
    });
    expect(screen.getByTestId('rep-counter')).toHaveTextContent('1');
  });

  it('announces "12 of 20 reps" in the polite live region', () => {
    render(<RepCounter />);
    act(() => {
      useRepRoarStore.getState().applyRepEvent(rep(12));
    });
    expect(screen.getByText('12 of 20 reps')).toBeInTheDocument();
  });
});

describe('TranscriptStream', () => {
  beforeEach(resetStore);

  it('streams the agent line with a typewriter while speaking, then snaps when listening', () => {
    vi.useFakeTimers();
    const text = 'Drop and give me ten, recruit.';
    act(() => {
      useRepRoarStore.getState().replaceTranscript([
        { turnId: 1, role: 'agent', text, status: 'in-progress' },
      ]);
      useRepRoarStore.getState().setAgentState('speaking');
    });
    render(<TranscriptStream charMs={5} />);

    act(() => {
      vi.advanceTimersByTime(50);
    });
    const partial = screen.getAllByTestId('agent-line').at(-1)?.textContent ?? '';
    expect(partial.length).toBeGreaterThan(0);
    expect(partial.length).toBeLessThan(text.length);

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getAllByTestId('agent-line').at(-1)).toHaveTextContent(text);

    // State flips to listening → any newer partial snaps to instant.
    act(() => {
      useRepRoarStore.getState().replaceTranscript([
        { turnId: 2, role: 'agent', text: 'New turn here.', status: 'in-progress' },
      ]);
      useRepRoarStore.getState().setAgentState('listening');
      vi.advanceTimersByTime(10);
    });
    expect(screen.getAllByTestId('agent-line').at(-1)).toHaveTextContent('New turn here.');
  });

  it('shows a composing chip while the agent thinks and user lines right-aligned', () => {
    act(() => {
      useRepRoarStore.getState().replaceTranscript([
        { turnId: 1, role: 'agent', text: 'Ready when you are.', status: 'done' },
        { turnId: 2, role: 'user', text: 'Lets go', status: 'done' },
      ]);
      useRepRoarStore.getState().setAgentState('thinking');
    });
    render(<TranscriptStream charMs={5} />);
    expect(screen.getByLabelText('Coach is thinking')).toBeInTheDocument();
    expect(screen.getByText('Lets go')).toHaveClass('self-end');
    // Live region carries the full text for screen readers.
    expect(screen.getByText(/Coach: Ready when you are/)).toBeInTheDocument();
  });
});

describe('VoiceOrb graceful degradation (jsdom has no canvas)', () => {
  beforeEach(resetStore);

  it('falls back to the static glyph when getContext is unavailable', async () => {
    render(
      <VoiceOrb
        personaId="sergeant"
        agentState="speaking"
        agentLevel={0.5}
        micLevel={0}
        connection="healthy"
        paused={false}
        milestoneCount={0}
        size={200}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId('orb-glyph')).toBeInTheDocument();
    });
    expect(screen.getByLabelText(/Coach state: speaking/i)).toBeInTheDocument();
  });
});
