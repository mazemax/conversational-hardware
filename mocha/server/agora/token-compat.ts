/**
 * Compatibility shim — agora-agents ↔ agora-token signature drift.
 *
 * agora-agents@2.9 calls `ConvoAITokenBuilder.buildToken` with the 12-arg
 * long form `(appId, cert, channel, account, role, tokenExpire, joinExpire,
 * pubAudioExpire, pubVideoExpire, pubDataExpire, rtmUserId, rtmExpire)`, but
 * the hoisted agora-token@2.0.7 declares the 6-arg form
 * `(appId, cert, channel, account, tokenExpire = 86400, privilegeExpire = 0)`.
 * JavaScript drops the extra args, so `tokenExpire` binds to
 * `RtcTokenBuilder2.Role.PUBLISHER` — the number 1 — and every ConvoAI REST
 * token the SDK mints expires ONE SECOND after issue. Each REST call races
 * its own expiry: fast calls pass, slow ones 401 "Token is expired" (observed
 * live: first session started fine, the next failed its status poll).
 *
 * The SDK's argument order matches `buildTokenWithPrivilege` exactly, so the
 * shim forwards long-form calls there and leaves the documented 6-arg form
 * untouched. Imported for side effects before any AgoraClient use.
 */
import { ConvoAITokenBuilder } from 'agora-token';

type BuildToken = typeof ConvoAITokenBuilder.buildToken;
type LongForm = (
  appId: string,
  appCertificate: string,
  channelName: string,
  account: string,
  role: number,
  tokenExpire: number,
  joinChannelPrivilegeExpire: number,
  pubAudioPrivilegeExpire: number,
  pubVideoPrivilegeExpire: number,
  pubDataStreamPrivilegeExpire: number,
  rtmUserId: string,
  rtmTokenExpire: number,
) => string;

const original = ConvoAITokenBuilder.buildToken;
const longForm = ConvoAITokenBuilder.buildTokenWithPrivilege as unknown as LongForm;

ConvoAITokenBuilder.buildToken = function patchedBuildToken(
  this: typeof ConvoAITokenBuilder,
  ...args: Parameters<LongForm>
) {
  if (args.length >= 11) {
    return longForm(...args);
  }
  return original.apply(
    this,
    args as unknown as Parameters<BuildToken>,
  );
} as BuildToken;
