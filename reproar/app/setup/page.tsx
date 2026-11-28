'use client';

import dynamic from 'next/dynamic';
import { motion } from 'framer-motion';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CountdownOverlay } from '@/components/overlays/CountdownOverlay';
import { ThemeWipe } from '@/components/ThemeWipe';
// agora-rtc-react touches `window` at import time — keep it out of SSR
const MicCheck = dynamic(() => import('@/components/MicCheck').then((m) => m.MicCheck), {
  ssr: false,
});
import { EXERCISES, PERSONAS, REP_GOAL, TEMPO_CHIPS, type ExerciseId } from '@/lib/client-types';
import type { StartSessionResponse } from '@/lib/types';
import { EASE_SNAP, SPRING_POP, SPRING_SOFT, staggerOut } from '@/lib/motion';
import { FOCUS_RING, usePersonaTheme } from '@/lib/theme';
import { useReducedMotionRepRoar } from '@/lib/use-reduced-motion';
import { useRepRoarStore } from '@/lib/store';

const COUNTDOWN_STEP_MS = 600;

/**
 * S2 — Set setup (UX spec §4): exercise picker with a 2-rep demo loop, rep
 * goal slider 5–30 with popping numeral, tempo chips, mic check, and the
 * Start Set CTA that runs a 3-2-1 countdown while the session POSTs — the
 * countdown hands off to the agent's spoken greeting on the workout screen.
 */
export default function SetupPage() {
  const router = useRouter();
  const reduced = useReducedMotionRepRoar();
  const storePersona = useRepRoarStore((s) => s.personaId);
  const storeExercise = useRepRoarStore((s) => s.exercise);
  const storeGoal = useRepRoarStore((s) => s.goal);
  const storeTempo = useRepRoarStore((s) => s.tempoTarget);
  usePersonaTheme(storePersona);

  const [exercise, setExercise] = useState<ExerciseId>(
    (EXERCISES.some((e) => e.id === storeExercise) ? storeExercise : 'squat') as ExerciseId,
  );
  const [goal, setGoal] = useState(storeGoal);
  const [tempoTarget, setTempoTarget] = useState(storeTempo);
  const [count, setCount] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);

  const persona = PERSONAS[storePersona ?? 'sergeant'];

  const runCountdown = useCallback(() => {
    return new Promise<void>((resolve) => {
      setCount(3);
      let step = 3;
      const id = setInterval(() => {
        step -= 1;
        if (step <= 0) {
          clearInterval(id);
          setCount(null);
          resolve();
        } else {
          setCount(step);
        }
      }, COUNTDOWN_STEP_MS);
    });
  }, []);

  const startSetRef = useRef<() => Promise<void>>(async () => {});

  const startSet = useCallback(async () => {
    if (starting) return;
    setStarting(true);
    useRepRoarStore.getState().setWorkoutConfig({ exercise, goal, tempoTarget });
    try {
      // Countdown and session start race in parallel; the countdown hands off
      // to the agent's greeting on the workout screen.
      const [bundle] = await Promise.all([
        fetch('/api/session/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ personaId: storePersona ?? 'sergeant', exercise, goal }),
        }).then(async (res) => {
          if (!res.ok) {
            const body = await res.text();
            throw new Error(body || `Start failed (${res.status})`);
          }
          return res.json() as Promise<StartSessionResponse>;
        }),
        runCountdown(),
      ]);
      useRepRoarStore.getState().beginSession(bundle);
      router.push('/workout');
    } catch (error) {
      console.error('Failed to start session:', error);
      useRepRoarStore.getState().reportError('Could not start the session.', () => {
        void startSetRef.current();
      });
      setStarting(false);
    }
  }, [starting, exercise, goal, tempoTarget, storePersona, runCountdown, router]);

  // Keep the retry closure pointed at the latest startSet without reading it
  // during render (react-hooks/immutability).
  useEffect(() => {
    startSetRef.current = startSet;
  }, [startSet]);

  return (
    <main className="relative flex min-h-screen flex-col items-center gap-6 overflow-hidden p-6 md:p-10">
      <ThemeWipe />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          background:
            'radial-gradient(ellipse 60% 45% at 50% 0%, color-mix(in srgb, var(--accent) 12%, transparent), transparent)',
        }}
      />

      <header className="flex w-full max-w-4xl items-center justify-between">
        <button
          type="button"
          onClick={() => router.push('/')}
          className={`text-sm text-ink-muted transition-colors hover:text-accent ${FOCUS_RING}`}
        >
          ← Switch coach
        </button>
        <span className="rounded-chip border border-accent/50 px-2.5 py-1 text-[13px] font-bold tracking-wider text-accent">
          {persona.badge} · {persona.label}
        </span>
      </header>

      <motion.h1
        initial={reduced ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRING_SOFT}
        className="text-center font-display text-5xl font-bold text-ink-primary md:text-6xl"
      >
        Set your <span className="text-accent">set</span>
      </motion.h1>

      <div className="flex w-full max-w-4xl flex-col gap-6">
        {/* Exercise picker */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Exercise">
          {EXERCISES.map((ex, i) => {
            const selected = exercise === ex.id;
            return (
              <motion.button
                key={ex.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setExercise(ex.id)}
                initial={reduced ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...SPRING_SOFT, delay: staggerOut(i, 55) }}
                whileHover={reduced ? undefined : { y: -4 }}
                className={`relative flex cursor-pointer flex-col items-center gap-2 overflow-hidden rounded-panel border bg-panel/60 p-5 transition-colors ${FOCUS_RING} ${
                  selected ? 'border-accent' : 'border-white/5 hover:border-accent/40'
                }`}
              >
                {selected && !reduced && (
                  <motion.span
                    aria-hidden
                    className="absolute inset-x-0 top-0 h-0.5 bg-accent"
                    layoutId="exercise-border-sweep"
                    transition={SPRING_SOFT}
                  />
                )}
                <motion.span
                  aria-hidden
                  animate={
                    selected && !reduced
                      ? { y: [0, 9, 0, 9, 0] }
                      : { y: 0 }
                  }
                  transition={{ duration: (2 * tempoTarget) / 1000, repeat: Infinity, ease: 'easeInOut' }}
                  className="text-accent"
                >
                  <ExerciseIcon id={ex.id} />
                </motion.span>
                <span className="font-display text-xl font-bold text-ink-primary">{ex.label}</span>
                <span className="text-xs text-ink-muted">{ex.hint}</span>
              </motion.button>
            );
          })}
        </div>

        {/* Rep goal + tempo row */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-3 rounded-panel border border-white/5 bg-panel/60 p-5">
            <div className="flex items-baseline justify-between">
              <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
                Rep goal
              </span>
              <motion.span
                key={goal}
                initial={reduced ? { opacity: 0.4 } : { scale: 1.3 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={reduced ? { duration: 0.12 } : { ...SPRING_POP, duration: 0.12 }}
                className="font-display text-4xl font-bold text-accent"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {goal}
              </motion.span>
            </div>
            <input
              type="range"
              min={REP_GOAL.min}
              max={REP_GOAL.max}
              value={goal}
              aria-label="Rep goal"
              onChange={(e) => setGoal(Number(e.target.value))}
              className="w-full accent-[var(--accent)]"
            />
            <div className="flex justify-between text-[11px] text-ink-muted" style={{ fontVariantNumeric: 'tabular-nums' }}>
              <span>{REP_GOAL.min}</span>
              <span>{REP_GOAL.max}</span>
            </div>
            {/* Ring preview updates live */}
            <svg viewBox="0 0 60 60" className="absolute right-4 top-4 h-10 w-10 -rotate-90" aria-hidden>
              <circle cx="30" cy="30" r="24" fill="none" stroke="var(--accent-dim)" strokeWidth="5" opacity="0.5" />
              <motion.circle
                cx="30"
                cy="30"
                r="24"
                fill="none"
                stroke="var(--accent)"
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 24}
                animate={{ strokeDashoffset: 2 * Math.PI * 24 * (1 - goal / REP_GOAL.max) }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
              />
            </svg>
          </div>

          <div className="flex flex-col gap-3 rounded-panel border border-white/5 bg-panel/60 p-5">
            <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
              Target tempo
            </span>
            <div className="flex gap-2" role="radiogroup" aria-label="Target tempo">
              {TEMPO_CHIPS.map((chip) => {
                const selected = tempoTarget === chip.tempoMs;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setTempoTarget(chip.tempoMs)}
                    className={`flex-1 cursor-pointer rounded-chip border px-3 py-2.5 text-sm font-bold transition-colors ${FOCUS_RING} ${
                      selected
                        ? 'border-accent bg-accent/15 text-accent'
                        : 'border-white/10 text-ink-muted hover:border-accent/40 hover:text-ink-primary'
                    }`}
                  >
                    {chip.label}
                    <span className="block text-[11px] font-medium opacity-70" style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {chip.tempoMs}ms
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Mic check + CTA */}
        <div className="flex flex-col items-center justify-between gap-4 rounded-panel border border-white/5 bg-panel/60 p-5 sm:flex-row">
          <div className="relative">
            <MicCheck
              onConfirmed={() => useRepRoarStore.getState().setMicConfirmed(true)}
            />
          </div>
          <motion.button
            type="button"
            onClick={() => void startSet()}
            disabled={starting}
            whileTap={reduced ? undefined : { scale: 0.97 }}
            transition={{ ...EASE_SNAP, duration: 0.15 }}
            className={`w-full cursor-pointer rounded-full bg-accent px-12 py-4 text-lg font-bold tracking-wide text-[#0b0d10] transition-opacity disabled:opacity-70 sm:w-auto ${FOCUS_RING}`}
          >
            {starting ? 'Waking the coach…' : 'START SET'}
          </motion.button>
        </div>
      </div>

      <CountdownOverlay count={count} />
    </main>
  );
}

function ExerciseIcon({ id }: { id: ExerciseId }) {
  const common = { width: 42, height: 42, viewBox: '0 0 42 42', fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  if (id === 'squat') {
    return (
      <svg {...common} aria-hidden>
        <circle cx="21" cy="9" r="3.4" />
        <path d="M14 20 h14 M16 20 l-3 9 h7 M26 20 l3 9 h-7" />
        <path d="M14 20 l4 -6 h6 l4 6" />
      </svg>
    );
  }
  if (id === 'curl') {
    return (
      <svg {...common} aria-hidden>
        <circle cx="14" cy="10" r="3.4" />
        <path d="M15 15 v8 h6 a5 5 0 0 1 0 10 h-3" />
        <path d="M27 33 h4" />
      </svg>
    );
  }
  return (
    <svg {...common} aria-hidden>
      <circle cx="21" cy="8" r="3.4" />
      <path d="M21 12 v8 M21 16 l-8 6 M21 16 l8 6 M13 22 l-2 8 M29 22 l2 8" />
      <path d="M7 20 h6 M29 20 h6" />
    </svg>
  );
}
