"use client";

import { useEffect, useRef, useState } from "react";
import AgoraRTC, {
  AgoraRTCProvider,
  RemoteUser,
  useClientEvent,
  useJoin,
  useLocalMicrophoneTrack,
  usePublish,
  useRTCClient,
  useRemoteUsers,
} from "agora-rtc-react";
import {
  AgoraVoiceAI,
  AgoraVoiceAIEvents,
  MessageType,
  TranscriptHelperMode,
  TurnStatus,
  type AgentState,
  type AgentTranscription,
  type TranscriptHelperItem,
  type UserTranscription,
} from "agora-agent-client-toolkit";
import type { RTMClient } from "agora-rtm";
import { useMochaStore, type Turn } from "@/lib/store";
import type { AgentStateName, StartSessionResponse } from "@/lib/types";

/**
 * Voice pipeline for a started session: joins RTC, publishes the mic,
 * subscribes the agent's audio, logs into RTM and initializes AgoraVoiceAI.
 * Adapted from the proven quickstart wiring (see quickstart-nextjs/AGENTS.md):
 *
 * - RTC client created lazily once per mounted instance (StrictMode-safe:
 *   state survives the fake unmount, so hooks see one stable client).
 * - `isReady` setTimeout(0) guard: useJoin / useLocalMicrophoneTrack fire once.
 * - Hook ownership: useJoin owns client.leave(), useLocalMicrophoneTrack owns
 *   the track, usePublish owns publish state (mute via track.setEnabled only).
 * - RTM login identity === rtmToken subject (`rtmUserId` from the session).
 * - AgoraVoiceAI init gated on isReady && joinSuccess && rtmReady.
 * - Transcript uid "0" sentinel remapped to the local uid; INTERRUPTED turns
 *   kept; agent state piped into the store.
 *
 * Import with `next/dynamic` + `ssr: false` — agora-rtc-react is browser-only.
 */

const APP_ID = process.env.NEXT_PUBLIC_AGORA_APP_ID!;

function mapAgentState(state: AgentState): AgentStateName {
  switch (state) {
    case "listening":
      return "listening";
    case "thinking":
      return "thinking";
    case "speaking":
      return "speaking";
    case "idle":
    case "silent":
    default:
      return "idle";
  }
}

/** Fixes compacted punctuation from TTS/ASR providers ("Hello.World"). */
function normalizeSpacing(text: string): string {
  return text
    .replace(/([.!?])([A-Za-z])/g, "$1 $2")
    .replace(/,([A-Za-z])/g, ", $1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function mapTurns(
  items: TranscriptHelperItem<Partial<UserTranscription | AgentTranscription>>[],
  localUid: number,
): Turn[] {
  return items
    .map((item) => {
      // Role comes from the transcription metadata, not the uid: the agent's
      // RTC uid is "0" (AGENT_RTC_UID), which collides with the toolkit's
      // uid-"0" sentinel for local-user speech — uid alone misclassifies
      // every agent line as the participant's.
      const metaObject = item.metadata?.object;
      const role: Turn["role"] =
        metaObject === MessageType.USER_TRANSCRIPTION
          ? "user"
          : metaObject === MessageType.AGENT_TRANSCRIPTION
            ? "agent"
            : item.uid === String(localUid)
              ? "user"
              : "agent";
      const status =
        item.status === TurnStatus.IN_PROGRESS
          ? ("in_progress" as const)
          : item.status === TurnStatus.INTERRUPTED
            ? ("interrupted" as const)
            : ("end" as const);
      return {
        id: `${role}-${item.turn_id}`,
        role,
        text: typeof item.text === "string" ? normalizeSpacing(item.text) : "",
        status,
        ts: item._time > 1e12 ? item._time : item._time * 1000,
      };
    })
    .filter((turn) => turn.text.length > 0);
}

function VoiceSessionInner({ session }: { session: StartSessionResponse }) {
  const client = useRTCClient();
  const remoteUsers = useRemoteUsers();
  const setTurns = useMochaStore((s) => s.setTurns);
  const setAgentState = useMochaStore((s) => s.setAgentState);
  const setSpeakingLevel = useMochaStore((s) => s.setSpeakingLevel);
  const setMicLevel = useMochaStore((s) => s.setMicLevel);
  const muted = useMochaStore((s) => s.muted);

  // StrictMode guard: delay readiness until after the fake-unmount cycle, so
  // useJoin and useLocalMicrophoneTrack each initialize exactly once.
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
      appid: APP_ID,
      channel: session.channel,
      token: session.rtcToken,
      uid: session.uid,
    },
    isReady,
  );

  const { localMicrophoneTrack } = useLocalMicrophoneTrack(isReady);

  // ENABLE_AUDIO_PTS must be set before publishing for transcript timing.
  useEffect(() => {
    if (!client) return;
    try {
      (
        AgoraRTC as typeof AgoraRTC & {
          setParameter?: (key: string, value: unknown) => void;
        }
      ).setParameter?.("ENABLE_AUDIO_PTS", true);
    } catch (error) {
      console.warn("Could not set ENABLE_AUDIO_PTS:", error);
    }
  }, [client]);

  // RTM: login identity must equal the RTM token subject (rtmUserId).
  const rtmRef = useRef<RTMClient | null>(null);
  const [rtmReady, setRtmReady] = useState(false);
  useEffect(() => {
    if (!isReady) return;
    let cancelled = false;

    (async () => {
      const { default: AgoraRTM } = await import("agora-rtm");
      const rtm: RTMClient = new AgoraRTM.RTM(APP_ID, session.rtmUserId);
      await rtm.login({ token: session.rtmToken });
      await rtm.subscribe(session.channel);
      if (cancelled) {
        // StrictMode fake mount — tear down the orphaned login.
        await rtm.logout().catch(() => {});
        return;
      }
      rtmRef.current = rtm;
      setRtmReady(true);
    })().catch((error) => {
      if (!cancelled) console.error("[VoiceSession] RTM setup failed:", error);
    });

    return () => {
      cancelled = true;
      setRtmReady(false);
      rtmRef.current?.logout().catch((error) => {
        console.error("[VoiceSession] RTM logout error:", error);
      });
      rtmRef.current = null;
    };
  }, [isReady, session]);

  // AgoraVoiceAI: gated so init() is called exactly once on the real mount.
  useEffect(() => {
    const rtm = rtmRef.current;
    if (!isReady || !joinSuccess || !rtmReady || !rtm) return;

    let cancelled = false;

    (async () => {
      try {
        const ai = await AgoraVoiceAI.init({
          rtcEngine: client,
          rtmEngine: rtm,
          renderMode: TranscriptHelperMode.TEXT,
          enableLog: false,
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

        ai.on(AgoraVoiceAIEvents.TRANSCRIPT_UPDATED, (transcript) => {
          setTurns(mapTurns(transcript, session.uid));
        });
        ai.on(AgoraVoiceAIEvents.AGENT_STATE_CHANGED, (_, event) => {
          setAgentState(mapAgentState(event.state));
        });
        ai.subscribeMessage(session.channel);
      } catch (error) {
        if (!cancelled) {
          console.error("[VoiceSession] AgoraVoiceAI init failed:", error);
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
  }, [isReady, joinSuccess, rtmReady]);

  // Publish local mic once the track exists; usePublish waits for connection.
  usePublish([localMicrophoneTrack]);

  // Mute = track.setEnabled only; usePublish owns publish state.
  useEffect(() => {
    if (!localMicrophoneTrack) return;
    localMicrophoneTrack.setEnabled(!muted).catch((error) => {
      console.error("[VoiceSession] mic setEnabled failed:", error);
    });
  }, [localMicrophoneTrack, muted]);

  // Real loudness for Mocha's body: local mic → ripples, agent track → jaw.
  useEffect(() => {
    const id = setInterval(() => {
      try {
        const mic = localMicrophoneTrack?.getVolumeLevel() ?? 0;
        setMicLevel(mic);
        const agentUser = remoteUsers.find(
          (user) => user.uid.toString() !== String(session.uid),
        );
        const speaking = agentUser?.audioTrack?.getVolumeLevel() ?? 0;
        setSpeakingLevel(speaking);
      } catch {
        /* track mid-teardown — keep last levels */
      }
    }, 100);
    return () => clearInterval(id);
  }, [localMicrophoneTrack, remoteUsers, session.uid, setMicLevel, setSpeakingLevel]);

  // Surface RTC drops as the error pose on Mocha + a reconnecting hint.
  useClientEvent(client, "connection-state-change", (curState) => {
    if (curState === "RECONNECTING") {
      useMochaStore.getState().setConnection("reconnecting");
    }
  });

  return (
    <div className="hidden" aria-hidden>
      {remoteUsers.map((user) => (
        <RemoteUser key={user.uid} user={user} />
      ))}
    </div>
  );
}

export default function VoiceSession({
  session,
}: {
  session: StartSessionResponse;
}) {
  // Lazy useState: the client is created once per mounted instance and
  // survives StrictMode's fake unmount (state is preserved across it).
  const [client] = useState(() =>
    AgoraRTC.createClient({ mode: "rtc", codec: "vp8" }),
  );
  return (
    <AgoraRTCProvider client={client}>
      <VoiceSessionInner session={session} />
    </AgoraRTCProvider>
  );
}
