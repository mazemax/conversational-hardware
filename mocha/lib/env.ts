/**
 * Server-side Agora credential access.
 *
 * The Agora CLI (`agora project env write .env.local`) writes Next.js-flavoured
 * names (`NEXT_PUBLIC_AGORA_APP_ID` / `NEXT_AGORA_APP_CERTIFICATE`) while the
 * server code and `.env.example` use the standard names (`AGORA_APP_ID` /
 * `AGORA_APP_CERTIFICATE`). These helpers accept either.
 *
 * Server-only: never import from client components.
 */

export function getAgoraAppId(): string {
  const appId =
    process.env.AGORA_APP_ID ?? process.env.NEXT_PUBLIC_AGORA_APP_ID;
  if (!appId) {
    throw new Error(
      "Missing Agora App ID: set AGORA_APP_ID or NEXT_PUBLIC_AGORA_APP_ID in .env.local",
    );
  }
  return appId;
}

export function getAgoraAppCertificate(): string {
  const certificate =
    process.env.AGORA_APP_CERTIFICATE ?? process.env.NEXT_AGORA_APP_CERTIFICATE;
  if (!certificate) {
    throw new Error(
      "Missing Agora App Certificate: set AGORA_APP_CERTIFICATE or NEXT_AGORA_APP_CERTIFICATE in .env.local",
    );
  }
  return certificate;
}
