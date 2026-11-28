"use client";

import { motion, useReducedMotion } from "framer-motion";
import { sourceBadge, useMochaStore } from "@/lib/store";
import { cn } from "@/lib/cn";

/**
 * Source badge (UX spec §9) — the honesty contract made visible.
 * LIVE DEVICE (leaf dot, 2s pulse) once real hardware telemetry is seen;
 * AWAITING DEVICE (muted) before; SIMULATOR (amber + a persistent,
 * undismissable top banner with deliberately stark 4px corners) while
 * simulated input flows. Driven by the same SSE state as everything else.
 * Colour is never the only signal (§12): every badge carries its words and
 * the dot, with ink text for AA contrast on the cream chip.
 */
export default function SourceBadge({ className }: { className?: string }) {
  const device = useMochaStore((s) => s.device);
  const reduced = useReducedMotion() ?? false;
  const kind = sourceBadge(device);

  return (
    <>
      <span
        role="status"
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] font-bold uppercase tracking-[0.08em]",
          kind === "live" && "border-leaf/50 bg-leaf/15 text-ink",
          kind === "awaiting" && "border-ink/15 bg-panel/60 text-muted",
          kind === "simulator" && "border-gold/60 bg-gold/15 text-ink",
          className,
        )}
      >
        <motion.span
          className={cn(
            "h-1.5 w-1.5 rounded-full",
            kind === "live" && "bg-leaf",
            kind === "awaiting" && "bg-muted",
            kind === "simulator" && "bg-gold",
          )}
          animate={
            kind !== "awaiting" && !reduced ? { opacity: [1, 0.35, 1] } : undefined
          }
          transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
        />
        {kind === "live" ? "Live device" : kind === "simulator" ? "Simulator" : "Awaiting device"}
      </span>

      {kind === "simulator" && (
        <div
          className="fixed left-1/2 top-2 z-[60] -translate-x-1/2 rounded bg-gold px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-ink shadow-panel"
          role="alert"
        >
          Simulated input — development mode
        </div>
      )}
    </>
  );
}
