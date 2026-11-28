/**
 * Token minting — shape copied from quickstart-nextjs/app/api/generate-agora-token/route.ts
 * (RtcTokenBuilder.buildTokenWithRtm, 3600s expiry, same uid/channel defaults).
 */
import { RtcTokenBuilder, RtcRole } from 'agora-token';

const EXPIRATION_TIME_IN_SECONDS = 3600;

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export function requireAgoraCredentials(): {
  appId: string;
  appCertificate: string;
} {
  return {
    appId: requireEnv('NEXT_PUBLIC_AGORA_APP_ID'),
    appCertificate: requireEnv('NEXT_AGORA_APP_CERTIFICATE'),
  };
}

/** reproroar-{ts}-{rand}, matching the quickstart's channel naming scheme. */
export function generateChannelName(): string {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  return `reproroar-${timestamp}-${random}`;
}

/** Random uid in [1000, 9999000), matching the quickstart's uid default. */
export function generateUid(): number {
  return Math.floor(Math.random() * 9_999_000) + 1000;
}

export interface ClientTokenBundle {
  token: string;
  uid: string;
  channel: string;
}

export function buildClientToken(options?: {
  uid?: number;
  channel?: string;
  ttlSeconds?: number;
}): ClientTokenBundle {
  const { appId, appCertificate } = requireAgoraCredentials();
  const uid = options?.uid ?? generateUid();
  const channel = options?.channel ?? generateChannelName();
  const expirationTime =
    Math.floor(Date.now() / 1000) +
    (options?.ttlSeconds ?? EXPIRATION_TIME_IN_SECONDS);

  // RTC + RTM token — a standard RTC-only token does not grant RTM access.
  const token = RtcTokenBuilder.buildTokenWithRtm(
    appId,
    appCertificate,
    channel,
    uid.toString(),
    RtcRole.PUBLISHER,
    expirationTime,
    expirationTime,
  );

  return { token, uid: uid.toString(), channel };
}
