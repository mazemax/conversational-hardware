'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { EASE_OUT, SPRING_POP } from '@/lib/motion';
import { TABULAR } from '@/lib/theme';
import { useReducedMotionRepRoar } from '@/lib/use-reduced-motion';
import { useRepRoarStore } from '@/lib/store';
import { sound } from '@/lib/sound';

const STREAK_CAP = 20;

/** Log-scale flame height factor: 0 streak → 0.35, cap → ~1.55. */
export function flameScale(streak: number): number {
  const s = Math.min(Math.max(streak, 0), STREAK_CAP);
  return 0.35 + (Math.log1p(s) / Math.log1p(STREAK_CAP)) * 1.2;
}

/**
 * Streak flame (UX spec §5.5): combo counter for consecutive in-tempo,
 * in-form reps. The glyph height scales log-wise (cap 20); every 5-streak
 * flares ×1.4 with ember particles; at 10+ two mirrored blurred layers add
 * heat shimmer. Breaking a streak = one 300ms smoke puff. The physio persona
 * renders the same mechanics as a growing consistency leaf.
 */
export function StreakFlame() {
  const streak = useRepRoarStore((s) => s.streak);
  const personaId = useRepRoarStore((s) => s.personaId);
  const reduced = useReducedMotionRepRoar();
  const prevStreak = useRef(streak);
  const [fx, setFx] = useState({ smoke: 0, flare: 0 });

  // Streak-change side effects (smoke / flare / sound) detected once per
  // change after commit — refs are never read during render.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const prev = prevStreak.current;
      const broke = streak === 0 && prev > 0;
      const flaredNow = streak > 0 && streak % 5 === 0 && streak !== prev;
      prevStreak.current = streak;
      if (flaredNow) sound.play('streak');
      if (broke || flaredNow) {
        setFx((f) => ({
          smoke: broke ? f.smoke + 1 : f.smoke,
          flare: flaredNow && !reduced ? f.flare + 1 : f.flare,
        }));
      }
    });
    return () => cancelAnimationFrame(id);
  }, [streak, reduced]);

  const scale = flameScale(streak);
  const isLeaf = personaId === 'physio';

  return (
    <div className="relative flex flex-col items-center gap-1" data-testid="streak-flame">
      <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
        Streak
      </span>

      <div className="relative flex h-28 items-end justify-center">
        {/* Heat shimmer at 10+: two mirrored blurred layers */}
        {streak >= 10 && !reduced && (
          <>
            <motion.div
              aria-hidden
              className="absolute bottom-1 h-20 w-14 rounded-full bg-accent-hot/25 blur-lg"
              animate={{ x: [-6, 6, -6], opacity: [0.4, 0.8, 0.4] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
            />
            <motion.div
              aria-hidden
              className="absolute bottom-1 h-20 w-14 rounded-full bg-accent/25 blur-lg"
              animate={{ x: [6, -6, 6], opacity: [0.8, 0.4, 0.8] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
            />
          </>
        )}

        {/* The glyph — flame or consistency leaf, same scale mechanics. The
            inner wrapper remounts per flare for the one-shot ×1.4 pop. */}
        <motion.div
          aria-hidden
          animate={reduced ? { opacity: 1 } : { scaleY: scale, scaleX: 1 + (scale - 1) * 0.35 }}
          transition={reduced ? { duration: 0.12 } : { ...SPRING_POP, duration: 0.35 }}
          style={{ transformOrigin: 'bottom center', height: 96 }}
          className="flex items-end"
        >
          <motion.div
            key={fx.flare}
            initial={fx.flare > 0 && !reduced ? { scaleY: 1.4, scaleX: 1.15 } : false}
            animate={{ scaleY: 1, scaleX: 1 }}
            transition={{ ...SPRING_POP, duration: 0.4 }}
            style={{ transformOrigin: 'bottom center' }}
          >
            {isLeaf ? (
              <svg viewBox="0 0 60 96" width="60" height="96">
                <path
                  d="M30 92 C10 74 8 46 30 10 C52 46 50 74 30 92 Z"
                  fill="var(--accent)"
                  opacity="0.9"
                />
                <path d="M30 84 C18 70 17 50 30 24 C43 50 42 70 30 84 Z" fill="var(--accent-hot)" opacity="0.75" />
              </svg>
            ) : (
              <svg viewBox="0 0 60 96" width="60" height="96">
                <path
                  d="M30 94 C14 82 6 66 12 48 C16 36 26 30 24 14 C34 22 34 32 40 38 C44 28 42 22 44 16 C56 34 56 58 48 74 C44 84 38 90 30 94 Z"
                  fill="var(--accent)"
                  opacity="0.9"
                />
                <path
                  d="M30 86 C20 76 16 64 20 52 C23 44 30 40 29 30 C36 38 40 48 38 60 C37 72 34 80 30 86 Z"
                  fill="var(--accent-hot)"
                  opacity="0.85"
                />
              </svg>
            )}
          </motion.div>
        </motion.div>

        {/* Ember particles on 5-streak flare */}
        {!reduced && fx.flare > 0 && (
          <AnimatePresence>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <motion.span
                key={`${fx.flare}-${i}`}
                aria-hidden
                className="absolute bottom-6 h-1.5 w-1.5 rounded-full bg-accent-hot"
                initial={{ x: 0, y: 0, opacity: 1 }}
                animate={{
                  x: (i - 2.5) * 14,
                  y: -40 - (i % 3) * 22,
                  opacity: 0,
                }}
                transition={{ duration: 0.8, ease: EASE_OUT }}
              />
            ))}
          </AnimatePresence>
        )}

        {/* Smoke puff when the streak breaks — disappointment, not punishment */}
        {!reduced && fx.smoke > 0 && (
          <motion.span
            key={fx.smoke}
            aria-hidden
            className="absolute bottom-8 h-6 w-6 rounded-full bg-ink-muted/40 blur-sm"
            initial={{ opacity: 0.8, y: 0, scale: 0.6 }}
            animate={{ opacity: 0, y: -26, scale: 1.6 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
          />
        )}
      </div>

      <span className="font-display text-2xl font-bold text-accent" style={TABULAR}>
        {streak > 0 ? `×${streak}` : '—'}
      </span>
    </div>
  );
}
