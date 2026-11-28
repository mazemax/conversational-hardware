"use client";

import { animate, motion, useMotionValue, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { easeCreak, springGate } from "./motion";

/**
 * The Royal Gates (UX spec §6.1) — the progress metaphor. Ornate double gate
 * in a hedge wall; a radial gold glow behind it grows with each stage. Per
 * validated movement the panels swing ~30° on `spring-gate` with a creak-settle,
 * the light beam widens and fireflies spill out. Final stage: full 1.4s open,
 * full-viewport gold bloom (alpha ≤ 0.35) and a slow 3s push-in.
 * While paused the gates hold and the beam breathes lavender.
 */

interface GateAssemblyProps {
  progress: number;
  target: number;
  paused: boolean;
  /** Lanterns light in sequence during the briefing → live launch. */
  lanternsLit: boolean;
  /** Increment per validated movement — spills fireflies. */
  cycleKey?: number;
  className?: string;
}

interface Fly {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

const HEDGE = "#27403A";
const HEDGE_LIGHT = "#33574B";
const WOOD = "#3A2C22";
const WOOD_LIGHT = "#5A4030";
const GOLD = "#F4B860";
const GOLD_HOT = "#FFD98E";
const REST = "#8B93C9";

export default function GateAssembly({
  progress,
  target,
  paused,
  lanternsLit,
  cycleKey = 0,
  className,
}: GateAssemblyProps) {
  const reduced = useReducedMotion() ?? false;
  const openness = useMotionValue(0);
  const pushIn = useMotionValue(1);
  const [panelScale, setPanelScale] = useState(1);
  const [beamWidth, setBeamWidth] = useState(0.12);
  const [glowOpacity, setGlowOpacity] = useState(0.15);
  const [flies, setFlies] = useState<Fly[]>([]);
  const flyId = useRef(0);

  const clampedTarget = Math.max(1, target);
  const stage = Math.min(progress, clampedTarget);
  const isFinal = stage >= clampedTarget && clampedTarget > 0;

  // Gate swing: spring-gate per stage; the final stage takes the 1.4s creak.
  useEffect(() => {
    const to = Math.min(1, stage / clampedTarget);
    if (reduced) {
      openness.set(to);
      return;
    }
    const controls = isFinal
      ? animateOpennessFinal(openness, to)
      : animateOpennessSpring(openness, to);
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, clampedTarget, reduced]);

  // Mirror the openness value into render state (SVG attribute animation).
  useEffect(() => {
    const unsub = openness.on("change", (v) => {
      // Panels: 0° → 90° swing; scaleX mimics perspective foreshortening.
      const rad = (v * 90 * Math.PI) / 180;
      setPanelScale(0.3 + 0.7 * Math.cos(rad));
      setBeamWidth(0.12 + v * 0.88);
      setGlowOpacity(0.15 + v * 0.75);
    });
    return unsub;
  }, [openness]);

  // Final stage: slow push-in (1 → 1.06 / 3s). The gold bloom below is
  // derived straight from `isFinal` and plays once as its keyframe ends at 0.
  useEffect(() => {
    if (!isFinal || reduced) return;
    const push = animatePush(pushIn);
    return () => {
      push.stop();
      pushIn.set(1);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFinal, reduced]);

  // Fireflies spill on each validated movement (8–12, 2.5s life).
  useEffect(() => {
    if (!cycleKey || reduced) return;
    const id = setTimeout(() => {
      const count = 8 + Math.floor(Math.random() * 5);
      const batch: Fly[] = Array.from({ length: count }, () => ({
        id: ++flyId.current,
        x: 200 + (Math.random() - 0.5) * 60,
        y: 220 + (Math.random() - 0.5) * 80,
        dx: (Math.random() - 0.5) * 160,
        dy: -60 - Math.random() * 120,
      }));
      setFlies((prev) => [...prev.slice(-30), ...batch]);
    }, 0);
    return () => clearTimeout(id);
  }, [cycleKey, reduced]);

  return (
    <motion.div
      className={cn("relative", className)}
      style={{ scale: pushIn }}
      role="img"
      aria-label={`The royal garden gates, ${stage} of ${clampedTarget} stages open`}
    >
      <svg viewBox="0 0 400 420" className="h-full w-full" preserveAspectRatio="xMidYMax meet">
        <defs>
          <radialGradient id="gateGlow" cx="50%" cy="55%" r="55%">
            <stop offset="0%" stopColor={GOLD_HOT} stopOpacity={0.9} />
            <stop offset="55%" stopColor={GOLD} stopOpacity={0.45} />
            <stop offset="100%" stopColor={GOLD} stopOpacity={0} />
          </radialGradient>
          <linearGradient id="beamGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={GOLD_HOT} stopOpacity={0.85} />
            <stop offset="100%" stopColor={GOLD} stopOpacity={0.1} />
          </linearGradient>
        </defs>

        {/* garden glow behind the gate — intensity = stages completed */}
        <circle cx={200} cy={210} r={160} fill="url(#gateGlow)" opacity={glowOpacity} />

        {/* hedge wall */}
        <rect x={-10} y={70} width={122} height={310} rx={26} fill={HEDGE} />
        <rect x={288} y={70} width={122} height={310} rx={26} fill={HEDGE} />
        <rect x={-10} y={46} width={420} height={54} rx={22} fill={HEDGE_LIGHT} />
        <circle cx={30} cy={120} r={18} fill={HEDGE_LIGHT} opacity={0.6} />
        <circle cx={372} cy={150} r={14} fill={HEDGE_LIGHT} opacity={0.6} />
        <circle cx={52} cy={240} r={12} fill={HEDGE_LIGHT} opacity={0.5} />
        <circle cx={352} cy={270} r={16} fill={HEDGE_LIGHT} opacity={0.5} />

        {/* light beam through the gap — widens with openness */}
        <g transform="translate(200 0)">
          <motion.g style={{ scaleX: beamWidth }}>
            <g transform="translate(-200 0)">
              <polygon
                points="192,110 208,110 262,410 138,410"
                fill="url(#beamGrad)"
                opacity={0.25 + glowOpacity * 0.6}
              />
            </g>
          </motion.g>
        </g>

        {/* paused: the beam breathes lavender — waiting, not dead */}
        {paused && (
          <motion.polygon
            points="192,110 208,110 262,410 138,410"
            fill={REST}
            initial={{ opacity: 0.12 }}
            animate={reduced ? { opacity: 0.2 } : { opacity: [0.12, 0.4, 0.12] }}
            transition={
              reduced
                ? { duration: 0.12 }
                : { duration: 2.5, repeat: Infinity, ease: "easeInOut" }
            }
          />
        )}

        {/* gate posts */}
        <rect x={98} y={84} width={16} height={268} rx={6} fill={WOOD} />
        <rect x={286} y={84} width={16} height={268} rx={6} fill={WOOD} />
        <circle cx={106} cy={80} r={10} fill={WOOD_LIGHT} />
        <circle cx={294} cy={80} r={10} fill={WOOD_LIGHT} />

        {/* left panel — hinged at x=110 */}
        <g transform="translate(110 96)">
          <motion.g style={{ scaleX: panelScale }}>
            <rect x={0} y={0} width={88} height={246} rx={8} fill={WOOD_LIGHT} stroke={WOOD} strokeWidth={4} />
            {[16, 38, 60].map((x) => (
              <line key={x} x1={x} y1={10} x2={x} y2={236} stroke={WOOD} strokeWidth={5} strokeLinecap="round" />
            ))}
            <path d="M8 60 C 30 40, 58 40, 80 60" stroke={GOLD} strokeWidth={2.5} fill="none" opacity={0.7} />
            <path d="M8 190 C 30 210, 58 210, 80 190" stroke={GOLD} strokeWidth={2.5} fill="none" opacity={0.7} />
            <circle cx={44} cy={125} r={12} fill="none" stroke={GOLD} strokeWidth={2.5} opacity={0.8} />
          </motion.g>
        </g>

        {/* right panel — hinged at x=290 */}
        <g transform="translate(290 96)">
          <motion.g style={{ scaleX: panelScale }}>
            <g transform="scale(-1 1)">
              <rect x={0} y={0} width={88} height={246} rx={8} fill={WOOD_LIGHT} stroke={WOOD} strokeWidth={4} />
              {[16, 38, 60].map((x) => (
                <line key={x} x1={x} y1={10} x2={x} y2={236} stroke={WOOD} strokeWidth={5} strokeLinecap="round" />
              ))}
              <path d="M8 60 C 30 40, 58 40, 80 60" stroke={GOLD} strokeWidth={2.5} fill="none" opacity={0.7} />
              <path d="M8 190 C 30 210, 58 210, 80 190" stroke={GOLD} strokeWidth={2.5} fill="none" opacity={0.7} />
              <circle cx={44} cy={125} r={12} fill="none" stroke={GOLD} strokeWidth={2.5} opacity={0.8} />
            </g>
          </motion.g>
        </g>

        {/* lanterns — lit in sequence at launch (§5-S2) */}
        {[
          { x: 66, y: 108 },
          { x: 334, y: 108 },
        ].map((pos, i) => (
          <g key={i} transform={`translate(${pos.x} ${pos.y})`}>
            <line x1={0} y1={-28} x2={0} y2={-6} stroke={WOOD} strokeWidth={3} />
            {lanternsLit && (
              <motion.circle
                r={16}
                fill={GOLD}
                initial={{ opacity: 0 }}
                animate={{ opacity: reduced ? 0.3 : [0.2, 0.42, 0.2] }}
                transition={
                  reduced
                    ? { duration: 0.12, delay: i * 0.15 }
                    : { duration: 2, repeat: Infinity, delay: i * 0.15 }
                }
              />
            )}
            <motion.g
              initial={false}
              animate={{ opacity: lanternsLit ? 1 : 0.45 }}
              transition={{ duration: 0.3, delay: lanternsLit ? i * 0.15 : 0 }}
            >
              <rect x={-8} y={-6} width={16} height={20} rx={4} fill={WOOD} />
              <rect
                x={-5}
                y={-3}
                width={10}
                height={14}
                rx={2}
                fill={lanternsLit ? GOLD_HOT : "#6B5B45"}
              />
              <rect x={-6} y={-9} width={12} height={4} rx={2} fill={WOOD_LIGHT} />
            </motion.g>
          </g>
        ))}

        {/* fireflies spilling out of the opening */}
        {flies.map((f) => (
          <motion.circle
            key={f.id}
            r={2.6}
            fill={GOLD_HOT}
            initial={{ cx: f.x, cy: f.y, opacity: 0.9 }}
            animate={{
              cx: f.x + f.dx,
              cy: f.y + f.dy,
              opacity: [0.9, 0.7, 0],
            }}
            transition={{ duration: 2.5, ease: "easeOut" }}
            onAnimationComplete={() =>
              setFlies((prev) => prev.filter((x) => x.id !== f.id))
            }
          />
        ))}
      </svg>

      {/* final-stage gold bloom — luminance-capped at 0.35 (§11 motion safety) */}
      {isFinal && !reduced && (
        <motion.div
          className="pointer-events-none fixed inset-0 z-40"
          style={{
            background:
              "radial-gradient(circle at 50% 55%, rgba(255,217,142,0.9) 0%, rgba(244,184,96,0.5) 45%, rgba(244,184,96,0) 75%)",
          }}
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 0.35, 0] }}
          transition={{ duration: 0.9, times: [0, 0.35, 1], ease: "easeOut" }}
        />
      )}
    </motion.div>
  );
}

function animateOpennessSpring(mv: ReturnType<typeof useMotionValue<number>>, to: number) {
  return animate(mv, to, { ...springGate });
}

function animateOpennessFinal(mv: ReturnType<typeof useMotionValue<number>>, to: number) {
  return animate(mv, to, { duration: 1.4, ease: [...easeCreak] });
}

function animatePush(mv: ReturnType<typeof useMotionValue<number>>) {
  return animate(mv, 1.06, { duration: 3, ease: "easeOut" });
}
