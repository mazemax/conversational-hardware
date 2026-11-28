"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { springPop } from "./motion";

/**
 * Paw Trail (UX spec §6.2) — progress made tangible. A winding dotted path
 * with N sockets; each validated movement drops a paw print in with
 * squash-and-stretch, a leaf dust puff, and (page-level) a ≤2px micro-shake.
 * Prints never disappear: progress never decreases. The numeric twin
 * ("N of M turns") is the accessibility + across-the-room readout and is
 * announced via aria-live (§11).
 */

interface PawTrailProps {
  progress: number;
  target: number;
  className?: string;
}

interface Socket {
  x: number;
  y: number;
  angle: number;
}

interface Puff {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

const LEAF = "#4E9B6B";
const CREAM = "#D9A94E";

const PATH_D =
  "M100 306 C 36 272 164 236 100 196 C 36 156 164 120 100 80 C 76 64 82 40 104 22";

function PawPrint({ filled }: { filled: boolean }) {
  return (
    <g
      fill={filled ? LEAF : "none"}
      stroke={filled ? "none" : "#2F2A3A"}
      strokeWidth={filled ? 0 : 1.6}
      opacity={filled ? 1 : 0.3}
    >
      <ellipse cx={0} cy={3.4} rx={7} ry={5.6} />
      <circle cx={-6.4} cy={-2.6} r={2.6} />
      <circle cx={0} cy={-5.4} r={2.6} />
      <circle cx={6.4} cy={-2.6} r={2.6} />
    </g>
  );
}

export default function PawTrail({ progress, target, className }: PawTrailProps) {
  const reduced = useReducedMotion() ?? false;
  const pathRef = useRef<SVGPathElement | null>(null);
  const [sockets, setSockets] = useState<Socket[]>([]);
  const [puffs, setPuffs] = useState<Puff[]>([]);
  const puffId = useRef(0);
  const prevProgress = useRef(progress);

  const count = Math.max(1, Math.min(5, target));
  const stamped = Math.min(progress, count);

  // Socket layout along the winding path (recomputed if the target changes).
  useEffect(() => {
    const path = pathRef.current;
    if (!path) return;
    const len = path.getTotalLength();
    const next: Socket[] = [];
    for (let i = 0; i < count; i++) {
      const at = len * ((i + 0.5) / count);
      const p = path.getPointAtLength(at);
      const p2 = path.getPointAtLength(Math.min(len, at + 2));
      next.push({
        x: p.x,
        y: p.y,
        angle: (Math.atan2(p2.y - p.y, p2.x - p.x) * 180) / Math.PI + 90,
      });
    }
    setSockets(next);
  }, [count]);

  // Leaf dust puff (6 particles) when a new print lands.
  useEffect(() => {
    if (progress > prevProgress.current && !reduced) {
      const socket = sockets[Math.min(progress, count) - 1];
      if (socket) {
        const batch: Puff[] = Array.from({ length: 6 }, () => ({
          id: ++puffId.current,
          x: socket.x,
          y: socket.y,
          dx: (Math.random() - 0.5) * 56,
          dy: -14 - Math.random() * 34,
        }));
        setPuffs((prev) => [...prev.slice(-18), ...batch]);
      }
    }
    prevProgress.current = progress;
  }, [progress, sockets, count, reduced]);

  return (
    <div className={cn("flex flex-col items-center gap-3", className)}>
      <svg
        viewBox="0 0 200 330"
        className="w-full max-w-[220px] flex-1"
        role="img"
        aria-label={`Paw trail: ${stamped} of ${count} turns`}
      >
        <path
          ref={pathRef}
          d={PATH_D}
          fill="none"
          stroke={CREAM}
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray="1 10"
          opacity={0.25}
        />

        {sockets.map((s, i) => {
          const isStamped = i < stamped;
          const isNewest = i === stamped - 1;
          return (
            <g key={i} transform={`translate(${s.x} ${s.y}) rotate(${s.angle})`}>
              {isStamped && !reduced && isNewest ? (
                <motion.g
                  initial={{ y: -36, opacity: 0, scaleY: 1.3 }}
                  animate={{ y: 0, opacity: 1, scaleY: [1.3, 0.85, 1] }}
                  transition={{
                    y: springPop,
                    opacity: { duration: 0.15 },
                    scaleY: { duration: 0.22, times: [0, 0.6, 1] },
                  }}
                  style={{ transformBox: "fill-box", transformOrigin: "50% 50%" }}
                >
                  <PawPrint filled />
                </motion.g>
              ) : (
                <PawPrint filled={isStamped} />
              )}
            </g>
          );
        })}

        {puffs.map((p) => (
          <motion.circle
            key={p.id}
            r={2.4}
            fill={LEAF}
            initial={{ cx: p.x, cy: p.y, opacity: 0.8 }}
            animate={{ cx: p.x + p.dx, cy: p.y + p.dy, opacity: 0 }}
            transition={{ duration: 0.55, ease: "easeOut" }}
            onAnimationComplete={() =>
              setPuffs((prev) => prev.filter((x) => x.id !== p.id))
            }
          />
        ))}
      </svg>

      {/* numeric twin — the screen-reader announcement for progress (§11) */}
      <p
        className="font-count text-2xl font-bold tabular-nums text-ink"
        aria-live="polite"
        aria-atomic="true"
      >
        {stamped} of {count} turns
      </p>
    </div>
  );
}
