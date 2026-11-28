'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { SPRING_SOFT, TYPEWRITER_MS } from '@/lib/motion';
import { useReducedMotionRepRoar } from '@/lib/use-reduced-motion';
import { useRepRoarStore } from '@/lib/store';
import type { TranscriptTurn } from '@/lib/client-types';

interface TranscriptStreamProps {
  /** Milliseconds per character for the agent typewriter (§5.6 ~40ms). Injectable for tests. */
  charMs?: number;
}

/**
 * Live transcript stream (UX spec §5.6): max 3 turns; older turns collapse
 * upward; agent lines typewriter-stream while the agent is speaking (~40ms
 * per char, snapping to instant when the state flips away); user lines are
 * right-aligned in constant user blue and appear instantly; a three-dot
 * "composing" chip shows while the agent is thinking. The container carries
 * aria-live="polite" with full-sentence text (never per-character) for screen
 * readers.
 */
export function TranscriptStream({ charMs = TYPEWRITER_MS }: TranscriptStreamProps) {
  const turns = useRepRoarStore((s) => s.turns);
  const agentState = useRepRoarStore((s) => s.agentState);
  const reduced = useReducedMotionRepRoar();

  const latestTurnId = turns.length > 0 ? turns[turns.length - 1].turnId : null;
  const fullText = turns.map((t) => `${t.role === 'agent' ? 'Coach' : 'You'}: ${t.text}`).join('. ');

  return (
    <div className="w-full" data-testid="transcript-stream">
      {/* Screen readers get whole sentences, not characters. */}
      <div aria-live="polite" className="sr-only">
        {fullText}
      </div>

      <div className="flex min-h-[7.5rem] flex-col items-stretch justify-end gap-2 overflow-hidden px-1">
        <AnimatePresence initial={false} mode="popLayout">
          {turns.map((turn, i) => {
            const isLatest = turn.turnId === latestTurnId;
            return turn.role === 'agent' ? (
              <AgentLine
                key={turn.turnId}
                turn={turn}
                active={isLatest}
                charMs={charMs}
                reduced={reduced}
                animIndex={i}
              />
            ) : (
              <motion.div
                key={turn.turnId}
                layout
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: -10 }}
                transition={reduced ? { duration: 0.12 } : { ...SPRING_SOFT, duration: 0.25 }}
                className="self-end rounded-panel rounded-br-sm border border-user/30 bg-panel/70 px-4 py-2 text-right text-lg font-medium text-user"
              >
                {turn.text}
              </motion.div>
            );
          })}

          {agentState === 'thinking' && (
            <motion.div
              key="thinking-chip"
              layout
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={SPRING_SOFT}
              className="flex items-center gap-1.5 self-start rounded-full border border-accent/30 bg-panel/70 px-3 py-2"
              aria-label="Coach is thinking"
            >
              {[0, 1, 2].map((i) => (
                <motion.span
                  key={i}
                  aria-hidden
                  className="h-1.5 w-1.5 rounded-full bg-accent"
                  animate={reduced ? {} : { y: [0, -4, 0], opacity: [0.4, 1, 0.4] }}
                  transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.18, ease: 'easeInOut' }}
                />
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function AgentLine({
  turn,
  active,
  charMs,
  reduced,
  animIndex,
}: {
  turn: TranscriptTurn;
  active: boolean;
  charMs: number;
  reduced: boolean;
  animIndex: number;
}) {
  const agentState = useRepRoarStore((s) => s.agentState);
  const full = turn.text;

  const typing = active && turn.status === 'in-progress' && agentState === 'speaking' && !reduced;
  const [n, setN] = useState(0);

  // Keyed by turnId upstream: a fresh turn remounts with n = 0. While typing,
  // reveal one character per tick; any other state renders the full line
  // instantly (snap on completion or when the state flips to listening).
  useEffect(() => {
    if (!typing) return;
    const id = setInterval(() => setN((v) => v + 1), charMs);
    return () => clearInterval(id);
  }, [typing, charMs]);

  const clampedN = Math.min(n, full.length);
  const shown = typing ? full.slice(0, clampedN) : full;

  return (
    <motion.div
      layout
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, y: -10 }}
      transition={reduced ? { duration: 0.12 } : { ...SPRING_SOFT, duration: 0.25, delay: animIndex * 0.04 }}
      className="max-w-[85%] self-start rounded-panel rounded-bl-sm border-l-4 bg-panel/70 py-2 pl-4 pr-4"
      style={{ borderLeftColor: 'var(--accent)' }}
    >
      <span
        className="block text-lg font-medium"
        style={{ color: 'var(--accent)' }}
        data-testid="agent-line"
      >
        {shown}
        {typing && clampedN < full.length && (
          <span aria-hidden className="ml-0.5 inline-block h-[1em] w-[2px] translate-y-[2px] bg-accent" />
        )}
      </span>
    </motion.div>
  );
}
