# Mocha — Product Requirements Document

**Bringing movement to life — a playful Physical AI companion.**

| | |
|---|---|
| Project | Mocha — *Mocha's Royal Quest* prototype |
| Event | Physical AI Hackathon · Best Innovation track · 3-hour build |
| Concept owner | Frankie (initial concept, personal Mocha work, team discussion & research) |
| Stack | ESP-Mosaico dev kit (IMU) · Agora Conversational AI · Next.js |
| Status | Proposed prototype — hardware-to-agent integration **not yet verified** (Phase 0 gate) |
| Source brief | `Mocha-Physical-AI-Team-Brief.md` |

---

## 1. Background & Problem

Physical inactivity and social disconnection affect people across generations. Parks, playgrounds and outdoor exercise facilities already provide spaces to move, but opportunities for engaging, interactive experiences can be limited. The hackathon question: **how might Physical AI inspire young people, older adults and families to move, explore, play and connect in the physical world?**

Mocha's answer inverts the usual AI pitch: instead of AI helping humans do less, **AI inspires humans to move more**. Mocha is a curious, playful dog who *needs people to move with her* — the participant's real-world actions change her behaviour. The relationship is the mechanic: you don't exercise for a score, you help a friend.

**Today's prototype — Mocha's Royal Quest.** One handheld ESP-Mosaico device, one Agora voice agent, one adaptive physical challenge. A gentle tilt-and-return of the handheld device represents interacting with an ordinary physical object (e.g., a park exercise wheel) to help Mocha open the royal garden gates. A securely mounted mock-up of such a wheel is optional scenery, never a dependency.

## 2. Product Vision

A participant picks up the device. Mocha greets them and asks for help opening the royal garden gates. Each deliberate tilt-and-return — one full movement cycle — is detected by the onboard IMU, validated by the activity engine, and answered by Mocha's voice while the garden gates on the big screen swing open another stage. If the participant says "I'm tired" or "pause", Mocha genuinely pauses: further movement no longer advances progress until the participant chooses to resume. Finishing is celebrated; stopping early is accepted with equal warmth. **No pressure, ever — participation is voluntary and the product behaves that way in state, not just in copy.**

A **Next.js app** is both the judge-facing storybook stage and the system control plane:

- **Experience stage** — the 480×480 device screen cannot carry a demo for a room of judges. The Next.js UI renders the living storybook: Mocha as an animated character (she *is* the voice orb), the gates as the progress metaphor, live transcript, and an honest "what is real right now" indicator.
- **Control plane** — agent session lifecycle, token minting, persona config, telemetry ingestion, the quest state machine, and the trigger layer that turns real movement events into agent speech.
- **Honesty layer** — the brief is explicit: *never present simulated sensor events as live hardware input*. The app makes the input source (live device vs. bench simulator) a first-class, always-visible state.

### The core loop (from the brief — this is the product)

| Step | Participant experience | System behaviour |
|---|---|---|
| 1. Invite | Mocha asks for help opening the royal garden gates | Agora starts the activity |
| 2. Move | Participant gently tilts and returns the device | ESP-Mosaico detects **one** deliberate movement cycle |
| 3. Respond | Mocha acknowledges progress through voice | A real sensor event updates activity state and triggers an Agora response |
| 4. Adapt | Participant says they are tired or asks to stop | Agent pauses; movement does not advance progress until resumed |
| 5. Complete | Participant resumes and finishes, or ends the activity | Mocha acknowledges the outcome without pressuring |

## 3. Goals & Success Criteria

| ID | Goal | Success criterion |
|---|---|---|
| G1 | Real closed loop | One deliberate tilt-and-return produces exactly one movement event; stillness and casual jostling produce none; event → spoken acknowledgment **< 1s**; event → on-screen reaction **< 300ms** |
| G2 | Genuine adaptivity | Spoken "pause"/"I'm tired"/"stop" changes the **activity state** (not just the agent's words); movements while paused/stopped do not count — enforced server-side; spoken "resume" continues from preserved progress |
| G3 | Mocha feels alive | Warm, playful dog persona; proactive but sparse encouragement; celebrates effort, never guilt-trips; distinct TTS voice audible in the first 3 seconds |
| G4 | Living storybook dashboard | Mocha character, gates, paw-trail progress, live transcript and ambient world all react to real events; 60fps on a mid laptop; legible from across the room |
| G5 | Honesty & resilience | Input source (LIVE DEVICE / SIMULATOR) and audio path (device / laptop) always visible; if device audio is blocked, laptop/phone carries Agora voice while the real ESP-Mosaico senses; Wi-Fi loss shows a clear banner — no fake data, ever |
| G6 | Repeatable demo | Full acceptance checklist (§15) green; complete demo runs successfully **at least twice**; honest demo video recorded |

### Non-goals

- Medical or fitness claims: the prototype is **not a medical device**, does not assess exercise technique, prescribe activity, or claim health outcomes.
- Motion model training — recognition is thresholds + stability windows, per the brief.
- Multiple quests, multiple devices, accounts, or cloud persistence beyond the demo session.
- Custom electronics or a mounted exercise-wheel build (optional scenery only).
- Exercise "scoring", leaderboards, streaks, or any pressure mechanic.

## 4. Personas & Users

**Primary: demo participant** — a judge or volunteer, potentially a child or older adult in the narrative and in the room. Needs: zero onboarding, comfortable gentle movement, instant audible feedback, and a graceful way to stop at any time.
**Secondary: judges (non-participants)** — watch the dashboard, not the device. Need: understand cause and effect (movement → world change → voice) without hearing the audio clearly.
**Tertiary: the build team** — 3 hours, ~4 people. Needs: a phased plan whose core loop lands by minute 75, live-tunable motion thresholds, and a rehearsed fallback path.
**Design audience (narrative):** intergenerational pairs — a grandparent and grandchild moving together in a park. Every UX decision is checked against "would this feel welcoming to both?"

## 5. User Stories

| # | Story | Priority |
|---|---|---|
| US1 | As a participant, Mocha greets me and explains the quest in one breath, so I know what to do without reading anything. | P0 |
| US2 | As a participant, each gentle tilt-and-return visibly opens the gates another stage and Mocha acknowledges me, so my effort feels seen. | P0 |
| US3 | As a participant, holding still or fidgeting never counts, so progress always means I really moved. | P0 |
| US4 | As a participant, I can say "I'm tired" or "pause" and everything genuinely holds — no movement counts — so I feel in control. | P0 |
| US5 | As a participant, I can say "resume" and continue from where I stopped. | P0 |
| US6 | As a participant, I can end the quest at any point and Mocha responds warmly, without making me feel I failed. | P0 |
| US7 | As a participant, finishing the quest opens the garden in a celebration that feels worth the effort. | P0 |
| US8 | As a judge, I can see at a glance that the sensor input is live hardware (or explicitly labelled simulation), so I trust what I'm seeing. | P0 |
| US9 | As a judge, I see Mocha's listening/thinking/speaking states and the live transcript, so the voice loop is legible without audio. | P1 |
| US10 | As a participant, I see a live tilt gauge mirroring my real device motion, so I understand the movement without instruction. | P1 |
| US11 | As a facilitator, I can adjust the cycle target (default 3) for the participant's comfort. | P1 |
| US12 | As a participant using the device alone, the 480×480 screen mirrors Mocha's expression and progress pips (where the starter setup permits). | P2 |

## 6. System Architecture

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ Next.js App (laptop / Vercel)                                              │
│  ┌───────────────────────┐   ┌─────────────────────────────────────────┐  │
│  │ Frontend (React)      │   │ Backend (Route Handlers / server)       │  │
│  │ • Meet Mocha / briefing│  │ • POST /api/session/start|stop          │  │
│  │ • Live quest storybook│   │ • Token minting (RTC+RTM, agora-token)  │  │
│  │ • Mocha character rig │◄─►│ • ConvoAI agent lifecycle (join/leave/  │  │
│  │ • Gates, paw trail,   │SSE│   speak/update)                         │  │
│  │   transcript          │   │ • Telemetry ingest (WS/HTTP from device)│  │
│  └───────────────────────┘   │ • Quest engine: idle/active/paused/     │  │
│                              │   completed/stopped + progress          │  │
│                              │ • Triggers: cycle → agent speech        │  │
│                              │ • LLM tools: pause/resume/end/state     │  │
│                              └─────────────────────────────────────────┘  │
└───────┬──────────────────────────────────────────────┬─────────────────────┘
        │ HTTPS + WebSocket/SSE                        │ REST (token auth)
        │                                              ▼
┌───────┴───────────────────┐                  ┌──────────────────────┐
│ ESP-Mosaico device        │                  │ Agora ConvoAI Engine │
│ • IMU sampling ≥50Hz      │                  │ • ASR → LLM → TTS    │
│ • Cycle recognition       │   telemetry      │ • Agent joins RTC    │
│   (thresholds + stability │ ───────────────► │   channel            │
│   window + dedup)         │  WS/HTTP         │ • RTM: transcripts,  │
│ • Optional RTC audio path │◄──── RTC channel │   state, tool calls  │
│   (mic/speaker) OR sense- │   (voice in/out) │                      │
│   ing-only + laptop audio │◄──── RTM channel │                      │
│ • 480×480 face mirror     │   (events)       │                      │
└───────────────────────────┘                  └──────────────────────┘
```

**Data flows**

1. **Voice loop** — participant speech → RTC channel → agent (ASR/LLM/TTS) → agent audio → device speaker (path A) or laptop/phone speaker (path B). Path B is the sanctioned fallback from the brief: *real ESP-Mosaico for sensing, Agora voice on laptop/phone*, provided hackathon rules permit.
2. **Event loop** — device `cycle` events → Next.js telemetry ingest → quest engine validates state → SSE to dashboard (gates/paw/trail animation) **and** trigger → agent `speak` (acknowledgment). Both legs fire from the same validated event, so screen and voice can never disagree.
3. **Control loop** — participant speech → agent LLM **tool call** (`pause_quest` / `resume_quest` / `end_quest`) → Next.js API → quest engine state change → broadcast. The words alone never change state; only the tool call does (brief requirement).
4. **Session lifecycle is server-owned** — the client never starts the agent directly; agent `user-joined` in RTC is the "live" signal, not the `/join` HTTP 200.

## 7. Functional Requirements

### 7.1 Device firmware (ESP-Mosaico)

| ID | Requirement | Pri |
|---|---|---|
| F-D1 | Sample the onboard accelerometer/gyroscope at ≥50Hz; maintain a smoothed orientation estimate (pitch/roll). | P0 |
| F-D2 | Cycle recognition: calibrate a comfortable **neutral position** on quest start; detect one cycle as *tilt beyond threshold → stability window hold → return to neutral within window*; suppress duplicates (refractory ≥1.5s after a counted cycle). Exactly one deliberate cycle = exactly one `cycle` event; stillness = zero events. | P0 |
| F-D3 | Thresholds (tilt angle, stability window, refractory) adjustable at runtime over the telemetry channel for live calibration. | P0 |
| F-D4 | Stream telemetry to Next.js (WebSocket or HTTP POST): `cycle` events, throttled orientation (~10Hz) for the tilt gauge, and device state (RSSI, audio path, battery where available). Every message carries `input_source: "live"`. | P0 |
| F-D5 | Gate counting by quest state mirrored from the server: while `paused`/`stopped`, the device still streams orientation but marks `cycle` candidates `suppressed: true`; server remains the authority. | P0 |
| F-D6 | Audio path A (preferred): join the session RTC channel publishing mic + subscribing to agent audio, using a device token minted by the session API. Path B (fallback): sensing only; laptop/phone carries voice. The active path is reported in device state. | P0 |
| F-D7 | 480×480 screen mirror (where the starter setup permits): Mocha face (eyes + mouth driven by agent state), 3 progress pips, connection dot. No particles. | P2 |
| F-D8 | Local state resilience: if the network drops, keep sensing and buffer/display local progress on the device screen; on reconnect, resync without double-counting (monotonic `seq` per cycle). | P1 |

### 7.2 Backend (Next.js server)

| ID | Requirement | Pri |
|---|---|---|
| F-B1 | `POST /api/session/start` — create channel + UIDs, mint client RTC+RTM token (`RtcTokenBuilder.buildTokenWithRtm`) and the agent's channel token, start the agent via the proven quickstart path (`agora-agents` SDK shape from `quickstart-nextjs/app/api/invite-agent/route.ts`), store the session, return the client bundle. `target_cycles` configurable (default 3, range 1–5). | P0 |
| F-B2 | `POST /api/session/stop` — stop the agent, then release the session (reverse-order cleanup). | P0 |
| F-B3 | Quest engine (server-authoritative state machine): `idle → active → paused → active → completed`; `active|paused → stopped`; terminal states → `idle` on reset. Counts `cycle` events **only** in `active`. Emits `QuestState` deltas {state, progress, target, last_event, input_source, audio_path}. | P0 |
| F-B4 | Telemetry ingest (`POST /api/telemetry` or WS): stamp server time, validate (`seq` monotonic, state gating, refractory double-check), update engine, fan out via SSE, evaluate speech triggers. | P0 |
| F-B5 | Speech triggers: cycle acknowledged → persona-flavoured line via agent speak (`APPEND`); stage milestones (each gate stage, completion) → `INTERRUPT`-safe celebration; idle 20s in `active` → one gentle nudge (max 1 per idle period); **never** trigger from unvalidated or simulated-without-flag events. | P0 |
| F-B6 | Custom LLM tools registered with the agent: `pause_quest`, `resume_quest`, `end_quest`, `get_quest_state` — handlers call the quest engine; `get_quest_state` answers "how many left?" from live data so the agent never invents numbers. | P0 |
| F-B7 | Join config enables RTM delivery: `advanced_features.enable_rtm: true` + `parameters.data_channel: "rtm"` (+ `enable_metrics`, `enable_error_message`), matching the proven quickstart config. | P0 |
| F-B8 | `GET /api/events` SSE stream: `QuestState` deltas, agent state, connection health, input-source changes. | P0 |
| F-B9 | Session state store: in-memory (hackathon scope). | P0 |
| F-B10 | Honesty fields: every telemetry message and SSE payload carries `input_source` (`live` \| `simulator`) and `audio_path` (`device` \| `web`); the API rejects `cycle` events without a source tag. | P0 |

### 7.3 Web client (Next.js frontend)

| ID | Requirement | Pri |
|---|---|---|
| F-W1 | S1 Meet Mocha screen: living character, quest intro, start CTA. | P0 |
| F-W2 | S2 Quest Briefing: story card, movement coach animation, neutral-position calibration, target selector, audio-path indicator. | P0 |
| F-W3 | S3 Live Quest: Mocha character (agent state embodied), gates with staged opening, paw-trail progress, live tilt gauge, transcript, connection health, source badge, pause/resume/end controls. | P0 |
| F-W4 | S4 Outcome screens: Completed (garden celebration) and Ended (gentle sunset) — both warm, both show progress achieved, neither shows failure framing. | P0 |
| F-W5 | Real-time: validated cycle → first visible pixel ≤300ms (P95); agent state changes ≤200ms; transcript streams during speech. | P0 |
| F-W6 | Pause behaviour: non-blocking rest overlay; resume via button or voice; gates/progress hold state visibly. | P0 |
| F-W7 | Source badge: `LIVE DEVICE` (green pulse) or `SIMULATOR` (amber, persistent banner) at all times during a session; SIMULATOR mode is dev-only and never used in the recorded demo. | P0 |
| F-W8 | Offline/degraded banner driven by health telemetry; if telemetry dies entirely, freeze last state under a "reconnecting…" veil — no invented motion. | P0 |
| F-W9 | `prefers-reduced-motion` honoured across all animation per the UX spec. | P0 |

Full visual and interaction behaviour is specified in `docs/mocha-ux-specification.md`.

## 8. Non-Functional Requirements

| Category | Requirement |
|---|---|
| Latency | Cycle event → dashboard animation < 300ms (P95); cycle event → acknowledgment speech starts < 1s; user stops speaking → agent reply starts < 2.5s |
| Reliability | Recognition tuned so a comfortable deliberate cycle is counted ≥95% of the time and 10 minutes of stillness/jostling yields 0 counts (bench-tested before stage) |
| Resilience | Venue Wi-Fi is hostile: retried network calls with backoff; 15s agent-start watchdog; path-B audio fallback; device keeps sensing through drops (F-D8) |
| Performance | Dashboard 60fps sustained on a mid laptop (budget in UX spec §12) |
| Scalability | Hackathon scope: 1 device + 1 agent per session; note the ConvoAI default limit of 20 concurrent agents per App ID |
| Security | App Certificate only in server env; token auth only (`Authorization: agora token=…`), no Basic Auth; no secrets in the client bundle |
| Accessibility | `prefers-reduced-motion` honoured; live regions for progress and transcript; AA contrast; gentle-movement guidance in copy (see UX spec §11) |
| Ethics & safety | Voluntary participation; comfortable movements only; hardware kept secure; stop requests honoured instantly and warmly; no pressure mechanics anywhere in state or copy |

## 9. Voice Experience Requirements (the judging axis)

1. **Mocha is a dog, not a fitness app.** Curious, playful, warm. Short sentences. She reacts to *you*, not to a script: her excitement is proportional to real events.
2. **Counts come from sensors, not the LLM.** Progress statements are tool-backed (`get_quest_state`) or trigger-driven from validated events. The agent never invents numbers.
3. **Adaptivity is audible.** "I'm tired" → immediate, warm acceptance ("Let's rest — the gates will wait for us") **and** a real state change. Resume is greeted like a friend returning, not a task restarting.
4. **No pressure, ever.** Completion is celebrated; stopping early is honoured with the same warmth ("Every step counts — thank you for moving with me"). No guilt, no "are you sure you want to quit", no streak language.
5. **Proactive but sparse.** One idle nudge maximum per quiet spell; silence during concentration is fine. Effort should breathe.
6. **Barge-in friendly.** The participant can interrupt; Mocha yields gracefully.
7. **Demo-legible lines.** Short, concrete, number-clear sentences that survive a noisy room.

Voice direction: bright, warm female or neutral voice with a slight smile in it; measured pace; TTS voice confirmed against current provider docs in Phase 0 (never assumed). Example register (illustrative only — the demo shows real sensor-driven behaviour):

- Invite: "Hi, I'm Mocha! The royal garden gates are stuck, and I can't push them alone. Tilt the wheel gently, and bring it back — every turn helps!"
- Ack: "Yes! One gate is creaking open — I can see the garden!"
- Pause: "Rest time! I'll keep watch. Say 'resume' when your legs are ready."
- Complete: "THE GARDEN! You did it — we did it! Best. Quest. Ever."
- Early end: "Thank you for moving with me today. The garden will be here whenever you want to try again."

## 10. Stretch Goals (only after the core loop is green)

1. **Device face mirror** (F-D7) — Mocha's expression on the 480×480 screen; makes the device itself adorable on camera.
2. **Garden postcard** — S4 generates a shareable 1200×630 image (static render, no animation).
3. **Bloom persistence** — the garden stays open between demo runs on the attract screen, a quiet reward for the room.
4. **Second quest skin** — same engine, different story text (proves the engine is content-driven). Explicitly cut first if the clock bites.

## 11. Risks & Mitigations

| Risk | Likelihood | Mitigation |
|---|---|---|
| Hardware↔agent integration unverified (brief status) | High | Phase 0 hard gate: live IMU readings + two-way voice **in parallel** in the first 30 min; path-B audio fallback sanctioned by the brief |
| False cycle counts (jostle, pocket, pick-up) | High | Calibration on start; tilt threshold + stability window + return requirement + 1.5s refractory; server-side re-validation; thresholds live-tunable from the laptop mid-demo |
| Missed counts (threshold too strict) | Medium | Same live tuning; calibrate against a real participant's comfortable motion during rehearsal, not a developer's desk test |
| Agent improvises progress numbers | Medium | Tool-backed state (`get_quest_state`); triggers fire only from validated events; prompt forbids numeric invention |
| Spoken "pause" changes words but not state | Medium | State changes only via tool calls to the engine; acceptance test explicitly checks movement-doesn't-count-while-paused |
| Venue Wi-Fi instability | High | Path-B audio; offline banner + frozen-state veil (never fake data); rehearsed narration of resilience as designed behaviour |
| Participant discomfort / over-exertion | Low | Gentle target (3 cycles, adjustable down); movement is a comfortable seated-friendly tilt; stop honoured instantly; copy reviewed for pressure-free tone |
| 3-hour overrun | High | Phase gates with explicit exit criteria; feature freeze at minute 110; UX ships in tiers (core loop before ambience); stretch strictly gated |
| Simulated events mistaken for live hardware | Low (process) | F-B10/F-W7 honesty fields and badge; SIMULATOR banner is unmissable; demo video shows the physical device in frame |

## 12. Demo Runbook (target choreography, ~3 min)

- **T-0:00** — Dashboard on the attract screen: dusk garden, Mocha idling, gates closed. One line on the problem: parks invite us to move, but nothing invites us back.
- **T-0:20** — Introduce Mocha. Start the quest; connecting beat; Mocha's greeting lands. Source badge reads LIVE DEVICE.
- **T-0:45** — Participant tilts-and-returns the device. Gates creak to stage 1, paw stamps, Mocha acknowledges. Point at the badge: *real sensor, real voice, <1s.*
- **T-1:30** — Second cycle. Gates stage 2, sky warms. Third cycle in progress…
- **T-2:00** — Participant says "I'm tired." Mocha accepts warmly; RESTING overlay; facilitator shakes the device to show **nothing counts while paused**.
- **T-2:30** — "Resume." Final cycle → gates swing full open, garden reveal, celebration. (Alternative branch: end early → gentle sunset ending, proving adaptivity without pressure.)
- **T-3:00** — Close: today the device is handheld; tomorrow it's the exercise wheel in the park — same loop, real facilities. Distinguish what works today from the concept illustration.
- **Any point Wi-Fi dies** — offline banner + device keeps sensing; narrate as designed resilience.

## 13. Timeline (3-hour build, from the brief)

| Elapsed | Focus | Exit criterion |
|---|---|---|
| 0–30 min | Configure hardware and Agora **in parallel** | Live motion readings visible + working two-way voice session |
| 30–75 min | Connect movement events to the agent | **One real movement triggers one relevant spoken response** |
| 75–110 min | Quest state, personality, pause/resume/stop | A complete adaptive interaction (acceptance tests 4–6 green) |
| 110–135 min | Integrate and test; **feature freeze** | Repeatable demo with real sensor input, run twice |
| 135–180 min | Record demo, update README, submit | Honest demo video + submission ready |

Detailed phase plan in `docs/mocha-implementation-plan.md`.

## 14. Open Questions

1. Does the ESP-Mosaico starter SDK support joining an Agora RTC channel (mic + speaker) within the window? (Decides audio path A vs B — probe in Phase 0, default to B if any doubt.)
2. Event transport: WebSocket vs HTTP POST for device telemetry? (Default: WS if the starter stack has it, else POST; decide in Phase 0.)
3. MyBot starter repository — confirmed compatible with the provided kit before relying on it (brief flag).
4. Which LLM/TTS vendors are enabled on the team's Agora project? (Confirm via console/CLI in Phase 0; per-vendor config from current provider docs.)
5. Do hackathon rules permit path-B (laptop voice + real device sensing)? (Brief says "provided the hackathon rules permit" — confirm with organisers at kickoff.)

## 15. Acceptance Checklist (from the brief — the contract)

- [ ] Two-way Agora voice conversation works.
- [ ] Actual ESP-Mosaico sensor readings are visible during testing.
- [ ] One deliberate tilt-and-return produces one movement event; stillness does not increment progress.
- [ ] Movement updates the activity state and triggers a relevant agent response without manual intervention.
- [ ] Spoken pause or stop changes the activity state; movements no longer count while paused or stopped.
- [ ] Participant can resume from pause or end the session.
- [ ] Complete demo runs successfully at least twice.
- [ ] Video shows the actual physical interaction and explains the human value.
