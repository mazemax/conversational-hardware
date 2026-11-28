"use client";

import { useMochaStore } from "./store";

/**
 * Tiny synthesized WebAudio cue manager (UX spec §9). No asset files — every
 * cue is oscillators and filtered noise. All cues are redundant with visuals;
 * they duck under the agent's voice: while `agentState === 'speaking'` only
 * the paw thud plays, at low gain. Master mute lives in the store (top bar).
 */

type CueName =
  | "paw"
  | "landmark"
  | "gateCreak"
  | "chime"
  | "gardenOpen"
  | "pageTurn"
  | "pause"
  | "resume"
  | "pet"
  | "error"
  | "boop";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let lastPetAt = 0;

function ensureContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);

    // 1s of white noise, reused by every noise-based cue.
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function envelope(
  gain: GainNode,
  t0: number,
  peak: number,
  attack: number,
  decay: number,
) {
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(peak, t0 + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
}

function tone(
  ac: AudioContext,
  opts: {
    type: OscillatorType;
    from: number;
    to?: number;
    t0: number;
    peak: number;
    attack?: number;
    decay: number;
    detune?: number;
  },
) {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = opts.type;
  osc.frequency.setValueAtTime(opts.from, opts.t0);
  if (opts.to !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(opts.to, opts.t0 + opts.decay);
  }
  if (opts.detune) osc.detune.value = opts.detune;
  envelope(gain, opts.t0, opts.peak, opts.attack ?? 0.005, opts.decay);
  osc.connect(gain).connect(master!);
  osc.start(opts.t0);
  osc.stop(opts.t0 + (opts.attack ?? 0.005) + opts.decay + 0.05);
}

function noise(
  ac: AudioContext,
  opts: {
    t0: number;
    peak: number;
    attack?: number;
    decay: number;
    filterType: BiquadFilterType;
    from: number;
    to?: number;
    q?: number;
  },
) {
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer;
  src.loop = true;
  const filter = ac.createBiquadFilter();
  filter.type = opts.filterType;
  filter.frequency.setValueAtTime(opts.from, opts.t0);
  if (opts.to !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(opts.to, opts.t0 + opts.decay);
  }
  filter.Q.value = opts.q ?? 1;
  const gain = ac.createGain();
  envelope(gain, opts.t0, opts.peak, opts.attack ?? 0.005, opts.decay);
  src.connect(filter).connect(gain).connect(master!);
  src.start(opts.t0);
  src.stop(opts.t0 + (opts.attack ?? 0.005) + opts.decay + 0.1);
}

/** Soft padded thud, 80ms — the paw stamp. */
function paw(ac: AudioContext, t0: number, gainScale: number) {
  tone(ac, { type: "sine", from: 110, to: 55, t0, peak: 0.5 * gainScale, decay: 0.08 });
  noise(ac, { t0, peak: 0.18 * gainScale, decay: 0.06, filterType: "lowpass", from: 240 });
}

/** Tiny "pop" + leaf rustle, 200ms — the landmark growing out of the ground. */
function landmark(ac: AudioContext, t0: number) {
  tone(ac, { type: "sine", from: 420, to: 760, t0, peak: 0.14, attack: 0.008, decay: 0.09 });
  noise(ac, { t0: t0 + 0.04, peak: 0.05, attack: 0.03, decay: 0.16, filterType: "bandpass", from: 2600, to: 1400, q: 0.9 });
}

/** Slow wooden creak, 900ms — synced to the spring-gate swing. */
function gateCreak(ac: AudioContext, t0: number) {
  tone(ac, { type: "sawtooth", from: 130, to: 82, t0, peak: 0.045, attack: 0.15, decay: 0.75 });
  tone(ac, { type: "sawtooth", from: 196, to: 120, t0: t0 + 0.08, peak: 0.03, attack: 0.2, decay: 0.65, detune: 12 });
  noise(ac, { t0, peak: 0.03, attack: 0.2, decay: 0.7, filterType: "bandpass", from: 400, to: 220, q: 4 });
}

/** Rising two-note music-box chime — gate stage milestone. */
function chime(ac: AudioContext, t0: number) {
  tone(ac, { type: "sine", from: 659.25, t0, peak: 0.22, decay: 0.35 });
  tone(ac, { type: "sine", from: 1318.5, t0, peak: 0.06, decay: 0.25 });
  tone(ac, { type: "sine", from: 880, t0: t0 + 0.16, peak: 0.22, decay: 0.4 });
  tone(ac, { type: "sine", from: 1760, t0: t0 + 0.16, peak: 0.05, decay: 0.3 });
}

/** 1.6s birdsong + wind swell for the garden opening, then silence. */
function gardenOpen(ac: AudioContext, t0: number) {
  noise(ac, { t0, peak: 0.05, attack: 0.5, decay: 1.1, filterType: "bandpass", from: 500, to: 1400, q: 0.8 });
  const chirps = [0, 0.22, 0.5, 0.78, 1.05];
  chirps.forEach((offset, i) => {
    tone(ac, {
      type: "sine",
      from: 2200 + (i % 3) * 350,
      to: 3100 + (i % 2) * 400,
      t0: t0 + offset,
      peak: 0.08,
      attack: 0.02,
      decay: 0.14,
    });
  });
}

/** Soft paper swish — screen transitions. */
function pageTurn(ac: AudioContext, t0: number) {
  noise(ac, { t0, peak: 0.1, attack: 0.05, decay: 0.22, filterType: "bandpass", from: 350, to: 1300, q: 1.4 });
}

/** Single warm low tone, 300ms — pause. */
function pauseCue(ac: AudioContext, t0: number) {
  tone(ac, { type: "sine", from: 220, t0, peak: 0.2, attack: 0.02, decay: 0.28 });
  tone(ac, { type: "sine", from: 330, t0, peak: 0.07, attack: 0.02, decay: 0.25 });
}

/** Bright upward pluck — resume. */
function resumeCue(ac: AudioContext, t0: number) {
  tone(ac, { type: "triangle", from: 440, to: 660, t0, peak: 0.22, decay: 0.16 });
  tone(ac, { type: "sine", from: 880, t0: t0 + 0.07, peak: 0.1, decay: 0.2 });
}

/** Tiny happy squeak — petting (rate-limited to 1 per 3s by the caller). */
function pet(ac: AudioContext, t0: number) {
  tone(ac, { type: "sine", from: 950, to: 1500, t0, peak: 0.14, attack: 0.01, decay: 0.1 });
  tone(ac, { type: "sine", from: 1400, to: 1900, t0: t0 + 0.09, peak: 0.1, attack: 0.01, decay: 0.09 });
}

/** Dry double-tap knock — errors. Distinct from every positive cue. */
function errorCue(ac: AudioContext, t0: number) {
  noise(ac, { t0, peak: 0.22, decay: 0.045, filterType: "lowpass", from: 320 });
  noise(ac, { t0: t0 + 0.16, peak: 0.18, decay: 0.045, filterType: "lowpass", from: 260 });
}

/** Soft "boop" — the ear-flick easter egg. */
function boop(ac: AudioContext, t0: number) {
  tone(ac, { type: "sine", from: 300, to: 210, t0, peak: 0.16, decay: 0.07 });
}

/**
 * Play a UI cue. Respects the master mute and ducks under agent speech:
 * while Mocha is speaking only the paw thud plays, at low gain.
 */
export function playCue(name: CueName): void {
  const { muted, agentState } = useMochaStore.getState();
  if (muted) return;

  if (name === "pet") {
    const now = Date.now();
    if (now - lastPetAt < 3000) return;
    lastPetAt = now;
  }

  const speaking = agentState === "speaking";
  if (speaking && name !== "paw") return;

  const ac = ensureContext();
  if (!ac || !master) return;
  const t0 = ac.currentTime + 0.01;

  switch (name) {
    case "paw":
      paw(ac, t0, speaking ? 0.3 : 1);
      break;
    case "landmark":
      landmark(ac, t0);
      break;
    case "gateCreak":
      gateCreak(ac, t0);
      break;
    case "chime":
      chime(ac, t0);
      break;
    case "gardenOpen":
      gardenOpen(ac, t0);
      break;
    case "pageTurn":
      pageTurn(ac, t0);
      break;
    case "pause":
      pauseCue(ac, t0);
      break;
    case "resume":
      resumeCue(ac, t0);
      break;
    case "pet":
      pet(ac, t0);
      break;
    case "error":
      errorCue(ac, t0);
      break;
    case "boop":
      boop(ac, t0);
      break;
  }
}
