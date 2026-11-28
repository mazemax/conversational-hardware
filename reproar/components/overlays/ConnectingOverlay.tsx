'use client';

import { motion } from 'framer-motion';
import { EASE_OUT, staggerOut } from '@/lib/motion';

const STATUS_LINES = ['Minting tokens', 'Waking the coach', 'In the channel'] as const;

/**
 * Connecting overlay (UX spec §6): the orb "assembles" from scattered
 * particles into the core over ~1.2s while the status line cycles
 * "Minting tokens → Waking the coach → In the channel". Past 8s the failing
 * step hint appears (maps to the server watchdog). Non-blocking — the layer
 * is pointer-events-none so taps pass through.
 */
export function ConnectingOverlay({
  elapsedMs,
  agentConnected,
}: {
  elapsedMs: number;
  agentConnected: boolean;
}) {
  if (agentConnected) return null;

  const step = Math.min(Math.floor(elapsedMs / 2500), STATUS_LINES.length - 1);
  const showWatchdogHint = elapsedMs > 8000;

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-40 flex flex-col items-center justify-center gap-8 bg-base/60"
    >
      <div className="relative h-40 w-40">
        {/* Assembly rings converging into the core (1.2s). */}
        {[0, 1, 2, 3, 4].map((i) => (
          <motion.div
            key={i}
            className="absolute inset-0 rounded-full border border-accent"
            initial={{ scale: 2.2 - i * 0.18, opacity: 0 }}
            animate={{ scale: 1, opacity: [0, 0.8, 0.25] }}
            transition={{
              duration: 1.2,
              delay: staggerOut(i, 70),
              ease: EASE_OUT,
              repeat: Infinity,
              repeatDelay: 2.4,
            }}
          />
        ))}
        <motion.div
          className="absolute inset-8 rounded-full"
          style={{
            background:
              'radial-gradient(circle at 38% 34%, var(--accent-hot) 0%, var(--accent) 45%, transparent 75%)',
          }}
          animate={{ scale: [1, 1.06, 1], opacity: [0.7, 1, 0.7] }}
          transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
        />
      </div>

      <div className="flex flex-col items-center gap-2">
        <p className="text-sm font-semibold uppercase tracking-widest text-ink-muted">
          {STATUS_LINES[step]}…
        </p>
        {showWatchdogHint && (
          <p className="text-xs text-warn">
            Taking longer than expected — still working on “{STATUS_LINES[step].toLowerCase()}”.
          </p>
        )}
      </div>
    </div>
  );
}
