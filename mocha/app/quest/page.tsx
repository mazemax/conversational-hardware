"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  motion,
  useAnimationControls,
  useReducedMotion,
} from "framer-motion";
import { useEffect, useState } from "react";
import AmbientWorld from "@/components/AmbientWorld";
import CalibrationMeter from "@/components/CalibrationMeter";
import ConnectionVeil from "@/components/ConnectionVeil";
import GateAssembly from "@/components/GateAssembly";
import MochaCharacter from "@/components/MochaCharacter";
import MovementCoach from "@/components/MovementCoach";
import { usePageTurn } from "@/components/PageTurn";
import PawTrail from "@/components/PawTrail";
import RestOverlay from "@/components/RestOverlay";
import SourceBadge from "@/components/SourceBadge";
import StorybookTranscript from "@/components/StorybookTranscript";
import TargetChips from "@/components/TargetChips";
import TiltWheel from "@/components/TiltWheel";
import TopBar from "@/components/TopBar";
import TypewriterText from "@/components/TypewriterText";
import { easeStory, springSoft } from "@/components/motion";
import { playCue } from "@/lib/sound";
import { isPaused, useMochaStore } from "@/lib/store";
import { useEvents } from "@/lib/useEvents";
import type { StartSessionResponse } from "@/lib/types";
import { cn } from "@/lib/cn";

const VoiceSession = dynamic(() => import("@/components/VoiceSession"), {
  ssr: false,
});

const TURN_WORDS = ["Zero", "One", "Two", "Three", "Four", "Five"];

/**
 * S2 Quest Briefing → S3 Live Quest (UX spec §5-S2, §6). Briefing teaches the
 * movement (story card, ghost-device coach, live calibration, target paws);
 * the start CTA lights the lanterns and Mocha runs to the gates; the live
 * grid is Mocha + tilt wheel | royal gates | paw trail, transcript below.
 * Every validated cycle fires paw stamp + gate swing + Mocha's hop + sound
 * within one render of the SSE event (≤300ms budget, PRD G1).
 */
export default function QuestPage() {
  const session = useMochaStore((s) => s.session);
  const router = useRouter();

  useEffect(() => {
    if (!session) router.replace("/");
  }, [session, router]);

  if (!session) return null;
  return <QuestExperience session={session} />;
}

function QuestExperience({ session }: { session: StartSessionResponse }) {
  const { go, pageMotion, sweep } = usePageTurn();
  const reduced = useReducedMotion() ?? false;

  const quest = useMochaStore((s) => s.quest);
  const agentState = useMochaStore((s) => s.agentState);
  const device = useMochaStore((s) => s.device);
  const connection = useMochaStore((s) => s.connection);
  const targetCycles = useMochaStore((s) => s.targetCycles);
  const paused = isPaused(quest);

  // Session-scoped SSE: quest deltas, agent state, health, device telemetry.
  useEvents(session.sessionId);

  const [phase, setPhase] = useState<"briefing" | "launching" | "live">(
    "briefing",
  );
  const [lanternsLit, setLanternsLit] = useState(false);
  const [nodKey, setNodKey] = useState(0);
  const [storySkipped, setStorySkipped] = useState(false);
  const [cycleKey, setCycleKey] = useState(0);
  const [gateCelebrateKey, setGateCelebrateKey] = useState(0);
  const shakeControls = useAnimationControls();

  const progress = quest?.progress ?? 0;
  const target = quest?.target ?? targetCycles;
  const questState = quest?.state ?? null;

  // Per-cycle choreography — the newest causal event wins (§7 priority).
  // Subscribing to the store (external system) keeps this event-driven:
  // paw stamp + gate swing + Mocha's hop + sound fire within one render of
  // the SSE quest delta (≤300ms budget, PRD G1).
  useEffect(() => {
    return useMochaStore.subscribe((state, prev) => {
      const p = state.quest?.progress ?? 0;
      const pp = prev.quest?.progress ?? 0;
      if (p <= pp) return;
      const isFinal = p >= (state.quest?.target ?? 3);
      setCycleKey((k) => k + 1);
      playCue("paw");
      playCue("gateCreak");
      if (isFinal) {
        playCue("gardenOpen");
        setGateCelebrateKey((k) => k + 1);
      } else {
        playCue("chime");
      }
      const reduceMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      if (!reduceMotion) {
        // ≤2px, 120ms screen micro-shake (§6.2; off under reduced motion).
        void shakeControls.start({
          x: [0, 1.5, -1, 0],
          transition: { duration: 0.12 },
        });
      }
    });
  }, [shakeControls]);

  // Both endings are warm — navigate once the final beat has played (§5-S4).
  useEffect(() => {
    if (questState === "completed") {
      const id = setTimeout(() => go("/outcome"), 3200);
      return () => clearTimeout(id);
    }
    if (questState === "stopped") {
      const id = setTimeout(() => go("/outcome"), 1600);
      return () => clearTimeout(id);
    }
  }, [questState, go]);

  const startQuest = () => {
    setLanternsLit(true);
    playCue("chime");
    setPhase("launching");
    setTimeout(() => setPhase("live"), reduced ? 150 : 1000);
  };

  const agentStatusText = paused
    ? "Mocha is resting"
    : agentState === "idle"
      ? "Mocha is with you"
      : `Mocha is ${agentState}`;

  const voicePathLabel =
    (session.audioPath ?? quest?.audioPath ?? device.audioPath ?? "web") ===
    "web"
      ? "Voice: this device"
      : "Voice: on the wheel device";

  return (
    <motion.main
      {...pageMotion}
      style={{ transformPerspective: 1200 }}
      className="relative flex min-h-dvh flex-col overflow-x-hidden"
    >
      <AmbientWorld focusX={0.28} />
      <VoiceSession session={session} />
      <RestOverlay />
      <ConnectionVeil />

      {/* agent state announced as status text (§11) */}
      <p className="sr-only" role="status">
        {agentStatusText}
      </p>

      {!quest ? (
        <ConnectingPanel />
      ) : phase === "briefing" ? (
        <Briefing
          progress={progress}
          target={target}
          paused={paused}
          nodKey={nodKey}
          onNod={() => setNodKey((k) => k + 1)}
          storySkipped={storySkipped}
          onSkipStory={() => setStorySkipped(true)}
          voicePathLabel={voicePathLabel}
          onStart={startQuest}
        />
      ) : phase === "launching" ? (
        <LaunchingScene target={target} />
      ) : (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduced ? 0.12 : 0.5 }}
          className="relative z-10 flex min-h-0 flex-1 flex-col gap-3 p-4"
        >
          <TopBar />

          <motion.div
            animate={shakeControls}
            className="grid min-h-0 flex-1 grid-cols-1 items-end gap-4 md:grid-cols-[30fr_40fr_30fr]"
          >
            {/* LEFT: Mocha (facing the gates) + tilt wheel at her feet */}
            <section
              className="flex flex-col items-center justify-end gap-1 self-end"
              aria-label="Mocha"
            >
              <MochaCharacter
                agentState={agentState}
                questState={questState}
                celebrateKey={cycleKey}
                gateCelebrateKey={gateCelebrateKey}
                offline={connection === "reconnecting"}
                className="h-[30vh] min-h-[24vh] w-full max-w-xs cursor-pointer"
              />
              <TiltWheel paused={paused} cycleKey={cycleKey} />
            </section>

            {/* CENTER: the royal gates */}
            <section
              id="quest-stage"
              className="flex h-full items-end justify-center"
              aria-label="The royal gates"
            >
              <GateAssembly
                progress={progress}
                target={target}
                paused={paused}
                lanternsLit={lanternsLit}
                cycleKey={cycleKey}
                className="h-[62vh] w-full max-w-xl"
              />
            </section>

            {/* RIGHT: paw trail + story beat */}
            <section
              className="flex flex-col items-center justify-end gap-3 self-end pb-2"
              aria-label="Quest progress"
            >
              <StoryBeat progress={progress} target={target} />
              <PawTrail progress={progress} target={target} className="w-full" />
            </section>
          </motion.div>

          <StorybookTranscript className="mx-auto max-h-40 w-full max-w-3xl pb-1" />
        </motion.div>
      )}

      {sweep}
    </motion.main>
  );
}

/** Connecting (§7): status cycles, then names the failing step after 8s. */
function ConnectingPanel() {
  const [step, setStep] = useState(0);
  const steps = ["Waking Mocha", "Opening the channel", "She’s almost here"];
  useEffect(() => {
    const id = setInterval(() => setStep((s) => Math.min(s + 1, steps.length)), 2600);
    return () => clearInterval(id);
  }, [steps.length]);
  return (
    <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-4">
      <motion.div
        className="h-16 w-16 rounded-full bg-gold/30"
        animate={{ scale: [1, 1.15, 1], opacity: [0.5, 1, 0.5] }}
        transition={{ duration: 1.2, repeat: Infinity }}
      />
      <p className="text-sm font-bold uppercase tracking-[0.14em] text-muted" role="status">
        {step < steps.length ? steps[step] : "Still opening the channel — the watchdog is on it"}
      </p>
    </div>
  );
}

/** S2 — Quest Briefing (§5-S2). Completable in ≤20 seconds. */
function Briefing({
  progress,
  target,
  paused,
  nodKey,
  onNod,
  storySkipped,
  onSkipStory,
  voicePathLabel,
  onStart,
}: {
  progress: number;
  target: number;
  paused: boolean;
  nodKey: number;
  onNod: () => void;
  storySkipped: boolean;
  onSkipStory: () => void;
  voicePathLabel: string;
  onStart: () => void;
}) {
  const agentState = useMochaStore((s) => s.agentState);
  const questState = useMochaStore((s) => s.quest?.state ?? null);
  const reduced = useReducedMotion() ?? false;

  const story = `The royal garden gates are stuck. Mocha can't push them alone — every gentle tilt of the wheel turns the mechanism. ${TURN_WORDS[target] ?? target} turns, and the garden opens.`;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center gap-5 px-6 py-8"
    >
      <div className="flex w-full items-center justify-between">
        <SourceBadge />
        <span className="rounded-full border border-cream/15 bg-panel/70 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
          {voicePathLabel}
        </span>
      </div>

      <div className="grid w-full items-center gap-6 md:grid-cols-[1fr_auto]">
        <div className="flex flex-col gap-4">
          {/* story card — typewriter reveal, skippable by tap */}
          <button
            type="button"
            onClick={onSkipStory}
            className="rounded-3xl border border-cream/10 bg-panel/88 p-6 text-left shadow-lg"
            aria-label={storySkipped ? story : "Story card — tap to reveal instantly"}
          >
            <p className="font-body text-2xl font-semibold leading-snug text-cream">
              <TypewriterText text={story} typing={!storySkipped && !reduced} speed={28} />
            </p>
          </button>

          <div className="grid gap-3 sm:grid-cols-2">
            <MovementCoach done={progress > 0} />
            <CalibrationMeter onSuccess={onNod} />
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                Turns to open the garden
              </p>
              <TargetChips />
            </div>
            <motion.button
              type="button"
              onClick={onStart}
              whileTap={reduced ? undefined : { scale: 0.94 }}
              className="ml-auto rounded-full bg-gold px-8 py-3.5 font-display text-lg font-semibold uppercase tracking-[0.08em] text-panel shadow-[0_8px_40px_rgba(244,184,96,0.35)] transition-colors hover:bg-gold-hot"
            >
              Light the lanterns
            </motion.button>
          </div>
        </div>

        <MochaCharacter
          agentState={agentState}
          questState={questState}
          nodKey={nodKey}
          className="h-[32vh] min-h-[24vh] w-64 cursor-pointer justify-self-center"
        />
      </div>

      {paused && (
        <p className="text-sm italic text-rest">Resting — resume from the top bar when you’re ready.</p>
      )}
    </motion.div>
  );
}

/** The signature transition (§5-S2): Mocha runs to the gates, 800ms bezier. */
function LaunchingScene({ target }: { target: number }) {
  const reduced = useReducedMotion() ?? false;
  return (
    <div className="relative z-10 flex flex-1 items-end justify-center pb-10">
      <GateAssembly
        progress={0}
        target={target}
        paused={false}
        lanternsLit
        className="h-[56vh] w-full max-w-xl opacity-90"
      />
      <motion.div
        className="absolute bottom-16 left-[8%]"
        initial={{ x: "-12vw", y: 0, opacity: 0 }}
        animate={
          reduced
            ? { opacity: 1, x: 0 }
            : { x: "16vw", y: [0, -10, 0, -10, 0], opacity: 1 }
        }
        transition={
          reduced
            ? { duration: 0.12 }
            : {
                x: { duration: 0.85, ease: easeStory },
                y: { duration: 0.4, repeat: 2 },
                opacity: { duration: 0.2 },
              }
        }
      >
        <MochaCharacter
          agentState="idle"
          questState={null}
          className="h-[26vh] w-56"
        />
      </motion.div>
      <p className="absolute bottom-6 text-sm font-bold uppercase tracking-[0.14em] text-gold">
        Mocha runs to the gates…
      </p>
    </div>
  );
}

/** Right-column story beat — the narrative twin of the paw trail. */
function StoryBeat({ progress, target }: { progress: number; target: number }) {
  const beats = [
    "The gates are stuck fast. The wheel awaits.",
    "The first lock clicks open!",
    "Light spills through the widening gap!",
    "The hinge groans — the garden is near!",
    "One more turn and the garden wakes!",
  ];
  const line =
    progress >= target
      ? "The garden is open!"
      : beats[Math.min(progress, beats.length - 1)];
  return (
    <motion.p
      key={line}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={springSoft}
      className={cn(
        "max-w-[240px] rounded-2xl border border-cream/10 bg-panel/70 px-4 py-2",
        "text-center font-body text-base italic text-cream/90",
      )}
    >
      {line}
    </motion.p>
  );
}
