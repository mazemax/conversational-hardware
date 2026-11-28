/**
 * Token minting — shape copied from
 * quickstart-nextjs/app/api/generate-agora-token/route.ts
 * (RtcTokenBuilder.buildTokenWithRtm: one token carrying both RTC and RTM
 * privileges; an RTC-only token does not grant RTM access).
 *
 * Credentials come from lib/env.ts (server-only; accepts both the standard
 * and the Next.js-flavoured env names the Agora CLI writes).
 */
import { randomUUID } from 'crypto';
import { RtcTokenBuilder, RtcRole } from 'agora-token';
import { CHANNEL_PREFIX } from '@/lib/constants';
import { getAgoraAppCertificate, getAgoraAppId } from '@/lib/env';

const EXPIRATION_TIME_IN_SECONDS = 3600;

/** mocha-quest-{uuid8} — unique per session, dodges channel collisions. */
export function generateChannelName(): string {
  return `${CHANNEL_PREFIX}${randomUUID().slice(0, 8)}`;
}

/** Random numeric uid in [1000, 9999000), matching the quickstart default. */
export function generateUid(): number {
  return Math.floor(Math.random() * 9_999_000) + 1000;
}

export interface ClientTokenBundle {
  /** Single RTC+RTM token; the client uses it for both RTC join and RTM login. */
  token: string;
  uid: number;
  channel: string;
  /** RTM identity — must equal the token subject. */
  rtmUserId: string;
}

export function buildClientToken(options: {
  channel: string;
  uid: number;
  ttlSeconds?: number;
}): ClientTokenBundle {
  const appId = getAgoraAppId();
  const appCertificate = getAgoraAppCertificate();
  const expirationTime =
    Math.floor(Date.now() / 1000) +
    (options.ttlSeconds ?? EXPIRATION_TIME_IN_SECONDS);
  const rtmUserId = options.uid.toString();

  const token = RtcTokenBuilder.buildTokenWithRtm(
    appId,
    appCertificate,
    options.channel,
    rtmUserId,
    RtcRole.PUBLISHER,
    expirationTime,
    expirationTime,
  );

  return { token: assertTokenBuilt(token), uid: options.uid, channel: options.channel, rtmUserId };
}

/**
 * Channel token for the agent's own RTC identity. The agora-agents SDK can
 * auto-generate this from the app certificate, but minting it explicitly
 * keeps token auth (never Basic) visible and testable on our side.
 */
export function buildAgentToken(options: {
  channel: string;
  agentUid: string;
  ttlSeconds?: number;
}): string {
  const appId = getAgoraAppId();
  const appCertificate = getAgoraAppCertificate();
  const expirationTime =
    Math.floor(Date.now() / 1000) +
    (options.ttlSeconds ?? EXPIRATION_TIME_IN_SECONDS);

  const token = RtcTokenBuilder.buildTokenWithRtm(
    appId,
    appCertificate,
    options.channel,
    options.agentUid,
    RtcRole.PUBLISHER,
    expirationTime,
    expirationTime,
  );
  return assertTokenBuilt(token);
}

/**
 * agora-token silently returns '' when the appId/certificate aren't
 * 32-hex-char strings — fail loudly at mint time instead of at RTC join.
 */
export function assertTokenBuilt(token: string): string {
  if (!token) {
    throw new Error(
      'Failed to build Agora token — check AGORA_APP_ID / AGORA_APP_CERTIFICATE format',
    );
  }
  return token;
}
