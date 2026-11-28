'use client';

import dynamic from 'next/dynamic';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import AgoraRTC, {
  useRTCClient,
  useLocalMicrophoneTrack,
  useRemoteUsers,
  useClientEvent,
  useJoin,
  usePublish,
  useVolumeLevel,
  RemoteUser,
} from 'agora-rtc-react';
import {
  AgoraVoiceAI,
  AgoraVoiceAIEvents,
  TranscriptHelperMode,
  type AgentMetric,
} from 'agora-agent-client-toolkit';
import type { RTMClient } from 'agora-rtm';
import type { SessionBootstrap, AgentUiState } from '@/lib/client-types';
import { useRepRoarStore } from '@/lib/store';
import { subscribeSessionEvents } from '@/lib/sse';
import { toTurns, type RawTranscriptItem } from '@/lib/transcript';
import { usePersonaTheme } from '@/lib/theme';
import { TopBar } from './TopBar';
import { RepCounter } from './RepCounter';
import { VoiceOrb } from './VoiceOrb';
import { TempoGauge } from './TempoGauge';
import { FormGauge } from './FormGauge';
import { StreakFlame } from './StreakFlame';
import { TranscriptStream } from './TranscriptStream';
import { ThemeWipe } from './ThemeWipe';
import { ConnectingOverlay } from './overlays/ConnectingOverlay';
import { PauseBanner } from './overlays/PauseBanner';
import { OfflineBanner } from './overlays/OfflineBanner';
import { ErrorToast } from './overlays/ErrorToast';
import { isMilestoneRep } from '@/lib/orb-physics';

/** UID the ConvoAI agent joins as — must match server/agora/agent.ts. */
const AGENT_UID = '123456';

type AgoraRtcWithParameters = typeof AgoraRTC & {
  setParameter?: (key: string, value: unknown) => void;
};

/**
 * Browser-only RTC provider wrapper (quickstart LandingPage pattern): the
 * client is created once per mount inside useRef — StrictMode's simulated
 * unmount/remount reuses the same instance (useMemo would create two).
 * Dynamically imported with ssr:false so the Agora SDK never runs on the server.
 */
export const WorkoutAgoraProvider = dynamic(
  async () => {
    const { AgoraRTCProvider, default: AgoraRTC } = await import('agora-rtc-react');
    return {
      default: function WorkoutAgoraProviders({ children }: { children: React.ReactNode }) {
        const clientRef = useRef<ReturnType<typeof AgoraRTC.createClient> | null>(null);
        if (!clientRef.current) {
          clientRef.current = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
        }
        return <AgoraRTCProvider client={clientRef.current}>{children}</AgoraRTCProvider>;
      },
    };
  },
  { ssr: false },
);

/**
 * Live workout session (S3). Mirrors components/ConversationComponent.tsx in
 * the proven quickstart baseline:
 *   - isReady StrictMode guard delays useJoin / mic track / toolkit init
 *   - useJoin / useLocalMicrophoneTrack / usePublish own the RTC lifecycle —
 *     this file never calls client.leave() or track.close()
 *   - AgoraVoiceAI.init runs exactly once (isReady && joinSuccess && RTM ready)
 *   - uid "0" transcript sentinel is remapped to the real RTC uid
 * Rep events arrive via SSE (device → telemetry hub), never via RTC; the
 * store updates drive every counter, the toolkit drives orb/listening state.
 */
export function WorkoutSession({
  bootstrap,
  onSessionEnded,
}: {
  bootstrap: SessionBootstrap;
  onSessionEnded: () => void;
}) {
  const client = useRTCClient();
  const remoteUsers = useRemoteUsers();
  const [isEnabled, setIsEnabled] = useState(true);
  const [rtmClient, setRtmClient] = useState<RTMClient | null>(null);
  const [connectElapsedMs, setConnectElapsedMs] = useState(0);

  const personaId = useRepRoarStore((s) => s.personaId);
  const paused = useRepRoarStore((s) => s.paused);
  const connection = useRepRoarStore((s) => s.connection);
  const agentState = useRepRoarStore((s) => s.agentState);
  const agentConnected = useRepRoarStore((s) => s.agentConnected);
  const milestoneCount = useRepRoarStore((s) =>
    isMilestoneRep(s.reps) ? s.reps : Math.floor(s.reps / 5) * 5,
  );
  usePersonaTheme(personaId);

  // StrictMode guard (quickstart pattern): delay the ready flag until after
  // the fake-unmount cycle completes, so useJoin joins exactly once and the
  // mic track is created once (a second track would close the first and gap audio).
  const [isReady, setIsReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const id = setTimeout(() => {
      if (!cancelled) setIsReady(true);
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(id);
      setIsReady(false);
    };
  }, []);

  const { isConnected: joinSuccess } = useJoin(
    {
      appid: process.env.NEXT_PUBLIC_AGORA_APP_ID!,
      channel: bootstrap.channel,
      token: bootstrap.token,
      uid: parseInt(bootstrap.uid, 10),
    },
    isReady,
  );

  // Mic track only after the StrictMode fake-unmount (isReady). Do NOT tie
  // track lifetime to mute state — mute uses track.setEnabled() only.
  const { localMicrophoneTrack } = useLocalMicrophoneTrack(isReady);
  usePublish([localMicrophoneTrack]);

  // ENABLE_AUDIO_PTS must be set before publishing audio for transcript timing.
  useEffect(() => {
    if (!client) return;
    try {
      (AgoraRTC as AgoraRtcWithParameters).setParameter?.('ENABLE_AUDIO_PTS', true);
    } catch (error) {
      console.warn('Could not set ENABLE_AUDIO_PTS:', error);
    }
  }, [client]);

  // --- RTM login BEFORE the toolkit init (identity = uid minted by the API) ---
  // Gated by isReady like useJoin/useLocalMicrophoneTrack: StrictMode's fake
  // unmount clears the timer, so the async login body runs exactly once —
  // without the gate, mount #2 logs in the same uid while mount #1's login is
  // still in flight and the platform rejects it with RtmUnavailableError -10027.
  useEffect(() => {
    if (!isReady) return;
    let cancelled = false;
    let rtm: RTMClient | null = null;
    (async () => {
      try {
        const { default: AgoraRTM } = await import('agora-rtm');
        rtm = new AgoraRTM.RTM(
          process.env.NEXT_PUBLIC_AGORA_APP_ID!,
          bootstrap.uid,
        ) as RTMClient;
        await rtm.login({ token: bootstrap.token });
        await rtm.subscribe(bootstrap.channel);
        if (!cancelled) {
          setRtmClient(rtm);
        } else {
          await rtm.logout().catch(() => {});
        }
      } catch (error) {
        if (!cancelled) {
          console.error('[RTM] login failed:', error);
          useRepRoarStore.getState().reportError('Signaling channel failed to open.');
        }
      }
    })();
    return () => {
      cancelled = true;
      // RTM is owned here — we log it out here (reverse-order cleanup).
      rtm?.logout().catch((err) => console.error('[RTM] logout error:', err));
      setRtmClient(null);
    };
  }, [isReady, bootstrap.uid, bootstrap.token, bootstrap.channel]);

  // --- AgoraVoiceAI: init exactly once when channel + RTM are both ready ---
  useEffect(() => {
    if (!isReady || !joinSuccess || !rtmClient || !client) return;

    let cancelled = false;

    (async () => {
      try {
        const ai = await AgoraVoiceAI.init({
          rtcEngine: client,
          rtmEngine: rtmClient,
          renderMode: TranscriptHelperMode.TEXT,
          enableLog: true,
        });

        if (cancelled) {
          try {
            if (AgoraVoiceAI.getInstance() === ai) {
              ai.unsubscribe();
              ai.destroy();
            }
          } catch {}
          return;
        }

        // Toolkit drives orb/listening state + transcript (replace semantics).
        ai.on(AgoraVoiceAIEvents.TRANSCRIPT_UPDATED, (t: RawTranscriptItem[]) => {
          // uid "0" is the local-user sentinel → remap to the real RTC uid.
          useRepRoarStore.getState().replaceTranscript(toTurns(t, String(client.uid ?? bootstrap.uid), AGENT_UID));
        });
        ai.on(AgoraVoiceAIEvents.AGENT_STATE_CHANGED, (_: unknown, event: { state: string }) => {
          const state = (event.state === 'silent' ? 'idle' : event.state) as AgentUiState;
          useRepRoarStore.getState().setAgentState(state);
        });
        ai.on(AgoraVoiceAIEvents.AGENT_METRICS, (_: unknown, metrics: AgentMetric) => {
          useRepRoarStore.getState().pushMetric(JSON.stringify(metrics));
        });
        ai.on(AgoraVoiceAIEvents.MESSAGE_ERROR, (_: unknown, error: { message?: string }) => {
          useRepRoarStore.getState().reportError(error.message ?? 'Agent channel error.');
        });
        ai.on(
          AgoraVoiceAIEvents.AGENT_ERROR,
          (_: unknown, error: { message?: string; type?: string }) => {
            useRepRoarStore
              .getState()
              .reportError(error.message ? `${error.type}: ${error.message}` : 'Agent error.');
          },
        );

        // subscribeMessage binds the toolkit to RTC stream messages + RTM payloads.
        ai.subscribeMessage(bootstrap.channel);
      } catch (error) {
        if (!cancelled) {
          console.error('[AgoraVoiceAI] init failed:', error);
          useRepRoarStore.getState().reportError('Coach link failed to initialize.');
        }
      }
    })();

    return () => {
      cancelled = true;
      try {
        const ai = AgoraVoiceAI.getInstance();
        if (ai) {
          ai.unsubscribe();
          ai.destroy();
        }
      } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, joinSuccess, rtmClient, client]);

  // --- SSE: rep events / device telemetry / state snapshots → store ---
  useEffect(() => {
    const sub = subscribeSessionEvents(bootstrap.sessionId, {
      onRep: (rep) => useRepRoarStore.getState().applyRepEvent(rep),
      onDevice: (event) => useRepRoarStore.getState().applyDeviceEvent(event),
      onState: (snapshot) => useRepRoarStore.getState().applySnapshot(snapshot),
    });
    return () => sub.close();
  }, [bootstrap.sessionId]);

  // --- Agent presence → store (mirrors quickstart remoteUsers sync) ---
  const agentUser = useMemo(
    () => remoteUsers.find((u) => String(u.uid) === AGENT_UID),
    [remoteUsers],
  );
  useEffect(() => {
    useRepRoarStore.getState().setAgentConnected(Boolean(agentUser));
  }, [agentUser]);

  useClientEvent(client, 'user-joined', (user) => {
    if (String(user.uid) === AGENT_UID) useRepRoarStore.getState().setAgentConnected(true);
  });
  useClientEvent(client, 'user-left', (user) => {
    if (String(user.uid) === AGENT_UID) useRepRoarStore.getState().setAgentConnected(false);
  });

  // RTC transport problems surface in the connection glyph (telemetry is primary).
  useClientEvent(client, 'connection-state-change', (curState) => {
    if (curState === 'DISCONNECTED' || curState === 'DISCONNECTING') {
      useRepRoarStore.getState().setConnection('offline');
    } else if (curState === 'RECONNECTING' || curState === 'CONNECTING') {
      const { connection: c } = useRepRoarStore.getState();
      if (c === 'healthy') useRepRoarStore.getState().setConnection('degraded');
    }
  });

  // --- Audio levels for the orb + background (0..1) ---
  const agentLevel = useVolumeLevel(agentUser?.audioTrack);
  const micLevel = useVolumeLevel(localMicrophoneTrack ?? undefined);

  // --- Connecting overlay clock ---
  useEffect(() => {
    if (agentConnected) return;
    const start = Date.now();
    const id = setInterval(() => setConnectElapsedMs(Date.now() - start), 250);
    return () => clearInterval(id);
  }, [agentConnected]);

  // Mute via track.setEnabled() only — usePublish owns publish state.
  const handleMicToggle = useCallback(async () => {
    const next = !isEnabled;
    const track = localMicrophoneTrack;
    if (!track) {
      setIsEnabled(next);
      return;
    }
    try {
      await track.setEnabled(next);
      setIsEnabled(next);
    } catch (error) {
      console.error('Failed to toggle microphone:', error);
    }
  }, [isEnabled, localMicrophoneTrack]);

  // --- End set: stop via backend, then let unmount run reverse-order cleanup ---
  const handleEndSet = useCallback(async () => {
    try {
      const res = await fetch('/api/session/stop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: bootstrap.sessionId }),
      });
      if (!res.ok) throw new Error(await res.text());
    } catch (error) {
      console.error('Failed to stop session:', error);
    } finally {
      // Unmount order handles the rest: toolkit destroy + RTM logout (effect
      // cleanups), channel leave (useJoin unmount). Then show results.
      useRepRoarStore.getState().endSession();
      onSessionEnded();
    }
  }, [bootstrap.sessionId, onSessionEnded]);

  const backgroundRef = useRef<HTMLCanvasElement>(null);

  return (
    <div className="relative flex h-dvh min-h-screen flex-col overflow-hidden">
      {/* §7 audio-reactive background — drawn by VoiceOrb's single rAF loop */}
      <canvas
        ref={backgroundRef}
        aria-hidden
        className="fixed inset-0 -z-10 h-full w-full"
        data-testid="background-canvas"
      />

      <ThemeWipe />
      <OfflineBanner />
      <PauseBanner />
      <ErrorToast />

      <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-3 p-3 md:p-4">
        <TopBar
          agentLevel={agentLevel}
          micEnabled={isEnabled}
          onToggleMic={() => void handleMicToggle()}
          onEndSet={() => void handleEndSet()}
        />

        {/* §5 grid: left 22% counter · center 44% orb · right 22% gauges */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 min-[900px]:grid-cols-[22%_minmax(0,1fr)_22%]">
          <section
            aria-label="Rep counter"
            className={`rounded-panel border border-white/5 bg-panel/50 backdrop-blur transition-opacity ${
              paused ? 'opacity-50' : ''
            }`}
          >
            <RepCounter />
          </section>

          <section
            aria-label="Coach voice orb"
            className={`relative min-h-[40vh] overflow-hidden rounded-panel border border-white/5 bg-panel/30 backdrop-blur transition-opacity ${
              paused ? 'opacity-60' : ''
            }`}
          >
            <VoiceOrb
              personaId={personaId}
              agentState={agentState}
              agentLevel={agentLevel}
              micLevel={micLevel}
              connection={connection}
              paused={paused}
              milestoneCount={milestoneCount}
              backgroundRef={backgroundRef}
            />
            {/* Hidden RemoteUser renders play the agent's audio track. */}
            {remoteUsers.map((user) => (
              <div key={String(user.uid)} className="hidden">
                <RemoteUser user={user} />
              </div>
            ))}
          </section>

          <section
            aria-label="Workout gauges"
            className="flex min-h-0 flex-row items-center justify-around gap-2 rounded-panel border border-white/5 bg-panel/50 px-2 py-3 backdrop-blur min-[900px]:flex-col min-[900px]:justify-center"
          >
            <FormGauge />
            <TempoGauge />
            <StreakFlame />
          </section>
        </div>

        <section
          aria-label="Live transcript"
          className="rounded-panel border border-white/5 bg-panel/50 px-4 pb-3 pt-2 backdrop-blur"
        >
          <TranscriptStream />
        </section>
      </div>

      <ConnectingOverlay elapsedMs={connectElapsedMs} agentConnected={agentConnected} />
    </div>
  );
}
