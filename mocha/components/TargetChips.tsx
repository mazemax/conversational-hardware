"use client";

import { motion, useReducedMotion } from "framer-motion";
import { patchSession } from "@/lib/session";
import { useMochaStore } from "@/lib/store";
import type { InteractionMode, QuestState } from "@/lib/types";
import { cn } from "@/lib/cn";
import { springPop } from "./motion";

/**
 * Target selector (UX spec §5-S2): paw-print chips 1–5, default 3 ("Three
 * wonders"). Selecting pops the chip (spring-pop) and Mocha glances at the
 * chips. PATCHes `set_target` when a session is live. Copy never says "rep" —
 * explore counts wonders, tilt counts turns of the wheel (§11 inclusivity).
 */
export default function TargetChips({
  mode = "tilt",
  onChange,
  className,
}: {
  mode?: InteractionMode;
  onChange?: (target: number) => void;
  className?: string;
}) {
  const targetMovements = useMochaStore((s) => s.targetMovements);
  const setTargetMovements = useMochaStore((s) => s.setTargetMovements);
  const session = useMochaStore((s) => s.session);
  const setQuest = useMochaStore((s) => s.setQuest);
  const setError = useMochaStore((s) => s.setError);
  const reduced = useReducedMotion() ?? false;

  const select = async (n: number) => {
    setTargetMovements(n);
    onChange?.(n);
    if (session) {
      try {
        const next: QuestState = await patchSession(session.sessionId, {
          action: "set_target",
          target: n,
        });
        setQuest(next);
      } catch (error) {
        setError({
          message:
            error instanceof Error ? error.message : "Could not set the target",
          retry: null,
        });
      }
    }
  };

  return (
    <div
      className={cn("flex items-center gap-2", className)}
      role="radiogroup"
      aria-label={
        mode === "explore"
          ? "How many wonders should we discover?"
          : "How many turns should open the garden?"
      }
    >
      {[1, 2, 3, 4, 5].map((n) => {
        const selected = n === targetMovements;
        return (
          <motion.button
            key={n}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => select(n)}
            whileTap={reduced ? undefined : { scale: 0.9 }}
            animate={selected && !reduced ? { scale: [1, 1.12, 1] } : { scale: 1 }}
            transition={springPop}
            className={cn(
              "flex h-12 w-12 flex-col items-center justify-center rounded-2xl border",
              selected
                ? "border-gold bg-gold/20 text-gold"
                : "border-ink/15 bg-panel/60 text-muted hover:border-ink/30",
            )}
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden>
              <g fill="currentColor">
                <ellipse cx={10} cy={12.5} rx={4.6} ry={3.7} />
                <circle cx={5.8} cy={8.4} r={1.8} />
                <circle cx={10} cy={7.2} r={1.8} />
                <circle cx={14.2} cy={8.4} r={1.8} />
              </g>
            </svg>
            <span className="font-count text-xs font-bold tabular-nums">{n}</span>
          </motion.button>
        );
      })}
    </div>
  );
}
