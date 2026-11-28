export type QuestStateName = 'idle' | 'active' | 'paused' | 'completed' | 'stopped';
export type InputSource = 'live' | 'simulator';
export type AudioPath = 'device' | 'web';
export type AgentStateName = 'idle' | 'listening' | 'thinking' | 'speaking';

export interface QuestState {
  sessionId: string;
  state: QuestStateName;
  progress: number;
  target: number;
  inputSource: InputSource;
  audioPath: AudioPath;
  lastEventAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface CycleEvent { type: 'cycle'; seq: number; tiltDeg: number; durationMs: number; ts: number; inputSource: InputSource; suppressed?: boolean; }
export interface OrientationEvent { type: 'orientation'; pitchDeg: number; rollDeg: number; ts: number; inputSource: InputSource; }
export interface Thresholds { tiltDeg: number; stabilityMs: number; returnMs: number; refractoryMs: number; }
export interface DeviceStateEvent { type: 'state'; ts: number; inputSource: InputSource; audioPath?: AudioPath; wifiRssi?: number; batteryPct?: number; thresholds?: Thresholds; }
export type TelemetryMessage = CycleEvent | OrientationEvent | DeviceStateEvent;

export type ServerEvent =
  | { type: 'quest'; quest: QuestState }
  | { type: 'agent'; agentState: AgentStateName }
  | { type: 'health'; rttMs?: number; deviceRssi?: number; agentStatus?: string; ts: number }
  | { type: 'device'; connected: boolean; inputSource?: InputSource; audioPath?: AudioPath; orientation?: { pitchDeg: number; rollDeg: number }; ts: number }
  | { type: 'hello'; ts: number };

export interface StartSessionRequest { targetCycles?: number; audioPath?: AudioPath; }
export interface StartSessionResponse { sessionId: string; channel: string; uid: number; rtcToken: string; rtmToken: string; rtmUserId: string; agentId: string; persona: string; target: number; audioPath: AudioPath; }
export type SessionAction = 'pause' | 'resume' | 'end' | 'set_target';
export interface SessionPatchRequest { action: SessionAction; target?: number; }
export interface ApiError { error: string; code?: string; }
