"use client";

import { useReducedMotion } from "framer-motion";
import { useEffect, useRef } from "react";
import { questWarmth, useMochaStore } from "@/lib/store";
import { cn } from "@/lib/cn";

/**
 * Ambient World (UX spec §14) — ONE canvas rAF loop behind everything.
 * Park-day scene: four parallax layers (sky, hills, trees, grass) drifting
 * ±10px with the pointer plus an autonomous sine sway; a warm sun; clouds at
 * three depths; ~10 butterflies (cap 20) that wander, flee the cursor and
 * regroup after 2s; one dandelion shedding ~6 seeds/min; tree-line birds
 * that take off when the pointer gets close and land elsewhere; a pollen
 * energy column behind Mocha ∝ speakingLevel; sky warmth bound to progress
 * (0→N): the afternoon literally turns golden. S4 adds falling petals and a
 * fountain sparkle. Reduced motion → static gradient only.
 *
 * No per-frame allocation: all particle pools are pre-allocated; gradients
 * are cached per quantized warmth bucket.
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

const BUTTERFLY_COUNT = 10;
const BUTTERFLY_CAP = 20;
const SEED_COUNT = 6;
const CLOUD_COUNT = 3;
const BIRD_COUNT = 3;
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

/* Park-day palette (§2.1): stage 0 → stage N (warmth). */
const SKY_TOP_0 = hexToRgb("#7EC8E3");
const SKY_TOP_1 = hexToRgb("#5A8FD6");
const SKY_BOT_0 = hexToRgb("#FDF3D8");
const SKY_BOT_1 = hexToRgb("#F6B26B");
const HILL_FAR_0 = hexToRgb("#C9E6C4");
const HILL_FAR_1 = hexToRgb("#B2D6A6");
const HILL_NEAR_0 = hexToRgb("#ABDC9F");
const HILL_NEAR_1 = hexToRgb("#92CC86");
const TREE_0 = hexToRgb("#6FB97C");
const TREE_1 = hexToRgb("#5AA96B");
const GRASS_0 = hexToRgb("#8FCB81");
const GRASS_1 = hexToRgb("#6FB35F");

interface Butterfly {
  hx: number; // home (relative 0..1)
  hy: number;
  x: number; // current (px)
  y: number;
  vx: number;
  vy: number;
  phase: number;
  speed: number;
  hue: string;
  fleeUntil: number;
}

interface Seed {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  sway: number;
  life: number;
}

interface Cloud {
  bx: number;
  y: number;
  depth: number;
  scale: number;
  speed: number;
  x: number;
}

interface Bird {
  perchX: number;
  x: number;
  y: number;
  fromX: number;
  toX: number;
  flightT: number;
  flying: boolean;
  phase: number;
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

const BUTTERFLY_HUES = ["#F49AC1", "#F4B860", "#FFF3E0", "#E58AA5"];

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
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      /* canvas unsupported (e.g. jsdom) — ambience simply stays off */
    }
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

    // Pointer parallax target (lerped in the loop); also drives butterfly
    // flight and bird take-off.
    const pointer = { x: 0, y: 0, tx: 0, ty: 0, px: 0, py: 0 };
    const onPointer = (e: PointerEvent) => {
      pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
      pointer.px = e.clientX;
      pointer.py = e.clientY;
    };
    window.addEventListener("pointermove", onPointer, { passive: true });

    /* ------------------------- pre-allocated pools --------------------- */
    const butterflies: Butterfly[] = Array.from(
      { length: Math.min(BUTTERFLY_COUNT, BUTTERFLY_CAP) },
      (_, i) => ({
        hx: 0.08 + Math.random() * 0.84,
        hy: 0.3 + Math.random() * 0.45,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        phase: Math.random() * Math.PI * 2,
        speed: 0.5 + Math.random() * 0.7,
        hue: BUTTERFLY_HUES[i % BUTTERFLY_HUES.length],
        fleeUntil: 0,
      }),
    );
    for (const b of butterflies) {
      b.x = b.hx * 100; // resolved against width on first draw
      b.y = b.hy * 100;
    }
    const seeds: Seed[] = Array.from({ length: SEED_COUNT }, () => ({
      active: false,
      x: 0,
      y: 0,
      vy: 0,
      sway: 0,
      life: 0,
    }));
    let nextSeedAt = 4; // dandelion sheds ~6 seeds/min
    const clouds: Cloud[] = Array.from({ length: CLOUD_COUNT }, (_, i) => ({
      bx: Math.random(),
      y: 0.08 + i * 0.075,
      depth: 0.25 + i * 0.15,
      scale: 0.7 + i * 0.35,
      speed: 0.004 + i * 0.002,
      x: Math.random(),
    }));
    const birds: Bird[] = Array.from({ length: BIRD_COUNT }, (_, i) => ({
      perchX: 0.15 + i * 0.3 + Math.random() * 0.08,
      x: 0,
      y: 0,
      fromX: 0,
      toX: 0,
      flightT: 0,
      flying: false,
      phase: Math.random() * Math.PI * 2,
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
      skyGradient.addColorStop(0, lerpRgb(SKY_TOP_0, SKY_TOP_1, w));
      skyGradient.addColorStop(1, lerpRgb(SKY_BOT_0, SKY_BOT_1, w));
      hillFarColor = lerpRgb(HILL_FAR_0, HILL_FAR_1, w);
      hillNearColor = lerpRgb(HILL_NEAR_0, HILL_NEAR_1, w);
      treeColor = lerpRgb(TREE_0, TREE_1, w);
      grassColor = lerpRgb(GRASS_0, GRASS_1, w);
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

    const drawCloud = (c: Cloud, t: number) => {
      const cx = c.x * width;
      const cy = c.y * height + Math.sin(t * 0.1 + c.depth * 9) * 4;
      const s = c.scale * Math.min(width, 900) * 0.12;
      ctx.fillStyle = "rgba(255,253,245,0.85)";
      ctx.beginPath();
      ctx.ellipse(cx, cy, s, s * 0.42, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - s * 0.6, cy + s * 0.12, s * 0.5, s * 0.3, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + s * 0.62, cy + s * 0.14, s * 0.55, s * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawBird = (b: Bird, t: number) => {
      ctx.strokeStyle = "rgba(47,42,58,0.75)";
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      if (!b.flying) {
        // perched: a small resting "m"
        ctx.beginPath();
        ctx.moveTo(b.x - 5, b.y);
        ctx.quadraticCurveTo(b.x - 2, b.y - 5, b.x, b.y);
        ctx.quadraticCurveTo(b.x + 2, b.y - 5, b.x + 5, b.y);
        ctx.stroke();
        return;
      }
      // flying: flapping "vv", arc across the sky
      const flap = Math.sin(t * 18 + b.phase) * 5;
      ctx.beginPath();
      ctx.moveTo(b.x - 7, b.y - flap * 0.4);
      ctx.quadraticCurveTo(b.x - 3, b.y + flap, b.x, b.y);
      ctx.quadraticCurveTo(b.x + 3, b.y + flap, b.x + 7, b.y - flap * 0.4);
      ctx.stroke();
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

      // Warm sun — glow deepens with warmth.
      {
        const sx = width * 0.78;
        const sy = height * 0.16;
        const sunR = Math.min(width, height) * 0.045;
        const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, sunR * 6);
        glow.addColorStop(0, `rgba(255,217,142,${0.5 + 0.3 * w})`);
        glow.addColorStop(1, "rgba(255,217,142,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(sx - sunR * 6, sy - sunR * 6, sunR * 12, sunR * 12);
        ctx.fillStyle = "#FFF6D8";
        ctx.beginPath();
        ctx.arc(sx, sy, sunR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Clouds drift at three depths (behind the hills).
      for (const c of clouds) drawCloud(c, t);

      const sway = (speed: number, phase: number, amp: number) =>
        Math.sin(t * speed + phase) * amp;

      // Layer 2: far hills (parallax 0.3).
      const offFar = pointer.x * 3 + sway(0.12, 0, 3);
      drawHills(height * 0.62, 26, 0.006, 1.4, offFar, hillFarColor);
      // Layer 3: near hills (parallax 0.5).
      const offNear = pointer.x * 5 + sway(0.1, 2, 4);
      drawHills(height * 0.72, 32, 0.005, 3.2, offNear, hillNearColor);
      // Layer 4: tree line (parallax 0.7).
      const treeY = height * 0.78 + pointer.y * 2;
      drawTrees(treeY, pointer.x * 7 + sway(0.14, 4, 4), treeColor);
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

      /* ------------------------- ambient life --------------------------- */

      // Dandelion on the grass — sheds ~6 seeds/min on a slow loop.
      {
        const dx = width * 0.12;
        const dy = height * 0.9;
        ctx.strokeStyle = "rgba(78,155,107,0.9)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(dx, dy + 22);
        ctx.quadraticCurveTo(dx + 4, dy + 10, dx, dy);
        ctx.stroke();
        ctx.fillStyle = "rgba(255,253,245,0.95)";
        ctx.beginPath();
        ctx.arc(dx, dy - 3, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(47,42,58,0.3)";
        ctx.lineWidth = 1;
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + sway(0.5, i, 0.1);
          ctx.beginPath();
          ctx.moveTo(dx, dy - 3);
          ctx.lineTo(dx + Math.cos(a) * 7, dy - 3 + Math.sin(a) * 7);
          ctx.stroke();
        }
        if (t > nextSeedAt) {
          nextSeedAt = t + 10;
          const s = seeds.find((x) => !x.active);
          if (s) {
            s.active = true;
            s.x = dx;
            s.y = dy - 3;
            s.vy = 0.12 + Math.random() * 0.1;
            s.sway = Math.random() * Math.PI * 2;
            s.life = 8;
          }
        }
        for (const s of seeds) {
          if (!s.active) continue;
          s.life -= 1 / 60;
          s.y -= s.vy;
          s.x += Math.sin(t * 1.2 + s.sway) * 0.5 + 0.22;
          if (s.life <= 0) {
            s.active = false;
            continue;
          }
          ctx.fillStyle = `rgba(255,253,245,${Math.min(1, s.life / 2) * 0.9})`;
          ctx.beginPath();
          ctx.arc(s.x, s.y, 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Butterflies: wander, flee the cursor, regroup after 2s (§14/§7).
      for (const b of butterflies) {
        const hx = b.hx * width;
        const hy = b.hy * height + Math.sin(t * b.speed + b.phase) * 26;
        const pdx = b.x - pointer.px;
        const pdy = b.y - pointer.py;
        const dist = Math.hypot(pdx, pdy);
        if (dist < 130 && dist > 0.01) {
          b.vx += (pdx / dist) * 3.2;
          b.vy += (pdy / dist) * 3.2;
          b.fleeUntil = t + 2;
        } else if (t > b.fleeUntil) {
          // regroup: drift home
          b.vx += (hx - b.x) * 0.0012;
          b.vy += (hy - b.y) * 0.0012;
        }
        if (t < b.fleeUntil) {
          b.vx += Math.sin(t * 13 + b.phase) * 0.35;
          b.vy += Math.cos(t * 11 + b.phase) * 0.3;
        }
        b.vx *= 0.92;
        b.vy *= 0.92;
        b.x += b.vx;
        b.y += b.vy;

        const flap = Math.sin(t * 16 + b.phase);
        const wing = 0.35 + Math.abs(flap) * 0.65;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(Math.atan2(b.vy, b.vx || 0.01) * 0.2);
        ctx.fillStyle = b.hue;
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.ellipse(-3.4 * wing, 0, 3.4 * wing, 2.4, -0.5, 0, Math.PI * 2);
        ctx.ellipse(3.4 * wing, 0, 3.4 * wing, 2.4, 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.restore();
      }

      // Tree-line birds: take off when the pointer gets close, circle, land.
      for (const b of birds) {
        if (!b.flying) {
          b.x = b.perchX * width;
          b.y = treeY - 52 - ((b.x * 7919) % 30) + 26;
          const d = Math.hypot(pointer.px - b.x, pointer.py - b.y);
          if (d < 150) {
            b.flying = true;
            b.flightT = 0;
            b.fromX = b.x;
            b.toX = width * (0.1 + Math.random() * 0.8);
          }
        } else {
          b.flightT += 1 / 60;
          const T = 2.4;
          const k = Math.min(1, b.flightT / T);
          b.x = b.fromX + (b.toX - b.fromX) * k;
          b.y =
            treeY -
            60 -
            Math.sin(k * Math.PI) * (90 + (b.phase % 1) * 60) +
            Math.sin(t * 6 + b.phase) * 6;
          if (k >= 1) {
            b.flying = false;
            b.perchX = b.toX / width;
          }
        }
        drawBird(b, t);
      }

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

      // Fountain + sparkles (S4 completed): stone basin, bright water.
      if (props.fountain) {
        const fx = width * 0.5;
        const fy = height * 0.74;
        ctx.fillStyle = "rgba(154,167,184,0.9)";
        ctx.beginPath();
        ctx.ellipse(fx, fy + 26, 90, 18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(126,200,227,0.9)";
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
          ctx.fillStyle = "#FFFDF5";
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
      // clouds drift slowly even without pointer input
      for (const c of clouds) {
        c.x += c.speed / 60;
        if (c.x > 1.2) c.x = -0.2;
      }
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
