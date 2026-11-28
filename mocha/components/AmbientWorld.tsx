"use client";

import { useReducedMotion } from "framer-motion";
import { useEffect, useRef } from "react";
import { questWarmth, useMochaStore } from "@/lib/store";
import { cn } from "@/lib/cn";

/**
 * Ambient World (UX spec §13) — ONE canvas rAF loop behind everything.
 * Four parallax layers (sky, hills, trees, grass) drifting ±10px with the
 * pointer plus an autonomous sine sway; ~30 pooled fireflies (cap 60); a
 * pollen energy column behind Mocha ∝ speakingLevel; sky warmth bound to the
 * gate stage (§2.1 stage-0 → stage-3 interpolation). S4 adds falling petals
 * and a fountain sparkle. Reduced motion → static gradient only.
 *
 * No per-frame allocation: all particle pools and the glow sprite are
 * pre-allocated; gradients are cached per quantized warmth bucket.
 */

interface AmbientWorldProps {
  /** 0..1 warmth override; omit to follow the quest state from the store. */
  warmth?: number;
  /** S4 completed: 40 blossom petals drifting down (6s life). */
  petals?: boolean;
  /** S4 completed: fountain silhouette + sparkles. */
  fountain?: boolean;
  /** Horizontal anchor (0..1) of the pollen column — where Mocha stands. */
  focusX?: number;
  className?: string;
}

const FIREFLY_COUNT = 30;
const POLLEN_COUNT = 40;
const PETAL_COUNT = 40;
const SPARKLE_COUNT = 24;

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lerpRgb(a: [number, number, number], b: [number, number, number], t: number): string {
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `rgb(${r},${g},${bl})`;
}

const SKY_TOP_0 = hexToRgb("#1B2145");
const SKY_TOP_3 = hexToRgb("#3D3260");
const SKY_BOT_0 = hexToRgb("#4A3560");
const SKY_BOT_3 = hexToRgb("#B06A4A");
const HILL_FAR_0 = hexToRgb("#1E2548");
const HILL_FAR_3 = hexToRgb("#4A3A66");
const HILL_NEAR_0 = hexToRgb("#232A52");
const HILL_NEAR_3 = hexToRgb("#5C4472");
const TREE_0 = hexToRgb("#182040");
const TREE_3 = hexToRgb("#3A3258");
const GRASS_0 = hexToRgb("#141A38");
const GRASS_3 = hexToRgb("#2E2A4C");

interface Firefly {
  bx: number;
  by: number;
  phase: number;
  speed: number;
  range: number;
  r: number;
}

interface Pollen {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  wobble: number;
  life: number;
  maxLife: number;
}

interface Petal {
  x: number;
  y: number;
  vy: number;
  rot: number;
  vr: number;
  size: number;
  phase: number;
  life: number;
}

interface Sparkle {
  x: number;
  y: number;
  phase: number;
  speed: number;
  r: number;
}

export default function AmbientWorld({
  warmth,
  petals = false,
  fountain = false,
  focusX = 0.5,
  className,
}: AmbientWorldProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reduced = useReducedMotion() ?? false;
  const propsRef = useRef({ warmth, petals, fountain, focusX });
  useEffect(() => {
    propsRef.current = { warmth, petals, fountain, focusX };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let raf = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    // Pointer parallax target (lerped in the loop).
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const onPointer = (e: PointerEvent) => {
      pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onPointer, { passive: true });

    // Pre-allocated pools — no per-frame allocation (§13).
    const fireflies: Firefly[] = Array.from({ length: FIREFLY_COUNT }, () => ({
      bx: Math.random(),
      by: 0.25 + Math.random() * 0.6,
      phase: Math.random() * Math.PI * 2,
      speed: 0.4 + Math.random() * 0.8,
      range: 20 + Math.random() * 50,
      r: 1.4 + Math.random() * 1.6,
    }));
    const pollen: Pollen[] = Array.from({ length: POLLEN_COUNT }, () => ({
      active: false,
      x: 0,
      y: 0,
      vy: 0,
      wobble: 0,
      life: 0,
      maxLife: 1,
    }));
    const petalPool: Petal[] = Array.from({ length: PETAL_COUNT }, () => ({
      x: Math.random(),
      y: Math.random() * -1,
      vy: 0.05 + Math.random() * 0.05,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 2,
      size: 4 + Math.random() * 5,
      phase: Math.random() * Math.PI * 2,
      life: Math.random() * 6,
    }));
    const sparkles: Sparkle[] = Array.from({ length: SPARKLE_COUNT }, () => ({
      x: (Math.random() - 0.5) * 0.16,
      y: -Math.random() * 0.16,
      phase: Math.random() * Math.PI * 2,
      speed: 2 + Math.random() * 3,
      r: 1 + Math.random() * 1.8,
    }));

    // Pre-rendered firefly glow sprite (shadowBlur is too slow per-frame).
    const sprite = document.createElement("canvas");
    sprite.width = 32;
    sprite.height = 32;
    const sctx = sprite.getContext("2d")!;
    const grad = sctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, "rgba(255,217,142,0.9)");
    grad.addColorStop(0.4, "rgba(244,184,96,0.35)");
    grad.addColorStop(1, "rgba(244,184,96,0)");
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 32, 32);

    // Gradient cache keyed by quantized warmth.
    let cachedBucket = -1;
    let skyGradient: CanvasGradient | null = null;
    let hillFarColor = "";
    let hillNearColor = "";
    let treeColor = "";
    let grassColor = "";

    const ensureColors = (w: number) => {
      const bucket = Math.round(w * 40);
      if (bucket === cachedBucket) return;
      cachedBucket = bucket;
      skyGradient = ctx.createLinearGradient(0, 0, 0, height);
      skyGradient.addColorStop(0, lerpRgb(SKY_TOP_0, SKY_TOP_3, w));
      skyGradient.addColorStop(1, lerpRgb(SKY_BOT_0, SKY_BOT_3, w));
      hillFarColor = lerpRgb(HILL_FAR_0, HILL_FAR_3, w);
      hillNearColor = lerpRgb(HILL_NEAR_0, HILL_NEAR_3, w);
      treeColor = lerpRgb(TREE_0, TREE_3, w);
      grassColor = lerpRgb(GRASS_0, GRASS_3, w);
    };

    const drawHills = (
      baseY: number,
      amp: number,
      freq: number,
      phase: number,
      offsetX: number,
      color: string,
    ) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-20, height);
      for (let x = -20; x <= width + 20; x += 18) {
        ctx.lineTo(
          x,
          baseY + Math.sin((x + offsetX * 4) * freq + phase) * amp,
        );
      }
      ctx.lineTo(width + 20, height);
      ctx.closePath();
      ctx.fill();
    };

    const drawTrees = (baseY: number, offsetX: number, color: string) => {
      ctx.fillStyle = color;
      const spacing = 90;
      for (let x = -40 + (offsetX % spacing); x < width + 40; x += spacing) {
        const h = 46 + ((x * 7919) % 30);
        ctx.beginPath();
        ctx.moveTo(x, baseY);
        ctx.lineTo(x + 16, baseY - h);
        ctx.lineTo(x + 32, baseY);
        ctx.closePath();
        ctx.fill();
        ctx.fillRect(x + 13, baseY - 6, 6, 10);
      }
    };

    const draw = (t: number) => {
      const props = propsRef.current;
      const store = useMochaStore.getState();
      const w = props.warmth ?? questWarmth(store.quest);
      const level = store.speakingLevel;
      ensureColors(w);

      pointer.x += (pointer.tx - pointer.x) * 0.04;
      pointer.y += (pointer.ty - pointer.y) * 0.04;

      // Layer 1: sky.
      ctx.fillStyle = skyGradient!;
      ctx.fillRect(0, 0, width, height);
      // Warm sun glow near the horizon as the garden opens.
      if (w > 0.02) {
        const sun = ctx.createRadialGradient(
          width * 0.5,
          height * 0.72,
          0,
          width * 0.5,
          height * 0.72,
          height * 0.55,
        );
        sun.addColorStop(0, `rgba(255,217,142,${0.28 * w})`);
        sun.addColorStop(1, "rgba(255,217,142,0)");
        ctx.fillStyle = sun;
        ctx.fillRect(0, 0, width, height);
      }

      const sway = (speed: number, phase: number, amp: number) =>
        Math.sin(t * speed + phase) * amp;

      // Layer 2: far hills (parallax 0.3).
      const offFar = pointer.x * 3 + sway(0.12, 0, 3);
      drawHills(height * 0.62, 26, 0.006, 1.4, offFar, hillFarColor);
      // Layer 3: near hills (parallax 0.5).
      const offNear = pointer.x * 5 + sway(0.1, 2, 4);
      drawHills(height * 0.72, 32, 0.005, 3.2, offNear, hillNearColor);
      // Layer 4: tree line (parallax 0.7).
      drawTrees(height * 0.78 + pointer.y * 2, pointer.x * 7 + sway(0.14, 4, 4), treeColor);
      // Layer 5: foreground grass (parallax 1.0, ±10px max).
      ctx.fillStyle = grassColor;
      ctx.beginPath();
      ctx.moveTo(0, height);
      const grassBase = height * 0.9 + pointer.y * 4;
      const offGrass = pointer.x * 10 + sway(0.18, 1, 6);
      for (let x = 0; x <= width; x += 14) {
        ctx.lineTo(x, grassBase + Math.sin((x + offGrass * 3) * 0.02) * 8 - 4);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();

      if (reduced) return; // static scene only — no particles, no loop

      // Fireflies: soft glow pulses, wandering.
      for (const f of fireflies) {
        const fx = f.bx * width + Math.sin(t * f.speed + f.phase) * f.range;
        const fy = f.by * height + Math.cos(t * f.speed * 0.7 + f.phase) * f.range * 0.5;
        const alpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2 + f.phase * 3));
        ctx.globalAlpha = alpha;
        const size = f.r * 8;
        ctx.drawImage(sprite, fx - size / 2, fy - size / 2, size, size);
      }
      ctx.globalAlpha = 1;

      // Pollen energy column behind Mocha ∝ speaking loudness.
      if (level > 0.04) {
        const spawnBudget = level * 0.9;
        for (const p of pollen) {
          if (!p.active && Math.random() < spawnBudget * 0.12) {
            p.active = true;
            p.x = props.focusX * width + (Math.random() - 0.5) * 70;
            p.y = height * 0.92;
            p.vy = 0.6 + Math.random() * 0.9 + level;
            p.wobble = Math.random() * Math.PI * 2;
            p.maxLife = 1.6 + Math.random();
            p.life = p.maxLife;
          }
        }
      }
      for (const p of pollen) {
        if (!p.active) continue;
        p.life -= 1 / 60;
        p.y -= p.vy;
        p.x += Math.sin(t * 3 + p.wobble) * 0.5;
        if (p.life <= 0 || p.y < height * 0.2) {
          p.active = false;
          continue;
        }
        const a = Math.min(1, p.life / p.maxLife) * 0.7 * Math.min(1, level * 3 + 0.2);
        ctx.globalAlpha = a;
        ctx.fillStyle = "#FFD98E";
        ctx.beginPath();
        ctx.arc(p.x, p.y, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Blossom petals (S4 completed): 40 petals, 6s life, drifting.
      if (props.petals) {
        ctx.fillStyle = "#F49AC1";
        for (const p of petalPool) {
          p.life += 1 / 60;
          if (p.life > 6 || p.y > 1.05) {
            p.life = 0;
            p.y = -0.05 - Math.random() * 0.1;
            p.x = Math.random();
          }
          p.y += p.vy / 60;
          p.rot += p.vr / 60;
          const px = p.x * width + Math.sin(t * 1.4 + p.phase) * 34;
          const py = p.y * height;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(p.rot);
          ctx.globalAlpha = 0.85 * Math.min(1, (6 - p.life) / 1.5);
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size, p.size * 0.45, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.globalAlpha = 1;
      }

      // Fountain + sparkles (S4 garden interior).
      if (props.fountain) {
        const fx = width * 0.5;
        const fy = height * 0.74;
        ctx.fillStyle = "rgba(36,42,71,0.9)";
        ctx.beginPath();
        ctx.ellipse(fx, fy + 26, 90, 18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(126,182,255,0.5)";
        ctx.lineWidth = 2;
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.moveTo(fx, fy + 10);
          ctx.quadraticCurveTo(fx + i * 16, fy - 34, fx + i * 26, fy + 8);
          ctx.stroke();
        }
        for (const s of sparkles) {
          const a = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase));
          ctx.globalAlpha = a;
          ctx.fillStyle = "#FFF3E0";
          ctx.beginPath();
          ctx.arc(fx + s.x * width, fy + s.y * height, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    };

    if (reduced) {
      // Reduced motion: static gradient scene, redrawn only on resize.
      ensureColors(propsRef.current.warmth ?? questWarmth(useMochaStore.getState().quest));
      draw(0);
      const onResizeStatic = () => {
        resize();
        cachedBucket = -1;
        draw(0);
      };
      window.addEventListener("resize", onResizeStatic);
      return () => {
        window.removeEventListener("resize", onResizeStatic);
        window.removeEventListener("resize", resize);
        window.removeEventListener("pointermove", onPointer);
      };
    }

    const loop = (ms: number) => {
      draw(ms / 1000);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointer);
    };
  }, [reduced]);

  return (
    <canvas
      ref={canvasRef}
      className={cn("pointer-events-none fixed inset-0 -z-10 h-full w-full", className)}
      aria-hidden
    />
  );
}
