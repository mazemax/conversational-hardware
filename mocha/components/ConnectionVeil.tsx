"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect } from "react";
import { playCue } from "@/lib/sound";
import { useMochaStore } from "@/lib/store";

/**
 * Exception-state chrome (UX spec §7, F-W8):
 * - Reconnecting veil: the SSE stream died — last state stays frozen on
 *   screen under a slow-pulsing veil. No invented motion, no fake counts.
 * - Offline banner: "Wi-Fi trouble — Mocha keeps watch on-device".
 * - Error toast: bottom-right, 5s, ember accent, one-tap retry where
 *   meaningful. Ember is reserved for errors only — never user behaviour.
 */
export default function ConnectionVeil() {
  const connection = useMochaStore((s) => s.connection);
  const error = useMochaStore((s) => s.error);
  const setError = useMochaStore((s) => s.setError);
  const reconnecting = connection === "reconnecting";

  // Error toast auto-dismisses after 5s; a knock marks it as an error cue.
  useEffect(() => {
    if (!error) return;
    playCue("error");
    const id = setTimeout(() => setError(null), 5000);
    return () => clearTimeout(id);
  }, [error, setError]);

  return (
    <>
      <AnimatePresence>
        {reconnecting && (
          <>
            <motion.div
              initial={{ y: -20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -20, opacity: 0 }}
              className="fixed left-1/2 top-20 z-40 -translate-x-1/2 rounded-lg bg-gold px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-panel"
              role="alert"
            >
              Wi-Fi trouble — Mocha keeps watch on-device
            </motion.div>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-sky-top/40 backdrop-blur-[1px]"
            >
              <motion.span
                className="rounded-full border border-cream/20 bg-panel/80 px-5 py-2 text-sm font-bold uppercase tracking-[0.14em] text-cream"
                animate={{ opacity: [0.6, 1, 0.6] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
                role="status"
              >
                Reconnecting…
              </motion.span>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="fixed bottom-5 right-5 z-[70] flex max-w-sm items-center gap-3 rounded-2xl border border-ember/50 bg-panel px-4 py-3 shadow-xl"
            role="alert"
          >
            <span className="h-2 w-2 shrink-0 rounded-full bg-ember" aria-hidden />
            <p className="text-sm text-cream">{error.message}</p>
            {error.retry && (
              <button
                type="button"
                onClick={() => {
                  const retry = error.retry;
                  setError(null);
                  retry?.();
                }}
                className="shrink-0 rounded-full border border-gold/50 px-3 py-1 text-xs font-bold uppercase tracking-wide text-gold"
              >
                Retry
              </button>
            )}
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss"
              className="shrink-0 text-muted hover:text-cream"
            >
              ✕
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
