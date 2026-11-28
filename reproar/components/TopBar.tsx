'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { SPRING_SOFT } from '@/lib/motion';
import { FOCUS_RING } from '@/lib/theme';
import { useReducedMotionRepRoar } from '@/lib/use-reduced-motion';
import { PERSONAS } from '@/lib/client-types';
import { useRepRoarStore } from '@/lib/store';
import { sound } from '@/lib/sound';
import { MiniOrb } from './MiniOrb';

const ARM_MS = 2000;

interface TopBarProps {
  /** Smoothed agent level for the mini-orb pulse. */
  agentLevel: number;
  micEnabled: boolean;
  onToggleMic: () => void;
  onEndSet: () => void;
}

/**
 * S3 top bar (UX spec §5.7): session mini-orb + persona badge, connection
 * health glyph with text + expandable diagnostics, persona switch toggle
 * (rank ↔ leaf, disabled while the agent is speaking), pause, master mute,
 * barge-in while the agent speaks, and end-set with a two-tap confirm.
 * Controls call the backend only — never the agent directly.
 */
export function TopBar({ agentLevel, micEnabled, onToggleMic, onEndSet }: TopBarProps) {
  const personaId = useRepRoarStore((s) => s.personaId);
  const connection = useRepRoarStore((s) => s.connection);
  const wifiRssi = useRepRoarStore((s) => s.wifiRssi);
  const agentState = useRepRoarStore((s) => s.agentState);
  const paused = useRepRoarStore((s) => s.paused);
  const sessionId = useRepRoarStore((s) => s.sessionId);
  const muted = useRepRoarStore((s) => s.muted);
  const reduced = useReducedMotionRepRoar();

  const [diagOpen, setDiagOpen] = useState(false);
  const [endArmed, setEndArmed] = useState(false);
  const armTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (armTimer.current) clearTimeout(armTimer.current);
  }, []);

  const persona = PERSONAS[personaId ?? 'sergeant'];
  const otherPersona = persona.id === 'sergeant' ? 'physio' : 'sergeant';
  const switchingDisabled = agentState === 'speaking';

  // --- Backend-only controls ---
  const switchPersona = async () => {
    sound.play('switch');
    useRepRoarStore.getState().setPersona(otherPersona);
    try {
      const res = await fetch(`/api/session/${sessionId}/persona`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ personaId: otherPersona }),
      });
      if (!res.ok) throw new Error(await res.text());
    } catch {
      useRepRoarStore
        .getState()
        .reportError('Persona switch failed.', () => {
          void switchPersona();
        });
      useRepRoarStore.getState().setPersona(persona.id); // roll the theme back
    }
  };

  const pause = async () => {
    sound.play('pause');
    try {
      await fetch('/api/telemetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, type: 'state', paused: true }),
      });
    } catch {
      useRepRoarStore.getState().reportError('Could not pause — check the connection.');
    }
  };

  const interrupt = async () => {
    try {
      await fetch(`/api/session/${sessionId}/interrupt`, { method: 'POST' });
    } catch {
      useRepRoarStore.getState().reportError('Interrupt failed.');
    }
  };

  const handleEndSet = () => {
    if (!endArmed) {
      setEndArmed(true);
      armTimer.current = setTimeout(() => setEndArmed(false), ARM_MS);
      return;
    }
    if (armTimer.current) clearTimeout(armTimer.current);
    setEndArmed(false);
    onEndSet();
  };

  const connColor =
    connection === 'healthy' ? 'var(--ok)' : connection === 'degraded' ? 'var(--warn)' : 'var(--bad)';
  const connLabel =
    connection === 'healthy' ? 'Healthy' : connection === 'degraded' ? 'Degraded' : 'Offline';

  return (
    <header className="relative z-20 flex items-center gap-3 rounded-panel border border-white/5 bg-panel/60 px-4 py-2 backdrop-blur" data-testid="top-bar">
      {/* Session orb + persona badge */}
      <div className="flex items-center gap-2.5">
        <MiniOrb state={agentState} connection={connection} level={agentLevel} paused={paused} />
        <span className="rounded-chip border border-accent/50 px-2 py-0.5 text-[13px] font-bold tracking-wider text-accent">
          {persona.badge}
        </span>
        <span className="hidden text-sm font-medium text-ink-muted md:inline">{persona.label}</span>
      </div>

      <div className="flex-1" />

      {/* Connection health: glyph + text (color is never the only signal, §11) */}
      <button
        type="button"
        onClick={() => setDiagOpen((o) => !o)}
        aria-expanded={diagOpen}
        aria-label={`Connection ${connLabel}. Toggle diagnostics`}
        className={`relative flex items-center gap-1.5 overflow-hidden rounded-chip border border-white/10 px-2 py-1 ${FOCUS_RING}`}
      >
        <svg viewBox="0 0 20 16" width="18" height="15" aria-hidden>
          {[5, 9, 13].map((r, i) => (
            <path
              key={r}
              d={`M ${10 - r} ${13 - i * 3.4} A ${r} ${r} 0 0 1 ${10 + r} ${13 - i * 3.4}`}
              fill="none"
              stroke={connColor}
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity={connection === 'healthy' || i < (connection === 'degraded' ? 2 : 1) ? 1 : 0.35}
            />
          ))}
          <circle cx="10" cy="14" r="1.8" fill={connColor} />
        </svg>
        <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: connColor }}>
          {connLabel}
        </span>
        {connection === 'offline' && !reduced && (
          <motion.span
            aria-hidden
            className="absolute inset-0 rounded-chip border"
            style={{ borderColor: connColor }}
            animate={{ opacity: [0.9, 0.2, 0.9] }}
            transition={{ duration: 1.4, repeat: Infinity }}
          />
        )}
      </button>

      {/* Persona switch: rank badge ↔ leaf; disabled while speaking (§5.7) */}
      <button
        type="button"
        onClick={() => void switchPersona()}
        disabled={switchingDisabled}
        title={switchingDisabled ? 'let me finish' : `Switch to ${PERSONAS[otherPersona].label}`}
        aria-label={`Switch coach to ${PERSONAS[otherPersona].label}`}
        className={`flex items-center gap-1.5 rounded-chip border border-accent/40 bg-panel/80 px-2.5 py-1 text-[13px] font-bold text-accent transition-opacity disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_RING}`}
      >
        {persona.id === 'sergeant' ? (
          <RankBadgeGlyph />
        ) : (
          <LeafGlyph />
        )}
        <span aria-hidden>⇄</span>
        {persona.id === 'sergeant' ? <LeafGlyph /> : <RankBadgeGlyph />}
      </button>

      {/* Barge-in while the agent speaks */}
      {agentState === 'speaking' && (
        <button
          type="button"
          onClick={() => void interrupt()}
          className={`rounded-chip border border-user/50 px-2.5 py-1 text-[13px] font-bold text-user ${FOCUS_RING}`}
        >
          Cut in
        </button>
      )}

      {/* Pause */}
      {!paused && (
        <button
          type="button"
          onClick={() => void pause()}
          className={`rounded-chip border border-white/15 px-2.5 py-1 text-[13px] font-semibold text-ink-muted transition-colors hover:border-accent/50 hover:text-accent ${FOCUS_RING}`}
        >
          Pause
        </button>
      )}

      {/* Mic + master mute (§8) */}
      <button
        type="button"
        onClick={onToggleMic}
        aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
        className={`rounded-chip border px-2 py-1 ${micEnabled ? 'border-accent/50 text-accent' : 'border-bad/50 text-bad'} ${FOCUS_RING}`}
      >
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
          <rect x="6" y="1" width="4" height="8" rx="2" fill="currentColor" />
          <path d="M3.5 7.5a4.5 4.5 0 0 0 9 0" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <line x1="8" y1="12" x2="8" y2="14" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </button>
      <button
        type="button"
        onClick={() => useRepRoarStore.getState().setMuted(!muted)}
        aria-label={muted ? 'Unmute sound cues' : 'Mute sound cues'}
        aria-pressed={muted}
        className={`rounded-chip border px-2 py-1 text-[13px] font-semibold ${muted ? 'border-white/15 text-ink-muted' : 'border-accent/50 text-accent'} ${FOCUS_RING}`}
      >
        {muted ? 'Muted' : 'Sound'}
      </button>

      {/* End set: two-tap confirm with shrinking radial timer */}
      <button
        type="button"
        onClick={handleEndSet}
        className={`relative overflow-hidden rounded-chip border px-3 py-1.5 text-[13px] font-bold ${endArmed ? 'border-bad bg-bad text-white' : 'border-bad/60 text-bad'} ${FOCUS_RING}`}
      >
        {endArmed && !reduced && (
          <motion.span
            aria-hidden
            className="absolute inset-0 bg-white/25"
            initial={{ scaleX: 1 }}
            animate={{ scaleX: 0 }}
            transition={{ duration: ARM_MS / 1000, ease: 'linear' }}
            style={{ transformOrigin: 'left' }}
          />
        )}
        <span className="relative">{endArmed ? 'Tap again to end' : 'End set'}</span>
      </button>

      {/* Diagnostics strip (build team's friend on stage) */}
      <AnimatePresence>
        {diagOpen && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={reduced ? { duration: 0.12 } : SPRING_SOFT}
            className="absolute right-2 top-[calc(100%+8px)] z-30 flex gap-4 rounded-panel border border-white/10 bg-panel/95 px-4 py-2.5 text-xs text-ink-muted shadow-xl backdrop-blur"
          >
            <span>
              RTT <strong className="text-ink-primary">n/a</strong>
            </span>
            <span>
              Agent <strong className="text-ink-primary">{agentState ?? '—'}</strong>
            </span>
            <span>
              Device RSSI{' '}
              <strong className="text-ink-primary">{wifiRssi !== null ? `${wifiRssi} dBm` : '—'}</strong>
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      <span aria-live="polite" className="sr-only">
        Coach is {agentState ?? 'idle'}
      </span>
    </header>
  );
}

function RankBadgeGlyph() {
  return (
    <svg viewBox="0 0 14 14" width="13" height="13" aria-hidden>
      <rect x="1" y="3" width="12" height="9" rx="1" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <rect x="4" y="6" width="2" height="3" fill="currentColor" />
      <rect x="8" y="6" width="2" height="3" fill="currentColor" />
      <rect x="4" y="1" width="6" height="2" rx="0.5" fill="currentColor" />
    </svg>
  );
}

function LeafGlyph() {
  return (
    <svg viewBox="0 0 14 14" width="13" height="13" aria-hidden>
      <path
        d="M7 12 C3.5 9.5 3 6 7 2 C11 6 10.5 9.5 7 12 Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <path d="M7 11 L7 4" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}
