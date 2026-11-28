'use client';

import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { useCallback, useRef } from 'react';
import { PERSONAS, type PersonaMeta } from '@/lib/client-types';
import { FOCUS_RING } from '@/lib/theme';
import { SPRING_SOFT, staggerOut } from '@/lib/motion';
import { useReducedMotionRepRoar } from '@/lib/use-reduced-motion';
import { PersonaOrb } from './PersonaOrb';

export interface PersonaSelection {
  personaId: PersonaMeta['id'];
  /** Client coords of the press — the shockwave origin. */
  x: number;
  y: number;
  /** Screen rect of the portrait orb — the shared-element flight origin. */
  orbRect: { left: number; top: number; width: number; height: number };
}

interface PersonaCardProps {
  personaId: PersonaMeta['id'];
  onSelect: (selection: PersonaSelection) => void;
}

const MAX_TILT_DEG = 6;

/**
 * S1 persona half (UX spec §4). The half itself is a <button> (§11) covering
 * the full area; the "hear me" chip is a sibling control so interactive
 * elements never nest. Hover lifts the card −8px, brightens the accent
 * border, and leans the portrait orb toward the cursor (≤6°).
 */
export function PersonaCard({ personaId, onSelect }: PersonaCardProps) {
  const meta = PERSONAS[personaId];
  const reduced = useReducedMotionRepRoar();
  const orbHostRef = useRef<HTMLDivElement>(null);

  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const tiltX = useSpring(useTransform(mx, [0, 1], [MAX_TILT_DEG, -MAX_TILT_DEG]), SPRING_SOFT);
  const tiltY = useSpring(useTransform(my, [0, 1], [-MAX_TILT_DEG, MAX_TILT_DEG]), SPRING_SOFT);

  const handleMove = useCallback(
    (event: React.MouseEvent<HTMLElement>) => {
      if (reduced) return;
      const rect = event.currentTarget.getBoundingClientRect();
      mx.set((event.clientX - rect.left) / rect.width);
      my.set((event.clientY - rect.top) / rect.height);
    },
    [reduced, mx, my],
  );

  const resetTilt = useCallback(() => {
    mx.set(0.5);
    my.set(0.5);
  }, [mx, my]);

  const handleSelect = (event: React.MouseEvent) => {
    const orbRect = orbHostRef.current?.getBoundingClientRect();
    onSelect({
      personaId,
      x: event.clientX,
      y: event.clientY,
      orbRect: orbRect
        ? { left: orbRect.left, top: orbRect.top, width: orbRect.width, height: orbRect.height }
        : { left: event.clientX - 110, top: event.clientY - 110, width: 220, height: 220 },
    });
  };

  const handleHearMe = (event: React.MouseEvent) => {
    event.stopPropagation();
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(meta.sampleLine);
    utterance.rate = personaId === 'sergeant' ? 1.1 : 0.92;
    utterance.pitch = personaId === 'sergeant' ? 0.8 : 1.15;
    window.speechSynthesis.speak(utterance);
  };

  return (
    <div
      className="group relative h-full w-1/2"
      data-persona={personaId}
      onMouseMove={handleMove}
      onMouseLeave={resetTilt}
      data-testid={`persona-half-${personaId}`}
    >
      <motion.button
        type="button"
        aria-label={`Start a session with ${meta.label}`}
        onClick={handleSelect}
        whileHover={reduced ? undefined : { y: -8 }}
        whileTap={reduced ? undefined : { scale: 0.985 }}
        transition={SPRING_SOFT}
        className={`relative flex h-full w-full cursor-pointer flex-col items-center justify-center gap-5 overflow-hidden border-accent bg-panel/40 px-8 text-center outline-none transition-colors duration-200 hover:bg-panel/70 ${FOCUS_RING} ${
          personaId === 'sergeant' ? 'border-r border-t border-b' : 'border-l border-t border-b'
        } border-white/5 hover:border-accent/60`}
      >
        <span
          className="rounded-chip border border-accent/50 bg-panel/80 px-3 py-1 text-[13px] font-semibold tracking-[8%] text-accent"
          style={{ letterSpacing: '0.08em' }}
        >
          {meta.badge} · {meta.label.toUpperCase()}
        </span>

        <div ref={orbHostRef} className="py-2" data-testid={`persona-orb-host-${personaId}`}>
          <PersonaOrb personaId={personaId} tiltX={tiltX} tiltY={tiltY} />
        </div>

        <span className="font-display text-3xl font-bold text-ink-primary md:text-4xl">
          {meta.headline}
        </span>

        <span className="flex flex-col gap-1 text-sm text-ink-muted">
          {meta.copy.map((line, i) => (
            <motion.span
              key={line}
              initial={reduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...SPRING_SOFT, delay: staggerOut(i, 55) }}
            >
              {line}
            </motion.span>
          ))}
        </span>

        <span className="mt-2 rounded-full bg-accent px-8 py-3 text-[15px] font-bold tracking-wide text-[#0b0d10]">
          START SESSION
        </span>
      </motion.button>

      <button
        type="button"
        onClick={handleHearMe}
        aria-label={`Hear a sample of ${meta.label}'s voice`}
        className={`absolute bottom-6 left-1/2 z-10 -translate-x-1/2 cursor-pointer rounded-full border border-white/10 bg-base/80 px-4 py-1.5 text-[13px] font-semibold text-ink-muted backdrop-blur transition-colors hover:border-accent/60 hover:text-accent ${FOCUS_RING}`}
      >
        hear me
      </button>
    </div>
  );
}
