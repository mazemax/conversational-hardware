'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { SPRING_SOFT } from '@/lib/motion';
import { useRepRoarStore } from '@/lib/store';

/**
 * Offline fallback banner (UX spec §6): top-of-screen amber banner when
 * device telemetry reports offline — "Wi-Fi down — coach is running
 * on-device". The dashboard keeps counting from device telemetry; if
 * telemetry dies too, the connection glyph goes red and the last state
 * freezes (no fake data).
 */
export function OfflineBanner() {
  const offline = useRepRoarStore((s) => s.connection === 'offline');

  return (
    <AnimatePresence>
      {offline && (
        <motion.div
          key="offline-banner"
          role="alert"
          initial={{ y: -40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -40, opacity: 0 }}
          transition={SPRING_SOFT}
          className="absolute inset-x-0 top-0 z-30 border-b border-warn/50 bg-warn/15 py-1.5 text-center backdrop-blur"
        >
          <motion.span
            className="text-[13px] font-semibold uppercase tracking-[0.14em] text-warn"
            animate={{ opacity: [1, 0.55, 1] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
          >
            Wi-Fi down — coach is running on-device
          </motion.span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
