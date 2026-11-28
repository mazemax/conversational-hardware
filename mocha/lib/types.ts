export type QuestStateName = 'idle' | 'active' | 'paused' | 'completed' | 'stopped';
export type InteractionMode = 'explore' | 'tilt';
export type InputSource = 'live' | 'simulator';
export type AudioPath = 'device' | 'web';
export type AgentStateName = 'idle' | 'listening' | 'thinking' | 'speaking';

export interface QuestState {
  sessionId: string;
  state: QuestStateName;
  /** Selected interaction: 'tilt' = tilt-and-return (the PRD's challenge); 'explore' = carry-and-walk bouts (experimental, not in the current PRD). */
  interactionMode: InteractionMode;
  progress: number;
  target: number;
  inputSource: InputSource;
  audioPath: AudioPath;
  lastEventAt?: number;
  createdAt: number;
  updatedAt: number;
}

/**
 * One validated physical movement. The mode field tags which recogniser
 * produced it (the server rejects events whose mode disagrees with the
 * session mode), and meta carries the mode-specific payload for the UI
 * meter: tilt events report the peak angle, explore bouts their duration.
 */
export interface MovementEvent {
  type: 'movement';
  seq: number;
  mode: InteractionMode;
  ts: number;
  inputSource: InputSource;
  suppressed?: boolean;
  meta?: { durationMs?: number; tiltDeg?: number };
}
export interface OrientationEvent { type: 'orientation'; pitchDeg: number; rollDeg: number; ts: number; inputSource: InputSource; }
export interface Thresholds { tiltDeg: number; stabilityMs: number; returnMs: number; refractoryMs: number; }
export interface DeviceStateEvent { type: 'state'; ts: number; inputSource: InputSource; audioPath?: AudioPath; wifiRssi?: number; batteryPct?: number; thresholds?: Thresholds; }
export type TelemetryMessage = MovementEvent | OrientationEvent | DeviceStateEvent;

export type ServerEvent =
  | { type: 'quest'; quest: QuestState }
  | { type: 'agent'; agentState: AgentStateName }
  | { type: 'health'; rttMs?: number; deviceRssi?: number; agentStatus?: string; ts: number }
  | { type: 'device'; connected: boolean; inputSource?: InputSource; audioPath?: AudioPath; orientation?: { pitchDeg: number; rollDeg: number }; ts: number }
  | { type: 'hello'; ts: number };

/** Wire field names for session start. */
export interface StartSessionRequest { interaction_mode?: InteractionMode; target_movements?: number; audioPath?: AudioPath; }
export interface StartSessionResponse { sessionId: string; channel: string; uid: number; rtcToken: string; rtmToken: string; rtmUserId: string; agentId: string; persona: string; interactionMode: InteractionMode; target: number; audioPath: AudioPath; }
export type SessionAction = 'pause' | 'resume' | 'end' | 'reset' | 'set_target';
export interface SessionPatchRequest {
  action?: SessionAction;
  target?: number;
  /** Mode switch — legal only while the activity is idle. */
  interaction_mode?: InteractionMode;
}
export interface ApiError { error: string; code?: string; }
