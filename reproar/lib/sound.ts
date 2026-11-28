/**
 * UI sound design (UX spec §8): tiny synthesized WebAudio cues layered under
 * the agent's voice. No audio assets — everything is oscillator/noise
 * envelopes. All cues are redundant with visual signals; master mute lives in
 * the top bar and is remembered per session (sessionStorage).
 *
 * SSR / no-AudioContext safe: every entry point no-ops when sound is
 * unavailable, so importing this module on the server is harmless.
 */

export type SoundCue =
  | 'rep' // soft mechanical clack, 60ms
  | 'milestone' // rising two-note chime, 400ms
  | 'streak' // whoosh-ember, capped by callers to 1 per 5s
  | 'switch' // air-whip + low confirm tone
  | 'pause' // single soft downward tone
  | 'victory' // 1.4s sting, then silence
  | 'error'; // dry double-tap knock

const MUTE_KEY = 'reproroar:muted';
/** Low gain — cues must never mask the agent's count (§8). */
const MASTER_GAIN = 0.08;
/** Per-cue minimum replay gap (ms) — the streak whoosh caps at 1 per 5s (§8). */
const REPLAY_GAP_MS: Partial<Record<SoundCue, number>> = { streak: 5000 };

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted: boolean | null = null;
const lastPlayed: Partial<Record<SoundCue, number>> = {};

function readMuted(): boolean {
  if (muted !== null) return muted;
  try {
    muted = typeof sessionStorage !== 'undefined' && sessionStorage.getItem(MUTE_KEY) === '1';
  } catch {
    muted = false;
  }
  return muted;
}

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = MASTER_GAIN;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  return ctx;
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/** Tone with an exponential-ish envelope. */
function tone(
  c: AudioContext,
  freq: number,
  start: number,
  durMs: number,
  type: OscillatorType = 'sine',
  gain = 1,
  glideTo?: number,
): void {
  if (!master) return;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (glideTo !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(glideTo, 1), start + durMs / 1000);
  }
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(gain, start + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, start + durMs / 1000);
  osc.connect(g);
  g.connect(master);
  osc.start(start);
  osc.stop(start + durMs / 1000 + 0.02);
}

/** Filtered noise burst (clacks, whooshes, whips). */
function noise(
  c: AudioContext,
  start: number,
  durMs: number,
  filterFreq: number,
  q = 1,
  gain = 1,
  sweepTo?: number,
): void {
  if (!master) return;
  const len = Math.max(1, Math.floor((c.sampleRate * durMs) / 1000));
  const buffer = c.createBuffer(1, len, c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buffer;
  const filter = c.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFreq, start);
  if (sweepTo !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(sweepTo, 1), start + durMs / 1000);
  }
  filter.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, start);
  g.gain.exponentialRampToValueAtTime(0.0001, start + durMs / 1000);
  src.connect(filter);
  filter.connect(g);
  g.connect(master);
  src.start(start);
}

function play(cue: SoundCue): void {
  if (readMuted()) return;
  const c = getContext();
  if (!c || !master) return;
  const t0 = c.currentTime;

  switch (cue) {
    case 'rep':
      // Soft mechanical clack — short noise tick + low thump, 60ms.
      noise(c, t0, 60, 2600, 2, 0.9);
      tone(c, 190, t0, 55, 'triangle', 0.5);
      break;
    case 'milestone':
      // Rising two-note chime, 400ms.
      tone(c, 523.25, t0, 180, 'sine', 0.9);
      tone(c, 783.99, t0 + 0.14, 260, 'sine', 0.9);
      break;
    case 'streak':
      // Whoosh-ember: rising filtered noise with an ember tail.
      noise(c, t0, 420, 500, 1.2, 0.7, 3200);
      tone(c, 880, t0 + 0.18, 240, 'sine', 0.3, 1320);
      break;
    case 'switch':
      // Air-whip (noise snap) + low confirm tone.
      noise(c, t0, 130, 1800, 1.4, 0.8, 500);
      tone(c, 110, t0 + 0.05, 220, 'sine', 0.8);
      break;
    case 'pause':
      // Single soft downward tone.
      tone(c, 320, t0, 260, 'sine', 0.7, 200);
      break;
    case 'victory':
      // 1.4s rising arpeggio sting, then silence.
      tone(c, 392, t0, 180, 'triangle', 0.8);
      tone(c, 523.25, t0 + 0.16, 180, 'triangle', 0.8);
      tone(c, 659.25, t0 + 0.32, 180, 'triangle', 0.8);
      tone(c, 783.99, t0 + 0.48, 420, 'triangle', 0.9);
      break;
    case 'error':
      // Dry double-tap knock — distinct from positive cues.
      noise(c, t0, 45, 900, 3, 0.9);
      noise(c, t0 + 0.11, 45, 900, 3, 0.9);
      break;
  }
}

export const sound = {
  isMuted(): boolean {
    return readMuted();
  },
  setMuted(value: boolean): void {
    muted = value;
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(MUTE_KEY, value ? '1' : '0');
      }
    } catch {
      // sessionStorage unavailable — mute stays per-instance.
    }
  },
  /** Fire a cue. Cues with a replay cap (e.g. streak) are throttled. */
  play(cue: SoundCue): void {
    const gap = REPLAY_GAP_MS[cue] ?? 0;
    const last = lastPlayed[cue];
    if (last !== undefined && now() - last < gap) return;
    lastPlayed[cue] = now();
    play(cue);
  },
};
