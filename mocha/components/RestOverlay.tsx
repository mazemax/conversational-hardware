"use client";

import { AnimatePresence, motion } from "framer-motion";
import { patchSession } from "@/lib/session";
import { playCue } from "@/lib/sound";
import { isPaused, useMochaStore } from "@/lib/store";
import { springSoft } from "./motion";

/**
 * Rest overlay (UX spec §7) — NON-blocking: a 24px slide-down banner while
 * the quest is paused. The garden waits; nothing here is an error. Resume
 * via button (voice resume arrives over SSE and simply updates the store).
 */
export default function RestOverlay() {
  const quest = useMochaStore((s) => s.quest);
  const session = useMochaStore((s) => s.session);
  const setQuest = useMochaStore((s) => s.setQuest);
  const setError = useMochaStore((s) => s.setError);
  const paused = isPaused(quest);

  const resume = async () => {
    if (!session) return;
    playCue("resume");
    try {
      setQuest(await patchSession(session.sessionId, { action: "resume" }));
    } catch (error) {
      setError({
        message: error instanceof Error ? error.message : "Could not resume",
        retry: null,
      });
    }
  };

  return (
    <AnimatePresence>
      {paused && (
        <motion.div
          initial={{ y: -24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -24, opacity: 0 }}
          transition={springSoft}
          className="pointer-events-none fixed left-1/2 top-20 z-40 -translate-x-1/2"
          role="status"
        >
          <div className="pointer-events-auto flex items-center gap-4 rounded-2xl border border-rest/50 bg-panel/95 px-5 py-3 shadow-panel backdrop-blur">
            <span className="flex items-center gap-2 text-sm font-bold uppercase tracking-[0.1em] text-rest-ink">
              <motion.span
                className="h-2 w-2 rounded-full bg-rest"
                animate={{ opacity: [1, 0.4, 1] }}
                transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut" }}
              />
              Resting — the park will wait
            </span>
            <button
              type="button"
              onClick={resume}
              className="rounded-full bg-rest px-4 py-1.5 text-xs font-bold uppercase tracking-[0.08em] text-ink"
            >
              Resume
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
