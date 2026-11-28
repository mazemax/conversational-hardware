# RepRoar — AI Voice Fitness Coach

Motion in, motivation out. ESP-Mosaico IMU rep sensing + Agora Conversational AI voice
coaching + a heavily animated Next.js dashboard. See `../docs/reproar-prd.md`,
`../docs/reproar-implementation-plan.md`, and `../docs/reproar-ux-specification.md`.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind 3 · framer-motion · zustand ·
`agora-agents` 2.9.0 (pinned — see Known Issues) · `agora-rtc-react` / `agora-rtm` /
`agora-agent-client-toolkit` · vitest.

## Run

```bash
pnpm install
pnpm dev          # http://localhost:3000
```

Requires `.env.local` with `NEXT_PUBLIC_AGORA_APP_ID` + `NEXT_AGORA_APP_CERTIFICATE`
(`agora project env write .env.local` or copy from the bound quickstart).

Flow: S1 pick a coach (Sergeant/Physio) → S2 set exercise/goal/tempo + mic check →
S3 live workout → S4 results. Reps arrive from the device via `POST /api/telemetry`
and fan out over SSE (`/api/events`); the ConvoAI agent's speech/transcripts arrive
over RTC + RTM.

## Verify

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

122 unit/integration tests across rep detection, triggers, session store, personas,
API contracts (mocked SDK), orb physics, store reducers, and components.

## Device simulator (software stand-in for the ESP-Mosaico)

```bash
# from this directory, while `pnpm dev` runs — start a session from the UI first,
# then grab the sessionId from GET /api/session:
pnpm dlx tsx device/simulator.ts --sessionId <id> --url http://localhost:3000 \
  --exercise squat --reps 20 --tempo 2000 --speed 4
# add --offline-drill to rehearse the Wi-Fi-death fallback narrative (F-D6)
```

Posts rep events in real time (compressed by `--speed`) plus 2s state heartbeats
with live-tunable thresholds. Synthetic traces for calibration live in `device/traces/`.

## Diagnostics / probes

- `GET /api/session` — live sessions (id, status, agentId, reps) for the diagnostics strip.
- `GET /api/health` — liveness.
- `scripts/agent-probe.mts` — starts a session and dumps the platform agent lifecycle
  (`RUNNING` vs `FAILED: RTC connection error…`). Run: `pnpm dlx tsx scripts/agent-probe.mts`.
- `scripts/quickstart-ab-probe.mts` — same probe against the original quickstart's invite
  route (A/B baseline comparison).
- `../scripts/e2e_workout.py` — full browser e2e: S1→S2→S3 with headless Chromium (fake mic),
  drives the simulator mid-session, asserts greeting transcript, rep counting, and the
  trigger→speak→transcript milestone loop.

## Known issues / notes

- **`agora-agents` is pinned to `2.9.0`.** `^2.9.0` resolved to 2.15.0, under which every
  agent fails ~3s after start with `RTC connection error` (verified A/B against the
  quickstart's pinned 2.9.0 — identical config, stable RUNNING). Do not bump without
  re-running `scripts/agent-probe.mts`.
- **Sergeant/physio share one TTS voice** (`English_captivating_female1` — the
  baseline-proven value; SDK types don't enumerate MiniMax voice IDs). Verify a distinct
  male-leaning voice in the Agora console before stage; it's a one-line change in
  `server/personas.ts`.
- **Results navigation after End Set** sometimes stays on `/workout` in headless runs
  (the stop itself succeeds — `POST /api/session/stop` fires and the agent leaves).
  Reproduce on a real browser before the demo; suspected armed-confirm timing.
- Telemetry ingest (`POST /api/telemetry`) is unauthenticated by design for the
  hackathon — anyone with the sessionId can post. Fine on venue Wi-Fi, not for production.
- Token renewal is not implemented (1h expiry outlives any set).
- `GET /api/session` + SSE expose session metadata to the venue network — same
  hackathon-scope caveat.

## Repo map

- `app/api/` — session start/stop/persona/interrupt, telemetry ingest, SSE events, health.
- `server/agora/` — token minting (`buildTokenWithRtm`) and agent lifecycle wrapper.
- `server/personas.ts` — Sergeant Roar / Physio Pip profiles (prompt, greeting, TTS voice).
- `server/triggers.ts` — pure rep-event → coaching-line rules (milestone, tempo-rush, idle, set-complete).
- `server/telemetry-hub.ts` — ingest → store + triggers → SSE fan-out.
- `lib/rep-detector/` — pure IMU rep-detection engine (live-tunable, deterministic).
- `device/simulator.ts` — software device stand-in (see above).
- `components/` — S3 hero screen: VoiceOrb, RepCounter, TempoGauge, FormGauge,
  StreakFlame, TranscriptStream, TopBar, overlays.
