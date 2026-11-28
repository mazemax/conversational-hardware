/**
 * Diagnostic: observe the ConvoAI agent lifecycle for a RepRoar session.
 * Starts a session via the app API, polls platform agent status every 2s,
 * fires a rep-5 milestone via telemetry, and reports what the platform says.
 * Never prints credentials. Run: pnpm dlx tsx scripts/agent-probe.mts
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
const BASE = process.env.REPROAR_URL ?? 'http://localhost:3000';

type AgentStatus = { code?: number; status?: string; detail?: string; reason?: string };

async function platformStatus(agentId: string): Promise<AgentStatus> {
  const expire = Math.floor(Date.now() / 1000) + 300;
  const token = RtcTokenBuilder.buildTokenWithRtm(
    APP_ID, APP_CERT, `reproroar-probe-${agentId.slice(0, 8)}`, '0',
    RtcRole.PUBLISHER, expire, expire,
  );
  const res = await fetch(
    `https://api.agora.io/api/conversational-ai-agent/v2/projects/${APP_ID}/agents/${agentId}`,
    { headers: { Authorization: `agora token=${token}` } },
  );
  return (await res.json().catch(() => ({}))) as AgentStatus;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const start = await fetch(`${BASE}/api/session/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ personaId: 'sergeant', exercise: 'squat', goal: 10 }),
  });
  const bundle = await start.json();
  if (!bundle.agentId) throw new Error(`start failed: ${JSON.stringify(bundle)}`);
  const { sessionId, agentId } = bundle;
  console.log(`session=${sessionId} agent=${agentId}`);

  const t0 = Date.now();
  const saw: (string | number)[] = [];
  let lastMark = '';
  for (let i = 0; i < 8; i++) {
    const s = await platformStatus(agentId);
    const mark = s.status ?? s.code ?? `${s.reason}:${s.detail}`;
    saw.push(mark);
    if (String(mark) !== lastMark) {
      // dump the full payload on every transition — platform may include failure reason
      console.log(`t=${((Date.now() - t0) / 1000).toFixed(0)}s agent ->`, JSON.stringify(s));
      lastMark = String(mark);
    }
    if (i === 2) {
      // fire 5 reps to trigger the milestone speak
      for (let r = 1; r <= 5; r++) {
        await fetch(`${BASE}/api/telemetry`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId, type: 'rep', exercise: 'squat', count: r,
            tempoMs: r === 1 ? 0 : 2000, rom: 0.85, ts: Date.now(),
          }),
        });
        await sleep(120);
      }
      console.log('t=…s fired 5 reps (milestone trigger armed)');
    }
    await sleep(2000);
  }

  await fetch(`${BASE}/api/session/stop`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId }),
  }).catch(() => {});
  console.log('trajectory:', saw.join(' -> '));
}

main().catch((e) => { console.error('PROBE FAILED:', e.message); process.exit(1); });
