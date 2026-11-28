"use client";

import { animate, motion, useMotionValue, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { easeRoot, springPop } from "./motion";

/**
 * The Park Path (UX spec §6.1) — the explore-mode progress metaphor. A
 * winding path crosses the centre panel from the park gate to the horizon
 * with N landmark sockets (N = target): the big tree, the flower meadow, the
 * duck pond, the lookout hill, the bandstand.
 *
 * Per validated movement the path draws onward ~1/N (900ms `ease-root`) and
 * the next landmark grows out of the ground — scale 0→1.15→1 with a 24px
 * rise, a leaf-green dust puff, a ring of grass blades (40ms stagger) and a
 * name tag pop. Grown landmarks idle: the pond ripples, the tree sways, the
 * flags flutter, the ducks bob. The final stage floods gold-hot and pushes
 * in before the page turns to S4. While paused the world holds under a
 * periwinkle breath — waiting, not dead.
 *
 * Honesty: landmarks appear ONLY from validated `movement` progress (the
 * server-owned `quest.progress`), and they never shrink — what grew, grew.
 */

interface ParkPathProps {
  progress: number;
  target: number;
  paused: boolean;
  /** Increment per validated movement — dust puff + grass ring on the newest. */
  cycleKey?: number;
  className?: string;
}

/** Waypoints gate → horizon; the curve is a Catmull-Rom smooth through them. */
const WAYPOINTS: { x: number; y: number }[] = [
  { x: 200, y: 406 },
  { x: 128, y: 372 },
  { x: 268, y: 338 },
  { x: 150, y: 300 },
  { x: 258, y: 262 },
  { x: 160, y: 222 },
  { x: 252, y: 186 },
  { x: 168, y: 150 },
  { x: 232, y: 118 },
  { x: 186, y: 88 },
  { x: 200, y: 58 },
];

export const LANDMARKS = [
  { key: "tree", name: "The Big Tree" },
  { key: "meadow", name: "The Flower Meadow" },
  { key: "pond", name: "The Duck Pond" },
  { key: "hill", name: "The Lookout Hill" },
  { key: "bandstand", name: "The Bandstand" },
] as const;

const GOLD = "#F4B860";
const GOLD_HOT = "#FFD98E";
const LEAF = "#4E9B6B";
const EARTH = "#E4C98F";
const REST = "#8B93C9";

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

/** Catmull-Rom → cubic bézier path through the waypoints. */
function buildPathD(pts: { x: number; y: number }[]): string {
  let d = `M${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x} ${c1y} ${c2x} ${c2y} ${p2.x} ${p2.y}`;
  }
  return d;
}

/** Socket index into WAYPOINTS for landmark i of `target` (spread, distinct). */
function socketIndex(i: number, target: number): number {
  const n = WAYPOINTS.length;
  return clamp(Math.round(((i + 0.5) * n) / target - 0.5), 0, n - 1);
}

interface Puff {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

export default function ParkPath({
  progress,
  target,
  paused,
  cycleKey = 0,
  className,
}: ParkPathProps) {
  const reduced = useReducedMotion() ?? false;
  const count = Math.max(1, Math.min(5, target));
  const clampedTarget = Math.max(1, count);

  // Landmarks never shrink (render-phase derived max, per React docs).
  const [maxProgress, setMaxProgress] = useState(progress);
  if (progress > maxProgress) setMaxProgress(progress);
  const grown = Math.min(maxProgress, clampedTarget);

  const stage = Math.min(progress, clampedTarget);
  const isFinal = stage >= clampedTarget && clampedTarget > 0;
  const drawn = clamp(stage / clampedTarget, 0, 1);

  const pushIn = useMotionValue(1);
  const [puffs, setPuffs] = useState<Puff[]>([]);
  const puffId = useRef(0);

  // Dust puff (8 leaf-green particles) + grass ring on the newest landmark.
  // Spawned in an effect: Math.random() and the id ref are impure, so the
  // hooks-purity rule forbids them during render.
  useEffect(() => {
    if (cycleKey === 0 || reduced) return;
    const newest = Math.min(maxProgress, clampedTarget);
    if (newest <= 0) return;
    const socket = WAYPOINTS[socketIndex(newest - 1, clampedTarget)];
    const batch: Puff[] = Array.from({ length: 8 }, () => ({
      id: ++puffId.current,
      x: socket.x,
      y: socket.y,
      dx: (Math.random() - 0.5) * 64,
      dy: -12 - Math.random() * 30,
    }));
    setPuffs((prev) => [...prev.slice(-24), ...batch]);
  }, [cycleKey, reduced, maxProgress, clampedTarget]);

  // Final stage: slow push-in (1 → 1.06 / 3s), then the page turns (parent).
  useEffect(() => {
    if (!isFinal || reduced) return;
    const controls = animate(pushIn, 1.06, {
      duration: 3,
      ease: "easeOut",
    });
    return () => {
      controls.stop();
      pushIn.set(1);
    };
  }, [isFinal, reduced, pushIn]);

  const sockets = Array.from({ length: clampedTarget }, (_, i) => ({
    ...WAYPOINTS[socketIndex(i, clampedTarget)],
    landmark: LANDMARKS[i % LANDMARKS.length],
  }));

  return (
    <motion.div
      className={cn("relative", className)}
      style={{ scale: pushIn }}
      role="img"
      aria-label={`Park path: ${stage} of ${clampedTarget} wonders discovered`}
    >
      <svg
        viewBox="0 0 400 420"
        className="h-full w-full"
        preserveAspectRatio="xMidYMax meet"
      >
        <defs>
          <radialGradient id="pathGlow" cx="50%" cy="55%" r="60%">
            <stop offset="0%" stopColor={GOLD_HOT} stopOpacity="0.8" />
            <stop offset="60%" stopColor={GOLD} stopOpacity="0.3" />
            <stop offset="100%" stopColor={GOLD} stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* final-stage warm flood behind everything (alpha capped 0.35, §12) */}
        {isFinal && (
          <motion.circle
            cx={200}
            cy={210}
            r={190}
            fill="url(#pathGlow)"
            initial={{ opacity: 0 }}
            animate={reduced ? { opacity: 0.25 } : { opacity: [0, 0.35, 0.2] }}
            transition={
              reduced ? { duration: 0.12 } : { duration: 0.9, ease: "easeOut" }
            }
          />
        )}

        {/* packed-earth base ribbon (full length) */}
        <path
          d={buildPathD(WAYPOINTS)}
          fill="none"
          stroke={EARTH}
          strokeWidth={13}
          strokeLinecap="round"
          opacity={0.55}
        />

        {/* the gold path — draws onward ~1/N per validated movement */}
        <motion.path
          d={buildPathD(WAYPOINTS)}
          fill="none"
          stroke={GOLD}
          strokeWidth={7}
          strokeLinecap="round"
          initial={{ pathLength: reduced ? drawn : 0 }}
          animate={{ pathLength: drawn }}
          transition={
            reduced
              ? { duration: 0.12 }
              : { duration: 0.9, ease: [...easeRoot] }
          }
        />

        {/* empty sockets — dashed outlines (colour is never the only signal) */}
        {sockets.map((s, i) => (
          <g key={`socket-${i}`} transform={`translate(${s.x} ${s.y})`}>
            <circle
              data-testid="park-path-socket"
              r={13}
              fill="var(--bg-panel)"
              fillOpacity={0.7}
              stroke={GOLD}
              strokeWidth={2}
              strokeDasharray="4 4"
              opacity={i < grown ? 0 : 0.75}
            />
          </g>
        ))}

        {/* grown landmarks — the park fills up as you move */}
        {sockets.map((s, i) => {
          if (i >= grown) return null;
          const isNewest = i === grown - 1 && grown === stage;
          return (
            <g key={`landmark-${i}`} transform={`translate(${s.x} ${s.y})`}>
              <motion.g
                data-testid={`landmark-${s.landmark.key}`}
                initial={
                  reduced
                    ? { scale: 1, y: 0 }
                    : { scale: 0, y: 24, opacity: 0 }
                }
                animate={
                  reduced
                    ? { scale: 1, y: 0, opacity: 1 }
                    : {
                        scale: [0, 1.15, 1],
                        y: [24, 0, 0],
                        opacity: 1,
                      }
                }
                transition={
                  reduced
                    ? { duration: 0.12 }
                    : {
                        duration: 0.7,
                        times: [0, 0.6, 1],
                        ease: [...easeRoot],
                      }
                }
                style={{ transformBox: "fill-box", transformOrigin: "50% 100%" }}
              >
                <LandmarkArt
                  kind={s.landmark.key}
                  final={isFinal}
                  reduced={reduced}
                />
              </motion.g>

              {/* ring of grass blades springing up (40ms stagger) */}
              {!reduced &&
                Array.from({ length: 8 }).map((_, b) => {
                  const angle = (b / 8) * Math.PI * 2;
                  return (
                    <motion.path
                      key={`blade-${b}`}
                      d={`M${Math.cos(angle) * 16} ${Math.sin(angle) * 5 + 4} q1.5 -7 3 0`}
                      stroke={LEAF}
                      strokeWidth={2}
                      fill="none"
                      strokeLinecap="round"
                      initial={{ scaleY: 0, opacity: 0 }}
                      animate={{ scaleY: 1, opacity: 0.9 }}
                      transition={{ delay: 0.15 + b * 0.04, ...springPop }}
                      style={{ transformBox: "fill-box", transformOrigin: "50% 100%" }}
                    />
                  );
                })}

              {/* name tag pops above the landmark */}
              <motion.g
                initial={
                  reduced ? { opacity: 1, y: 0 } : { opacity: 0, y: 6, scale: 0.8 }
                }
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={
                  reduced
                    ? { duration: 0.12 }
                    : { ...springPop, delay: isNewest ? 0.45 : 0 }
                }
                style={{ transformBox: "fill-box", transformOrigin: "50% 50%" }}
              >
                <g transform="translate(0 -34)">
                  <rect
                    x={-52}
                    y={-11}
                    width={104}
                    height={20}
                    rx={10}
                    fill="var(--bg-panel)"
                    fillOpacity={0.92}
                    stroke="rgba(47,42,58,0.08)"
                  />
                  <text
                    textAnchor="middle"
                    dy={4}
                    fontSize={11}
                    fontWeight={700}
                    fill="#2F2A3A"
                    fontFamily="var(--font-display)"
                    style={{ letterSpacing: "0.06em" }}
                  >
                    {s.landmark.name}
                  </text>
                </g>
              </motion.g>
            </g>
          );
        })}

        {/* dust puffs on the newest stamp */}
        {puffs.map((p) => (
          <motion.circle
            key={p.id}
            r={2.6}
            fill={LEAF}
            initial={{ cx: p.x, cy: p.y, opacity: 0.85 }}
            animate={{ cx: p.x + p.dx, cy: p.y + p.dy, opacity: 0 }}
            transition={{ duration: 0.6, ease: "easeOut" }}
            onAnimationComplete={() =>
              setPuffs((prev) => prev.filter((x) => x.id !== p.id))
            }
          />
        ))}

        {/* birds cross the sky on the final stage */}
        {isFinal &&
          !reduced &&
          [0, 1, 2].map((b) => (
            <motion.g
              key={`bird-${b}`}
              initial={{ x: -30, y: 70 + b * 26, opacity: 0 }}
              animate={{ x: 440, y: 46 + b * 30, opacity: [0, 1, 1, 0] }}
              transition={{ duration: 2.6 + b * 0.4, delay: b * 0.3, ease: "easeInOut" }}
            >
              <path
                d="M-6 0 Q0 -6 6 0 M6 0 Q12 -6 18 0"
                stroke="#2F2A3A"
                strokeWidth={2}
                fill="none"
                strokeLinecap="round"
                opacity={0.7}
              />
            </motion.g>
          ))}

        {/* paused: the world holds under a periwinkle breath */}
        {paused && (
          <motion.circle
            cx={200}
            cy={210}
            r={200}
            fill={REST}
            initial={{ opacity: 0.06 }}
            animate={reduced ? { opacity: 0.1 } : { opacity: [0.06, 0.16, 0.06] }}
            transition={
              reduced
                ? { duration: 0.12 }
                : { duration: 2.5, repeat: Infinity, ease: "easeInOut" }
            }
          />
        )}
      </svg>

      {/* final-stage gold bloom — luminance-capped at 0.35 (§12 motion safety) */}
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

/**
 * Landmark illustrations with idle life (§6.1): the pond ripples, the tree
 * sways, the bandstand flags flutter, the ducks bob. Loops only run on
 * grown landmarks; everything is transform/opacity.
 */
function LandmarkArt({
  kind,
  final,
  reduced,
}: {
  kind: (typeof LANDMARKS)[number]["key"];
  final: boolean;
  reduced: boolean;
}) {
  const glow = final ? "#FFD98E" : undefined;
  const sway = (delay = 0) =>
    reduced
      ? undefined
      : {
          rotate: [-1.5, 1.5, -1.5],
          transition: {
            duration: 3.2,
            repeat: Infinity,
            ease: "easeInOut" as const,
            delay,
          },
        };

  switch (kind) {
    case "tree":
      return (
        <g>
          <rect x={-4} y={-26} width={8} height={28} rx={3} fill="#8A6238" />
          <motion.g animate={sway()} style={{ transformBox: "fill-box", transformOrigin: "50% 90%" }}>
            <circle cx={0} cy={-36} r={18} fill={glow ?? "#5FA96F"} />
            <circle cx={-13} cy={-28} r={12} fill={glow ?? "#6FB97C"} />
            <circle cx={13} cy={-28} r={12} fill={glow ?? "#6FB97C"} />
          </motion.g>
        </g>
      );
    case "meadow":
      return (
        <g>
          <motion.g animate={sway(0.4)} style={{ transformBox: "fill-box", transformOrigin: "50% 100%" }}>
            {[-12, 0, 12].map((x, i) => (
              <g key={i} transform={`translate(${x} 0)`}>
                <line x1={0} y1={0} x2={0} y2={-16 - (i % 2) * 5} stroke="#4E9B6B" strokeWidth={2} />
                <circle cx={0} cy={-18 - (i % 2) * 5} r={4.5} fill={glow ?? (i === 1 ? "#F49AC1" : "#F4B860")} />
                <circle cx={0} cy={-18 - (i % 2) * 5} r={1.6} fill="#FFFDF5" />
              </g>
            ))}
            <path d="M-18 0 q2 -8 4 0 M14 0 q2 -8 4 0" stroke="#4E9B6B" strokeWidth={2} fill="none" strokeLinecap="round" />
          </motion.g>
        </g>
      );
    case "pond":
      return (
        <g>
          <ellipse cx={0} cy={-2} rx={22} ry={9} fill={glow ?? "#7EC8E3"} stroke="#5A8FD6" strokeWidth={1.5} />
          {!reduced && (
            <>
              <motion.ellipse
                cx={0}
                cy={-2}
                rx={6}
                ry={2.4}
                fill="none"
                stroke="#FFFDF5"
                strokeWidth={1.2}
                animate={{ rx: [6, 18], ry: [2.4, 7], opacity: [0.8, 0] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: "easeOut" }}
              />
              <motion.g
                animate={{ y: [0, -2, 0] }}
                transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
              >
                <ellipse cx={-7} cy={-5} rx={5} ry={3.4} fill="#FFF3E0" />
                <circle cx={-10} cy={-8} r={2.4} fill="#FFF3E0" />
                <circle cx={-11} cy={-9} r={1} fill="#F4B860" />
              </motion.g>
              <motion.g
                animate={{ y: [0, -1.6, 0] }}
                transition={{ duration: 1.9, repeat: Infinity, ease: "easeInOut", delay: 0.5 }}
              >
                <ellipse cx={9} cy={-4} rx={4.4} ry={3} fill="#FFF3E0" />
                <circle cx={6} cy={-7} r={2.2} fill="#FFF3E0" />
              </motion.g>
            </>
          )}
          {(reduced || final) && (
            <g>
              <ellipse cx={-7} cy={-5} rx={5} ry={3.4} fill="#FFF3E0" />
              <circle cx={-10} cy={-8} r={2.4} fill="#FFF3E0" />
              <ellipse cx={9} cy={-4} rx={4.4} ry={3} fill="#FFF3E0" />
            </g>
          )}
        </g>
      );
    case "hill":
      return (
        <g>
          <path d="M-20 0 Q0 -34 20 0 Z" fill={glow ?? "#6FB35F"} />
          <path d="M-8 -12 Q0 -22 8 -12" stroke="#FFFDF5" strokeWidth={1.6} fill="none" opacity={0.5} />
          <line x1={0} y1={-30} x2={0} y2={-44} stroke="#8A6238" strokeWidth={2} />
          <motion.path
            d="M0 -44 L14 -40 L0 -36 Z"
            fill="#E15A5A"
            animate={reduced ? undefined : { rotate: [-6, 6, -6] }}
            transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
            style={{ transformBox: "fill-box", transformOrigin: "0% 50%" }}
          />
        </g>
      );
    case "bandstand":
      return (
        <g>
          <rect x={-16} y={-22} width={4} height={24} fill="#8A6238" />
          <rect x={12} y={-22} width={4} height={24} fill="#8A6238" />
          <path d="M-24 -20 L0 -40 L24 -20 Z" fill={glow ?? "#F49AC1"} stroke="#D977A8" strokeWidth={1.5} />
          <rect x={-18} y={-20} width={36} height={4} rx={2} fill="#FFF3E0" />
          <motion.path
            d="M-20 -24 l5 3 l-5 3 Z"
            fill="#F4B860"
            animate={reduced ? undefined : { skewX: [-8, 8, -8] }}
            transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }}
            style={{ transformBox: "fill-box", transformOrigin: "0% 50%" }}
          />
          <motion.path
            d="M20 -24 l-5 3 l5 3 Z"
            fill="#F4B860"
            animate={reduced ? undefined : { skewX: [8, -8, 8] }}
            transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut", delay: 0.3 }}
            style={{ transformBox: "fill-box", transformOrigin: "100% 50%" }}
          />
        </g>
      );
  }
}
