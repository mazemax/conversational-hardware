# Mocha Park Challenge — Implementation Plan (Next.js)

Delivery plan for the PRD in `docs/mocha-park-challenge-prd.md`. The riskiest item — the brief's **decision gate** (does the real motion pipeline separate movement from stillness?) — is resolved in the first 30 minutes, and the riskiest integration — the **real sensor → agent voice loop** — is proven by minute 75. Everything after that adds adaptivity and delight on top of a working loop.

> **What already exists.** `mocha/` is the proven Royal Quest build on the exact stack this plan uses: Next.js 16, React 19, `agora-rtc-react`, `agora-rtm`, `agora-agent-client-toolkit`, `agora-agents`, `agora-token`, `framer-motion`, `zustand`, `ws`. It contains the server-authoritative quest engine (`server/quest/engine.ts`), telemetry hub with SSE fan-out (`server/telemetry-hub.ts`, `app/api/telemetry/route.ts`), agent lifecycle wrapper (`server/agora/agent.ts`), token minting (`server/agora/tokens.ts`), session API (`app/api/session/**`), persona (`server/persona.ts`) and the full tilt-mode UI. **This plan extends that build.** It does not scaffold a replacement.
>
> **Baseline gate (hard):** no ConvoAI integration code is written from memory. The baseline is proven in this repo — `docs/baseline-proof.md`: official quickstart cloned (`quickstart-nextjs/`), agent joined, RTC client connected, greeting streamed over RTM (TTS TTFB 379ms). All `/join` payload shapes, env names, token flow, and lifecycle ordering are copied from the annotated quickstart sources:
>
> - Agent start/config: `quickstart-nextjs/app/api/invite-agent/route.ts` (`agora-agents` SDK, STT → LLM → TTS, `turnDetection.config.start_of_speech/end_of_speech`, `advancedFeatures.enable_rtm`, `parameters.data_channel: 'rtm'`, `enable_metrics`, `enable_error_message`)
> - Tokens: `quickstart-nextjs/app/api/generate-agora-token/route.ts` (`RtcTokenBuilder.buildTokenWithRtm`)
> - Client lifecycle: `quickstart-nextjs/components/LandingPage.tsx`, `ConversationComponent.tsx` (StrictMode `isReady` guard, uid `"0"` remap, include INTERRUPTED turns)
>
> **Next.js caution:** this stack is Next.js 16 with breaking changes vs training data. Before writing app code, read the relevant guide in `node_modules/next/dist/docs/`. Extend the proven shapes; do not scaffold a replacement quickstart.

---

## The delta at a glance

| Layer | Already in `mocha/` (tilt / Royal Quest) | New for Park Challenge |
|---|---|---|
| Types | `QuestState`, `CycleEvent`, `InputSource`, `AudioPath` | `InteractionMode`; `CycleEvent` generalised to `MovementEvent` (mode-tagged) |
| Engine | `idle/active/paused/completed/stopped` + refractory + seq validation | Mode-agnostic counting; mode field on state deltas |
| Firmware | Tilt-and-return recognition | Explore recognition: movement-bout detector (high-passed magnitude, hold, stillness-exit, refractory) + mode report |
| Persona/triggers | Royal Quest copy | Mode-aware story skins (*Mocha's Park Wander* / *Royal Quest*) |
| Session API | start/stop, target config | `interaction_mode` on start + `PATCH` mode switch (the hardware-check landing point) |
| UI | Dusk-garden gates, tilt wheel | Park-day skin, winding path + landmarks, movement-bout meter; tilt path kept as fallback |

One flag — `interaction_mode: 'explore' | 'tilt'` — threads through types → engine deltas → persona → UI skin. The decision gate flips it; nothing rebuilds.

---

## Phase 0 — Parallel foundation + the decision gate (0–30 min, everyone)

Two tracks run simultaneously; both must exit green before Phase 1 integration. The **first hardware check** happens here.

**Track A — Hardware & sensing (1–2 people)**
1. Flash/run the ESP-Mosaico starter; confirm **live accelerometer + gyroscope readings visible** (serial monitor or starter UI). This is acceptance-test #2 — prove it first.
2. Confirm the MyBot starter repo's compatibility with the provided kit before relying on it (brief flag); otherwise use the Espressif starter.
3. Probe the starter's audio path: can the device join an Agora RTC channel (mic publish + speaker subscribe)? Timebox 15 min. **If any doubt → path B** (device senses, laptop/phone carries voice) and move on; note the decision for the demo script.
4. **The first hardware check (the decision gate).** With the actual device, alternate **carrying Mocha in motion** (walk gently ~5s) and **holding her still** (~5s), 10 repetitions, and log the raw accelerometer stream. Offline, score the log with the candidate explore pipeline (§"Explore recognition v1" below). Decision matrix:
   - **Choose `explore`** if moved-vs-still classification is ≥9/10 correct both ways **and** a 30s deliberate-stillness window yields zero false movement **and** the pipeline runs on the existing telemetry path without restarting the build.
   - **Otherwise choose `tilt`** — the Royal Quest activity ships; it is already built and its recognition constants are already benched.
   - The slowest walker on the team performs at least 3 of the repetitions (US13: very slow walking must count).
5. If `tilt` is chosen: bench the cycle heuristic constants (tilt threshold ~25–35°, stability window ~300ms, return window ~2s, refractory ~1.5s) against a real hand, not a desk.

**Track B — Agora & app foundation (1–2 people)**
1. `agora version` ≥ 0.2.1; login + current project confirmed; `project doctor` all-pass (read-only probes before any mutation).
2. Re-confirm the proven baseline still runs: `pnpm dev` in `quickstart-nextjs/`, one conversation. Confirm which LLM/TTS vendors are enabled on the project (console/CLI) — per-vendor config comes from current provider docs, never assumed.
3. Re-confirm the existing `mocha/` build still runs end-to-end (tilt path) — this is the fallback and must stay green all day.
4. Confirm with organisers that path-B (laptop voice + real device sensing) is permitted (brief condition).

**Exit criteria (brief's 0–30 exit):** live motion readings on screen, a working two-way voice session, **and the interaction mode decided and announced to the whole team.** All three, not any two.

---

## Phase 1 — The mode flag through the stack (parallel, ~20 min, 1 person)

Extend `mocha/` in place. Package stays `mocha-quest`.

1. **Types** (`lib/types.ts`): add `InteractionMode = 'explore' | 'tilt'`; generalise `CycleEvent` → `MovementEvent { type: 'movement'; seq; mode; ts; inputSource; suppressed?; meta?: { durationMs?; tiltDeg? } }` (meta keeps explore bout duration and tilt angle for the UI meter); add `interactionMode` to `QuestState` and to `ServerEvent` payloads; keep the old tilt field names in `meta` so existing components migrate mechanically.
2. **Constants** (`lib/constants.ts`): `DEFAULT_INTERACTION_MODE`, explore constants (`EXPLORE_MOVEMENT_THRESHOLD`, `EXPLORE_HOLD_MS`, `EXPLORE_STILL_MS`, `EXPLORE_REFRACTORY_MS`), defaults `DEFAULT_TARGET_MOVEMENTS` (replaces `DEFAULT_TARGET_CYCLES`; keep the old export as an alias so existing imports don't break mid-migration).
3. **Engine** (`server/quest/engine.ts`): counting is already "one validated event, active-only, seq-monotonic, refractory-gated" — keep it verbatim; add `interactionMode` to the state it emits. No behavioural change for tilt; explore events flow through the same gate.
4. **Session API** (`app/api/session/route.ts`, `app/api/session/[id]/route.ts`): accept `interaction_mode` + `target_movements` on start; add `PATCH { interaction_mode }` allowed only while `idle` (F-B11) — this is where the hardware-check decision lands.
5. **Telemetry hub** (`server/telemetry-hub.ts`, `app/api/telemetry/route.ts`): validate `event.mode === session.interactionMode` (F-D9); reject mismatches with a logged reason; carry mode through SSE deltas.
6. **Tests** (`tests/` — vitest): extend the engine suite with mode-carrying and mode-mismatch cases. The engine stays pure and injectable-clock; new tests must not need Agora or Next.

**Exit criteria:** `pnpm test`, `pnpm typecheck` green; tilt path still passes its existing suite unchanged.

---

## Phase 2 — The loop: movement → voice (30–75 min)

The core deliverable of the whole build. Two people on server, one on device firmware, one starting the frontend shell.

1. **Explore recognition v1** (firmware; the new code in this plan). Onboard pipeline, all constants runtime-tunable over the telemetry channel:
   - Maintain high-passed acceleration magnitude: `hp = |a| − lowpass(|a|, α≈0.1)` at the sample rate; keep a ring buffer of ~1.5s.
   - Movement score = std-dev of the buffer. Above `EXPLORE_MOVEMENT_THRESHOLD` → candidate start; must stay above continuously for `EXPLORE_HOLD_MS` (~3000ms) to become a **bout**; bout ends when the score stays below threshold for `EXPLORE_STILL_MS` (~1000ms); a completed bout emits one `movement` event (`meta.durationMs` = bout length). Refractory `EXPLORE_REFRACTORY_MS` (~4000ms) after a counted bout.
   - While the session is `paused`/`stopped`, still detect but emit candidates with `suppressed: true` (F-D5); the server re-gates anyway.
   - Stream throttled orientation (~10Hz) and `state` (mode, RSSI, audio path, thresholds) unchanged.
2. **Tilt recognition** (firmware): unchanged from the existing build — neutral calibration on start, tilt → stability → return, refractory. Both recognisers compile into the same firmware; the active one is selected by the mode reported from the session start bundle (F-D9). This is what "reuse without restarting the build" means: one firmware, one flag.
3. **Server triggers** (`server/quest/triggers.ts`): movement → `speak(agentId, personaAck(progress, mode), APPEND)`; milestone copy table per mode; idle-20s nudge max one per quiet spell. Completion line on target. All copy from the persona module, never inline strings here.
4. **Persona** (`server/persona.ts`): mode-aware story skin. `explore`: *Mocha's Park Wander* copy (PRD §10). `tilt`: existing Royal Quest copy. System prompt gains: pace-inclusion rule (praise moving, never speed — PRD §10.8), pause-resume-stop tool discipline, no invented numbers.
5. **Tokens + agent lifecycle**: already proven in `server/agora/*` — no change this phase except passing the persona block per mode on start.
6. **Frontend shell**: S1 static-but-alive; S3 skeleton reading SSE into the zustand store (`lib/store.ts`): state name, progress/target, last event meta, agent state, source badge. Data first, beauty in Phase 4.

**Exit criteria (brief's 30–75 exit): one real movement on the physical device produces one relevant spoken response, and the dashboard shows the same event.** Test 5× including a negative run: deliberate stillness / random shaking → nothing counts (explore), or random waving → nothing counts (tilt).

---

## Phase 3 — Voice-controlled state + full screens (75–110 min)

1. **Voice-controlled state (the brief's hard requirement):** LLM tools `pause_activity`, `resume_activity`, `end_activity`, `get_activity_state` (`server/quest/tools.ts` + `app/api/tools/quest/**`) with handlers hitting the engine (F-B6). Prompt instructs Mocha to call the tool **before** confirming ("Let me hold that for you…" + tool call). The agent's words never substitute for the state change.
2. **Gating proof:** while `paused`/`stopped`, the device streams orientation but movement candidates are suppressed; the server double-gates. Write the acceptance test as an actual scripted run: pause → move 3× → progress unchanged → resume → move → progress +1. This script is rehearsed twice in both modes if time permits, otherwise in the chosen mode.
3. **Frontend core screens** (per `docs/mocha-park-challenge-ux-specification.md`): S1, S2 (mode-aware briefing + calibration), S3 full layout with Tier-1 animation (per-mode progress metaphor, movement meter, character pose-per-state, transcript, source badge, offline/rest overlays), S4 both outcome variants. Controls call our API only.
4. **Agent state embodiment:** `useAgentState()` → character pose map (listening/thinking/speaking/idle) + transcript via `useTranscript()` (replace semantics, uid `"0"` remap, include INTERRUPTED turns — per quickstart conventions).

**Exit criteria (brief's 75–110 exit): a complete adaptive interaction** — invite → move → respond → spoken pause (movement doesn't count) → spoken resume → complete or end warmly. Acceptance tests 4–6 green.

---

## Phase 4 — Integrate, test, freeze (110–135 min)

1. **Run the full acceptance checklist** (PRD §17) end-to-end, three times in a row on the demo setup (the brief's contract). Fix forward only; no new features.
2. **Robustness bench in the chosen mode:**
   - Explore: 10 min of standing/sitting/putting-the-device-down → 0 counts; 20 comfortable walks at the slowest team member's pace → ≥19 counted; thresholds locked after.
   - Tilt: 10 min stillness/jostling → 0 counts; 20 deliberate cycles → ≥19 counted.
3. **Kill drills:** Wi-Fi off mid-activity (banner + frozen state + device keeps sensing); agent watchdog fires (connecting screen names the failing step); resume after reconnect without double-counting (`seq` monotonic).
4. **Animation tier-up if green:** apply UX-spec Tier 2 behind the performance budget; re-run the loop once after each visual change.
5. **Feature freeze at minute 110–135 boundary.** From here, only demo-blocking fixes.

---

## Phase 5 — Demo, README, submit (135–180 min)

1. Record the demo video per PRD §13 runbook. **Device in frame for every movement.** No simulated events presented as live.
2. README: what works today, architecture diagram, how to run, interaction-mode switch instructions, honesty statement (what is real sensor input vs illustration), safety note (voluntary, comfortable movement, not a medical device).
3. Slides, cover image, submission per organisers' requirements; open every submitted link to confirm access. Record actual implementation contributions (brief's contribution note).

---

## Explore recognition — reference constants (starting points, tune at Phase 0 bench)

| Constant | Start value | Tuning signal |
|---|---|---|
| `EXPLORE_MOVEMENT_THRESHOLD` | std-dev of high-passed \|a\| ≈ 0.35–0.6 m/s² | False counts while standing → raise; slow walks missed → lower |
| `EXPLORE_HOLD_MS` | 3000ms | Shorter = snappier but jostle-prone; keep ≥2000ms |
| `EXPLORE_STILL_MS` | 1000ms | Longer = smoother; too long merges separate bouts |
| `EXPLORE_REFRACTORY_MS` | 4000ms | Must exceed one natural gait cycle; prevents double-counting one walk |
| Low-pass α | 0.1 (~0.5s at 50Hz) | Remove gravity drift without eating slow-walk signal |

Server-side mirror: the engine re-applies a refractory check on event timestamps, so a firmware retune can never double-count even if the device misbehaves.

## Frontend animation tiers (what ships when the clock bites)

The UX spec is the target design; tiers define the shipping order so the loop is never held hostage by polish:

| Tier | Contents | When |
|---|---|---|
| **Tier 1 — Core loop** | State-driven progress metaphor, paw/landmark stamps, character pose-per-state, transcript, movement meter, source badge, offline/rest overlays, reduced-motion fallbacks | Phase 3, non-negotiable |
| **Tier 2 — Signature motion** | Path-draw choreography + landmark pop-ins, character springs (breathing/blink/ear physics), cursor-follow eyes and gaze, magnetic CTAs, warmth progression, celebration hop | Phase 4, if green |
| **Tier 3 — Ambience** | Butterfly/dandelion canvas, parallax layers, grass sway, birds landing on stillness, celebration bloom burst, postcard share image | Phase 4 tail / drop first |

## Workstream split (team of 4, per brief's suggested roles)

| Person | Track |
|---|---|
| 1 | Hardware & sensing: Phase 0-A, the decision gate, explore firmware, tuning |
| 1 | Agora & agent behaviour: Phase 0-B, mode-aware persona, tools, triggers copy |
| 1 | Integration & activity logic: mode flag, engine deltas, telemetry hub, SSE, tests, deployment |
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

## Firmware gotchas checklist

- [ ] Movement events and orientation share one `seq` counter per session — monotonic across reconnects (no double-count after resync).
- [ ] Every message carries `input_source`, and movement events carry `mode`; the server rejects otherwise (honesty is enforced, not hoped for).
- [ ] Thresholds apply live from the telemetry channel without reboot; confirm by tuning mid-session during the bench.
- [ ] Explore bout detection runs at full sample rate; orientation stream stays ~10Hz — don't let the mirror throttle the detector.
- [ ] Battery: detector + RTC audio simultaneously is the worst case; bench on battery, not USB, for the demo run.

## Definition of done

- [ ] PRD §17 acceptance checklist fully green, **three consecutive runs** on the demo setup
- [ ] One real movement → one spoken response, <1s, and ≤300ms to first pixel
- [ ] Pause/resume/stop by voice change real state; movement while paused counts nothing (scripted proof, rehearsed twice)
- [ ] Source badge + audio-path indicator live; zero simulated events in the recorded demo
- [ ] 10-minute stillness bench in the chosen mode: zero false counts
- [ ] Mode decision recorded (which interaction, which check results justified it) in the README
- [ ] Feature freeze honoured; video + README + submission in by minute 180
