'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useEffect } from 'react';
import { EASE_OUT } from '@/lib/motion';
import { FOCUS_RING } from '@/lib/theme';
import { useRepRoarStore } from '@/lib/store';
import { sound } from '@/lib/sound';

const TOAST_MS = 5000;

/**
 * Error toast (UX spec §6): bottom-right, 5s, `bad` accent, one-tap retry
 * when the caller provides one. Dismiss clears the store error
 * (clearError semantics), which also unmounts this toast.
 */
export function ErrorToast({ onRetry }: { onRetry?: () => void }) {
  const error = useRepRoarStore((s) => s.error);
  const clearError = useRepRoarStore((s) => s.clearError);

  useEffect(() => {
    if (!error) return;
    sound.play('error');
    const timer = setTimeout(clearError, TOAST_MS);
    return () => clearTimeout(timer);
  }, [error, clearError]);

  return (
    <div className="pointer-events-none fixed bottom-6 right-6 z-50">
      <AnimatePresence>
        {error && (
          <motion.div
            key="error-toast"
            role="alert"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.25, ease: EASE_OUT }}
            className="pointer-events-auto flex max-w-sm items-center gap-3 rounded-panel border border-bad/40 bg-panel/95 px-4 py-3 shadow-xl shadow-black/50"
          >
            <span className="text-sm text-bad">{error}</span>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className={`cursor-pointer rounded-chip border border-bad/50 px-2.5 py-1 text-[13px] font-bold text-bad ${FOCUS_RING}`}
              >
                Retry
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss error"
              onClick={clearError}
              className={`cursor-pointer px-1 text-ink-muted transition-colors hover:text-ink-primary ${FOCUS_RING}`}
            >
              ✕
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
