/**
 * A/B probe: start an agent via the ORIGINAL quickstart's invite route (no
 * browser joins) and watch the platform status. Compare with reproar's
 * agent-probe trajectory. Run: pnpm dlx tsx scripts/quickstart-ab-probe.mts
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { RtcTokenBuilder, RtcRole } = require('agora-token') as typeof import('agora-token');

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n')
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => {
      const i = l.indexOf('=');
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
);
const APP_ID = env.NEXT_PUBLIC_AGORA_APP_ID;
const APP_CERT = env.NEXT_AGORA_APP_CERTIFICATE;
const BASE = process.env.QUICKSTART_URL ?? 'http://localhost:3001';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const channel = `ai-conversation-abprobe-${Date.now()}`;
  const res = await fetch(`${BASE}/api/invite-agent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requester_id: '7654321', channel_name: channel }),
  });
  const body = await res.json();
  if (!body.agent_id) throw new Error(`invite failed: ${JSON.stringify(body)}`);
  console.log(`channel=${channel} agent=${body.agent_id}`);

  const t0 = Date.now();
  let last = '';
  for (let i = 0; i < 7; i++) {
    const expire = Math.floor(Date.now() / 1000) + 300;
    const token = RtcTokenBuilder.buildTokenWithRtm(
      APP_ID, APP_CERT, `abprobe-${body.agent_id.slice(0, 8)}`, '0',
      RtcRole.PUBLISHER, expire, expire,
    );
    const s = await fetch(
      `https://api.agora.io/api/conversational-ai-agent/v2/projects/${APP_ID}/agents/${body.agent_id}`,
      { headers: { Authorization: `agora token=${token}` } },
    ).then((r) => r.json()).catch(() => ({}));
    const mark = JSON.stringify(s);
    if (mark !== last) {
      console.log(`t=${((Date.now() - t0) / 1000).toFixed(0)}s`, mark);
      last = mark;
    }
    await sleep(2000);
  }

  await fetch(`${BASE}/api/stop-conversation`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ agent_id: body.agent_id }),
  }).catch(() => {});
  console.log('stopped');
}

main().catch((e) => { console.error('AB PROBE FAILED:', e.message); process.exit(1); });
