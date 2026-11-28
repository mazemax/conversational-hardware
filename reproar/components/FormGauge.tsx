'use client';

import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { REDUCED_FADE, SPRING_SOFT } from '@/lib/motion';
import { TABULAR } from '@/lib/theme';
import { useReducedMotionRepRoar } from '@/lib/use-reduced-motion';
import { useRepRoarStore } from '@/lib/store';

const TIERS = [
  { max: 60, word: 'SHAKY', color: 'var(--bad)' },
  { max: 80, word: 'SOLID', color: 'var(--warn)' },
  { max: 101, word: 'CRISP', color: 'var(--ok)' },
] as const;

function tierFor(score: number) {
  return TIERS.find((t) => score < t.max) ?? TIERS[2];
}

/**
 * Form gauge (UX spec §5.4): 0–100 ring whose arc eases toward the live
 * score with a 2s time constant (stable but alive), tabular numeral, and
 * tier words (SHAKY / SOLID / CRISP) that animate in with letter stagger on
 * tier change. Color is never the only signal — the word is always present.
 */
export function FormGauge() {
  const target = useRepRoarStore((s) => s.formScore);
  const reduced = useReducedMotionRepRoar();
  const [displayed, setDisplayed] = useState(target);
  const displayedRef = useRef(target);
  const renderedRef = useRef(target);
  const rafRef = useRef(0);

  // 2s time-constant exponential ease toward the live score. When reduced,
  // the render derives the target directly — no animation loop at all.
  useEffect(() => {
    if (reduced) {
      displayedRef.current = target;
      renderedRef.current = target;
      return;
    }
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(now - last, 100);
      last = now;
      const current = displayedRef.current;
      const next = current + (target - current) * (1 - Math.exp(-dt / 2000));
      displayedRef.current = Math.abs(next - target) < 0.25 ? target : next;
      const quantized = Math.round(displayedRef.current * 2) / 2;
      if (quantized !== renderedRef.current) {
        renderedRef.current = quantized;
        // rAF-driven gauge ease — state mirrors the eased value.
        setDisplayed(quantized);
      }
      if (displayedRef.current !== target) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [target, reduced]);

  const shown = reduced ? target : displayed;
  const tier = tierFor(Math.round(shown));
  const C = 2 * Math.PI * 52;

  return (
    <div className="flex flex-col items-center gap-2" data-testid="form-gauge">
      <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
        Form
      </span>
      <div className="relative">
        <svg viewBox="0 0 140 140" width="140" height="140" aria-hidden>
          <circle cx="70" cy="70" r="52" fill="none" stroke="var(--accent-dim)" strokeWidth="7" opacity="0.5" />
          <motion.circle
            cx="70"
            cy="70"
            r="52"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={C}
            initial={{ strokeDashoffset: C }}
            animate={{ strokeDashoffset: C * (1 - Math.min(Math.max(shown, 0), 100) / 100) }}
            transition={reduced ? REDUCED_FADE : { duration: 0.6, ease: 'easeOut' }}
            transform="rotate(-90 70 70)"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5">
          <span
            className="font-display text-4xl font-bold text-ink-primary"
            style={{ ...TABULAR, fontVariantNumeric: 'tabular-nums' }}
            data-testid="form-score"
          >
            {Math.round(shown)}
          </span>
          <span key={tier.word} className="flex overflow-hidden" aria-live="polite">
            {tier.word.split('').map((ch, i) => (
              <motion.span
                key={`${tier.word}-${i}`}
                aria-hidden
                className="text-[13px] font-bold tracking-[0.2em]"
                style={{ color: tier.color }}
                initial={reduced ? false : { y: 10, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ ...SPRING_SOFT, delay: i * 0.04, duration: 0.3 }}
              >
                {ch}
              </motion.span>
            ))}
          </span>
        </div>
      </div>
    </div>
  );
}
