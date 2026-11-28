'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { SPRING_SOFT } from '@/lib/motion';
import { FOCUS_RING } from '@/lib/theme';
import { useRepRoarStore } from '@/lib/store';
import { sound } from '@/lib/sound';

/**
 * Pause banner (UX spec §6): non-blocking — slides 24px down from the top bar
 * with "PAUSED — take your breath". Resume posts to the telemetry ingest
 * (never the agent directly); the SSE echo flips the store back.
 */
export function PauseBanner() {
  const paused = useRepRoarStore((s) => s.paused);
  const sessionId = useRepRoarStore((s) => s.sessionId);

  const resume = async () => {
    sound.play('pause');
    try {
      await fetch('/api/telemetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, type: 'state', paused: false }),
      });
    } catch {
      useRepRoarStore.getState().reportError('Could not resume — check the connection.');
    }
  };

  return (
    <AnimatePresence>
      {paused && (
        <motion.div
          key="pause-banner"
          role="status"
          initial={{ y: -24, opacity: 0 }}
          animate={{ y: 24, opacity: 1 }}
          exit={{ y: -24, opacity: 0 }}
          transition={SPRING_SOFT}
          className="absolute left-1/2 top-0 z-30 flex -translate-x-1/2 items-center gap-4 rounded-full border border-accent/40 bg-panel/90 py-2 pl-6 pr-2 shadow-lg shadow-black/40 backdrop-blur"
        >
          <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-accent">
            Paused — take your breath
          </span>
          <button
            type="button"
            onClick={resume}
            className={`cursor-pointer rounded-full bg-accent px-4 py-1.5 text-[13px] font-bold text-[#0b0d10] ${FOCUS_RING}`}
          >
            RESUME
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
