"use client";

import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { patchSession } from "@/lib/session";
import { playCue } from "@/lib/sound";
import { isPaused, useMochaStore } from "@/lib/store";
import { cn } from "@/lib/cn";
import { MiniMocha } from "./MochaCharacter";
import ModeChip from "./ModeChip";
import SourceBadge from "./SourceBadge";
import { springSoft } from "./motion";

/**
 * Top bar (UX spec §6.5): mini-Mocha (ears/eyes mirror agent state; click
 * scrolls to centre stage), quest badge, source badge, connection health
 * with an expandable diagnostics strip, master mute, pause toggle, and the
 * two-tap End Quest with a 2s shrinking radial timer — rest-lavender, never
 * ember: ending is a legitimate choice, not an error.
 */
export default function TopBar({ className }: { className?: string }) {
  const agentState = useMochaStore((s) => s.agentState);
  const quest = useMochaStore((s) => s.quest);
  const session = useMochaStore((s) => s.session);
  const health = useMochaStore((s) => s.health);
  const connection = useMochaStore((s) => s.connection);
  const device = useMochaStore((s) => s.device);
  const muted = useMochaStore((s) => s.muted);
  const setMuted = useMochaStore((s) => s.setMuted);
  const setQuest = useMochaStore((s) => s.setQuest);
  const setError = useMochaStore((s) => s.setError);
  const paused = isPaused(quest);

  const [diagOpen, setDiagOpen] = useState(false);
  const [arming, setArming] = useState(false);
  const [busy, setBusy] = useState(false);
  const armTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (armTimer.current) clearTimeout(armTimer.current);
    };
  }, []);

  const handlePauseToggle = async () => {
    if (!session || busy) return;
    setBusy(true);
    playCue(paused ? "resume" : "pause");
    try {
      const next = await patchSession(session.sessionId, {
        action: paused ? "resume" : "pause",
      });
      setQuest(next);
    } catch (error) {
      setError({
        message: error instanceof Error ? error.message : "Could not reach the garden",
        retry: null,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleEndTap = async () => {
    if (!session || busy) return;
    if (!arming) {
      // First tap arms for 2s — the radial timer shrinks, second tap ends.
      setArming(true);
      armTimer.current = setTimeout(() => setArming(false), 2000);
      return;
    }
    if (armTimer.current) clearTimeout(armTimer.current);
    setArming(false);
    setBusy(true);
    try {
      const next = await patchSession(session.sessionId, { action: "end" });
      setQuest(next);
    } catch (error) {
      setError({
        message: error instanceof Error ? error.message : "Could not end the quest",
        retry: null,
      });
    } finally {
      setBusy(false);
    }
  };

  // Health: green when live and snappy, amber when degraded, ember pulse offline.
  const quality =
    connection === "reconnecting"
      ? "offline"
      : (health.rttMs ?? 0) > 250
        ? "degraded"
        : "good";
  const bars = quality === "good" ? 3 : quality === "degraded" ? 2 : 1;

  return (
    <header
      className={cn(
        "relative z-50 flex items-center gap-3 rounded-3xl border border-ink/10 bg-panel/88 px-4 py-2 shadow-panel backdrop-blur",
        className,
      )}
    >
      <button
        type="button"
        onClick={() =>
          document
            .getElementById("quest-stage")
            ?.scrollIntoView({ behavior: "smooth", block: "center" })
        }
        className="flex items-center gap-2 rounded-full"
        aria-label="Mocha — back to centre stage"
      >
        <MiniMocha agentState={agentState} resting={paused} />
        <span className="hidden font-display text-sm font-semibold text-ink sm:inline">
          Mocha&apos;s Quest
        </span>
      </button>

      <div className="ml-auto flex items-center gap-2">
        <ModeChip mode={quest?.interactionMode ?? session?.interactionMode ?? "explore"} />
        <SourceBadge />

        {/* connection health + diagnostics */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setDiagOpen((o) => !o)}
            aria-expanded={diagOpen}
            aria-label={`Connection health: ${quality}. Toggle diagnostics.`}
            className="flex h-9 items-end gap-0.5 rounded-full border border-ink/10 bg-panel/60 px-3 pb-2 pt-2"
          >
            {[0, 1, 2].map((i) => (
              <motion.span
                key={i}
                className={cn(
                  "w-1 rounded-sm",
                  i < bars
                    ? quality === "good"
                      ? "bg-leaf"
                      : quality === "degraded"
                        ? "bg-gold"
                        : "bg-ember"
                    : "bg-muted/30",
                )}
                style={{ height: 5 + i * 4 }}
                animate={
                  quality === "offline" && !paused
                    ? { opacity: [1, 0.3, 1] }
                    : { opacity: 1 }
                }
                transition={
                  quality === "offline" ? { duration: 1.2, repeat: Infinity } : undefined
                }
              />
            ))}
          </button>

          {diagOpen && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={springSoft}
              className="absolute right-0 top-11 z-50 w-56 rounded-2xl border border-ink/10 bg-panel p-3 text-xs shadow-panel"
            >
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                <dt className="text-muted">RTT</dt>
                <dd className="text-right tabular-nums text-ink">
                  {health.rttMs !== undefined ? `${Math.round(health.rttMs)} ms` : "—"}
                </dd>
                <dt className="text-muted">Agent</dt>
                <dd className="text-right text-ink">{agentState}</dd>
                <dt className="text-muted">Device RSSI</dt>
                <dd className="text-right tabular-nums text-ink">
                  {health.deviceRssi !== undefined ? `${health.deviceRssi} dBm` : "—"}
                </dd>
                <dt className="text-muted">Audio path</dt>
                <dd className="text-right text-ink">
                  {device.audioPath === "device"
                    ? "this device"
                    : device.audioPath === "web"
                      ? "laptop + sensor"
                      : "—"}
                </dd>
                <dt className="text-muted">Mode</dt>
                <dd className="text-right text-ink">
                  {quest?.interactionMode === "tilt" ? "wheel turns" : "walking together"}
                </dd>
              </dl>
            </motion.div>
          )}
        </div>

        {/* master mute (§9) */}
        <button
          type="button"
          onClick={() => setMuted(!muted)}
          aria-pressed={muted}
          aria-label={muted ? "Unmute sounds" : "Mute sounds"}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-ink/10 bg-panel/60 text-ink"
        >
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden>
            {muted ? (
              <path d="M3 7h3l4-3v12l-4-3H3V7zm10.6 3 2.2-2.2-1-1L12.6 9l-2.2-2.2-1 1L11.6 10l-2.2 2.2 1 1 2.2-2.2 2.2 2.2 1-1L14.6 10z" />
            ) : (
              <path d="M3 7h3l4-3v12l-4-3H3V7zm9.5 3a2.5 2.5 0 0 0-1.5-2.3v4.6a2.5 2.5 0 0 0 1.5-2.3zm-1.5-6.4v1.6a5 5 0 0 1 0 9.6v1.6a6.5 6.5 0 0 0 0-12.8z" />
            )}
          </svg>
        </button>

        {/* pause / resume */}
        <button
          type="button"
          onClick={handlePauseToggle}
          disabled={busy}
          aria-pressed={paused}
          className={cn(
            "h-9 rounded-full border px-4 text-xs font-bold uppercase tracking-[0.08em]",
            paused
              ? "border-rest/60 bg-rest/25 text-rest"
              : "border-ink/15 bg-panel/60 text-ink",
          )}
        >
          {paused ? "Resume" : "Pause"}
        </button>

        {/* end quest — two-tap with 2s shrinking radial timer */}
        <button
          type="button"
          onClick={handleEndTap}
          disabled={busy}
          className={cn(
            "relative flex h-9 items-center gap-2 rounded-full border px-4 text-xs font-bold uppercase tracking-[0.08em]",
            arming
              ? "border-rest bg-rest/30 text-ink"
              : "border-rest/40 bg-rest/10 text-rest",
          )}
        >
          {arming && (
            <svg viewBox="0 0 20 20" className="h-4 w-4 -rotate-90" aria-hidden>
              <circle cx={10} cy={10} r={8} fill="none" stroke="#6E7BB8" strokeWidth={3} opacity={0.3} />
              <motion.circle
                cx={10}
                cy={10}
                r={8}
                fill="none"
                stroke="#FFF3E0"
                strokeWidth={3}
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 8}
                initial={{ strokeDashoffset: 0 }}
                animate={{ strokeDashoffset: 2 * Math.PI * 8 }}
                transition={{ duration: 2, ease: "linear" }}
              />
            </svg>
          )}
          <span>{arming ? "Tap again to finish" : "End quest"}</span>
        </button>
      </div>
    </header>
  );
}
