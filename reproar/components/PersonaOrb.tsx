'use client';

import { motion, useReducedMotion, type MotionValue, type TargetAndTransition } from 'framer-motion';
import { useId } from 'react';
import { SPRING_ORB } from '@/lib/motion';
import type { PersonaId } from '@/lib/types';

interface PersonaOrbProps {
  personaId: PersonaId;
  size?: number;
  /** Pointer tilt (±6° max) — numbers or live motion values from the card. */
  tiltX?: number | MotionValue<number>;
  tiltY?: number | MotionValue<number>;
  /** Speaking amplitude 0..1 when used outside S1 (mini use). */
  level?: number | null;
  reduced?: boolean;
}

/**
 * Portrait orb for S1 (UX spec §4): idle-breathing radial construct in the
 * persona accent — a canvas-light version built from layered radial gradients
 * plus framer-motion. Breathing matches lib/orb-physics.breathRadius
 * (±4%, 4s period, spring-orb feel). Orbiting dots are sergeant shards
 * (angular) vs physio bokeh (soft rounds) — same physics, different shapes.
 */
export function PersonaOrb({
  personaId,
  size = 220,
  tiltX = 0,
  tiltY = 0,
  level = null,
  reduced = false,
}: PersonaOrbProps) {
  const hookReduced = useReducedMotion();
  const isReduced = reduced ?? hookReduced;
  const gradientId = useId();
  const isSergeant = personaId === 'sergeant';
  const energy = level ?? 0;

  const breath: TargetAndTransition = isReduced
    ? {}
    : { scale: [1, 1.04, 1], transition: { duration: 4, repeat: Infinity, ease: 'easeInOut' } };

  const pulseScale = 1 + energy * 0.25;

  return (
    <motion.div
      data-persona-orb={personaId}
      aria-hidden
      className="relative"
      style={{
        width: size,
        height: size,
        perspective: 800,
        transformStyle: 'preserve-3d',
        rotateX: tiltY,
        rotateY: tiltX,
      }}
      animate={{ scale: pulseScale }}
      transition={SPRING_ORB}
    >
      {/* Breathing halo */}
      <motion.div
        className="absolute inset-0 rounded-full"
        style={{
          background: `radial-gradient(circle at 38% 34%, var(--accent) 0%, var(--accent-hot) 42%, transparent 70%)`,
          filter: 'blur(2px)',
        }}
        animate={breath}
      />
      {/* Core with gradient mesh */}
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
        <defs>
          <radialGradient id={gradientId} cx="38%" cy="34%" r="75%">
            <stop offset="0%" stopColor="var(--accent-hot)" />
            <stop offset="45%" stopColor="var(--accent)" />
            <stop offset="100%" stopColor="var(--accent-dim)" />
          </radialGradient>
        </defs>
        <circle cx="50" cy="50" r="34" fill={`url(#${gradientId})`} />
        <circle
          cx="50"
          cy="50"
          r="34"
          fill="none"
          stroke="var(--text-primary)"
          strokeOpacity="0.14"
          strokeWidth="0.6"
        />
      </svg>
      {/* Persona particles: angular shards (sergeant) vs soft bokeh (physio). */}
      {!isReduced &&
        [0, 1, 2, 3, 4].map((i) => {
          const orbit = 44 + (i % 3) * 6;
          const duration = 9 - i * 1.1;
          const shard = isSergeant;
          return (
            <motion.div
              key={i}
              className="absolute left-1/2 top-1/2"
              style={{ width: 0, height: 0 }}
              animate={{ rotate: 360 }}
              transition={{ duration, repeat: Infinity, ease: 'linear', delay: i * 0.6 }}
            >
              <div
                style={{
                  width: shard ? 9 : 7,
                  height: shard ? 5 : 7,
                  marginLeft: orbit,
                  background: 'var(--accent)',
                  borderRadius: shard ? 1 : 999,
                  opacity: 0.75,
                  transform: shard ? 'rotate(24deg)' : undefined,
                  filter: shard ? undefined : 'blur(1px)',
                }}
              />
            </motion.div>
          );
        })}
    </motion.div>
  );
}
