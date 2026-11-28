"use client";

import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/cn";

/**
 * Story ribbon (UX spec §5-S1): three micro-animated steps teaching the
 * quest before it starts — tilt gently, ask for a rest, open the garden.
 * Each loops a 2.4s illustration, staggered 400ms. Reduced motion → static.
 */
export default function StoryRibbon({ className }: { className?: string }) {
  const reduced = useReducedMotion() ?? false;

  const steps = [
    {
      label: "Tilt gently",
      art: (
        <motion.g
          animate={reduced ? undefined : { rotate: [0, -26, -26, 0, 0] }}
          transition={{ duration: 2.4, repeat: Infinity, times: [0, 0.3, 0.5, 0.8, 1] }}
          style={{ transformBox: "fill-box", transformOrigin: "50% 80%" }}
        >
          <rect x={-11} y={-18} width={22} height={36} rx={5} fill="none" stroke="#7EB6FF" strokeWidth={2.5} />
          <circle cx={0} cy={12} r={2.4} fill="#7EB6FF" />
        </motion.g>
      ),
    },
    {
      label: "Ask for a rest",
      art: (
        <g>
          <path
            d="M-4 8 C -14 -2 -10 -16 2 -18 C 12 -14 12 2 4 8 Z"
            fill="none"
            stroke="#F4B860"
            strokeWidth={2.5}
          />
          {[0, 1].map((i) => (
            <motion.path
              key={i}
              d={`M${10 + i * 6} -6 a${8 + i * 5} ${8 + i * 5} 0 0 1 0 12`}
              fill="none"
              stroke="#F4B860"
              strokeWidth={2}
              strokeLinecap="round"
              animate={reduced ? undefined : { opacity: [0.2, 1, 0.2] }}
              transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.3 }}
            />
          ))}
        </g>
      ),
    },
    {
      label: "Open the garden",
      art: (
        <g>
          <motion.rect
            x={-16}
            y={-14}
            width={13}
            height={28}
            rx={2}
            fill="none"
            stroke="#F4B860"
            strokeWidth={2.5}
            animate={reduced ? undefined : { scaleX: [1, 0.55, 0.55, 1] }}
            transition={{ duration: 2.4, repeat: Infinity, times: [0, 0.4, 0.6, 1] }}
            style={{ transformBox: "fill-box", transformOrigin: "0% 50%" }}
          />
          <motion.rect
            x={3}
            y={-14}
            width={13}
            height={28}
            rx={2}
            fill="none"
            stroke="#F4B860"
            strokeWidth={2.5}
            animate={reduced ? undefined : { scaleX: [1, 0.55, 0.55, 1] }}
            transition={{ duration: 2.4, repeat: Infinity, times: [0, 0.4, 0.6, 1] }}
            style={{ transformBox: "fill-box", transformOrigin: "100% 50%" }}
          />
          <motion.polygon
            points="-3,-12 3,-12 8,14 -8,14"
            fill="#FFD98E"
            animate={reduced ? undefined : { opacity: [0.15, 0.7, 0.7, 0.15] }}
            transition={{ duration: 2.4, repeat: Infinity, times: [0, 0.4, 0.6, 1] }}
          />
        </g>
      ),
    },
  ];

  return (
    <ol className={cn("flex items-stretch gap-3", className)}>
      {steps.map((step, i) => (
        <li
          key={step.label}
          className="flex flex-1 flex-col items-center gap-2 rounded-2xl border border-cream/10 bg-panel/70 px-3 py-3"
        >
          <svg viewBox="-24 -24 48 48" className="h-12 w-12" aria-hidden>
            <motion.g
              animate={reduced ? undefined : { opacity: [0, 1, 1] }}
              transition={{ duration: 0.4, delay: i * 0.4 }}
            >
              {step.art}
            </motion.g>
          </svg>
          <span className="text-center text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
            {step.label}
          </span>
        </li>
      ))}
    </ol>
  );
}
