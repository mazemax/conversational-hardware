"use client";

import { useRouter } from "next/navigation";
import { animate, motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import AmbientWorld from "@/components/AmbientWorld";
import MochaCharacter from "@/components/MochaCharacter";
import { usePageTurn } from "@/components/PageTurn";
import TypewriterText from "@/components/TypewriterText";
import { springSoft } from "@/components/motion";
import { startSession, stopSession } from "@/lib/session";
import { useMochaStore } from "@/lib/store";
import { cn } from "@/lib/cn";

/**
 * S4 — Outcome (UX spec §5-S4): two equally warm endings.
 * completed → "The Garden Opens": fountain sparkle, 40 falling petals, full
 * warmth, victory Mocha, summary card with count-up + Mocha's thank-you.
 * ended → "Every Step Counts": warm sunset, filled paws for achieved turns
 * with soft outlines for the rest — progress honoured, never failure framing.
 */
export default function OutcomePage() {
  const router = useRouter();
  const { go, pageMotion, sweep } = usePageTurn();
  const reduced = useReducedMotion() ?? false;

  const quest = useMochaStore((s) => s.quest);
  const session = useMochaStore((s) => s.session);
  const startNewSession = useMochaStore((s) => s.startNewSession);
  const setError = useMochaStore((s) => s.setError);
  const resetSessionState = useMochaStore((s) => s.resetSessionState);

  const finished =
    quest && (quest.state === "completed" || quest.state === "stopped");

  useEffect(() => {
    if (!quest) router.replace("/");
    else if (!finished) router.replace("/quest");
  }, [quest, finished, router]);

  const [busy, setBusy] = useState(false);

  if (!quest || !finished) return null;

  const completed = quest.state === "completed";
  const seconds = Math.max(
    0,
    Math.round((quest.updatedAt - quest.createdAt) / 1000),
  );

  async function playAgain() {
    if (busy || !quest) return;
    setBusy(true);
    try {
      startNewSession(
        await startSession({ targetCycles: quest.target, audioPath: "web" }),
      );
      go("/quest");
    } catch (error) {
      setError({
        message:
          error instanceof Error ? error.message : "Could not start again",
        retry: () => void playAgain(),
      });
      setBusy(false);
    }
  }

  async function rest() {
    if (busy || !quest) return;
    setBusy(true);
    try {
      if (session) await stopSession(session.sessionId).catch(() => {});
    } finally {
      resetSessionState();
      go("/");
    }
  }

  return (
    <motion.main
      {...pageMotion}
      style={{ transformPerspective: 1200 }}
      className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-6 py-10"
    >
      <AmbientWorld
        warmth={completed ? 1 : 0.85}
        petals={completed}
        fountain={completed}
        focusX={0.5}
      />
      {!completed && (
        // Ended-early sunset: warmer than S3, softer light — golden, not grey.
        <div
          className="pointer-events-none fixed inset-0 -z-10"
          style={{
            background:
              "radial-gradient(circle at 50% 70%, rgba(255,217,142,0.14) 0%, rgba(176,106,74,0.1) 45%, transparent 75%)",
          }}
          aria-hidden
        />
      )}

      <motion.div
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        transition={springSoft}
        className="relative z-10 flex w-full max-w-2xl flex-col items-center gap-5"
      >
        <MochaCharacter
          agentState="idle"
          questState={quest.state}
          className="h-[30vh] min-h-[24vh] w-full max-w-sm"
        />

        <div className="w-full rounded-3xl border border-cream/10 bg-panel/88 p-7 shadow-xl">
          <h1 className="text-center font-display text-4xl font-semibold text-cream">
            {completed ? "The Garden Opens" : "Every Step Counts"}
          </h1>

          {/* paw summary — filled for achieved, soft outlines for the rest */}
          <div
            className="mt-5 flex items-center justify-center gap-3"
            aria-label={`${quest.progress} of ${quest.target} turns`}
          >
            {Array.from({ length: quest.target }).map((_, i) => (
              <PawSummary key={i} filled={i < quest.progress} index={i} />
            ))}
          </div>

          <p className="mt-3 text-center font-count text-2xl font-bold tabular-nums text-cream">
            {completed ? (
              <>
                <CountUp to={quest.progress} /> of {quest.target} turns ·{" "}
                {formatDuration(seconds)}
              </>
            ) : (
              <>You turned the wheel {quest.progress} {quest.progress === 1 ? "time" : "times"}</>
            )}
          </p>

          <div className="mt-5 rounded-2xl border-l-2 border-gold bg-panel/70 px-5 py-4">
            <p className="font-body text-lg leading-relaxed text-cream">
              <span className="mr-2 inline-block align-middle" aria-hidden>
                🐾
              </span>
              <TypewriterText
                text={
                  completed
                    ? "Thank you for turning the wheel with me. The garden blooms because of you — come back and visit it with me again soon."
                    : "The garden will be here whenever you want to visit. Every turn you made is yours to keep."
                }
                typing={!reduced}
                speed={30}
              />
            </p>
          </div>

          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void playAgain()}
              disabled={busy}
              className="rounded-full bg-gold px-7 py-3 font-display text-base font-semibold uppercase tracking-[0.08em] text-panel transition-colors hover:bg-gold-hot disabled:opacity-60"
            >
              Play again
            </button>
            <button
              type="button"
              onClick={() => void rest()}
              disabled={busy}
              className="rounded-full border border-rest/50 bg-rest/15 px-7 py-3 font-display text-base font-semibold uppercase tracking-[0.08em] text-rest transition-colors hover:bg-rest/25 disabled:opacity-60"
            >
              Rest
            </button>
          </div>
        </div>
      </motion.div>

      {sweep}
    </motion.main>
  );
}

function PawSummary({ filled, index }: { filled: boolean; index: number }) {
  return (
    <motion.svg
      viewBox="0 0 20 20"
      className={cn("h-8 w-8", filled ? "text-leaf" : "text-cream/30")}
      initial={{ scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ ...springSoft, delay: 0.3 + index * 0.08 }}
      aria-hidden
    >
      <g fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={filled ? 0 : 1.2}>
        <ellipse cx={10} cy={12.5} rx={4.6} ry={3.7} />
        <circle cx={5.8} cy={8.4} r={1.8} />
        <circle cx={10} cy={7.2} r={1.8} />
        <circle cx={14.2} cy={8.4} r={1.8} />
      </g>
    </motion.svg>
  );
}

/** Counts up with paw icons (§5-S4) — tabular, spring-eased. */
function CountUp({ to }: { to: number }) {
  const [value, setValue] = useState(0);
  const reduced = useReducedMotion() ?? false;
  useEffect(() => {
    if (reduced) return;
    const controls = animate(0, to, {
      duration: 0.9,
      ease: "easeOut",
      onUpdate: (v) => setValue(Math.round(v)),
    });
    return () => controls.stop();
  }, [to, reduced]);
  return <span className="text-gold">{reduced ? to : value}</span>;
}

function formatDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
