# Mocha — Implementation Plan (Next.js)

Delivery plan for the PRD in `docs/mocha-prd.md`. Phases are mapped to the brief's 3-hour clock and ordered so the riskiest integration — the **real sensor → agent voice loop** — is proven by minute 75. Everything after that adds adaptivity and delight on top of a working loop.

> **Baseline gate (hard):** no ConvoAI integration code is written from memory. The baseline is already proven in this repo — `docs/baseline-proof.md`: official quickstart cloned (`quickstart-nextjs/`), agent joined, RTC client connected, greeting streamed over RTM (TTS TTFB 379ms). All `/join` payload shapes, env names, token flow, and lifecycle ordering are copied from the annotated quickstart sources:
>
> - Agent start/config: `quickstart-nextjs/app/api/invite-agent/route.ts` (`agora-agents` SDK, STT → LLM → TTS, `turnDetection.config.start_of_speech/end_of_speech`, `advancedFeatures.enable_rtm`, `parameters.data_channel: 'rtm'`, `enable_metrics`, `enable_error_message`)
> - Tokens: `quickstart-nextjs/app/api/generate-agora-token/route.ts` (`RtcTokenBuilder.buildTokenWithRtm`)
> - Client lifecycle: `quickstart-nextjs/components/LandingPage.tsx`, `ConversationComponent.tsx` (StrictMode `isReady` guard, uid `"0"` remap, include INTERRUPTED turns)
>
> **Reuse map:** `reproar/` contains a working sibling build on the identical stack (Next.js 16, React 19, `agora-rtc-react`, `agora-rtm`, `agora-agent-client-toolkit`, `agora-agents`, `agora-token`, `framer-motion`, `zustand`, `ws`). Session API, telemetry hub, SSE fan-out, and trigger shapes may be adapted from there — copy and reshape, never import blind; Mocha's quest engine and UX are different products.
>
> **Next.js caution:** this stack is Next.js 16 with breaking changes vs. training data (see `reproar/AGENTS.md`). Before writing app code, read the relevant guide in `node_modules/next/dist/docs/`. Do not scaffold a replacement quickstart; extend the proven shapes.

---

## Phase 0 — Parallel foundation (0–30 min, everyone)

Two tracks run simultaneously; both must exit green before Phase 1 integration.

**Track A — Hardware & sensing (1–2 people)**
1. Flash/run the ESP-Mosaico starter; confirm **live accelerometer + gyroscope readings visible** (serial monitor or starter UI). This is acceptance-test #2 — prove it first.
2. Confirm the MyBot starter repo's compatibility with the provided kit before relying on it (brief flag); otherwise use the Espressif starter.
3. Probe the starter's audio path: can the device join an Agora RTC channel (mic publish + speaker subscribe)? Timebox 15 min. **If any doubt → path B** (device senses, laptop/phone carries voice) and move on; note the decision for the demo script.
4. Bench the cycle heuristic constants: pick tilt threshold (start ~25–35°), stability window (~300ms), return window (~2s), refractory (~1.5s) against a real hand, not a desk.

**Track B — Agora & app foundation (1–2 people)**
1. `agora version` ≥ 0.2.1; login + current project confirmed; `project doctor` all-pass (read-only probes before any mutation).
2. Re-confirm the proven baseline still runs: `pnpm dev` in `quickstart-nextjs/`, one conversation. Confirm which LLM/TTS vendors are enabled on the project (console/CLI) — per-vendor config comes from current provider docs, never assumed.
3. Confirm with organisers that path-B (laptop voice + real device sensing) is permitted (brief condition).

**Exit criteria (brief's 0–30 exit):** live motion readings on screen **and** a working two-way voice session. Both, not either.

## Phase 1 — Next.js scaffold (parallel, ~20 min, 1 person)

Create `mocha/` (App Router, TypeScript strict). Package name `mocha-quest` (avoid colliding with the `mocha` test framework in tooling).

```text
mocha/
├─ app/
│  ├─ layout.tsx                 # fonts (Fredoka/Baloo + Nunito), theme, metadata
│  ├─ page.tsx                   # S1 Meet Mocha
│  ├─ quest/page.tsx             # S2 briefing → S3 live quest (one route, state-driven)
│  ├─ outcome/page.tsx           # S4 completed / ended variants
│  ├─ api/
│  │  ├─ session/route.ts        # POST start · DELETE stop
│  │  ├─ session/[id]/route.ts   # GET state · PATCH target/pause/resume/end (UI controls)
│  │  ├─ events/route.ts         # SSE stream (QuestState, agent state, health)
│  │  └─ telemetry/route.ts      # device ingest (POST; WS upgrade if starter supports)
│  └─ globals.css                # design tokens per UX spec §2
├─ server/
│  ├─ agora/tokens.ts            # RTC+RTM client token + agent token (buildTokenWithRtm)
│  ├─ agora/agent.ts             # lifecycle wrapper: start/stop/speak/update/status
│  ├─ quest/engine.ts            # state machine: idle/active/paused/completed/stopped
│  ├─ quest/triggers.ts          # validated cycle → speak(); idle nudge; milestones
│  ├─ quest/tools.ts             # LLM tool defs + handlers (pause/resume/end/get_state)
│  ├─ persona.ts                 # Mocha prompt, greeting, TTS voice config
│  ├─ session-store.ts           # in-memory sessions
│  └─ telemetry-hub.ts           # validate → engine → SSE fan-out + triggers
├─ components/                   # per UX spec (MochaCharacter, GateAssembly, PawTrail…)
├─ lib/                          # types (CycleEvent, QuestState, AgentState), constants
└─ .env.local                    # AGORA_APP_ID, AGORA_APP_CERTIFICATE (server-only)
```

Dependencies (match the proven stack): `agora-rtc-react`, `agora-rtc-sdk-ng`, `agora-rtm`, `agora-agent-client-toolkit`, `agora-agent-uikit`, `agora-agents`, `agora-token`, `framer-motion`, `zustand`, `ws`; Tailwind; `vitest` for the engine tests.

Standing rules:
- App Certificate lives only in server env; token auth only; nothing secret in the client bundle.
- Client never calls ConvoAI directly — only our API routes.
- Every telemetry/event payload carries `input_source` and `audio_path` (PRD F-B10) from the first commit — retrofitting honesty is how demos lie.

## Phase 2 — The loop: movement → voice (30–75 min)

The core deliverable of the whole build. Two people on server, one on device firmware, one starting the frontend shell.

1. **Tokens + agent lifecycle** (`server/agora/*`, `app/api/session/route.ts`) — copied in shape from the quickstart sources: client token via `RtcTokenBuilder.buildTokenWithRtm`; agent start with `agent_rtc_uid: "0"` (**string**), `remote_rtc_uids: ["*"]`, Mocha persona block, greeting, both RTM flags, metrics + error events. Stop = leave, reverse-order cleanup. 15s watchdog: agent not RUNNING → structured error for the connecting screen.
2. **Quest engine** (`server/quest/engine.ts`) — the state machine, written pure and unit-tested (this is the demo's integrity):

```text
idle ──start──► active ──target reached──► completed
active ◄──resume── paused          active|paused ──end/stop──► stopped
active ──pause (tool/UI)──► paused
completed|stopped ──reset──► idle
```

   - `countCycle(event)`: increments **only** in `active`; validates `seq` monotonic + refractory; returns the new `QuestState` delta.
   - `pause/resume/end`: legal-transition table; illegal transitions are no-ops with a logged reason (voice tools will call these at awkward times).
3. **Telemetry ingest** (`app/api/telemetry/route.ts` + `server/telemetry-hub.ts`): accept device POST/WS; stamp server time; reject events without `input_source`; device-side suppression honoured but server re-validates (server is authority); fan out SSE; evaluate triggers.
4. **First trigger** (`server/quest/triggers.ts`): validated cycle → `speak(agentId, personaAck(progress), APPEND)`. Milestone copy per gate stage; completion line on target. Idle-20s nudge, max one per quiet spell.
5. **Device firmware**: implement F-D2 recognition (neutral calibration on quest start; tilt → stability hold → return; refractory); emit `cycle` + throttled `orientation` (~10Hz) + `state` messages. Keep thresholds runtime-tunable over the telemetry channel.
6. **Frontend shell**: S1 static-but-alive (character idle loop can be Tier-1 simple), S3 skeleton reading SSE into a zustand store: gates stage, paw count, transcript placeholder. Animation polish is Phase 4 — this phase proves *data*, not beauty.

**Exit criteria (brief's 30–75 exit): one real tilt-and-return on the physical device produces one relevant spoken response, and the dashboard shows the same event.** Test 5× including a "shake the device randomly → nothing counts" negative run.

## Phase 3 — Adaptive quest + personality (75–110 min)

1. **Voice-controlled state (the brief's hard requirement):** register LLM tools `pause_quest`, `resume_quest`, `end_quest`, `get_quest_state` with handlers hitting the engine (F-B6). Prompt instructs Mocha to call the tool **before** confirming ("Let me hold that for you…" + tool call). The agent's words never substitute for the state change.
2. **Gating proof:** while `paused`/`stopped`, device streams orientation but cycle candidates are suppressed; server double-gates. Write the acceptance test as an actual scripted run: pause → tilt 3× → progress unchanged → resume → tilt → progress +1.
3. **Persona** (`server/persona.ts`): Mocha's prompt (curious, warm, short sentences, no pressure, tool-backed numbers), greeting, TTS voice per current provider docs. Copy table from PRD §9 as the starting register; iterate against live runs.
4. **Frontend core screens:** S2 briefing (calibration + target), S3 full layout with Tier-1 animation (gates stage snaps, paw stamps with pop, character state portrait switches poses, transcript streams), S4 both outcome variants, pause/rest overlay, source badge, offline banner. Controls (pause/resume/end/target) call our API only.
5. **Agent state embodiment:** `useAgentState()` → character pose map (listening/thinking/speaking/idle) + transcript via `useTranscript()` (replace semantics, uid `"0"` remap, include INTERRUPTED turns — per quickstart AGENTS.md).

**Exit criteria (brief's 75–110 exit): a complete adaptive interaction** — invite → move → respond → spoken pause (movement doesn't count) → spoken resume → complete or end warmly. Acceptance tests 4–6 green.

## Phase 4 — Integrate, test, freeze (110–135 min)

1. **Run the full acceptance checklist** (PRD §15) end-to-end, twice. Fix forward only; no new features.
2. **Motion robustness bench:** 10 min of stillness/jostling → 0 counts; 20 deliberate cycles → ≥19 counted; tune thresholds; lock them.
3. **Kill drills:** Wi-Fi off mid-quest (banner + frozen state + device keeps sensing); agent watchdog fires (connecting screen shows the failing step); resume after reconnect without double-counting (`seq` monotonic).
4. **Animation tier-up if green:** apply UX-spec Tier 2 (springs, gate swing choreography, parallax, fireflies) behind the performance budget; re-run the loop once after each visual change.
5. **Feature freeze at minute 110–135 boundary.** From here, only demo-blocking fixes.

## Phase 5 — Demo, README, submit (135–180 min)

1. Record the demo video per PRD §12 runbook: problem → meet Mocha → live movement-to-voice → spoken pause → resume → completion → today's-reality vs. concept distinction. **Device in frame for every movement.** No simulated events presented as live (SIMULATOR mode stays off).
2. README: what works today, architecture diagram, how to run, honesty statement (what is real sensor input vs. illustration), safety note (voluntary, comfortable movement, not a medical device).
3. Submission per organisers' requirements. Record actual implementation contributions (brief's contribution note).

## Frontend animation tiers (what ships when the clock bites)

The UX spec is the target design; tiers define the shipping order so the loop is never held hostage by polish:

| Tier | Contents | When |
|---|---|---|
| **Tier 1 — Core loop** | State-driven gates (staged opening), paw progress, character pose-per-state, transcript, source badge, offline/rest overlays, reduced-motion fallbacks | Phase 3, non-negotiable |
| **Tier 2 — Signature motion** | Gate swing choreography + light spill, paw stamp squash-and-stretch, character springs (breathing/blink/tilt), cursor-follow eyes, theme warmth progression | Phase 4, if green |
| **Tier 3 — Ambience** | Firefly/pollen canvas, parallax layers, grass sway, celebration bloom burst, postcard share image | Phase 4 tail / drop first |

## Workstream split (team of 4, per brief's suggested roles)

| Person | Track |
|---|---|
| 1 | Hardware & sensing: Phase 0-A, firmware recognition, tuning |
| 1 | Agora & agent behaviour: Phase 0-B, persona, tools, triggers copy |
| 1 | Integration & activity logic: server engine, telemetry hub, SSE, tests |
| 1 | Experience design, testing & video: frontend screens/animation tiers, acceptance runs, demo video |

## Agora gotchas checklist (verify each before stage)

- [ ] `agent_rtc_uid: "0"` is a **string**; `remote_rtc_uids: ["*"]` is an array.
- [ ] Both RTM flags present, or the dashboard gets no transcripts/state.
- [ ] `/join` 200 ≠ agent in channel — wait for RTC `user-joined`.
- [ ] Client token from `buildTokenWithRtm`; RTM identity == token subject.
- [ ] StrictMode `isReady` guard kept; `useJoin` owns `leave()`; no manual track `.close()`.
- [ ] Transcript uid `"0"` sentinel remapped to the local user; INTERRUPTED turns included.
- [ ] Unique agent names (uuid suffix) to dodge 409s; 20-concurrent-agent project limit noted.
- [ ] No `turnDetection.type: 'agora_vad'` flat API — use `turnDetection.config.start_of_speech/end_of_speech`.

## Definition of done

- [ ] PRD §15 acceptance checklist fully green, demo run twice
- [ ] One real movement → one spoken response, <1s, and ≤300ms to first pixel
- [ ] Pause/resume/stop by voice change real state; movement while paused counts nothing (scripted proof)
- [ ] Source badge + audio-path indicator live; zero simulated events in the recorded demo
- [ ] 10-minute stillness bench: zero false counts
- [ ] Feature freeze honoured; video + README + submission in by minute 180
