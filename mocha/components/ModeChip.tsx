"use client";

import { motion, useReducedMotion } from "framer-motion";
import { patchSession } from "@/lib/session";
import { playCue } from "@/lib/sound";
import { useMochaStore } from "@/lib/store";
import type { InteractionMode } from "@/lib/types";
import { cn } from "@/lib/cn";
import { springPop } from "./motion";
import { PawStamp } from "./ParkDiary";

/**
 * Mode chip (UX spec §9) — the interaction-mode honesty indicator. Always
 * labelled, always matching the hardware-check decision carried on the
 * session/quest: "Walking together" (explore) or "Wheel turns" (tilt).
 *
 * `switchable` (S2 briefing, facilitator): a segmented control that re-keys
 * the story skin live via PATCH `interaction_mode` — legal only while the
 * activity is idle (F-B11); a 409 surfaces as a toast, never as red theatre.
 */

interface ModeChipProps {
  mode: InteractionMode;
  /** Facilitator control — enables the segmented switch. */
  switchable?: boolean;
  className?: string;
}

const MODES: { id: InteractionMode; label: string; hint: string }[] = [
  { id: "explore", label: "Walking together", hint: "Carry Mocha and walk gently" },
  { id: "tilt", label: "Wheel turns", hint: "Tilt the wheel and let it return" },
];

export default function ModeChip({
  mode,
  switchable = false,
  className,
}: ModeChipProps) {
  const reduced = useReducedMotion() ?? false;
  const session = useMochaStore((s) => s.session);
  const setQuest = useMochaStore((s) => s.setQuest);
  const setError = useMochaStore((s) => s.setError);

  const switchMode = async (next: InteractionMode) => {
    if (!session || next === mode) return;
    playCue("pageTurn");
    try {
      setQuest(await patchSession(session.sessionId, { interaction_mode: next }));
    } catch (error) {
      setError({
        message:
          error instanceof Error && "status" in error && error.status === 409
            ? "The mode is set once the activity starts"
            : error instanceof Error
              ? error.message
              : "Could not switch modes",
        retry: null,
      });
    }
  };

  if (!switchable) {
    const active = MODES.find((m) => m.id === mode) ?? MODES[0];
    return (
      <span
        role="status"
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-panel/70 px-3 py-1 text-[13px] font-bold uppercase tracking-[0.08em] text-ink",
          className,
        )}
      >
        <PawStamp className="h-3.5 w-3.5 text-gold" />
        {active.label}
      </span>
    );
  }

  return (
    <div
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-ink/15 bg-panel/70 p-1",
        className,
      )}
      role="radiogroup"
      aria-label="Interaction mode"
    >
      {MODES.map((m) => {
        const selected = m.id === mode;
        return (
          <motion.button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={selected}
            title={m.hint}
            onClick={() => void switchMode(m.id)}
            animate={selected && !reduced ? { scale: [1, 1.08, 1] } : { scale: 1 }}
            whileTap={reduced ? undefined : { scale: 0.94 }}
            transition={springPop}
            className={cn(
              "rounded-full px-3 py-1 text-[13px] font-bold uppercase tracking-[0.08em]",
              selected
                ? "bg-gold text-ink shadow-[0_4px_16px_rgba(244,184,96,0.4)]"
                : "text-muted hover:text-ink",
            )}
          >
            {m.label}
          </motion.button>
        );
      })}
    </div>
  );
}
