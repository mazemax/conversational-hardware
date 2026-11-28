import { create } from "zustand";
import type {
  AgentStateName,
  AudioPath,
  InputSource,
  QuestState,
  StartSessionResponse,
} from "./types";

/**
 * Central client state for the Mocha experience (UX spec §8: one source of
 * truth — every indicator derives from these slices, which are fed by the
 * SSE stream and the voice pipeline only).
 */

export type TurnStatus = "in_progress" | "end" | "interrupted";

export interface Turn {
  id: string;
  role: "agent" | "user";
  text: string;
  status: TurnStatus;
  ts: number;
}

export interface DeviceSlice {
  connected: boolean;
  inputSource: InputSource | null;
  audioPath: AudioPath | null;
  orientation: { pitchDeg: number; rollDeg: number } | null;
  /** ms epoch of the last orientation sample — null means "no stream ever". */
  orientationAt: number | null;
}

export interface HealthSlice {
  rttMs?: number;
  deviceRssi?: number;
  agentStatus?: string;
  at: number | null;
}

export type ConnectionStatus = "idle" | "connecting" | "live" | "reconnecting";

export interface ErrorToast {
  message: string;
  /** When present the toast renders a one-tap retry action. */
  retry?: (() => void) | null;
}

export type SourceBadgeKind = "live" | "simulator" | "awaiting";

interface MochaStore {
  session: StartSessionResponse | null;
  quest: QuestState | null;
  agentState: AgentStateName;
  turns: Turn[];
  device: DeviceSlice;
  health: HealthSlice;
  /** SSE connection health for the current events stream. */
  connection: ConnectionStatus;
  /** Smoothed agent TTS loudness 0..1 (real remote-track volume). */
  speakingLevel: number;
  /** Smoothed local mic loudness 0..1 (real local-track volume). */
  micLevel: number;
  muted: boolean;
  error: ErrorToast | null;
  /** Participant's chosen quest length (paw chips on S2, default 3). */
  targetMovements: number;
  /** True once "say hello first" started a session on S1. */
  helloStarted: boolean;

  setSession: (session: StartSessionResponse | null) => void;
  /** Start a fresh session: clears the previous quest's stale state. */
  startNewSession: (session: StartSessionResponse) => void;
  setQuest: (quest: QuestState | null) => void;
  setAgentState: (state: AgentStateName) => void;
  /** Replace semantics — the toolkit emits the full normalized list. */
  setTurns: (turns: Turn[]) => void;
  patchDevice: (patch: Partial<DeviceSlice>) => void;
  setHealth: (health: HealthSlice) => void;
  setConnection: (connection: ConnectionStatus) => void;
  setSpeakingLevel: (level: number) => void;
  setMicLevel: (level: number) => void;
  setMuted: (muted: boolean) => void;
  setError: (error: ErrorToast | null) => void;
  setTargetMovements: (target: number) => void;
  setHelloStarted: (started: boolean) => void;
  /** Drop everything tied to a finished session (keeps target + mute pref). */
  resetSessionState: () => void;
}

const initialDevice: DeviceSlice = {
  connected: false,
  inputSource: null,
  audioPath: null,
  orientation: null,
  orientationAt: null,
};

function readInitialMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem("mocha:muted") === "1";
  } catch {
    return false;
  }
}

export const useMochaStore = create<MochaStore>((set) => ({
  session: null,
  quest: null,
  agentState: "idle",
  turns: [],
  device: initialDevice,
  health: { at: null },
  connection: "idle",
  speakingLevel: 0,
  micLevel: 0,
  muted: readInitialMuted(),
  error: null,
  targetMovements: 3,
  helloStarted: false,

  setSession: (session) => set({ session }),
  startNewSession: (session) =>
    set({
      session,
      quest: null,
      agentState: "idle",
      turns: [],
      speakingLevel: 0,
      micLevel: 0,
      error: null,
    }),
  setQuest: (quest) => set({ quest }),
  setAgentState: (agentState) => set({ agentState }),
  setTurns: (turns) => set({ turns }),
  patchDevice: (patch) =>
    set((s) => ({
      device: { ...s.device, ...patch },
    })),
  setHealth: (health) => set({ health }),
  setConnection: (connection) => set({ connection }),
  setSpeakingLevel: (speakingLevel) => set({ speakingLevel }),
  setMicLevel: (micLevel) => set({ micLevel }),
  setMuted: (muted) => {
    set({ muted });
    try {
      window.localStorage.setItem("mocha:muted", muted ? "1" : "0");
    } catch {
      /* private mode — mute simply isn't remembered */
    }
  },
  setError: (error) => set({ error }),
  setTargetMovements: (targetMovements) => set({ targetMovements }),
  setHelloStarted: (helloStarted) => set({ helloStarted }),
  resetSessionState: () =>
    set({
      session: null,
      quest: null,
      agentState: "idle",
      turns: [],
      device: initialDevice,
      health: { at: null },
      connection: "idle",
      speakingLevel: 0,
      micLevel: 0,
      error: null,
      helloStarted: false,
    }),
}));

/* ------------------------------------------------------------------ */
/* Derived helpers (pure functions over the store state)               */
/* ------------------------------------------------------------------ */

/** Gate stage = validated movements so far (0..target). Drives warmth + gates. */
export function gateStage(quest: QuestState | null): number {
  if (!quest) return 0;
  return Math.min(quest.progress, quest.target);
}

/** Warmth 0..1 — the §2.1 stage-0 → stage-3 sky interpolation variable. */
export function questWarmth(quest: QuestState | null): number {
  if (!quest || quest.target <= 0) return 0;
  return Math.min(1, gateStage(quest) / quest.target);
}

export function isPaused(quest: QuestState | null): boolean {
  return quest?.state === "paused";
}

/**
 * Source badge (§8): LIVE once live hardware telemetry is seen, SIMULATOR
 * while simulated input flows, otherwise AWAITING DEVICE.
 */
export function sourceBadge(device: DeviceSlice): SourceBadgeKind {
  if (device.inputSource === "simulator") return "simulator";
  if (device.connected && device.inputSource === "live") return "live";
  return "awaiting";
}
