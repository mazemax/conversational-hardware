/**
 * Transcript normalization — adapted from the proven quickstart baseline
 * (quickstart-nextjs/lib/conversation.ts), reshaped to produce the
 * dashboard's TranscriptTurn items.
 *
 * Toolkit semantics preserved:
 *   - TRANSCRIPT_UPDATED carries the FULL array each time (replace, never append)
 *   - uid "0" is the sentinel for local-user speech → remap to the real RTC uid
 *   - INTERRUPTED turns are kept (an interrupted first turn would otherwise
 *     vanish from the history)
 */

import {
  TurnStatus,
  type AgentTranscription,
  type TranscriptHelperItem,
  type UserTranscription,
} from 'agora-agent-client-toolkit';
import type { TranscriptTurn } from '@/lib/client-types';

export type RawTranscriptItem = TranscriptHelperItem<
  Partial<UserTranscription | AgentTranscription>
>;

/** Fixes compacted punctuation ("Hello.World" → "Hello. World"). */
export function normalizeTranscriptSpacing(text: string): string {
  return text
    .replace(/([.!?])([A-Za-z])/g, '$1 $2')
    .replace(/,([A-Za-z])/g, ', $1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Map one toolkit item to a dashboard turn. `agentUid` is the RTC uid the
 * ConvoAI agent joins as (server/agora/agent.ts → '123456'); everything that
 * is not the agent is user speech.
 */
export function toTurn(item: RawTranscriptItem, agentUid: string): TranscriptTurn {
  const status =
    item.status === TurnStatus.IN_PROGRESS
      ? 'in-progress'
      : item.status === TurnStatus.INTERRUPTED
        ? 'interrupted'
        : 'done';
  return {
    turnId: item.turn_id,
    role: String(item.uid) === agentUid ? 'agent' : 'user',
    text: normalizeTranscriptSpacing(typeof item.text === 'string' ? item.text : ''),
    status,
  };
}

/**
 * Replace-normalize a full toolkit transcript into dashboard turns.
 * The uid "0" → localUid remap happens before role assignment so user speech
 * never renders on the agent's side.
 */
export function toTurns(items: RawTranscriptItem[], localUid: string, agentUid: string): TranscriptTurn[] {
  return items.map((item) =>
    toTurn(
      {
        ...item,
        uid: item.uid === '0' ? localUid : item.uid,
        text:
          typeof item.text === 'string' ? normalizeTranscriptSpacing(item.text) : item.text,
      },
      agentUid,
    ),
  );
}
