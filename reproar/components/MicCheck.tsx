'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { useLocalMicrophoneTrack, useVolumeLevel } from 'agora-rtc-react';
import { motion } from 'framer-motion';
import { FOCUS_RING } from '@/lib/theme';
import { sound } from '@/lib/sound';

/** Level must stay above this for 2s to confirm the mic (UX spec §4 S2). */
const LEVEL_THRESHOLD = 0.04;
const CONFIRM_MS = 2000;
const BAR_PROFILE = [0.45, 0.7, 1, 0.8, 0.55, 0.9, 0.65, 0.5, 0.38];

/**
 * Browser-only RTC provider for the S2 mic check — same useRef StrictMode
 * pattern as the workout session (one client per mount).
 */
const MicCheckProvider = dynamic(
  async () => {
    const { AgoraRTCProvider, default: AgoraRTC } = await import('agora-rtc-react');
    return {
      default: function MicCheckProviders({ children }: { children: React.ReactNode }) {
        const clientRef = useRef<ReturnType<typeof AgoraRTC.createClient> | null>(null);
        if (!clientRef.current) {
          clientRef.current = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
        }
        return <AgoraRTCProvider client={clientRef.current}>{children}</AgoraRTCProvider>;
      },
    };
  },
  { ssr: false },
);

/**
 * Mic check (UX spec §4 S2): LiveWaveform-style bars from the local mic track
 * level. State words "Check 1-2" → "Loud and clear" with a green flash once a
 * level has been held for >2s. The mic track only exists after the user
 * presses the button (user-gesture gated); the hook owns its lifecycle.
 */
export function MicCheck({ onConfirmed }: { onConfirmed: () => void }) {
  return (
    <MicCheckProvider>
      <MicCheckInner onConfirmed={onConfirmed} />
    </MicCheckProvider>
  );
}

function MicCheckInner({ onConfirmed }: { onConfirmed: () => void }) {
  const [active, setActive] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const aboveSince = useRef<number | null>(null);
  const confirmedRef = useRef(false);

  // isReady guard is unnecessary here: the track is gated by the button
  // press (a post-mount user gesture), well past StrictMode's fake cycle.
  const { localMicrophoneTrack } = useLocalMicrophoneTrack(active);
  const level = useVolumeLevel(localMicrophoneTrack ?? undefined);

  useEffect(() => {
    if (!active || confirmedRef.current) return;
    const now = performance.now();
    if (level > LEVEL_THRESHOLD) {
      if (aboveSince.current === null) aboveSince.current = now;
      if (now - aboveSince.current >= CONFIRM_MS) {
        confirmedRef.current = true;
        setConfirmed(true);
        sound.play('milestone');
        onConfirmed();
      }
    } else {
      aboveSince.current = null;
    }
  }, [level, active, onConfirmed]);

  const toggle = () => {
    if (confirmedRef.current) return;
    setActive((a) => !a);
    aboveSince.current = null;
  };

  return (
    <div className="flex flex-col items-center gap-2" data-testid="mic-check">
      {/* Waveform bars */}
      <div className="flex h-12 items-center gap-1" aria-hidden>
        {BAR_PROFILE.map((p, i) => (
          <motion.span
            key={i}
            className={`w-1.5 rounded-full ${confirmed ? 'bg-ok' : 'bg-accent'}`}
            animate={{ height: `${Math.max(8, level * p * 48)}px`, opacity: active ? 1 : 0.35 }}
            transition={{ type: 'spring', stiffness: 500, damping: 30 }}
          />
        ))}
      </div>

      <button
        type="button"
        onClick={toggle}
        disabled={confirmed}
        className={`rounded-full border px-4 py-1.5 text-[13px] font-bold uppercase tracking-[0.14em] transition-colors disabled:cursor-default ${FOCUS_RING} ${
          confirmed
            ? 'border-ok/60 bg-ok/15 text-ok'
            : 'border-accent/50 text-accent hover:bg-accent/10'
        }`}
      >
        {confirmed ? 'Loud and clear' : active ? 'Listening… make some noise' : 'Check 1-2'}
      </button>

      {confirmed && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-panel border-2 border-ok"
          initial={{ opacity: 0.8 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 0.6 }}
        />
      )}
    </div>
  );
}
