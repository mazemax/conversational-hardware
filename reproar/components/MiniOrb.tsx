'use client';

import { motion, useTransform, useMotionValue } from 'framer-motion';
import { useEffect } from 'react';
import type { AgentUiState, ConnectionHealth } from '@/lib/client-types';
import { useReducedMotionRepRoar } from '@/lib/use-reduced-motion';

interface MiniOrbProps {
  state: AgentUiState | null;
  connection: ConnectionHealth;
  /** Smoothed agent audio level 0..1 (speaking pulse). */
  level: number;
  paused: boolean;
  size?: number;
}

/**
 * Persistent top-bar mini-orb (UX spec §5.1): mirrors the hero orb's state at
 * 40px so attention can leave the center without losing agent state.
 * SVG-based — cheap to run beside the main canvas.
 */
export function MiniOrb({ state, connection, level, paused, size = 40 }: MiniOrbProps) {
  const reduced = useReducedMotionRepRoar();
  const levelMotion = useMotionValue(level);
  useEffect(() => {
    levelMotion.set(level);
  }, [level, levelMotion]);
  const speakingScale = useTransform(levelMotion, (v) => 1 + v * 0.3);

  const offline = connection === 'offline';
  const dim = paused ? 0.55 : 1;

  return (
    <motion.div
      aria-hidden
      className="relative"
      style={{ width: size, height: size, opacity: dim }}
      data-testid="mini-orb"
      animate={
        reduced || state === 'speaking'
          ? {}
          : state === 'idle' || state === null
            ? { scale: [1, 1.06, 1] }
            : { scale: 1 }
      }
      transition={
        state === 'idle' || state === null
          ? { duration: 4, repeat: Infinity, ease: 'easeInOut' }
          : { type: 'spring', stiffness: 300, damping: 20 }
      }
    >
      {/* Speaking amplitude pulse rides a motion value (no re-render). */}
      <motion.div
        className="h-full w-full"
        style={state === 'speaking' ? { scale: speakingScale } : undefined}
      >
        <svg viewBox="0 0 40 40" width={size} height={size}>
        <circle
          cx="20"
          cy="20"
          r="9"
          fill={state === 'listening' ? 'var(--user)' : 'var(--accent)'}
          style={{ transition: 'fill 200ms' }}
        />
        {state === 'listening' && (
          <circle cx="20" cy="20" r="15" fill="none" stroke="var(--user)" strokeWidth="1.4" strokeDasharray="3 4" />
        )}
        {state === 'thinking' && (
          <motion.circle
            cx="20"
            cy="20"
            r="15"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="1.4"
            strokeDasharray="5 6"
            animate={reduced ? {} : { rotate: 360 }}
            transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
            style={{ transformOrigin: '20px 20px' }}
          />
        )}
        {state === 'speaking' && (
          <circle cx="20" cy="20" r="14" fill="none" stroke="var(--accent-hot)" strokeWidth="1.2" opacity="0.7" />
        )}
        {offline && (
          <motion.circle
            cx="20"
            cy="20"
            r="16"
            fill="none"
            stroke="var(--warn)"
            strokeWidth="1.6"
            strokeDasharray="4 5"
            animate={reduced ? {} : { opacity: [1, 0.35, 1] }}
            transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
          />
        )}
        </svg>
      </motion.div>
    </motion.div>
  );
}
