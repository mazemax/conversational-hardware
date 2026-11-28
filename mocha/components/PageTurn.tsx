"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { playCue } from "@/lib/sound";
import { easeStory } from "./motion";

/**
 * Page-turn transition (UX spec §5): the outgoing page swings away like a
 * storybook page (rotateY + translate + fade, 700ms ease-story) while a warm
 * gold light sweep travels with the forward transition; the incoming page
 * settles in (each page spreads `pageMotion` on its root). Reduced motion →
 * 120ms fade.
 */
export function usePageTurn() {
  const router = useRouter();
  const reduced = useReducedMotion() ?? false;
  const [leaving, setLeaving] = useState(false);

  const go = useCallback(
    (href: string) => {
      if (leaving) return;
      playCue("pageTurn");
      setLeaving(true);
      setTimeout(() => router.push(href), reduced ? 120 : 620);
    },
    [leaving, reduced, router],
  );

  const pageMotion = {
    initial: reduced ? { opacity: 0 } : { opacity: 0, x: 48, rotateY: 6 },
    animate: leaving
      ? reduced
        ? { opacity: 0 }
        : { opacity: 0, x: -48, rotateY: -8 }
      : { opacity: 1, x: 0, rotateY: 0 },
    transition: { duration: reduced ? 0.12 : 0.7, ease: [...easeStory] },
  } as const;

  const sweep = leaving && !reduced ? <PageTurnSweep /> : null;

  return { go, leaving, pageMotion, sweep };
}

function PageTurnSweep() {
  return (
    <motion.div
      className="pointer-events-none fixed inset-0 z-[80]"
      style={{
        background:
          "linear-gradient(100deg, transparent 25%, rgba(244,184,96,0.28) 50%, transparent 75%)",
      }}
      initial={{ x: "-100%" }}
      animate={{ x: "100%" }}
      transition={{ duration: 0.7, ease: "easeInOut" }}
      aria-hidden
    />
  );
}
