'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { EASE_OUT, EASE_SNAP, REDUCED_FADE, REP_TICK_S } from '@/lib/motion';
import { isMilestoneRep } from '@/lib/orb-physics';
import { getAccentPalette, TABULAR } from '@/lib/theme';
import { useReducedMotionRepRoar } from '@/lib/use-reduced-motion';
import { useRepRoarStore } from '@/lib/store';
import { sound } from '@/lib/sound';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const CONFETTI_CAP = 400;

function OdometerDigit({ digit, animate }: { digit: number; animate: boolean }) {
  if (!animate) {
    return (
      <span className="inline-block h-[1em] w-[0.6em] overflow-hidden" aria-hidden>
        <span className="flex flex-col" style={{ transform: `translateY(-${digit}em)` }}>
          {DIGITS.map((d) => (
            <span key={d} className="h-[1em] leading-[1em]">
              {d}
            </span>
          ))}
        </span>
      </span>
    );
  }
  return (
    <span className="inline-block h-[1em] w-[0.6em] overflow-hidden" aria-hidden>
      <motion.span
        className="flex flex-col"
        animate={{ y: `-${digit}em` }}
        transition={{ duration: REP_TICK_S, ease: EASE_SNAP }}
      >
        {DIGITS.map((d) => (
          <span key={d} className="h-[1em] leading-[1em]">
            {d}
          </span>
        ))}
      </motion.span>
    </span>
  );
}

interface Confetto {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  color: string;
  w: number;
  h: number;
}

/**
 * Rep counter (UX spec §5.2) — the hero numeral. Odometer digit strip with
 * ease-snap ticks + spring-pop scale, goal ring sweep, milestone white-hot
 * flash, the +1 causality chip arcing from the orb (renders in the same
 * commit as the rep event, ≤300ms), and a one-shot confetti burst at goal.
 */
export function RepCounter() {
  const reps = useRepRoarStore((s) => s.reps);
  const goal = useRepRoarStore((s) => s.goal);
  const repFlyKey = useRepRoarStore((s) => s.repFlyKey);
  const paused = useRepRoarStore((s) => s.paused);
  const reduced = useReducedMotionRepRoar();
  const numeralRef = useRef<HTMLDivElement>(null);
  const confettiRef = useRef<HTMLCanvasElement>(null);

  const digits = String(reps).split('').map(Number);
  const progress = goal > 0 ? Math.min(reps / goal, 1) : 0;
  const milestone = isMilestoneRep(reps) && reps > 0;
  const goalReached = goal > 0 && reps >= goal;

  // Sounds: clack per rep, chime per milestone, victory sting at goal.
  useEffect(() => {
    if (repFlyKey === 0) return;
    if (goalReached) sound.play('victory');
    else if (milestone) sound.play('milestone');
    else sound.play('rep');
  }, [repFlyKey, milestone, goalReached]);

  // Goal-reached confetti: one 1.2s burst, capped at 400 (§5.2).
  useEffect(() => {
    if (!goalReached || reduced) return;
    // Canvas fillStyle can't resolve CSS var() — read the resolved palette.
    const palette = getAccentPalette();
    const colors = [palette.accent, palette.accentHot, '#f5f1e6', palette.ok];
    const burst: Confetto[] = Array.from({ length: CONFETTI_CAP }, () => {
      const angle = Math.random() * Math.PI * 2;
      const speed = 3 + Math.random() * 9;
      return {
        x: 0,
        y: 0,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 5,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.3,
        color: colors[Math.floor(Math.random() * colors.length)],
        w: 4 + Math.random() * 6,
        h: 3 + Math.random() * 5,
      };
    });
    const canvas = confettiRef.current;
    let raf = 0;
    if (canvas) {
      let ctx: CanvasRenderingContext2D | null = null;
      try {
        ctx = canvas.getContext('2d');
      } catch {
        ctx = null;
      }
      if (ctx) {
        const start = performance.now();
        const tick = (now: number) => {
          const t = now - start;
          const dt = 16.7;
          ctx!.clearRect(0, 0, canvas.width, canvas.height);
          for (const c of burst) {
            c.x += c.vx;
            c.y += c.vy;
            c.vy += 0.18 * (dt / 16.7);
            c.rot += c.vr;
            const alpha = Math.max(0, 1 - t / 1200);
            ctx!.save();
            ctx!.translate(canvas.width / 2 + c.x, canvas.height / 2 + c.y);
            ctx!.rotate(c.rot);
            ctx!.globalAlpha = alpha;
            ctx!.fillStyle = c.color;
            ctx!.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
            ctx!.restore();
          }
          if (t < 1200) raf = requestAnimationFrame(tick);
          else ctx!.clearRect(0, 0, canvas.width, canvas.height);
        };
        raf = requestAnimationFrame(tick);
      }
    }
    return () => cancelAnimationFrame(raf);
  }, [goalReached, reduced]);

  const ringR = 118;
  const C = 2 * Math.PI * ringR;

  return (
    <div className="relative flex h-full flex-col items-center justify-center gap-4">
      {/* aria-live: throttled to per-rep announcements (§11). */}
      <div aria-live="polite" className="sr-only">
        {goal > 0 ? `${reps} of ${goal} reps` : `${reps} reps`}
      </div>

      <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
        Reps
      </span>

      <div className="relative" ref={numeralRef} data-testid="rep-counter">
        {/* Goal ring */}
        <svg viewBox="0 0 260 260" className="absolute -inset-5 h-[calc(100%+40px)] w-[calc(100%+40px)] -rotate-90" aria-hidden>
          <circle cx="130" cy="130" r={ringR} fill="none" stroke="var(--accent-dim)" strokeWidth="6" opacity="0.5" />
          <motion.circle
            cx="130"
            cy="130"
            r={ringR}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={C}
            initial={{ strokeDashoffset: C }}
            animate={{ strokeDashoffset: C * (1 - progress) }}
            transition={reduced ? REDUCED_FADE : { duration: 0.22, ease: EASE_OUT }}
          />
          {/* Milestone white-hot flash (300ms) */}
          {milestone && !reduced && (
            <motion.circle
              key={`flash-${reps}`}
              cx="130"
              cy="130"
              r={ringR}
              fill="none"
              stroke="#ffffff"
              strokeWidth="9"
              strokeDasharray={C}
              initial={{ opacity: 0.95, strokeDashoffset: 0 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.3, ease: 'easeOut' }}
            />
          )}
        </svg>

        {/* The hero numeral — tabular, never jumps width (§2.2). */}
        <motion.div
          key={reps}
          initial={{ scale: 1 }}
          animate={reduced ? { opacity: 1 } : { scale: [1, 1.12, 1] }}
          transition={reduced ? REDUCED_FADE : { duration: 0.18, ease: EASE_SNAP }}
          className="relative z-10 flex items-center justify-center font-display font-bold leading-none text-ink-primary"
          style={{ fontSize: 'clamp(110px, 15vw, 240px)', ...TABULAR, height: '1em' }}
        >
          {reduced ? (
            <span>{reps}</span>
          ) : (
            digits.map((d, i) => <OdometerDigit key={i} digit={d} animate />)
          )}
        </motion.div>

        {/* Confetti burst (one-shot at goal). */}
        {!reduced && goalReached && (
          <canvas
            ref={confettiRef}
            width={520}
            height={520}
            className="pointer-events-none absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
            aria-hidden
          />
        )}
      </div>

      <span className="text-sm text-ink-muted" style={TABULAR}>
        GOAL {goal > 0 ? goal : '—'}
      </span>

      {paused && (
        <span className="rounded-chip border border-accent/50 px-2 py-0.5 text-[13px] font-bold uppercase tracking-[0.14em] text-accent">
          Held
        </span>
      )}

      {/* +1 fly-in chip: spawns at the orb (viewport center), arcs to the
          numeral in 450ms and squashes on merge (§5.2). */}
      {!reduced && repFlyKey > 0 && (
        <FlyInChip flyKey={repFlyKey} targetRef={numeralRef} />
      )}
    </div>
  );
}

function FlyInChip({
  flyKey,
  targetRef,
}: {
  flyKey: number;
  targetRef: React.RefObject<HTMLDivElement | null>;
}) {
  // Measure the numeral after commit (rAF) — never touch refs during render.
  const [target, setTarget] = useState<{ cx: number; cy: number } | null>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const rect = targetRef.current?.getBoundingClientRect();
      if (rect) {
        setTarget({ cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2 });
      }
    });
    return () => cancelAnimationFrame(id);
  }, [targetRef, flyKey]);

  const startX = typeof window !== 'undefined' ? window.innerWidth / 2 : 0;
  const startY = typeof window !== 'undefined' ? window.innerHeight * 0.46 : 0;
  const dx = target ? target.cx - startX : 0;
  const dy = target ? target.cy - startY : 0;

  return (
    <AnimatePresence>
      <motion.div
        key={flyKey}
        aria-hidden
        className="pointer-events-none fixed z-30 rounded-full border border-accent bg-accent px-2.5 py-1 text-lg font-bold text-[#0b0d10]"
        style={{ left: startX, top: startY, x: 0, y: 0 }}
        initial={{ x: 0, y: 0, scale: 1, opacity: target ? 1 : 0 }}
        animate={{
          x: [0, dx * 0.5, dx],
          y: [0, dy * 0.55 - 70, dy],
          scale: [1, 1, 1.15, 0.75],
          opacity: [1, 1, 1, 0],
        }}
        transition={{ duration: 0.54, times: [0, 0.5, 0.86, 1], ease: EASE_OUT }}
      >
        +1
      </motion.div>
    </AnimatePresence>
  );
}
