"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useMochaStore } from "@/lib/store";
import { cn } from "@/lib/cn";
import TypewriterText from "./TypewriterText";
import { springSoft } from "./motion";

/**
 * Storybook Transcript Ribbon (UX spec §6.4). Max 3 turns; older turns
 * collapse upward. Mocha's lines: cream, paw bullet, gold left border,
 * typewriter at ~35ms/char while she is speaking. Participant lines:
 * sky-blue, right-aligned, instant (people don't type). `thinking` shows the
 * "sniffing…" chip. aria-live="polite" carries whole sentences only.
 */
export default function StorybookTranscript({ className }: { className?: string }) {
  const turns = useMochaStore((s) => s.turns);
  const agentState = useMochaStore((s) => s.agentState);
  const reduced = useReducedMotion() ?? false;

  const visible = turns.slice(-3);
  const lastAgentId = [...visible].reverse().find((t) => t.role === "agent")?.id;

  return (
    <div
      className={cn("flex flex-col justify-end gap-2 overflow-hidden", className)}
      aria-live="polite"
      aria-label="Conversation with Mocha"
    >
      <AnimatePresence initial={false}>
        {visible.map((turn) => {
          const isAgent = turn.role === "agent";
          const typing =
            isAgent && turn.id === lastAgentId && agentState === "speaking";
          return (
            <motion.div
              key={turn.id}
              layout={!reduced}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -14 }}
              transition={
                reduced
                  ? { duration: 0.12 }
                  : { ...springSoft, opacity: { duration: 0.25 } }
              }
              className={cn(
                "max-w-[85%] rounded-2xl px-4 py-2",
                isAgent
                  ? "self-start border-l-2 border-gold bg-panel/80"
                  : "self-end bg-sky-blue/15 text-right",
              )}
            >
              {/* whole sentence for screen readers (§6.4) */}
              <span className="sr-only">
                {isAgent ? "Mocha said: " : "You said: "}
                {turn.text}
              </span>
              <span className="flex items-start gap-2">
                {isAgent && (
                  <svg viewBox="0 0 20 20" className="mt-1.5 h-3.5 w-3.5 shrink-0" aria-hidden>
                    <g fill="#F4B860">
                      <ellipse cx={10} cy={12.5} rx={4.6} ry={3.7} />
                      <circle cx={5.8} cy={8.4} r={1.8} />
                      <circle cx={10} cy={7.2} r={1.8} />
                      <circle cx={14.2} cy={8.4} r={1.8} />
                    </g>
                  </svg>
                )}
                <span
                  className={cn(
                    "font-body text-lg leading-snug",
                    isAgent ? "text-ink" : "text-sky-blue",
                  )}
                >
                  {isAgent ? (
                    <TypewriterText text={turn.text} typing={typing} />
                  ) : (
                    turn.text
                  )}
                  {turn.status === "interrupted" && (
                    <span className="ml-2 text-xs italic text-muted">(interrupted)</span>
                  )}
                </span>
              </span>
            </motion.div>
          );
        })}
      </AnimatePresence>

      {agentState === "thinking" && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          className="flex items-center gap-2 self-start rounded-full border border-ink/10 bg-panel/70 px-3 py-1.5"
          role="status"
        >
          {/* tiny nose */}
          <svg viewBox="0 0 12 10" className="h-2.5 w-3" aria-hidden>
            <ellipse cx={6} cy={5} rx={5} ry={4} fill="#4A2E22" />
          </svg>
          <span className="text-sm italic text-muted">sniffing…</span>
          <span className="flex gap-1" aria-hidden>
            {[0, 1, 2].map((i) => (
              <motion.span
                key={i}
                className="h-1.5 w-1.5 rounded-full bg-gold"
                animate={reduced ? undefined : { y: [0, -4, 0] }}
                transition={{ duration: 0.6, repeat: Infinity, delay: i * 0.12 }}
              />
            ))}
          </span>
        </motion.div>
      )}
    </div>
  );
}
