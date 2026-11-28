"use client";

import dynamic from "next/dynamic";
import { motion, useReducedMotion } from "framer-motion";
import { useRef, useState } from "react";
import AmbientWorld from "@/components/AmbientWorld";
import KineticTitle from "@/components/KineticTitle";
import MochaCharacter from "@/components/MochaCharacter";
import { usePageTurn } from "@/components/PageTurn";
import SourceBadge from "@/components/SourceBadge";
import StoryRibbon from "@/components/StoryRibbon";
import { DeviceSetupHost } from "@/components/DeviceSetup";
import { springPop } from "@/components/motion";
import { startSession } from "@/lib/session";
import { DEFAULT_INTERACTION_MODE } from "@/lib/constants";
import { useEvents } from "@/lib/useEvents";
import { useMochaStore } from "@/lib/store";
import { cn } from "@/lib/cn";

const VoiceSession = dynamic(() => import("@/components/VoiceSession"), {
  ssr: false,
});

/**
 * S1 — Meet Mocha (UX spec §5-S1). Full-bleed park day, the living Mocha
 * centre stage (40–55vh, full idle repertoire + gaze + petting + boop),
 * kinetic arched title, mode-aware story ribbon, and the magnetic
 * "BEGIN THE ADVENTURE" CTA. "Say hello first" starts the same voice pipeline
 * with just her greeting — voice in the first 10 seconds (PRD G3).
 */
export default function MeetMochaPage() {
  const { go, pageMotion, sweep } = usePageTurn();

  const session = useMochaStore((s) => s.session);
  const helloStarted = useMochaStore((s) => s.helloStarted);
  const startNewSession = useMochaStore((s) => s.startNewSession);
  const setHelloStarted = useMochaStore((s) => s.setHelloStarted);
  const setError = useMochaStore((s) => s.setError);
  const agentState = useMochaStore((s) => s.agentState);
  const targetMovements = useMochaStore((s) => s.targetMovements);
  const interactionMode = session?.interactionMode ?? "explore";

  // Global device-preview stream feeds the source badge pre-session (§8).
  useEvents(null);

  const [starting, setStarting] = useState(false);

  async function beginQuest() {
    if (starting) return;
    setStarting(true);
    try {
      if (!session) {
        startNewSession(
          await startSession({ target_movements: targetMovements, interaction_mode: DEFAULT_INTERACTION_MODE, audioPath: "web" }),
        );
      }
      go("/quest");
    } catch (error) {
      setError({
        message:
          error instanceof Error ? error.message : "Could not wake Mocha",
        retry: () => void beginQuest(),
      });
      setStarting(false);
    }
  }

  async function sayHello() {
    if (starting || helloStarted) return;
    setStarting(true);
    try {
      startNewSession(
        await startSession({ target_movements: targetMovements, interaction_mode: DEFAULT_INTERACTION_MODE, audioPath: "web" }),
      );
      setHelloStarted(true);
    } catch (error) {
      setError({
        message:
          error instanceof Error ? error.message : "Could not wake Mocha",
        retry: () => void sayHello(),
      });
    } finally {
      setStarting(false);
    }
  }

  return (
    <motion.main
      {...pageMotion}
      style={{ transformPerspective: 1200 }}
      className="relative flex min-h-dvh flex-col overflow-x-hidden"
    >
      <AmbientWorld focusX={0.5} />

      <div className="absolute right-4 top-4 z-20">
        <SourceBadge />
      </div>

      {session && helloStarted && <VoiceSession session={session} />}

      <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-2 px-6 py-8">
        <KineticTitle className="drop-shadow-[0_4px_24px_rgba(255,253,245,0.5)]" />
        <p className="font-body text-lg italic text-ink/70">
          Bringing Movement to Life
        </p>

        <MochaCharacter
          agentState={agentState}
          questState={null}
          className="h-[44vh] min-h-[24vh] w-full max-w-md cursor-pointer"
        />

        {helloStarted && (
          <p className="font-body text-base font-semibold italic text-ink/90" role="status">
            {agentState === "speaking"
              ? "Mocha is saying hello…"
              : agentState === "listening"
                ? "Mocha is listening — say hi!"
                : "Mocha pricks her ears…"}
          </p>
        )}

        <div className="mt-2 flex flex-col items-center gap-3">
          <MagneticCta
            label={starting ? "Waking Mocha…" : "Begin the adventure"}
            disabled={starting}
            onClick={() => void beginQuest()}
          />
          {!helloStarted && (
            <button
              type="button"
              onClick={() => void sayHello()}
              disabled={starting}
              className="rounded-full border border-ink/15 bg-panel/70 px-4 py-1.5 text-sm italic text-ink/80 shadow-panel transition-colors hover:border-gold/40 hover:text-ink"
            >
              say hello first
            </button>
          )}
          <DeviceSetupHost />
        </div>

        <StoryRibbon mode={interactionMode} className="mt-6 w-full max-w-2xl" />
      </div>

      {sweep}
    </motion.main>
  );
}

/** Magnetic CTA (§5-S1): leans ≤6px toward the cursor, squishes to 0.94. */
function MagneticCta({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  const reduced = useReducedMotion() ?? false;
  const ref = useRef<HTMLButtonElement | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const onPointerMove = (e: React.PointerEvent) => {
    if (reduced || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    const dist = Math.hypot(dx, dy);
    if (dist > 160) {
      setOffset({ x: 0, y: 0 });
      return;
    }
    const pull = Math.min(6, dist / 20);
    setOffset({
      x: (dx / (dist || 1)) * pull,
      y: (dy / (dist || 1)) * pull,
    });
  };

  return (
    <motion.button
      ref={ref}
      type="button"
      disabled={disabled}
      onClick={onClick}
      onPointerMove={onPointerMove}
      onPointerLeave={() => setOffset({ x: 0, y: 0 })}
      animate={{ x: offset.x, y: offset.y }}
      whileTap={reduced ? undefined : { scale: 0.94 }}
      transition={springPop}
      className={cn(
        "rounded-full bg-gold px-10 py-4 font-display text-xl font-semibold uppercase tracking-[0.08em] text-ink",
        "shadow-[0_8px_40px_rgba(244,184,96,0.45)] transition-colors hover:bg-gold-hot",
        "disabled:cursor-wait disabled:opacity-70",
      )}
    >
      {label}
    </motion.button>
  );
}
