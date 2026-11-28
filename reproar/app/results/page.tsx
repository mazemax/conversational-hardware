'use client';

import { motion, animate } from 'framer-motion';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { ThemeWipe } from '@/components/ThemeWipe';
import { PERSONAS, type SessionStats } from '@/lib/client-types';
import { perRepFormScore } from '@/lib/stats';
import { EASE_OUT, SPRING_POP, SPRING_SOFT, staggerOut, TYPEWRITER_MS } from '@/lib/motion';
import { FOCUS_RING, usePersonaTheme } from '@/lib/theme';
import { useReducedMotionRepRoar } from '@/lib/use-reduced-motion';
import { useRepRoarStore } from '@/lib/store';

/**
 * S4 — Results (UX spec §4): score block with animated settle + completion
 * ring sweep, form sparkline with staggered dots and a best-rep ping, agent
 * verdict card with typewriter reveal, and GO AGAIN / SWITCH COACH / SHARE.
 * An offline fallback during the set earns the Resilience badge.
 */
export default function ResultsPage() {
  const router = useRouter();
  const reduced = useReducedMotionRepRoar();
  const stats = useRepRoarStore((s) => s.lastStats);
  usePersonaTheme(stats?.personaId ?? null);

  useEffect(() => {
    if (!stats) router.replace('/');
  }, [stats, router]);

  if (!stats) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <ThemeWipe />
        <p className="text-sm text-ink-muted">Nothing to show yet — complete a set first.</p>
      </main>
    );
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden p-6">
      <ThemeWipe />
      {!reduced && <ConfettiBurst />}
      <ResultsPanel stats={stats} reduced={reduced} router={router} />
    </main>
  );
}

function ResultsPanel({
  stats,
  reduced,
  router,
}: {
  stats: SessionStats;
  reduced: boolean;
  router: ReturnType<typeof useRouter>;
}) {
  const persona = PERSONAS[stats.personaId];
  const completion = stats.goal && stats.goal > 0 ? Math.min(stats.reps / stats.goal, 1) : null;

  return (
    <motion.section
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 40 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduced ? { duration: 0.12 } : SPRING_SOFT}
      className="relative z-10 w-full max-w-3xl rounded-panel border border-white/5 bg-panel/70 p-8 shadow-2xl shadow-black/50 backdrop-blur"
      aria-label="Workout results"
    >
      <header className="flex items-center justify-between">
        <span className="rounded-chip border border-accent/50 px-2.5 py-1 text-[13px] font-bold tracking-wider text-accent">
          {persona.badge} · {persona.label}
        </span>
        {stats.offlineFallback && (
          <span
            className="rounded-chip border border-warn/60 bg-warn/15 px-2.5 py-1 text-[13px] font-bold tracking-wider text-warn"
            title="The Wi-Fi dropped mid-set and the coach kept running on-device — by design."
          >
            Resilience badge — offline set
          </span>
        )}
      </header>

      <div className="mt-6 grid grid-cols-1 items-center gap-6 sm:grid-cols-[auto_1fr]">
        {/* Score block: numeral + completion ring */}
        <div className="relative mx-auto">
          <SettleNumeral reps={stats.reps} reduced={reduced} />
          {completion !== null && (
            <svg viewBox="0 0 200 200" className="absolute -inset-6 h-[calc(100%+48px)] w-[calc(100%+48px)] -rotate-90" aria-hidden>
              <circle cx="100" cy="100" r="88" fill="none" stroke="var(--accent-dim)" strokeWidth="7" opacity="0.5" />
              <motion.circle
                cx="100"
                cy="100"
                r="88"
                fill="none"
                stroke="var(--accent)"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 88}
                initial={{ strokeDashoffset: 2 * Math.PI * 88 }}
                animate={{ strokeDashoffset: 2 * Math.PI * 88 * (1 - completion) }}
                transition={reduced ? { duration: 0.12 } : { duration: 0.9, ease: EASE_OUT }}
              />
            </svg>
          )}
          <span className="absolute -bottom-8 left-1/2 w-max -translate-x-1/2 text-[13px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
            {completion !== null ? `${Math.round(completion * 100)}% of ${stats.goal}` : 'total reps'}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <StatTile label="Avg tempo" value={stats.avgTempoMs > 0 ? `${stats.avgTempoMs}ms` : '—'} sub={`target ${stats.tempoTarget}ms`} delay={0} reduced={reduced} />
          <StatTile label="Best streak" value={`×${stats.bestStreak}`} sub="in-tempo reps" delay={1} reduced={reduced} />
          <StatTile label="Form" value={`${Math.round(stats.formScore)}`} sub={stats.formScore > 80 ? 'crisp' : stats.formScore >= 60 ? 'solid' : 'shaky'} delay={2} reduced={reduced} />
        </div>
      </div>

      {/* Form trend sparkline */}
      <FormSparkline stats={stats} reduced={reduced} />

      {/* Agent verdict */}
      <VerdictCard key={stats.reps + stats.personaId} stats={stats} reduced={reduced} />

      {/* Actions */}
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => {
            useRepRoarStore.getState().reset();
            router.push('/setup');
          }}
          className={`cursor-pointer rounded-full bg-accent px-8 py-3 text-base font-bold text-[#0b0d10] ${FOCUS_RING}`}
        >
          GO AGAIN
        </button>
        <button
          type="button"
          onClick={() => {
            useRepRoarStore.getState().reset();
            router.push('/');
          }}
          className={`cursor-pointer rounded-full border border-accent/50 px-8 py-3 text-base font-bold text-accent transition-colors hover:bg-accent/10 ${FOCUS_RING}`}
        >
          SWITCH COACH
        </button>
        <ShareStub />
      </div>
    </motion.section>
  );
}

function SettleNumeral({ reps, reduced }: { reps: number; reduced: boolean }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (reduced) return;
    const controls = animate(0, reps, {
      duration: 0.9,
      ease: EASE_OUT,
      onUpdate: (v) => setDisplay(Math.round(v)),
    });
    return () => controls.stop();
  }, [reps, reduced]);

  const shown = reduced ? reps : display;

  return (
    <motion.span
      initial={{ scale: 0.85, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ ...SPRING_POP, duration: 0.5 }}
      className="block font-display text-[130px] font-bold leading-none text-ink-primary"
      style={{ fontVariantNumeric: 'tabular-nums' }}
    >
      {shown}
    </motion.span>
  );
}

function StatTile({
  label,
  value,
  sub,
  delay,
  reduced,
}: {
  label: string;
  value: string;
  sub: string;
  delay: number;
  reduced: boolean;
}) {
  return (
    <motion.div
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...SPRING_SOFT, delay: staggerOut(delay, 60) }}
      className="flex flex-col items-center rounded-panel border border-white/5 bg-base/60 px-3 py-4"
    >
      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">{label}</span>
      <span className="mt-1 font-display text-2xl font-bold text-ink-primary" style={{ fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </span>
      <span className="text-[11px] text-ink-muted">{sub}</span>
    </motion.div>
  );
}

function FormSparkline({ stats, reduced }: { stats: SessionStats; reduced: boolean }) {
  const points = useMemo(
    () => stats.repEvents.map((e) => perRepFormScore({ ...e, type: 'rep', exercise: stats.exercise, ts: 0 }, stats.tempoTarget)),
    [stats.repEvents, stats.exercise, stats.tempoTarget],
  );
  const best = points.reduce((acc, v, i) => (v > points[acc] ? i : acc), 0);
  const W = 560;
  const H = 120;
  const pad = 16;
  const x = (i: number) => (points.length > 1 ? pad + (i / (points.length - 1)) * (W - pad * 2) : W / 2);
  const y = (v: number) => H - pad - (Math.min(Math.max(v, 0), 100) / 100) * (H - pad * 2);
  const path = points.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');

  if (points.length === 0) return null;

  return (
    <div className="mt-8">
      <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
        Form trend
      </span>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label={`Form trend sparkline across ${points.length} reps`}>
        {[0, 50, 100].map((tick) => (
          <line key={tick} x1={pad} x2={W - pad} y1={y(tick)} y2={y(tick)} stroke="var(--text-muted)" strokeOpacity="0.15" strokeDasharray="3 6" />
        ))}
        <motion.path d={path} fill="none" stroke="var(--accent)" strokeWidth="2.4" initial={{ pathLength: reduced ? 1 : 0 }} animate={{ pathLength: 1 }} transition={{ duration: reduced ? 0.12 : 0.7, ease: EASE_OUT }} />
        {points.map((v, i) => (
          <motion.circle
            key={i}
            cx={x(i)}
            cy={y(v)}
            r="4"
            fill={i === best ? 'var(--accent-hot)' : 'var(--accent)'}
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ ...SPRING_POP, delay: reduced ? 0 : staggerOut(i, 60) }}
          />
        ))}
        {points[best] !== undefined && !reduced && (
          <motion.circle
            cx={x(best)}
            cy={y(points[best])}
            r="5"
            fill="none"
            stroke="var(--accent-hot)"
            initial={{ opacity: 0.9, scale: 0.6 }}
            animate={{ opacity: 0, scale: 2.4 }}
            transition={{ duration: 0.8, delay: 0.5 + staggerOut(best, 60), ease: 'easeOut' }}
          />
        )}
      </svg>
    </div>
  );
}

function VerdictCard({ stats, reduced }: { stats: SessionStats; reduced: boolean }) {
  const line = buildVerdict(stats);
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (reduced) return;
    let n = 0;
    const id = setInterval(() => {
      n += 1;
      setTyped(line.slice(0, n));
      if (n >= line.length) clearInterval(id);
    }, TYPEWRITER_MS);
    return () => clearInterval(id);
  }, [line, reduced]);

  const shown = reduced ? line : typed;
  const typing = !reduced && shown.length < line.length;

  return (
    <motion.div
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...SPRING_SOFT, delay: reduced ? 0 : 0.3 }}
      className="mt-6 rounded-panel rounded-bl-sm border-l-4 bg-base/60 py-3 pl-4 pr-4"
      style={{ borderLeftColor: 'var(--accent)' }}
    >
      <span className="block text-xl font-medium leading-relaxed" style={{ color: 'var(--accent)' }}>
        {shown}
        {typing && (
          <span aria-hidden className="ml-0.5 inline-block h-[1em] w-[2px] translate-y-[3px] bg-accent" />
        )}
      </span>
    </motion.div>
  );
}

function ShareStub() {
  const [tapped, setTapped] = useState(false);
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        onClick={() => setTapped(true)}
        onBlur={() => setTapped(false)}
        className={`cursor-pointer rounded-full border border-white/15 px-8 py-3 text-base font-bold text-ink-muted transition-colors hover:text-ink-primary ${FOCUS_RING}`}
      >
        SHARE
      </button>
      {tapped && (
        <span className="absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-chip border border-white/10 bg-panel px-2 py-1 text-xs text-ink-muted">
          Share card coming soon
        </span>
      )}
    </span>
  );
}

/** Deterministic PRNG so confetti layout is pure per render (react-hooks/purity). */
function mulberry32(seed: number): () => number {
  let s = seed;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One 1.6s accent confetti burst on entry, then done (§4 S4). */
function ConfettiBurst() {
  const pieces = useMemo(() => {
    const rnd = mulberry32(1337);
    return Array.from({ length: 28 }, (_, i) => ({
      id: i,
      x: 8 + rnd() * 84,
      delay: rnd() * 0.3,
      size: 5 + rnd() * 7,
      drift: (rnd() - 0.5) * 120,
      color: ['var(--accent)', 'var(--accent-hot)', '#f5f1e6'][i % 3],
    }));
  }, []);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {pieces.map((p) => (
        <motion.span
          key={p.id}
          className="absolute top-0"
          style={{ left: `${p.x}%`, width: p.size, height: p.size * 0.6, background: p.color }}
          initial={{ y: -20, opacity: 1, rotate: 0 }}
          animate={{ y: '105vh', x: p.drift, opacity: [1, 1, 0.2], rotate: 360 + p.drift }}
          transition={{ duration: 1.6, delay: p.delay, ease: 'easeIn' }}
        />
      ))}
    </div>
  );
}

/** Persona-voiced closing line synthesized from the retained stats. */
function buildVerdict(stats: SessionStats): string {
  const tempoNote =
    stats.avgTempoMs > 0 && stats.avgTempoMs < stats.tempoTarget * 0.85
      ? ' You were rushing — control the negative.'
      : stats.avgTempoMs > stats.tempoTarget * 1.15
        ? ' A little slow — pick up the cadence.'
        : ' Tempo was right on the money.';
  if (stats.personaId === 'sergeant') {
    const streakNote =
      stats.bestStreak >= 10
        ? ` A ${stats.bestStreak}-rep streak — that's medal material, recruit.`
        : stats.bestStreak >= 5
          ? ` ${stats.bestStreak} in a row. Acceptable. We go again.`
          : ' No streak today. We fix that next set.';
    return `${stats.reps} reps logged.${tempoNote}${streakNote}`;
  }
  const streakNote =
    stats.bestStreak >= 10
      ? ` ${stats.bestStreak} flowing reps in a row — beautiful consistency.`
      : stats.bestStreak >= 5
        ? ` ${stats.bestStreak} connected reps — lovely rhythm.`
        : ' Consistency builds rep by rep — no judgment here.';
  return `${stats.reps} reps, finished with control.${tempoNote}${streakNote}`;
}
