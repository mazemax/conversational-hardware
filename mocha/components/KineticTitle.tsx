"use client";

import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
} from "framer-motion";
import { useRef } from "react";
import { cn } from "@/lib/cn";
import { springPop } from "./motion";

/**
 * Kinetic arched title (UX spec §5-S1): each letter idles on a 3s staggered
 * sine (±4px, ±2°) along an arch, and flinches playfully when the pointer
 * sweeps through it (spring back, 400ms). Reduced motion → static arch.
 */
const ARCH: { y: number; rotate: number }[] = [
  { y: 14, rotate: -8 },
  { y: 5, rotate: -4 },
  { y: 0, rotate: 0 },
  { y: 5, rotate: 4 },
  { y: 14, rotate: 8 },
];

function Letter({
  char,
  index,
}: {
  char: string;
  index: number;
}) {
  const reduced = useReducedMotion() ?? false;
  const flinchX = useMotionValue(0);
  const flinchY = useMotionValue(0);
  const lastFlinch = useRef(0);
  const arch = ARCH[index % ARCH.length];

  return (
    <motion.span
      className="inline-block"
      onPointerEnter={() => {
        if (reduced) return;
        const now = Date.now();
        if (now - lastFlinch.current < 350) return;
        lastFlinch.current = now;
        const dir = index % 2 === 0 ? -1 : 1;
        flinchX.set(dir * 14);
        flinchY.set(-10);
        animate(flinchX, 0, { ...springPop, duration: 0.4 });
        animate(flinchY, 0, { ...springPop, duration: 0.4 });
      }}
      style={{ x: flinchX, y: flinchY }}
    >
      <motion.span
        className="inline-block"
        animate={
          reduced ? undefined : { y: [0, -4, 0], rotate: [0, 2, 0] }
        }
        transition={{
          duration: 3,
          repeat: Infinity,
          delay: index * 0.18,
          ease: "easeInOut",
        }}
      >
        <span
          className="inline-block"
          style={{ transform: `translateY(${arch.y}px) rotate(${arch.rotate}deg)` }}
        >
          {char}
        </span>
      </motion.span>
    </motion.span>
  );
}

export default function KineticTitle({ className }: { className?: string }) {
  return (
    <h1
      className={cn(
        "flex justify-center font-display font-semibold text-cream",
        "text-[clamp(64px,12vw,110px)] leading-none tracking-tight",
        className,
      )}
      aria-label="MOCHA"
    >
      {"MOCHA".split("").map((char, i) => (
        <Letter key={i} char={char} index={i} />
      ))}
    </h1>
  );
}
