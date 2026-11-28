# RepRoar — Implementation Plan (Next.js)

Delivery plan for the PRD in `reproar-prd.md`. Phases are ordered so the riskiest integration (Agora ConvoAI voice loop) is proven first, and every later phase adds value only on top of a working baseline — matching the deck's strategy: *"A finished, polished demo always beats an ambitious, broken one."*

> **Baseline gate (hard):** no ConvoAI integration code is written from memory. Phase 0 clones and runs the official quickstart; all `/join` payload shapes, env names, token flow, and startup commands are copied from that source. Runtime proof fields tracked: `quickstart_repo_cloned`, `official_start_command_run`, `agent_join_verified`, `rtc_client_connected`.

---

## Phase 0 — ConvoAI baseline (≈30 min, 2 people)

Goal: prove the Agora project, credentials, and network can run a ConvoAI agent end to end.

1. **CLI readiness** (read-only probe first): `agora version` ≥ 0.2.1, PATH resolves the current binary, `agora` login status and current project confirmed. Run `project doctor` for early setup issues. No mutating CLI command before this passes.
2. Clone the **official ConvoAI quickstart** via `agora init <name> --template <template> --json` (or clone the documented sample repo) — see `references/conversational-ai/quickstarts.md`. Do not scaffold a replacement app.
3. Bind env with the template-aware `agora quickstart env write` path: `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE`. Write and verify the env file as separate actions.
4. Run the quickstart's **documented** start commands verbatim until: agent joins a real RTC channel (`agent_join_verified`), the sample client connects and a conversation completes (`rtc_client_connected`).
5. Inspect and annotate the quickstart source: mark the `/join` payload construction, token generation, agent start/stop calls, client RTC/RTM init order. This annotated map is the copy source for Phase 2–3.
6. Confirm provider availability (LLM/TTS/ASR vendors enabled on the project) from the console/CLI. Per-vendor config fields are fetched from the official provider docs when needed — never assumed.

**Exit criteria:** a live agent says "hello" in a channel and answers one question; quickstart source map annotated; provider list known.

## Phase 1 — Next.js scaffold (≈20 min, 1–2 people)

Create the app (App Router, TypeScript strict):

```text
reproar/
├─ app/
│  ├─ layout.tsx               # fonts, theme provider, metadata
│  ├─ page.tsx                 # persona-select screen
│  ├─ workout/page.tsx         # live workout screen
│  ├─ results/page.tsx         # results screen
│  ├─ api/
│  │  ├─ session/route.ts      # POST start · DELETE stop
│  │  ├─ session/[id]/persona/route.ts   # POST persona switch
│  │  ├─ session/[id]/interrupt/route.ts # POST barge-in
│  │  ├─ events/route.ts       # SSE stream for dashboard state
│  │  └─ telemetry/route.ts    # WS/POST device ingest (or route handler upgrade)
│  └─ globals.css              # design tokens (per UX spec)
├─ server/
│  ├─ agora/tokens.ts          # RTC+RTM client tokens + agent token (agora-token)
│  ├─ agora/agent.ts           # agent lifecycle wrapper (join/leave/update/speak/interrupt)
│  ├─ personas.ts              # persona profiles: prompt, greeting, TTS voice
│  ├─ session-store.ts         # in-memory session state (reps, tempo, persona, agentId)
│  ├─ triggers.ts              # rep-event → speech trigger rules
│  └─ telemetry-hub.ts         # fan-out: device events → SSE + triggers
├─ components/                 # per UX spec (orb, rep counter, gauges, transcript)
├─ lib/                        # types (RepEvent, SessionState), constants
└─ .env.local                  # AGORA_APP_ID, AGORA_APP_CERTIFICATE, AGORA_CUSTOMER_ID/SECRET (server-only)
```

Dependencies: `agora-rtc-react`, `agora-rtm`, `agora-agent-client-toolkit`, `agora-agent-client-toolkit-react`, `agora-token`, `framer-motion`, `zustand`, Tailwind. (`@agora/agent-ui-kit` is optional sugar — core visuals are custom per the UX spec.)

Rules from the start:
- App Certificate / customer credentials live only in server env; nothing secret ships to the client bundle.
- Token auth only for ConvoAI REST (`Authorization: agora token=<RTC+RTM token>`) — no Basic Auth.

## Phase 2 — Server: tokens + agent lifecycle (≈45 min)

1. `server/agora/tokens.ts`: `RtcTokenBuilder.buildTokenWithRtm(appId, cert, channel, account, RtcRole.PUBLISHER, …)` for the client; a second RTC token for the agent's join payload (`properties.token`). Channel name: `reproroar-{shortUuid}`.
2. `server/agora/agent.ts` — a thin, well-logged wrapper over the ConvoAI REST API, copied in shape from the Phase 0 quickstart source:
   - `start(channel, persona)` → `POST /join`. Config: agent name `reproroar_{uuid8}` (409-safe), `agent_rtc_uid: "0"` (**string**), `remote_rtc_uids: ["*"]`, persona LLM/TTS/ASR blocks, greeting, and **both RTM flags**: `advanced_features.enable_rtm: true` + `parameters.data_channel: "rtm"`, plus `enable_metrics: true`, `enable_error_message: true`.
   - `stop(agentId)` → `POST /agents/{id}/leave`.
   - `setPersona(agentId, persona)` → `POST /update` with the **complete** params object (the endpoint overwrites params entirely).
   - `speak(agentId, text, priority)` → `POST /speak` (`INTERRUPT` for form cues, `APPEND` for milestones, `IGNORE` for low-value chatter).
   - `interrupt(agentId)` → `POST /interrupt`.
   - `status(agentId)` → `GET /agents/{id}` for the watchdog.
3. `app/api/session/route.ts`: `POST` builds channel + tokens + persona, starts agent, stores session, returns client bundle `{channel, rtcToken, rtmToken, agentId, persona}`. Watchdog: if agent not `RUNNING` within 15s, return a structured error the UI can show on the connecting screen.
4. Agent join state is confirmed by RTC `user-joined` on the client side — never treat the `/join` 200 as "agent is in the channel".

## Phase 3 — Client: session wiring (≈45 min)

1. **Providers** (per `references/conversational-ai/agent-client-toolkit-react.md`): `AgoraRTCProvider` (outer) → `ConversationalAIProvider` (inner), config wrapped in `useMemo` with `channel` + logged-in `rtmEngine`. RTM login identity must equal the RTM token subject — we mint for a fixed user id per session, so both sides agree by construction.
2. RTC hooks: `useJoin`, `useLocalMicrophoneTrack`, `usePublish`. The laptop only needs mic if we demo barge-in from the dashboard; the device carries the primary audio path (§Phase 4). Keep the laptop path anyway — it's the judge-visible transcript source.
3. ConvoAI hooks: `useTranscript()` (replace, don't append), `useAgentState()` (`idle/listening/thinking/speaking` → the orb), `useAgentError()` (toast + reconnect affordance), `useAgentMetrics()` (latency debug panel during build).
4. `app/api/events/route.ts` SSE: `telemetry-hub` broadcasts `SessionState` deltas (rep count, tempo, form score, streak, persona, agentState, connection health). Client `zustand` store subscribes; components read from the store so re-renders stay cheap.
5. Controls wired to backend only: persona switch, pause/resume, interrupt button.

## Phase 4 — Device bridge: IMU → reps → voice (≈60–75 min, the core risk)

Parallel track, 1–2 people. Runs against a **device simulator** until hardware is in hand: a small Node script that replays recorded accelerometer traces.

1. **Rep detection (on-device):** sample IMU ≥50Hz; smoothed `|a|` (low-pass); adaptive baseline; rep = peak above threshold with a debounce window (≥350ms between reps for squats); `tempo_ms` = peak-to-peak interval; `rom_estimate` from orientation swing. Expose thresholds as runtime-tunable via the telemetry channel — this is the deck's one yellow risk, make it fixable from a laptop mid-demo.
2. **Telemetry protocol (WebSocket to `POST /api/telemetry`):**
   ```json
   { "type": "rep",   "exercise": "squat", "count": 12, "tempo_ms": 2140, "rom": 0.82, "ts": 1732774800123 }
   { "type": "state", "wifi_rssi": -58, "agent_audio": true, "offline": false, "thresholds": {…} }
   ```
   Server stamps server-time, computes form score (tempo regularity + ROM vs target), updates store, fans out SSE, evaluates triggers.
3. **Device RTC audio:** firmware joins the same RTC channel (`channel`, device token from `POST /api/session/start` extended to mint a device token too) publishing mic and subscribing to the agent. The participant now talks to the coach through the device; the laptop joins too for the transcript/orb.
4. **Triggers → speech:** `triggers.ts` rules call `speak()`:
   - every 5 reps → milestone line (persona-flavored, `APPEND`);
   - tempo 20% faster than target for 3 reps → tempo cue (`INTERRUPT`);
   - no rep for 10s mid-set → encouragement; idle 20s at start → "begin when ready" nudge;
   - set complete → results line + "say pause anytime".
5. **Custom LLM tool:** register `get_workout_state` with the agent (tool schema + handler in the session store) so "how many left?" is answered from real data.
6. **Offline fallback:** connectivity watchdog on device; if the agent/audio path is lost >5s, switch to canned local TTS counting driven by the same on-device rep math; UI banner flips via `offline: true` state events.

## Phase 5 — Persona engine (≈30 min, overlaps Phase 4 testing)

`server/personas.ts` holds two curated profiles; prompt + greeting + TTS voice per profile, confirmed against current provider docs in Phase 0. Mid-session switch = full `/update` (never a partial params merge). Persona copy is written for the ear: sergeant clips, physio warms — and both must tolerate noisy stage audio (short sentences, numbers spoken clearly). Polish window 14:30–15:00 is reserved for prompt/TTS iteration against live squats.

## Phase 6 — Stretch, strictly gated (≈45 min, only if core is green at 13:30)

1. **Hydration moment:** camera frame from device → Next.js endpoint → MLLM (Gemini Live MLLM path) with a `log_hydration` tool → agent confirms aloud. UI: camera panel on the dashboard with capture feedback. Mata spice, never load-bearing.
2. **LED matrix:** 8×8 RGB fills per rep, pulses with tempo — firmware-side, driven by the same rep events.

## Phase 7 — Hardening, testing, freeze (≈30 min + rehearsal)

- **Test matrix:** unit-test rep detection against 3 recorded traces (slow/fast/shallow); API tests for session start/stop; happy-path E2E with the device simulator; offline-fallback drill (kill Wi-Fi mid-set).
- **Agora gotchas checklist** (from skill references — verify each before stage):
  - `agent_rtc_uid` string `"0"`; `remote_rtc_uids: ["*"]` (array).
  - Both RTM flags in the join config, or no transcripts/state on the dashboard.
  - `/update` sends the whole `params` object.
  - RTM channel name == RTC channel name; RTM identity == RTM token subject.
  - `/join` 200 ≠ agent in channel; wait for `user-joined`.
  - 20 concurrent-agent project limit; unique agent names on 409 retry.
  - Treat RTM enablement as a bounded wait (~5 min) during setup, not a failure.
- **Demo runbook rehearsal** (PRD §12), live-squat threshold calibration, **feature freeze 15:00**.

## Workstream split (team of 3–4)

| People | Track |
|---|---|
| 1 | Device firmware + IMU rep math (Phase 4) |
| 1 | Server: tokens, agent lifecycle, triggers (Phases 2, 5) |
| 1 | Frontend: screens, orb, SSE store (Phases 3 + UX spec) |
| ±1 | Phase 0 pair, then telemetry hub/simulator, stretch help |

## Definition of done

- [ ] Phase 0 baseline proven; quickstart source map annotated
- [ ] Judge-visible dashboard runs at 60fps through a full 20-rep set
- [ ] Every rep: counted on device ≤1s by voice, animated ≤300ms on screen
- [ ] Persona switch mid-set changes voice + coaching style without dropping the channel
- [ ] "Pause" / "how many left?" work live
- [ ] Wi-Fi kill test: device keeps counting with local TTS, UI shows offline banner
- [ ] Feature freeze 15:00; runbook rehearsed twice
