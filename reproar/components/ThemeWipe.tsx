'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { EASE_OUT, THEME_MORPH_MS } from '@/lib/motion';
import { useRepRoarStore } from '@/lib/store';

/**
 * Persona theme morph sweep (UX spec §5.8): a diagonal accent gradient band
 * (~18vh tall) travels across the screen in 700ms while <html data-persona>
 * swaps the whole accent system underneath. Mounted on every screen; replays
 * whenever the store's wipeKey bumps (persona switch / selection).
 */
export function ThemeWipe() {
  const wipeKey = useRepRoarStore((s) => s.wipeKey);

  return (
    <AnimatePresence>
      {wipeKey > 0 && (
        <motion.div
          key={wipeKey}
          aria-hidden
          className="pointer-events-none fixed left-[-40vw] top-0 z-50 h-screen w-[60vw] -rotate-12"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, var(--accent) 35%, var(--accent-hot) 60%, transparent 100%)',
            opacity: 0.28,
          }}
          initial={{ x: '-40vw' }}
          animate={{ x: '180vw' }}
          exit={{ opacity: 0 }}
          transition={{ duration: THEME_MORPH_MS / 1000, ease: EASE_OUT }}
        />
      )}
    </AnimatePresence>
  );
}
