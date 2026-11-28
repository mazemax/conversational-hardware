"use client";

import { useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

/**
 * Shared typewriter (§6.4): reveals ~35ms/char while `typing`; the moment
 * typing turns false (agent state flips) it eases to the full string.
 * Streaming text appends without restarting. Reduced motion → instant.
 * The visual output is aria-hidden; callers pair it with an sr-only full
 * sentence so screen readers get whole sentences, never per-character.
 */
export default function TypewriterText({
  text,
  speed = 35,
  typing,
  className,
  onDone,
}: {
  text: string;
  speed?: number;
  typing: boolean;
  className?: string;
  onDone?: () => void;
}) {
  const reduced = useReducedMotion() ?? false;
  const instant = !typing || reduced;
  const [count, setCount] = useState(0);
  const [prevText, setPrevText] = useState(text);
  const doneRef = useRef(onDone);

  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);

  // Derived-state reset (render-phase, per React docs): new content restarts
  // the reveal; a streaming turn that extends the old text keeps its place.
  if (text !== prevText) {
    setPrevText(text);
    if (!text.startsWith(prevText)) setCount(0);
  }

  useEffect(() => {
    if (instant) return;
    const id = setInterval(() => {
      setCount((c) => {
        if (c >= text.length) {
          clearInterval(id);
          doneRef.current?.();
          return c;
        }
        return c + 1;
      });
    }, speed);
    return () => clearInterval(id);
  }, [text, instant, speed]);

  const shown = instant ? text : text.slice(0, count);

  return (
    <span className={cn("whitespace-pre-wrap", className)} aria-hidden>
      {shown}
      {!instant && count < text.length && (
        <span className="animate-pulse text-gold">▍</span>
      )}
    </span>
  );
}
