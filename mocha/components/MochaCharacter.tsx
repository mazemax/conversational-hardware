"use client";

import {
  AnimatePresence,
  animate,
  motion,
  useAnimationFrame,
  useMotionValue,
  useReducedMotion,
} from "framer-motion";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { playCue } from "@/lib/sound";
import { useMochaStore } from "@/lib/store";
import { STILL_POSE_MS, useMovementStream } from "@/lib/movement";
import type { AgentStateName, QuestStateName } from "@/lib/types";
import { cn } from "@/lib/cn";
import { springCharacter } from "./motion";

/**
 * Mocha — the emotional core (UX spec §4). A layered SVG dog puppet driven by
 * a pose state machine + spring physics. Continuous motion (breathing, tail,
 * jaw, gaze) runs on framer-motion's shared rAF via motion values; event
 * choreography (hop, spin, wiggle) animates the same values so everything is
 * interruptible. Pointer play: gaze tracking, petting, ear flicks, nose boop,
 * tail-wag greeting.
 *
 * Explore-mode live states (§4.1): `walking-with-you` (trot bob at the gait
 * frequency estimated from the real movement stream, ears flapping, tail
 * streaming) and `sniffing-around` (snout sweeps + dust puffs after ~3s of
 * reported stillness, a butterfly may land on her nose) — driven by the
 * shared movement-stream hook, never simulated.
 *
 * Reduced motion: six static poses with 120ms crossfades — no loops, no
 * tracking, no particles (Tier-1 parity, P0).
 */

export type MochaPose =
  | "idle"
  | "listening"
  | "thinking"
  | "speaking"
  | "walking-with-you"
  | "sniffing-around"
  | "resting"
  | "completed"
  | "ended"
  | "error";

interface MochaCharacterProps {
  agentState: AgentStateName;
  questState: QuestStateName | null;
  /** 0..1 agent TTS loudness; omit to read the store directly. */
  speakingLevel?: number;
  /** 0..1 local mic loudness; omit to read the store directly. */
  micLevel?: number;
  /** Increment per validated movement — retriggers the hop, never queues. */
  celebrateKey?: number;
  /** Increment on the final gate stage — full-body wiggle + bark burst. */
  gateCelebrateKey?: number;
  /** Increment for a quick proud nod (calibration success). */
  nodKey?: number;
  /** Connection loss — confused tilt + "?" bubble. */
  offline?: boolean;
  className?: string;
}

interface Fx {
  id: number;
  kind: "ring" | "ripple" | "heart" | "zzz" | "petal" | "dust";
  x: number;
  y: number;
  dx: number;
  dy: number;
  rot: number;
}

const COAT = "#D9A066";
const COAT_DARK = "#C78D52";
const EAR_DARK = "#B07845";
const CREAM = "#FFF3E0";
const CREAM_SHADE = "#F5E6CC";
const NOSE = "#4A2E22";
const PUPIL = "#2A1B12";
const TONGUE = "#E58AA5";
const GOLD = "#F4B860";
const SKY_BLUE = "#4A90D9";
const REST = "#8B93C9";
const BLOSSOM = "#F49AC1";

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

export default function MochaCharacter({
  agentState,
  questState,
  speakingLevel,
  micLevel,
  celebrateKey = 0,
  gateCelebrateKey = 0,
  nodKey = 0,
  offline = false,
  className,
}: MochaCharacterProps) {
  const reduced = useReducedMotion() ?? false;

  const basePose: MochaPose = offline
    ? "error"
    : questState === "completed"
      ? "completed"
      : questState === "stopped"
        ? "ended"
        : questState === "paused"
          ? "resting"
          : agentState;

  // Explore-mode live stream poses (§4.1): they only take over while the
  // quest is active; every other quest state (resting/completed/…) wins.
  const { activity, gaitHz, stillForMs } = useMovementStream();
  const [streamPose, setStreamPose] = useState<
    "walking-with-you" | "sniffing-around" | null
  >(null);
  const streamPoseRef = useRef<typeof streamPose>(null);
  const [butterflyOn, setButterflyOn] = useState(false);
  const butterflyRef = useRef(false);
  const sniffPuffAt = useRef(0);
  const noseSquish = useMotionValue(1);
  const lastBoopAt = useRef(0);

  const pose: MochaPose =
    questState === "active" && !offline && streamPose
      ? streamPose
      : basePose;

  /* ---------------- motion values: outputs bound to the SVG ------------- */
  const breathScaleY = useMotionValue(1);
  const breathScaleX = useMotionValue(1);
  const bodyY = useMotionValue(0);
  const bodyX = useMotionValue(0);
  const bodyRot = useMotionValue(0);
  const headRot = useMotionValue(0);
  const headX = useMotionValue(0);
  const headY = useMotionValue(0);
  const pupilX = useMotionValue(0);
  const pupilY = useMotionValue(0);
  const eyeScale = useMotionValue(1);
  const earLRot = useMotionValue(0);
  const earRRot = useMotionValue(0);
  const jawRot = useMotionValue(0);
  const tailRot = useMotionValue(0);
  const snoutScale = useMotionValue(1);
  const legFold = useMotionValue(1);
  const shadowStretch = useMotionValue(1);

  /* ---------------- inputs animated by pose changes & events ------------ */
  const poseEarL = useMotionValue(0);
  const poseEarR = useMotionValue(0);
  const eyeBase = useMotionValue(1);
  const blink = useMotionValue(1);
  const squint = useMotionValue(1);
  const lie = useMotionValue(0);
  const sit = useMotionValue(0);
  const poseHeadTilt = useMotionValue(0);
  const hopY = useMotionValue(0);
  const eventRot = useMotionValue(0);
  const tailSpin = useMotionValue(0);
  const nodY = useMotionValue(0);
  const twitchL = useMotionValue(0);
  const twitchR = useMotionValue(0);
  const petLean = useMotionValue(0);

  const poseRef = useRef(pose);
  const speakingRef = useRef(speakingLevel ?? 0);
  const micRef = useRef(micLevel ?? 0);
  const pointerRef = useRef<{ x: number; y: number; seen: boolean }>({
    x: 0,
    y: 0,
    seen: false,
  });
  const headScreenRef = useRef<{ x: number; y: number; w: number } | null>(
    null,
  );
  const rootRef = useRef<HTMLDivElement | null>(null);
  const jawSmooth = useRef(0);
  const tailAmp = useRef(8);
  const tailBoostUntil = useRef(0);
  const jawPulseUntil = useRef(0);
  const ringAcc = useRef(0);
  const rippleAcc = useRef(0);
  const petActive = useRef(false);
  const petTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHeartAt = useRef(0);
  const frameCount = useRef(0);

  const [fx, setFx] = useState<Fx[]>([]);
  const fxId = useRef(0);
  const spawnFx = useCallback((kind: Fx["kind"], x: number, y: number) => {
    setFx((prev) => [
      ...prev.slice(-23),
      {
        id: ++fxId.current,
        kind,
        x,
        y,
        dx: (Math.random() - 0.5) * 140,
        dy: -30 - Math.random() * 70,
        rot: (Math.random() - 0.5) * 240,
      },
    ]);
  }, []);
  const removeFx = useCallback((id: number) => {
    setFx((prev) => prev.filter((f) => f.id !== id));
  }, []);

  /* levels: props win, otherwise read the store (no re-render either way) */
  useEffect(() => {
    poseRef.current = pose;
  }, [pose]);
  useEffect(() => {
    if (speakingLevel !== undefined) speakingRef.current = speakingLevel;
  }, [speakingLevel]);
  useEffect(() => {
    if (micLevel !== undefined) micRef.current = micLevel;
  }, [micLevel]);

  /* gaze + petting pointer tracking (window-level, passive) */
  useEffect(() => {
    if (reduced) return;
    const onMove = (e: PointerEvent) => {
      pointerRef.current = { x: e.clientX, y: e.clientY, seen: true };
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [reduced]);

  /* pose targets (§4.1) */
  useEffect(() => {
    const targets: Record<
      MochaPose,
      { earL: number; earR: number; eye: number; headTilt: number }
    > = {
      idle: { earL: 0, earR: 0, eye: 1, headTilt: 0 },
      listening: { earL: -15, earR: -15, eye: 1.1, headTilt: 8 },
      thinking: { earL: 0, earR: 24, eye: 1, headTilt: -4 },
      speaking: { earL: -6, earR: -6, eye: 1, headTilt: 2 },
      "walking-with-you": { earL: -8, earR: -8, eye: 1, headTilt: 2 },
      "sniffing-around": { earL: 8, earR: 12, eye: 0.95, headTilt: 0 },
      resting: { earL: 12, earR: 12, eye: 0.5, headTilt: 4 },
      completed: { earL: -12, earR: -12, eye: 1.05, headTilt: -3 },
      ended: { earL: 2, earR: 2, eye: 1, headTilt: 0 },
      error: { earL: -22, earR: 12, eye: 1.05, headTilt: 12 },
    };
    const t = targets[pose];
    if (reduced) {
      // Static pose: compose the outputs directly (the frame loop is off).
      const lieV = pose === "resting" ? 1 : 0;
      const sitV = pose === "completed" || pose === "ended" ? 1 : 0;
      poseEarL.set(t.earL);
      poseEarR.set(t.earR);
      eyeBase.set(t.eye);
      poseHeadTilt.set(t.headTilt);
      lie.set(lieV);
      sit.set(sitV);
      earLRot.set(t.earL);
      earRRot.set(t.earR);
      eyeScale.set(t.eye);
      headRot.set(t.headTilt);
      headX.set(0);
      headY.set(lieV * 24);
      bodyY.set(lieV * 18 + sitV * 8);
      bodyRot.set(lieV * -13 + sitV * 5);
      bodyX.set(0);
      legFold.set(1 - lieV * 0.55);
      shadowStretch.set(1 + lieV * 0.25);
      jawRot.set(pose === "speaking" ? 8 : 0);
      tailRot.set(pose === "listening" || pose === "resting" ? 0 : 12);
      pupilX.set(0);
      pupilY.set(0);
      snoutScale.set(1);
      return;
    }
    animate(poseEarL, t.earL, springCharacter);
    animate(poseEarR, t.earR, springCharacter);
    animate(eyeBase, t.eye, springCharacter);
    animate(poseHeadTilt, t.headTilt, springCharacter);
    animate(lie, pose === "resting" ? 1 : 0, {
      ...springCharacter,
      duration: 0.8,
    });
    animate(sit, pose === "completed" || pose === "ended" ? 1 : 0, {
      ...springCharacter,
      duration: 0.7,
    });
  }, [
    pose,
    reduced,
    poseEarL,
    poseEarR,
    eyeBase,
    poseHeadTilt,
    lie,
    sit,
    earLRot,
    earRRot,
    eyeScale,
    headRot,
    headX,
    headY,
    bodyY,
    bodyRot,
    bodyX,
    legFold,
    shadowStretch,
    jawRot,
    tailRot,
    pupilX,
    pupilY,
    snoutScale,
  ]);

  /* completed: victory spin → proud sit + petal burst behind her */
  useEffect(() => {
    if (pose !== "completed" || reduced) return;
    const controls = animate(eventRot, [0, 360], {
      duration: 0.9,
      ease: [0.22, 1, 0.36, 1],
    });
    const hop = animate(hopY, [0, -24, 0], {
      duration: 0.9,
      times: [0, 0.4, 1],
      ease: ["easeOut", "easeInOut"],
    });
    for (let i = 0; i < 8; i++) {
      setTimeout(() => spawnFx("petal", 150, 190), i * 60);
    }
    return () => {
      controls.stop();
      hop.stop();
      eventRot.set(0);
      hopY.set(0);
    };
  }, [pose, reduced, eventRot, hopY, spawnFx]);

  /* ended: one long warm tail sweep, then calm (never a sad pose) */
  useEffect(() => {
    if (pose !== "ended" || reduced) return;
    tailBoostUntil.current = Date.now() + 2200;
  }, [pose, reduced]);

  /* celebrate-movement: 500ms hop — supersedable, never queued (§4.1) */
  useEffect(() => {
    if (!celebrateKey || reduced) return;
    hopY.stop();
    hopY.set(0);
    const controls = animate(hopY, [0, -24, 0], {
      duration: 0.5,
      times: [0, 0.45, 1],
      ease: ["easeOut", "easeIn"],
    });
    tailBoostUntil.current = Date.now() + 1000;
    jawPulseUntil.current = Date.now() + 350;
    [0, 90, 180].forEach((d) =>
      setTimeout(() => spawnFx("ring", 268, 160), d),
    );
    return () => controls.stop();
  }, [celebrateKey, reduced, hopY, spawnFx]);

  /* celebrate-gate: full-body wiggle + bark ring burst + tail spin */
  useEffect(() => {
    if (!gateCelebrateKey || reduced) return;
    eventRot.stop();
    eventRot.set(0);
    const wiggle = animate(eventRot, [0, -4, 4, -4, 4, 0], {
      duration: 0.7,
      ease: "easeInOut",
    });
    animate(tailSpin, [0, 360], { duration: 0.7, ease: "easeOut" });
    tailBoostUntil.current = Date.now() + 900;
    [0, 80, 160, 240].forEach((d) =>
      setTimeout(() => spawnFx("ring", 268, 160), d),
    );
    return () => {
      wiggle.stop();
      eventRot.set(0);
      tailSpin.set(0);
    };
  }, [gateCelebrateKey, reduced, eventRot, tailSpin, spawnFx]);

  /* calibration nod */
  useEffect(() => {
    if (!nodKey || reduced) return;
    nodY.stop();
    nodY.set(0);
    const controls = animate(nodY, [0, 9, 0], {
      duration: 0.4,
      times: [0, 0.5, 1],
      ease: "easeInOut",
    });
    return () => controls.stop();
  }, [nodKey, reduced, nodY]);

  /* first-visit beat: after ~2s she notices the pointer (§5-S1) */
  useEffect(() => {
    if (reduced) return;
    const id = setTimeout(() => {
      if (!pointerRef.current.seen) return;
      animate(twitchL, [0, -12, 0], { duration: 0.5, times: [0, 0.3, 1] });
      animate(twitchR, [0, -12, 0], { duration: 0.5, times: [0, 0.3, 1] });
    }, 2000);
    return () => clearTimeout(id);
  }, [reduced, twitchL, twitchR]);

  /* random idle life: blinks 3–6s, ear twitches 7–12s, head tilts, sneezes */
  useEffect(() => {
    if (reduced) return;
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (fn: () => void, ms: number) => {
      const id = setTimeout(() => {
        if (!cancelled) fn();
      }, ms);
      timers.push(id);
    };

    const blinkLoop = () => {
      const resting = poseRef.current === "resting";
      animate(blink, resting ? [1, 0.4, 1] : [1, 0.08, 1], {
        duration: poseRef.current === "ended" ? 0.55 : 0.22,
        times: [0, 0.5, 1],
        ease: "easeInOut",
      });
      later(blinkLoop, 3000 + Math.random() * 3000);
    };
    later(blinkLoop, 2200 + Math.random() * 2000);

    const earLoop = () => {
      const ear = Math.random() > 0.5 ? twitchL : twitchR;
      animate(ear, [0, 16, -6, 0], { duration: 0.32, ease: "easeInOut" });
      later(earLoop, 7000 + Math.random() * 5000);
    };
    later(earLoop, 5000 + Math.random() * 4000);

    const tiltLoop = () => {
      if (poseRef.current === "idle") {
        animate(poseHeadTilt, [poseHeadTilt.get(), 6, 6, 0], {
          duration: 1.6,
          times: [0, 0.2, 0.75, 1],
          ease: "easeInOut",
        });
      }
      later(tiltLoop, 8000 + Math.random() * 6000);
    };
    later(tiltLoop, 6000 + Math.random() * 5000);

    const sneezeLoop = () => {
      if (poseRef.current === "idle") {
        animate(eventRot, [0, -3, 3, -2, 0], {
          duration: 0.4,
          ease: "easeInOut",
        });
        animate(snoutScale, [1, 1.12, 1], { duration: 0.3 });
      }
      later(sneezeLoop, 40000 + Math.random() * 15000);
    };
    later(sneezeLoop, 38000 + Math.random() * 10000);

    const zzzLoop = () => {
      if (poseRef.current === "resting") spawnFx("zzz", 252, 76);
      later(zzzLoop, 2600);
    };
    later(zzzLoop, 1500);

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [reduced, blink, twitchL, twitchR, poseHeadTilt, eventRot, snoutScale, spawnFx]);

  /* the shared frame loop: breathing, tail, jaw, gaze, particle emission */
  useAnimationFrame((time, delta) => {
    if (reduced) return;
    const dt = Math.min(delta / 1000, 0.1);
    const t = time / 1000;
    const p = poseRef.current;
    const now = Date.now();

    // Store-fed levels (when props are omitted).
    if (speakingLevel === undefined || micLevel === undefined) {
      const s = useMochaStore.getState();
      if (speakingLevel === undefined) speakingRef.current = s.speakingLevel;
      if (micLevel === undefined) micRef.current = s.micLevel;
    }

    // Explore live states (§4.1): the movement stream decides whether the
    // screen trots with the participant — real telemetry only, and only
    // while the quest is active (resting/completed/ended never stream).
    if (!reduced) {
      const q = useMochaStore.getState().quest;
      const stream =
        q?.state === "active" &&
        q.interactionMode === "explore" &&
        useMochaStore.getState().device.orientationAt !== null;
      let tier: typeof streamPoseRef.current = null;
      if (stream) {
        if (stillForMs.current >= STILL_POSE_MS) tier = "sniffing-around";
        else if (activity.get() > 0.3) tier = "walking-with-you";
      }
      if (tier !== streamPoseRef.current) {
        streamPoseRef.current = tier;
        setStreamPose(tier);
      }
      // The butterfly lands on her nose only after prolonged stillness and
      // flees the moment the stream reports motion again (§4.1).
      const wantButterfly = tier === "sniffing-around" && stillForMs.current >= 6000;
      if (wantButterfly !== butterflyRef.current) {
        butterflyRef.current = wantButterfly;
        setButterflyOn(wantButterfly);
      }
    }

    // Breathing: ±1.5% at 3.2s; resting slows to 5s.
    const period = p === "resting" ? 5 : 3.2;
    const breath = 1 + 0.015 * Math.sin((2 * Math.PI * t) / period);
    breathScaleY.set(breath);
    breathScaleX.set(1 - (breath - 1) * 0.5);

    // Tail wag: pose-driven amplitude/period, lerped for smooth transitions.
    const boost = now < tailBoostUntil.current ? 3 : 1;
    const speakingLevelNow = speakingRef.current;
    let amp = 8;
    let wagPeriod = 1.6;
    if (p === "listening") {
      amp = 0;
    } else if (p === "thinking") {
      amp = 4;
      wagPeriod = 2;
    } else if (p === "speaking") {
      amp = 4 + speakingLevelNow * 10;
      wagPeriod = 0.8;
    } else if (p === "resting") {
      amp = 9;
      wagPeriod = 6;
    } else if (p === "completed") {
      amp = 15;
      wagPeriod = 0.5;
    } else if (p === "ended") {
      amp = 7;
      wagPeriod = 3;
    } else if (p === "error") {
      amp = 2;
      wagPeriod = 3;
    } else if (p === "walking-with-you") {
      amp = 11; // tail streaming
      wagPeriod = 0.4;
    } else if (p === "sniffing-around") {
      amp = 5;
      wagPeriod = 2.4;
    }
    tailAmp.current += (amp - tailAmp.current) * (1 - Math.exp(-dt / 0.3));
    tailRot.set(
      tailAmp.current * Math.sin((2 * Math.PI * t * boost) / wagPeriod) +
        tailSpin.get(),
    );

    // Jaw: 0–18°, attack 120ms / decay 400ms; "yip" pulse on celebrate.
    const jawTarget = p === "speaking" ? speakingLevelNow : 0;
    const k =
      jawTarget > jawSmooth.current
        ? 1 - Math.exp(-dt / 0.12)
        : 1 - Math.exp(-dt / 0.4);
    jawSmooth.current += (jawTarget - jawSmooth.current) * k;
    const yip =
      now < jawPulseUntil.current
        ? 14 * (1 - (jawPulseUntil.current - now) / 350)
        : 0;
    jawRot.set(jawSmooth.current * 18 + Math.max(0, yip));

    // Sniff pulse while thinking (400ms loop).
    const sniffTarget =
      p === "thinking" ? 1 + 0.08 * (0.5 + 0.5 * Math.sin((2 * Math.PI * t) / 0.4)) : 1;
    snoutScale.set(
      snoutScale.get() + (sniffTarget - snoutScale.get()) * (1 - Math.exp(-dt / 0.06)),
    );

    // Body compose: hop + lie-down + sit + event rotation + trot bob.
    const lieV = lie.get();
    const sitV = sit.get();
    const act = activity.get();
    const trotBob =
      p === "walking-with-you"
        ? Math.sin(2 * Math.PI * gaitHz.current * 2 * t) *
          2.4 *
          (0.5 + act * 0.5)
        : 0;
    bodyY.set(hopY.get() + lieV * 18 + sitV * 8 + trotBob);
    bodyRot.set(eventRot.get() + lieV * -13 + sitV * 5);
    bodyX.set(petLean.get());
    legFold.set(1 - lieV * 0.55);
    shadowStretch.set(1 + lieV * 0.25);

    // Gaze: pupils ±eye-radius toward pointer, head ≤8° with 150ms lag.
    let gx = 0;
    let gy = 0;
    if (p !== "resting" && pointerRef.current.seen) {
      if (!headScreenRef.current || frameCount.current % 45 === 0) {
        const rect = rootRef.current?.getBoundingClientRect();
        if (rect) {
          headScreenRef.current = {
            x: rect.left + rect.width * 0.6,
            y: rect.top + rect.height * 0.42,
            w: rect.width,
          };
        }
      }
      const hs = headScreenRef.current;
      if (hs) {
        const dx = pointerRef.current.x - hs.x;
        const dy = pointerRef.current.y - hs.y;
        gx = clamp(dx / (hs.w * 0.6), -1, 1);
        gy = clamp(dy / (hs.w * 0.9), -1, 1);
      }
    }
    const headK = 1 - Math.exp(-dt / 0.15);
    const pupilK = 1 - Math.exp(-dt / 0.07);
    const speakBob =
      p === "speaking" ? Math.sin(t * 7) * 2.5 * speakingLevelNow : 0;

    // Head targets per pose — walking points her snout forward (she leads
    // the walk); sniffing drops the snout into 400ms side sweeps with small
    // dust puffs, and every ~5s she glances up at you ("why have we
    // stopped?"). Stillness is visible, never punished (§4.1).
    let headTargetRot = gx * 8 + poseHeadTilt.get();
    let headTargetX = gx * 5;
    let headTargetY = gy * 3 + nodY.get() + lieV * 24 + speakBob;
    if (p === "walking-with-you") {
      headTargetX += 4;
      headTargetRot += 2;
    } else if (p === "sniffing-around") {
      const sweep = Math.sin((2 * Math.PI * t) / 0.8);
      headTargetRot = sweep * 16;
      headTargetY = lieV * 24 + 10;
      const glance = t % 5 > 4.3; // occasional look up at you
      if (glance) {
        headTargetRot = 0;
        headTargetY = lieV * 24 - 4;
      }
      if (t * 1000 - sniffPuffAt.current > 1400) {
        sniffPuffAt.current = t * 1000;
        spawnFx("dust", 252, 214);
      }
    }
    headRot.set(headRot.get() + (headTargetRot - headRot.get()) * headK);
    headX.set(headX.get() + (headTargetX - headX.get()) * headK);
    headY.set(headY.get() + (headTargetY - headY.get()) * headK);
    pupilX.set(pupilX.get() + (gx * 5 - pupilX.get()) * pupilK);
    pupilY.set(pupilY.get() + (gy * 4 - pupilY.get()) * pupilK);

    // Eyes: base × blink × pet-squint.
    const squintTarget = petActive.current ? 0.35 : 1;
    squint.set(squint.get() + (squintTarget - squint.get()) * (1 - Math.exp(-dt / 0.1)));
    eyeScale.set(clamp(eyeBase.get() * blink.get() * squint.get(), 0.05, 1.2));

    // Ears: pose + twitch + walking flap (±6° at the estimated gait).
    const flap =
      p === "walking-with-you"
        ? Math.sin(2 * Math.PI * gaitHz.current * t) * 6
        : 0;
    earLRot.set(poseEarL.get() + twitchL.get() + flap);
    earRRot.set(poseEarR.get() + twitchR.get() - flap);

    // Speaking: gold rings from the muzzle, rate ∝ loudness.
    if (p === "speaking" && jawSmooth.current > 0.12) {
      ringAcc.current += dt * (1.5 + jawSmooth.current * 4.5);
      if (ringAcc.current >= 1) {
        ringAcc.current -= 1;
        spawnFx("ring", 268, 160);
      }
    }
    // Listening: sky-blue ripples, rate ∝ mic level.
    if (p === "listening" && micRef.current > 0.08) {
      rippleAcc.current += dt * (1 + micRef.current * 4);
      if (rippleAcc.current >= 1) {
        rippleAcc.current -= 1;
        spawnFx("ripple", 205, 140);
      }
    }
    frameCount.current += 1;
  });

  /* pointer play: petting (>600ms hold), disabled while resting (§4.2) */
  const interactive = !reduced && pose !== "resting";

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    petTimer.current = setTimeout(() => {
      petActive.current = true;
      tailBoostUntil.current = Date.now() + 1500;
      const dx = e.clientX - (headScreenRef.current?.x ?? e.clientX);
      petLean.set(clamp(dx / 30, -6, 6));
      playCue("pet");
      const now = Date.now();
      if (now - lastHeartAt.current > 3000) {
        lastHeartAt.current = now;
        spawnFx("heart", 218, 84);
      }
    }, 600);
  };
  const endPet = () => {
    if (petTimer.current) clearTimeout(petTimer.current);
    petTimer.current = null;
    if (petActive.current) {
      petActive.current = false;
      petLean.set(0);
    }
  };

  const flickEar = (ear: "L" | "R") => (e: ReactPointerEvent) => {
    if (!interactive) return;
    e.stopPropagation();
    animate(ear === "L" ? twitchL : twitchR, [0, 20, -6, 0], {
      duration: 0.24,
      ease: "easeInOut",
    });
    playCue("boop");
  };

  /* boop: nose squish 10% for 200ms + honk — max once per 2s (§4.2) */
  const boopNose = (e: ReactPointerEvent) => {
    if (!interactive) return;
    e.stopPropagation();
    const now = Date.now();
    if (now - lastBoopAt.current < 2000) return;
    lastBoopAt.current = now;
    animate(noseSquish, [1, 0.9, 1], { duration: 0.2, ease: "easeInOut" });
    playCue("boop");
  };

  /* tail greeting wag on hover — 220ms burst (§4.2) */
  const greetTail = () => {
    if (!interactive) return;
    tailBoostUntil.current = Date.now() + 220;
  };

  /* ------------------------------ render -------------------------------- */

  const rig = (
    <svg
      viewBox="0 0 320 360"
      className="h-full w-full"
      role="img"
      aria-label={
        pose === "resting"
          ? "Mocha the dog, resting"
          : pose === "speaking"
            ? "Mocha the dog, speaking"
            : pose === "listening"
              ? "Mocha the dog, listening"
              : pose === "walking-with-you"
                ? "Mocha the dog, walking with you"
                : pose === "sniffing-around"
                  ? "Mocha the dog, sniffing around"
                  : "Mocha the dog"
      }
      preserveAspectRatio="xMidYMax meet"
    >
      {/* ground shadow — lavender while resting (§4.1); pivot at its centre */}
      <g transform="translate(175 332)">
        <motion.g style={{ scaleX: shadowStretch }}>
          <ellipse cx={0} cy={0} rx={95} ry={13} fill="#0D1030" opacity={0.35} />
          <motion.ellipse cx={0} cy={0} rx={95} ry={13} fill={REST} style={{ opacity: lie }} />
        </motion.g>
      </g>

      {/* whole-dog pivot: hop / spin / breathe */}
      <g transform="translate(160 250)">
        <motion.g
          style={{
            y: bodyY,
            x: bodyX,
            rotate: bodyRot,
            scaleY: breathScaleY,
            scaleX: breathScaleX,
          }}
        >
          <g transform="translate(-160 -250)">
            {/* tail — hover says hello */}
            <g transform="translate(102 252)">
              <motion.g style={{ rotate: tailRot }} onPointerEnter={greetTail}>
                <path
                  d="M2 2 C -26 -4 -44 -26 -40 -56"
                  stroke={COAT_DARK}
                  strokeWidth={15}
                  strokeLinecap="round"
                  fill="none"
                />
                <circle cx={-40} cy={-56} r={7.5} fill={CREAM} />
              </motion.g>
            </g>

            {/* hind leg */}
            <ellipse cx={128} cy={296} rx={32} ry={24} fill={COAT_DARK} />

            {/* body + belly */}
            <ellipse cx={178} cy={264} rx={86} ry={56} fill={COAT} />
            <ellipse cx={196} cy={286} rx={50} ry={32} fill={CREAM} />

            {/* front legs (fold when lying) */}
            <g transform="translate(220 282)">
              <motion.g style={{ scaleY: legFold }}>
                <g transform="translate(-220 -282)">
                  <rect x={236} y={282} width={22} height={54} rx={10} fill={COAT_DARK} />
                  <ellipse cx={247} cy={336} rx={13} ry={7} fill={CREAM} />
                  <rect x={204} y={284} width={24} height={56} rx={11} fill={COAT} />
                  <ellipse cx={216} cy={340} rx={14} ry={7.5} fill={CREAM} />
                </g>
              </motion.g>
            </g>

            {/* head — rotates around the neck for gaze */}
            <g transform="translate(188 192)">
              <motion.g style={{ rotate: headRot, x: headX, y: headY }}>
                <g transform="translate(-188 -192)">
                  {/* far ear */}
                  <g transform="translate(168 102)">
                    <motion.g
                      style={{ rotate: earLRot }}
                      onPointerDown={flickEar("L")}
                    >
                      <path
                        d="M0 0 C -16 -24 -14 -50 2 -62 C 14 -46 16 -20 8 2 Z"
                        fill={COAT_DARK}
                      />
                    </motion.g>
                  </g>

                  {/* skull */}
                  <circle cx={192} cy={146} r={58} fill={COAT} />

                  {/* near ear */}
                  <g transform="translate(228 96)">
                    <motion.g
                      style={{ rotate: earRRot }}
                      onPointerDown={flickEar("R")}
                    >
                      <path
                        d="M0 0 C 2 -28 18 -50 40 -54 C 44 -32 32 -8 12 4 Z"
                        fill={EAR_DARK}
                      />
                    </motion.g>
                  </g>

                  {/* muzzle + nose (sniff pulse; boop squishes) */}
                  <g transform="translate(238 168)">
                    <motion.g style={{ scale: snoutScale }}>
                      <g transform="translate(-238 -168)">
                        <ellipse cx={236} cy={170} rx={33} ry={23} fill={CREAM} />
                        <motion.g
                          style={{ scale: noseSquish }}
                          onPointerDown={boopNose}
                        >
                          <ellipse cx={262} cy={156} rx={10} ry={8} fill={NOSE} />
                          <circle cx={259} cy={153} r={2.5} fill="#7A5238" />
                        </motion.g>
                      </g>
                    </motion.g>
                  </g>

                  {/* jaw — driven by TTS loudness */}
                  <g transform="translate(214 186)">
                    <motion.g style={{ rotate: jawRot }}>
                      <ellipse cx={238} cy={196} rx={23} ry={11} fill={CREAM_SHADE} />
                      <ellipse cx={240} cy={199} rx={9} ry={5} fill={TONGUE} />
                    </motion.g>
                  </g>

                  {/* eyes */}
                  <g transform="translate(174 128)">
                    <motion.g style={{ scaleY: eyeScale }}>
                      <circle r={9.5} fill="#FFFDF8" />
                      <motion.circle
                        r={4.2}
                        fill={PUPIL}
                        style={{ x: pupilX, y: pupilY }}
                      />
                    </motion.g>
                  </g>
                  <g transform="translate(216 130)">
                    <motion.g style={{ scaleY: eyeScale }}>
                      <circle r={11} fill="#FFFDF8" />
                      <motion.circle
                        r={5}
                        fill={PUPIL}
                        style={{ x: pupilX, y: pupilY }}
                      />
                    </motion.g>
                  </g>

                  {/* brows */}
                  <rect x={162} y={110} width={18} height={5} rx={2.5} fill={EAR_DARK} transform="rotate(-10 171 112)" />
                  <rect x={206} y={110} width={20} height={5} rx={2.5} fill={EAR_DARK} transform="rotate(-8 216 112)" />

                  {/* thought bubble — thinking (§4.1) */}
                  {pose === "thinking" && (
                    <g transform="translate(272 62)">
                      <circle cx={-18} cy={18} r={4} fill={CREAM} opacity={0.85} />
                      <circle cx={-8} cy={8} r={6} fill={CREAM} opacity={0.9} />
                      <ellipse cx={8} cy={-4} rx={20} ry={15} fill={CREAM} opacity={0.95} />
                      {/* paw inside the bubble */}
                      <g transform="translate(8 -6)" fill={COAT_DARK}>
                        <ellipse cx={0} cy={3} rx={4.5} ry={3.6} />
                        <circle cx={-4.5} cy={-2} r={1.8} />
                        <circle cx={0} cy={-3.6} r={1.8} />
                        <circle cx={4.5} cy={-2} r={1.8} />
                      </g>
                      {[-1, 0, 1].map((i) => (
                        <motion.circle
                          key={i}
                          cx={8 + i * 7}
                          cy={4}
                          r={1.6}
                          fill={EAR_DARK}
                          animate={reduced ? undefined : { cy: [4, 1, 4] }}
                          transition={{
                            duration: 0.6,
                            repeat: Infinity,
                            delay: i * 0.12,
                          }}
                        />
                      ))}
                    </g>
                  )}

                  {/* "?" bubble — error/offline */}
                  {pose === "error" && (
                    <g transform="translate(252 66)">
                      <circle r={14} fill={CREAM} opacity={0.95} />
                      <text
                        textAnchor="middle"
                        dy={6}
                        fontSize={18}
                        fontWeight={700}
                        fill={EAR_DARK}
                        fontFamily="var(--font-display)"
                      >
                        ?
                      </text>
                    </g>
                  )}

                  {/* butterfly lands on her nose after long stillness —
                      flees the moment the stream reports motion (§4.1) */}
                  {butterflyOn && (
                    <g transform="translate(270 140)">
                      <motion.g
                        animate={reduced ? undefined : { rotate: [-16, 16, -16] }}
                        transition={{ duration: 0.22, repeat: Infinity, ease: "easeInOut" }}
                        style={{ transformBox: "fill-box", transformOrigin: "50% 60%" }}
                      >
                        <ellipse cx={-4.5} cy={-2} rx={4.5} ry={3} fill={BLOSSOM} transform="rotate(-26)" />
                        <ellipse cx={4.5} cy={-2} rx={4.5} ry={3} fill={GOLD} transform="rotate(26)" />
                      </motion.g>
                      <rect x={-0.8} y={-4.5} width={1.6} height={7.5} rx={0.8} fill="#4A2E22" />
                    </g>
                  )}
                </g>
              </motion.g>
            </g>
          </g>
        </motion.g>
      </g>

      {/* particles: rings, ripples, hearts, Zzz, petals */}
      {fx.map((f) => {
        if (f.kind === "ring") {
          return (
            <motion.circle
              key={f.id}
              cx={f.x}
              cy={f.y}
              fill="none"
              stroke={GOLD}
              strokeWidth={3}
              initial={{ r: 8, opacity: 0.65 }}
              animate={{ r: 48, opacity: 0 }}
              transition={{ duration: 0.7, ease: "easeOut" }}
              onAnimationComplete={() => removeFx(f.id)}
            />
          );
        }
        if (f.kind === "ripple") {
          return (
            <motion.circle
              key={f.id}
              cx={f.x}
              cy={f.y}
              fill="none"
              stroke={SKY_BLUE}
              strokeWidth={2}
              initial={{ r: 24, opacity: 0.45 }}
              animate={{ r: 130, opacity: 0 }}
              transition={{ duration: 1.4, ease: "easeOut" }}
              onAnimationComplete={() => removeFx(f.id)}
            />
          );
        }
        if (f.kind === "heart") {
          return (
            <motion.g
              key={f.id}
              initial={{ x: f.x, y: f.y, opacity: 1, scale: 0.7 }}
              animate={{ y: f.y - 46, opacity: [1, 1, 0], scale: 1.05 }}
              transition={{ duration: 1.2, ease: "easeOut" }}
              onAnimationComplete={() => removeFx(f.id)}
            >
              <path
                d="M0 5 C -7 -2 -3 -9 0 -4.5 C 3 -9 7 -2 0 5 Z"
                fill={BLOSSOM}
              />
            </motion.g>
          );
        }
        if (f.kind === "zzz") {
          return (
            <motion.text
              key={f.id}
              x={f.x}
              y={f.y}
              fontSize={17}
              fontWeight={600}
              fill={REST}
              fontFamily="var(--font-display)"
              initial={{ opacity: 0, y: 0 }}
              animate={{ opacity: [0, 0.6, 0], y: -32 }}
              transition={{ duration: 3, ease: "easeOut" }}
              onAnimationComplete={() => removeFx(f.id)}
            >
              Z
            </motion.text>
          );
        }
        if (f.kind === "dust") {
          return (
            <motion.circle
              key={f.id}
              r={2.2}
              fill="#B0A48C"
              initial={{ cx: f.x, cy: f.y, opacity: 0.7 }}
              animate={{ cx: f.x + f.dx * 0.4, cy: f.y + 12, opacity: 0 }}
              transition={{ duration: 0.7, ease: "easeOut" }}
              onAnimationComplete={() => removeFx(f.id)}
            />
          );
        }
        return (
          <motion.g
            key={f.id}
            initial={{ x: f.x, y: f.y, opacity: 1, rotate: 0 }}
            animate={{
              x: f.x + f.dx,
              y: f.y + f.dy + 60,
              rotate: f.rot,
              opacity: [1, 1, 0],
            }}
            transition={{ duration: 1.4, ease: "easeOut" }}
            onAnimationComplete={() => removeFx(f.id)}
          >
            <ellipse rx={6} ry={3} fill={BLOSSOM} />
          </motion.g>
        );
      })}
    </svg>
  );

  return (
    <div
      ref={rootRef}
      className={cn("relative touch-none select-none", className)}
      onPointerDown={onPointerDown}
      onPointerUp={endPet}
      onPointerLeave={endPet}
      onPointerCancel={endPet}
    >
      {reduced ? (
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={pose}
            className="h-full w-full"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
          >
            {rig}
          </motion.div>
        </AnimatePresence>
      ) : (
        rig
      )}
    </div>
  );
}

/**
 * 40px mini-Mocha head for the top bar (§4.3): ears and eyes mirror the
 * agent state so attention can leave centre stage without losing her.
 */
export function MiniMocha({
  agentState,
  resting,
  className,
}: {
  agentState: AgentStateName;
  resting: boolean;
  className?: string;
}) {
  const earUp = agentState === "listening" && !resting;
  const earFlop = agentState === "thinking" && !resting;
  const eyeH = resting ? 1.5 : agentState === "speaking" ? 4 : 5;
  return (
    <svg viewBox="0 0 48 48" className={cn("h-10 w-10", className)} aria-hidden>
      <motion.path
        d="M12 14 C 8 6 10 0 16 0 C 19 6 19 12 17 16 Z"
        fill={COAT_DARK}
        animate={{ rotate: earUp ? -14 : resting ? 12 : 0 }}
        transition={springCharacter}
        style={{ transformBox: "fill-box", transformOrigin: "50% 100%" }}
      />
      <motion.path
        d="M36 14 C 40 6 38 0 32 0 C 29 6 29 12 31 16 Z"
        fill={EAR_DARK}
        animate={{ rotate: earFlop ? 22 : earUp ? 14 : resting ? -12 : 0 }}
        transition={springCharacter}
        style={{ transformBox: "fill-box", transformOrigin: "50% 100%" }}
      />
      <circle cx={24} cy={26} r={17} fill={COAT} />
      <ellipse cx={30} cy={31} rx={10} ry={7} fill={CREAM} />
      <ellipse cx={36} cy={28} rx={3.4} ry={2.8} fill={NOSE} />
      <motion.ellipse
        cx={19}
        cy={22}
        rx={3.4}
        initial={false}
        animate={{ ry: eyeH }}
        transition={{ duration: 0.15 }}
        fill={PUPIL}
      />
      <motion.ellipse
        cx={30}
        cy={21}
        rx={3}
        initial={false}
        animate={{ ry: eyeH * 0.9 }}
        transition={{ duration: 0.15 }}
        fill={PUPIL}
      />
    </svg>
  );
}
