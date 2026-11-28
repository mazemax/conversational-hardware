"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { LANDMARKS } from "./ParkPath";
import { springPop } from "./motion";

/**
 * Park Diary (UX spec §6.4) — the persistence metaphor in the S3 right
 * column. One stamped card per validated movement ("Wonder 1 — The Big
 * Tree", time, paw stamp); cards pop in with `spring-pop` (220ms). The list
 * is capped — what you did stays written, and the diary stays readable.
 * `aria-live="polite"` announces each new entry as a whole sentence.
 */

interface ParkDiaryProps {
  progress: number;
  target: number;
  className?: string;
}

/** Diary entries never exceed this, whatever the target. */
export const DIARY_CAP = 8;

interface Entry {
  index: number;
  name: string;
  time: string;
}

function stampTime(ts: number): string {
  const d = new Date(ts);
  const h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

export default function ParkDiary({ progress, target, className }: ParkDiaryProps) {
  const reduced = useReducedMotion() ?? false;
  const count = Math.max(1, Math.min(5, target));

  // Entries accrue with validated progress only, and never disappear.
  // Accrual runs in an effect (not during render): stamping needs the clock,
  // and the hooks-purity rule forbids both Date.now() and ref access in render.
  const [entries, setEntries] = useState<Entry[]>([]);
  const seen = useRef(0);
  useEffect(() => {
    if (progress <= seen.current) return;
    const fresh: Entry[] = [];
    for (let i = seen.current; i < Math.min(progress, DIARY_CAP); i++) {
      fresh.push({
        index: i,
        name: LANDMARKS[i % LANDMARKS.length].name,
        time: stampTime(Date.now()),
      });
    }
    seen.current = progress;
    setEntries((prev) => [...prev, ...fresh].slice(-DIARY_CAP));
  }, [progress]);

  const listRef = useRef<HTMLOListElement | null>(null);
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [entries.length]);

  if (entries.length === 0) {
    return (
      <div
        className={cn(
          "flex w-full max-w-[260px] flex-col items-center gap-1 rounded-2xl border border-ink/10 bg-panel/70 px-4 py-3",
          className,
        )}
      >
        <p className="text-center font-body text-sm italic text-ink/70">
          psst… walk gently with me — every step gets stamped here
        </p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex w-full max-w-[260px] flex-col gap-1.5 rounded-2xl border border-ink/10 bg-panel/70 p-3 shadow-panel",
        className,
      )}
    >
      <p className="text-[13px] font-bold uppercase tracking-[0.08em] text-muted">
        Park diary
      </p>
      <ol
        ref={listRef}
        className="flex max-h-56 flex-col gap-1.5 overflow-y-auto pr-0.5"
        aria-live="polite"
        aria-label="Park diary entries"
      >
        {entries.map((e) => (
          <motion.li
            key={e.index}
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.85, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={reduced ? { duration: 0.12 } : { ...springPop, duration: 0.22 }}
            className="flex items-center gap-2 rounded-xl border-l-2 border-gold bg-panel/88 px-2.5 py-1.5"
          >
            <PawStamp className="h-4 w-4 shrink-0 text-leaf" />
            <span className="min-w-0 flex-1 truncate font-body text-sm font-semibold text-ink">
              Wonder {e.index + 1} — {e.name}
            </span>
            <span className="font-count text-[11px] font-bold tabular-nums text-muted">
              {e.time}
            </span>
          </motion.li>
        ))}
      </ol>
      <p className="sr-only" role="status">
        {entries.length} of {count} wonders stamped in the diary
      </p>
    </div>
  );
}

export function PawStamp({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden>
      <g fill="currentColor">
        <ellipse cx={10} cy={12.5} rx={4.6} ry={3.7} />
        <circle cx={5.8} cy={8.4} r={1.8} />
        <circle cx={10} cy={7.2} r={1.8} />
        <circle cx={14.2} cy={8.4} r={1.8} />
      </g>
    </svg>
  );
}
