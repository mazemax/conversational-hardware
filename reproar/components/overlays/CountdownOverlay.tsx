'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { EASE_SNAP } from '@/lib/motion';

/**
 * 3-2-1 countdown (UX spec §4 S2): numerals scale 120% → 100% with
 * `ease-snap`, 600ms each, then `onDone` hands off to the agent's greeting.
 */
export function CountdownOverlay({
  count,
  onDone,
}: {
  /** Current numeral (3 → 1); 0 or null hides the overlay. */
  count: number | null;
  onDone?: () => void;
}) {
  return (
    <AnimatePresence onExitComplete={onDone}>
      {count !== null && count > 0 && (
        <motion.div
          key={count}
          aria-hidden
          className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-base/40"
        >
          <motion.span
            className="font-display text-[26vh] font-bold leading-none text-accent"
            style={{ fontVariantNumeric: 'tabular-nums' }}
            initial={{ scale: 1.2, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            transition={{ duration: 0.6, ease: EASE_SNAP }}
          >
            {count}
          </motion.span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
