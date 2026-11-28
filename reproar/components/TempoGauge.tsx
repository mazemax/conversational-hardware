'use client';

import { motion, useMotionValue, useTransform, animate } from 'framer-motion';
import { useEffect } from 'react';
import { pulsePhase, tempoVerdict } from '@/lib/orb-physics';
import { isRushing } from '@/lib/stats';
import { TABULAR } from '@/lib/theme';
import { useReducedMotionRepRoar } from '@/lib/use-reduced-motion';
import { useRepRoarStore } from '@/lib/store';

const R = 64;
const CX = 90;
const CY = 90;
const TRAIL = 8;

/**
 * Tempo gauge (UX spec §5.3): needle-free circular gauge. A pulse marker
 * sweeps the circle once per target tempo (driven by the same pulsePhase
 * clock that places rep dots — marker and dots never drift apart). Each rep
 * lands a dot where the pulse was: green + ping inside ±15%, amber/red with
 * a short wobble when early/late. The last 8 dots form the trail; consistent
 * rushing makes the rim breathe warn amber until tempo recovers.
 */
export function TempoGauge() {
  const repEvents = useRepRoarStore((s) => s.repEvents);
  const tempoTarget = useRepRoarStore((s) => s.tempoTarget);
  const sessionStartTs = useRepRoarStore((s) => s.sessionStartTs);
  const reduced = useReducedMotionRepRoar();

  const angle = useMotionValue(0);
  const rotating = useTransform(angle, (a) => `rotate(${a}deg)`);

  useEffect(() => {
    if (reduced) return;
    const base = sessionStartTs ?? Date.now();
    // Start the sweep at the phase the tempo clock says, so the marker and
    // the rep-dot math (pulsePhase) never drift apart.
    angle.set(pulsePhase(Date.now(), base, tempoTarget) * 360);
    const controls = animate(angle, 360, {
      duration: Math.max(tempoTarget, 200) / 1000,
      repeat: Infinity,
      ease: 'linear',
    });
    return () => controls.stop();
  }, [angle, tempoTarget, sessionStartTs, reduced]);

  const trail = repEvents.slice(-TRAIL);
  const rushing = isRushing(repEvents, tempoTarget);
  const dotColor = { on: 'var(--ok)', early: 'var(--warn)', late: 'var(--bad)' } as const;

  return (
    <div className="flex flex-col items-center gap-2" data-testid="tempo-gauge">
      <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
        Tempo
      </span>
      <div className="relative">
        <svg viewBox="0 0 180 180" width="180" height="180" aria-hidden>
          {/* Rim — breathes warn amber while rushing */}
          <motion.circle
            cx={CX}
            cy={CY}
            r={R}
            fill="none"
            stroke={rushing ? 'var(--warn)' : 'var(--accent-dim)'}
            strokeWidth="5"
            animate={rushing && !reduced ? { opacity: [0.45, 1, 0.45] } : { opacity: 1 }}
            transition={{ duration: 1.1, repeat: rushing && !reduced ? Infinity : 0, ease: 'easeInOut' }}
          />
          {/* Beat ticks every 45° */}
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <line
              key={deg}
              x1={CX + Math.cos((deg * Math.PI) / 180) * (R - 6)}
              y1={CY + Math.sin((deg * Math.PI) / 180) * (R - 6)}
              x2={CX + Math.cos((deg * Math.PI) / 180) * (R - 12)}
              y2={CY + Math.sin((deg * Math.PI) / 180) * (R - 12)}
              stroke="var(--text-muted)"
              strokeOpacity="0.4"
              strokeWidth="2"
            />
          ))}
          {/* Rep dots: last 8 form the trail */}
          {trail.map((e) => {
            const phase = pulsePhase(e.ts, sessionStartTs ?? e.ts, tempoTarget);
            const verdict = tempoVerdict(e.tempoMs, tempoTarget);
            const rad = phase * Math.PI * 2 - Math.PI / 2;
            const x = CX + Math.cos(rad) * R;
            const y = CY + Math.sin(rad) * R;
            const wobble = verdict !== 'on' && !reduced;
            return (
              <motion.g key={e.count}>
                {verdict === 'on' && !reduced && (
                  <motion.circle
                    cx={x}
                    cy={y}
                    r="8"
                    fill="none"
                    stroke="var(--ok)"
                    initial={{ opacity: 0.7, scale: 0.5 }}
                    animate={{ opacity: 0, scale: 1.8 }}
                    transition={{ duration: 0.5, ease: 'easeOut' }}
                  />
                )}
                <motion.circle
                  cx={x}
                  cy={y}
                  r="5"
                  fill={dotColor[verdict]}
                  animate={wobble ? { rotate: [0, 3, -3, 0] } : {}}
                  transition={{ duration: 0.2 }}
                  style={wobble ? { transformOrigin: `${CX}px ${CY}px` } : undefined}
                />
              </motion.g>
            );
          })}
          {/* Sweep pulse marker */}
          <motion.g style={reduced ? undefined : { rotate: rotating }} className="origin-center">
            <line
              x1={CX}
              y1={CY}
              x2={CX}
              y2={CY - R + 4}
              stroke="var(--accent)"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <circle cx={CX} cy={CY - R + 4} r="5" fill="var(--accent)" />
          </motion.g>
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-3xl font-bold text-ink-primary" style={TABULAR}>
            {Math.round(tempoTarget / 100) / 10}s
          </span>
          <span className="text-[11px] uppercase tracking-[0.14em] text-ink-muted">target</span>
        </div>
      </div>
      <span className="text-xs text-ink-muted" style={TABULAR}>
        avg{' '}
        <AvgTempo />
      </span>
    </div>
  );
}

function AvgTempo() {
  const avgTempoMs = useRepRoarStore((s) => s.avgTempoMs);
  return <>{avgTempoMs > 0 ? `${Math.round(avgTempoMs)}ms` : '—'}</>;
}
