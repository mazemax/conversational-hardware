'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  bloomEnvelope,
  breathRadius,
  createPool,
  easeOutCubic,
  nextOrbState,
  refillPool,
  shouldEmitRing,
  smoothAmplitude,
  spawnParticle,
  spiralAngularVelocity,
  stepAndCompact,
  type OrbVisualState,
  type Particle,
} from '@/lib/orb-physics';
import { getAccentPalette } from '@/lib/theme';
import { useReducedMotionRepRoar } from '@/lib/use-reduced-motion';
import type { AgentUiState, ConnectionHealth } from '@/lib/client-types';
import type { PersonaId } from '@/lib/types';

const SHARD_POOL = 120;
const BOKEH_POOL = 90;
const RING_POOL = 24;
const BG_POOL = 500;
/** Background density target: ~1 particle per 18k px² (UX spec §7). */
const BG_AREA_PER_PARTICLE = 18_000;

interface VoiceOrbProps {
  personaId: PersonaId | null;
  agentState: AgentUiState | null;
  /** Raw agent audio level 0..1 (smoothed inside the loop). */
  agentLevel: number;
  /** Raw mic level 0..1 — drives listening ripples. */
  micLevel: number;
  connection: ConnectionHealth;
  paused: boolean;
  /** Latest milestone rep count (5, 10, …) — triggers one 400ms bloom. */
  milestoneCount: number;
  size?: number;
  /** Optional full-viewport background canvas drawn in THIS orb's rAF loop
   * (UX spec §12: orb + background share one loop, no second rAF). */
  backgroundRef?: RefObject<HTMLCanvasElement | null>;
}

interface Ring {
  active: boolean;
  r: number;
  alpha: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [255, 176, 0];
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/**
 * The emotional core (UX spec §5.1): a 3-layer radial construct on a 2D
 * canvas driven by agent state + smoothed audio amplitude. All motion math
 * lives in lib/orb-physics.ts; this component only renders. One rAF loop
 * draws the orb and (when provided) the §7 audio-reactive background.
 *
 * Degrades gracefully: reduced motion or a null canvas context (jsdom, no
 * GPU) renders a 4-state static glyph — content stays readable everywhere.
 */
export function VoiceOrb({
  personaId,
  agentState,
  agentLevel,
  micLevel,
  connection,
  paused,
  milestoneCount,
  size = 380,
  backgroundRef,
}: VoiceOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotionRepRoar();
  const [ctxFailed, setCtxFailed] = useState(false);

  // Live values the rAF loop reads without re-rendering React.
  const live = useRef({
    agentLevel,
    micLevel,
    smoothedAgent: 0,
    smoothedMic: 0,
    state: 'idle' as OrbVisualState,
    thinkingSince: 0,
    lastRingAt: 0,
    lastMilestone: 0,
    bloomStart: -1,
    rings: Array.from({ length: RING_POOL }, () => ({ active: false, r: 0, alpha: 0 }) as Ring),
    shards: createPool(SHARD_POOL),
    bokeh: createPool(BOKEH_POOL),
    bg: createPool(BG_POOL),
    bgSeeded: false,
  });

  useEffect(() => {
    live.current.agentLevel = agentLevel;
    live.current.micLevel = micLevel;
    if (milestoneCount > live.current.lastMilestone) {
      live.current.lastMilestone = milestoneCount;
      live.current.bloomStart = performance.now();
    }
  }, [agentLevel, micLevel, milestoneCount]);

  useEffect(() => {
    if (reduced) return;
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) return;

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) {
      setCtxFailed(true);
      return;
    }
    let bgCtx: CanvasRenderingContext2D | null = null;
    // Read the background canvas lazily — its ref target may mount after us.
    const getBgCanvas = () => backgroundRef?.current ?? null;
    {
      const initialBg = getBgCanvas();
      if (initialBg) {
        try {
          bgCtx = initialBg.getContext('2d');
        } catch {
          bgCtx = null;
        }
      }
    }

    const palette = getAccentPalette(personaId);
    const accent = hexToRgb(palette.accent);
    const accentHot = hexToRgb(palette.accentHot);
    const userBlue = hexToRgb(palette.user);
    const shardShapes = personaId !== 'physio'; // sergeant shards vs physio bokeh

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      const rect = host.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      const bg = getBgCanvas();
      if (bg) {
        bg.width = Math.max(1, Math.floor(window.innerWidth * dpr));
        bg.height = Math.max(1, Math.floor(window.innerHeight * dpr));
      }
    };
    resize();
    window.addEventListener('resize', resize);

    let raf = 0;
    let last = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(now - last, 100);
      last = now;
      const s = live.current;

      // --- Amplitude pipeline (§5.1): 120ms attack / 400ms decay ---
      s.smoothedAgent = smoothAmplitude(s.smoothedAgent, s.agentLevel, dt);
      s.smoothedMic = smoothAmplitude(s.smoothedMic, s.micLevel, dt);
      const energy = Math.min(1, s.smoothedAgent * 0.65 + s.smoothedMic * 0.35);

      // --- State machine ---
      const desired: OrbVisualState =
        connection === 'offline'
          ? 'offline'
          : connection === 'degraded' && s.state === 'offline'
            ? 'offline'
            : agentState === 'listening'
              ? 'listening'
              : agentState === 'thinking'
                ? 'thinking'
                : agentState === 'speaking'
                  ? 'speaking'
                  : 'idle';
      s.state = nextOrbState(s.state, desired);
      if (s.state === 'thinking' && s.thinkingSince === 0) s.thinkingSince = now;
      if (s.state !== 'thinking') s.thinkingSince = 0;

      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      const R = Math.min(w, h) * 0.2;
      ctx!.clearRect(0, 0, w, h);

      const dim = paused ? 0.6 : 1;

      // --- Core ---
      const speakingBoost = s.state === 'speaking' ? 1 + s.smoothedAgent * 0.25 : 1;
      const coreR = R * breathRadius(now) * speakingBoost;
      const tintToUser = s.state === 'listening' ? 0.3 : 0;
      const core = [
        Math.round(accentHot[0] + (userBlue[0] - accentHot[0]) * tintToUser),
        Math.round(accentHot[1] + (userBlue[1] - accentHot[1]) * tintToUser),
        Math.round(accentHot[2] + (userBlue[2] - accentHot[2]) * tintToUser),
      ];
      const grad = ctx!.createRadialGradient(cx, cy, coreR * 0.1, cx, cy, coreR * 1.35);
      grad.addColorStop(0, `rgba(${core[0]},${core[1]},${core[2]},${0.95 * dim})`);
      grad.addColorStop(0.55, `rgba(${accent[0]},${accent[1]},${accent[2]},${0.5 * dim})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx!.fillStyle = grad;
      ctx!.beginPath();
      ctx!.arc(cx, cy, coreR * 1.35, 0, Math.PI * 2);
      ctx!.fill();

      // --- State-specific layers ---
      if (s.state === 'listening') {
        // Concentric ripples toward the mic direction, scaled by mic level.
        const cycle = 600;
        const t = now % cycle;
        const rippleR = coreR + easeOutCubic(t / cycle) * R * 0.9;
        ctx!.strokeStyle = `rgba(${userBlue[0]},${userBlue[1]},${userBlue[2]},${(1 - t / cycle) * 0.5 * dim})`;
        ctx!.lineWidth = 2 * dpr;
        ctx!.beginPath();
        ctx!.arc(cx, cy, rippleR * (0.6 + s.smoothedMic * 0.6), 0, Math.PI * 2);
        ctx!.stroke();
      }

      if (s.state === 'thinking') {
        // Orbital particles accelerate into a tightening spiral (1→3 rad/s) —
        // spawn cadence follows the angular-velocity ramp.
        const omega = spiralAngularVelocity(now - s.thinkingSince);
        if (Math.random() < 0.12 + omega * 0.12) {
          const pool = shardShapes ? s.shards : s.bokeh;
          const cap = shardShapes ? SHARD_POOL : BOKEH_POOL;
          if (pool.length < cap) {
            spawnParticle(pool, {
              x: cx + Math.cos(now / 400) * R * 1.6,
              y: cy + Math.sin(now / 400) * R * 1.6,
              vx: -Math.cos(now / 400) * 40 * dpr,
              vy: -Math.sin(now / 400) * 40 * dpr,
              lifeMs: 900,
              ageMs: 0,
              size: (shardShapes ? 4 : 5) * dpr,
              spin: Math.random() * Math.PI * 2,
              kind: 1,
            });
          }
        }
        // Spark tick every ~1.4s
        if ((now + 700) % 1400 < dt) {
          ctx!.fillStyle = `rgba(${accentHot.join(',')},${0.9 * dim})`;
          ctx!.beginPath();
          ctx!.arc(cx + R * 0.9, cy - R * 0.6, 1.6 * dpr, 0, Math.PI * 2);
          ctx!.fill();
        }
      }

      if (s.state === 'speaking') {
        // Waveform rings radiate; emission rate ∝ loudness.
        if (shouldEmitRing(s.smoothedAgent, now - s.lastRingAt)) {
          s.lastRingAt = now;
          const ring = s.rings.find((r) => !r.active);
          if (ring) {
            ring.active = true;
            ring.r = coreR;
            ring.alpha = 0.55 + s.smoothedAgent * 0.4;
          }
        }
        // Persona echo: shards (sergeant) vs bokeh (physio) while speaking.
        if (Math.random() < s.smoothedAgent * 0.5) {
          const pool = shardShapes ? s.shards : s.bokeh;
          const cap = shardShapes ? SHARD_POOL : BOKEH_POOL;
          if (pool.length < cap) {
            const angle = Math.random() * Math.PI * 2;
            spawnParticle(pool, {
              x: cx + Math.cos(angle) * coreR,
              y: cy + Math.sin(angle) * coreR,
              vx: Math.cos(angle) * (30 + s.smoothedAgent * 90) * dpr,
              vy: Math.sin(angle) * (30 + s.smoothedAgent * 90) * dpr - 12 * dpr,
              lifeMs: 700 + Math.random() * 500,
              ageMs: 0,
              size: (shardShapes ? 3 + Math.random() * 4 : 4 + Math.random() * 7) * dpr,
              spin: Math.random() * Math.PI * 2,
              kind: 0,
            });
          }
        }
      }

      // --- Rings (shared pool) ---
      for (const ring of s.rings) {
        if (!ring.active) continue;
        ring.r += ((40 + s.smoothedAgent * 160) * dt) / 1000 * dpr;
        ring.alpha -= (0.5 * dt) / 1000;
        if (ring.alpha <= 0 || ring.r > R * 2.6) {
          ring.active = false;
          continue;
        }
        ctx!.strokeStyle = `rgba(${accent.join(',')},${ring.alpha * dim})`;
        ctx!.lineWidth = 1.6 * dpr;
        ctx!.beginPath();
        ctx!.arc(cx, cy, ring.r, 0, Math.PI * 2);
        ctx!.stroke();
      }

      // --- Particles (pooled, capped) ---
      const drawPool = (pool: Particle[], shard: boolean) => {
        stepAndCompact(pool, dt);
        refillPool(pool, shard ? SHARD_POOL : BOKEH_POOL);
        for (const p of pool) {
          if (!p) continue;
          const life = 1 - p.ageMs / p.lifeMs;
          ctx!.fillStyle = `rgba(${accent.join(',')},${life * 0.8 * dim})`;
          if (shard) {
            ctx!.save();
            ctx!.translate(p.x, p.y);
            ctx!.rotate(p.spin * 2);
            ctx!.beginPath();
            ctx!.moveTo(0, -p.size);
            ctx!.lineTo(p.size * 0.7, p.size * 0.6);
            ctx!.lineTo(-p.size * 0.7, p.size * 0.6);
            ctx!.closePath();
            ctx!.fill();
            ctx!.restore();
          } else {
            ctx!.beginPath();
            ctx!.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx!.fill();
          }
        }
      };
      drawPool(s.shards, true);
      drawPool(s.bokeh, false);

      // --- Offline / error: dashed ring, slow desaturated pulse (2s) ---
      if (s.state === 'offline') {
        const pulse = 0.35 + 0.25 * Math.sin((Math.PI * now) / 1000);
        ctx!.setLineDash([6 * dpr, 8 * dpr]);
        ctx!.strokeStyle = `rgba(${hexToRgb(palette.warn).join(',')},${pulse})`;
        ctx!.lineWidth = 2 * dpr;
        ctx!.beginPath();
        ctx!.arc(cx, cy, coreR * 1.5, 0, Math.PI * 2);
        ctx!.stroke();
        ctx!.setLineDash([]);
      }

      // --- Milestone shockwave bloom (400ms, radius ×1.6, alpha → 0) ---
      if (s.bloomStart >= 0) {
        const t = now - s.bloomStart;
        if (t <= 400) {
          const { scale, alpha } = bloomEnvelope(t);
          ctx!.strokeStyle = `rgba(${accentHot.join(',')},${alpha * dim})`;
          ctx!.lineWidth = (3 - 2 * (t / 400)) * dpr;
          ctx!.beginPath();
          ctx!.arc(cx, cy, coreR * scale, 0, Math.PI * 2);
          ctx!.stroke();
        } else {
          s.bloomStart = -1;
        }
      }

      // --- §7 background particle field (same loop) ---
      const bgCanvas = getBgCanvas();
      if (bgCanvas && bgCtx) {
        const bw = bgCanvas.width;
        const bh = bgCanvas.height;
        const target = Math.min(BG_POOL, Math.floor((bw * bh) / (dpr * dpr) / BG_AREA_PER_PARTICLE));
        if (!s.bgSeeded) {
          for (let i = 0; i < target; i++) {
            spawnParticle(s.bg, {
              x: Math.random() * bw,
              y: Math.random() * bh,
              vx: 0,
              vy: -(6 + Math.random() * 14) * dpr,
              lifeMs: Number.POSITIVE_INFINITY,
              ageMs: 0,
              size: (0.8 + Math.random() * 2.2) * dpr,
              spin: 0,
              kind: 0,
            });
          }
          s.bgSeeded = true;
        }
        bgCtx.fillStyle = palette.bgBase;
        bgCtx.fillRect(0, 0, bw, bh);
        stepAndCompact(s.bg, dt * (0.5 + energy * 2.2));
        for (const p of s.bg) {
          if (!p) continue;
          if (p.y < -4) {
            p.y = bh + 4;
            p.x = Math.random() * bw;
          }
          const a = 0.12 + energy * 0.5;
          bgCtx.fillStyle = `rgba(${accent.join(',')},${a})`;
          bgCtx.beginPath();
          bgCtx.arc(p.x, p.y, p.size * (1 + energy * 0.8), 0, Math.PI * 2);
          bgCtx.fill();
        }
      }

      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
    // The loop is persona-dependent only through palette/shape selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced, personaId, backgroundRef]);

  if (reduced || ctxFailed) {
    return <OrbGlyph state={connection === 'offline' ? 'offline' : agentState ?? 'idle'} size={size} />;
  }

  return (
    <div
      ref={hostRef}
      className="relative h-full min-h-[40vh] w-full"
      role="img"
      aria-label={`Coach state: ${agentState ?? 'idle'}${paused ? ', paused' : ''}`}
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" data-testid="voice-orb-canvas" />
    </div>
  );
}

/**
 * Reduced-motion / no-context fallback: a 4-state static glyph (§3). Content
 * parity — the agent's state stays legible without any animation.
 */
export function OrbGlyph({
  state,
  size = 160,
}: {
  state: 'idle' | 'listening' | 'thinking' | 'speaking' | 'offline';
  size?: number;
}) {
  return (
    <div
      className="flex h-full min-h-[40vh] w-full items-center justify-center"
      role="img"
      aria-label={`Coach state: ${state}`}
    >
      <svg viewBox="0 0 120 120" width={size} height={size} data-testid="orb-glyph">
        <circle cx="60" cy="60" r="26" fill="var(--accent)" opacity="0.9" />
        {state === 'idle' && <circle cx="60" cy="60" r="36" fill="none" stroke="var(--accent-dim)" strokeWidth="2" />}
        {state === 'listening' && (
          <>
            <circle cx="60" cy="60" r="36" fill="none" stroke="var(--user)" strokeWidth="2" />
            <circle cx="60" cy="60" r="46" fill="none" stroke="var(--user)" strokeWidth="1.4" strokeDasharray="4 6" />
          </>
        )}
        {state === 'thinking' && (
          <>
            <circle cx="60" cy="60" r="36" fill="none" stroke="var(--accent)" strokeWidth="1.6" strokeDasharray="6 8" />
            <circle cx="96" cy="60" r="4" fill="var(--accent-hot)" />
          </>
        )}
        {state === 'speaking' && (
          <>
            <circle cx="60" cy="60" r="34" fill="none" stroke="var(--accent)" strokeWidth="2" />
            <circle cx="60" cy="60" r="44" fill="none" stroke="var(--accent-hot)" strokeWidth="1.6" />
            <circle cx="60" cy="60" r="54" fill="none" stroke="var(--accent)" strokeWidth="1" strokeDasharray="3 7" />
          </>
        )}
        {state === 'offline' && (
          <circle cx="60" cy="60" r="40" fill="none" stroke="var(--warn)" strokeWidth="2" strokeDasharray="8 8" />
        )}
      </svg>
    </div>
  );
}
