# Mocha Park Challenge — Product Requirements Document

**One playful reason to move in a park you already use.**

| | |
|---|---|
| Project | Mocha Park Challenge — the demo prototype of *Mocha* (companion) and *Mocha Play* (intelligent physical activities) |
| Event | Physical AI Hackathon · Best Innovation track · 3-hour build |
| Stack | ESP-Mosaico dev kit (IMU) · Agora Conversational AI · Next.js |
| Status | Proposed prototype — hardware-to-agent integration **not yet verified** (Phase 0 gate) |
| Source brief | `docs/mocha-park-challenge-brief.md` |
| Related | `docs/mocha-prd.md` (Mocha's Royal Quest — the sanctioned fallback story) |

---

## 1. Background & Problem

Physical inactivity and social disconnection affect children, adults, families and older adults alike. Parks, playgrounds and recreational facilities already exist — what is missing is not infrastructure but *invitation*. The hackathon question: **how might Physical AI encourage children, adults and older generations to move, play, explore and connect in the physical world?**

Mocha's answer inverts the usual AI pitch: instead of AI helping humans do less, **AI gives humans an enjoyable reason to move more**. Mocha is a curious, playful dog who *needs human companionship to explore the world*. The participant's real-world movement is what carries her story forward. The relationship is the mechanic: you don't exercise for a score, you take a friend for a walk.

**Today's prototype — Mocha Park Challenge.** One handheld ESP-Mosaico device, one Agora voice agent, one short park-inspired physical activity. Mocha invites the participant to play, the IMU detects the intended movement, Mocha responds through voice and the web storybook reacts on screen, and the participant can pause, resume or stop by speaking. At the end Mocha celebrates participation — completing and stopping early are both good outcomes.

### The two interactions (decided at the first hardware check)

| | **Preferred — Exploration ("carry-and-explore")** | **Fallback — Tilt-and-return ("the wheel")** |
|---|---|---|
| Movement | Participant carries Mocha and walks gently; stillness (standing, sitting) pauses her world | Participant tilts the handheld device ~30° and returns it to neutral — one deliberate cycle |
| Detection | Movement-vs-stillness: sustained motion bout above a calibrated threshold | Tilt beyond threshold → stability hold → return to neutral, with refractory |
| Story | *Mocha's Park Wander* — she can't explore the park on her own; every stretch of walking discovers a new park spot | *Royal Quest* — turning the park's exercise wheel to open the royal garden gates |
| Audience fit | Children, adults, families walking together; **older adults walk at their own pace — walking speed is irrelevant, moving vs still is all that counts** | Seated-friendly; the gentlest possible movement |
| Gate | **Chosen only if** the first hardware check proves the motion pipeline reliably distinguishes movement from stillness on the real device, reusable without restarting the build | Default if the check fails |

The build implements **both** behind one activity-state abstraction and one mode flag (`explore` | `tilt`). The decision at the hardware check is a configuration choice, not a rebuild (see §6.4, §9.2 F-B11).

## 2. Product Vision

A participant picks up the device. Mocha greets them and asks them to take her on a short walk through the park (or, in fallback, to help her turn the stuck wheel). The device senses real movement. Every valid movement advances the shared activity state: the park path on the big screen extends to the next landmark, Mocha's voice responds to what the hardware actually detected, and the connection badge proves the input is live hardware. If the participant says "I'm tired" or "pause", Mocha genuinely rests: movement no longer advances progress until the participant says "resume". Finishing opens the park in celebration; stopping early earns an equally warm sunset. **No pressure, ever — participation is voluntary and the product behaves that way in state, not just in copy.**

A **Next.js app** is the judge-facing storybook stage and the system control plane:

- **Experience stage** — the handheld screen cannot carry a demo for a room of judges. The Next.js UI renders Mocha as a living animated character, the current activity and its progress, the real hardware connection status, and an honest "what is real right now" indicator. Participant and web progress stay visible together.
- **Control plane** — agent session lifecycle, token minting, persona config, telemetry ingestion, the activity state machine, and the trigger layer that turns real movement events into agent speech.
- **Honesty layer** — the brief is explicit: *never present simulated sensor events as live hardware input*. Input source (live device vs simulator) and audio path (device vs laptop) are first-class, always-visible states.

### The core loop (from the brief — this is the product)

| Step | Participant experience | System behaviour |
|---|---|---|
| 1. Invite | Mocha asks the participant to take her exploring (or to turn the wheel) | Agora starts the activity; agent greeting lands |
| 2. Move | Participant walks gently carrying Mocha (explore) or tilts-and-returns the device (tilt) | ESP-Mosaico detects **one** valid movement event; stillness produces none |
| 3. Respond | Mocha acknowledges progress through voice; the park reacts on screen | A real sensor event updates the single shared activity state and triggers an Agora response |
| 4. Adapt | Participant says they are tired or asks to stop | Agent pauses; movement does not advance progress until resumed |
| 5. Complete | Participant resumes and finishes, or ends the activity | Mocha celebrates participation; stopping early is honoured with equal warmth |

## 3. Goals & Success Criteria

| ID | Goal | Success criterion |
|---|---|---|
| G1 | Real closed loop | One valid movement produces exactly one movement event; stillness produces none; event → spoken acknowledgment **< 1s**; event → on-screen reaction **< 300ms** |
| G2 | Genuine adaptivity | Spoken "pause"/"I'm tired"/"stop" changes the **activity state** (not just the agent's words); movement while paused/stopped does not count — enforced server-side; spoken "resume" continues from preserved progress |
| G3 | Mocha feels alive | Warm, playful dog persona; proactive but sparse encouragement; celebrates effort, never guilt-trips; distinct TTS voice audible in the first 3 seconds |
| G4 | Living park storybook | Mocha, the park path, progress landmarks, live transcript and ambient world all react to real events; 60fps on a mid laptop; legible from across the room |
| G5 | Honesty & resilience | Input source (LIVE DEVICE / SIMULATOR) and audio path (device / laptop) always visible; if device audio is blocked, laptop/phone carries Agora voice while the real ESP-Mosaico senses; Wi-Fi loss shows a clear banner — no fake data, ever |
| G6 | Repeatable demo | Full acceptance checklist (§17) green; complete interaction works **three times in a row** on the demo setup; honest demo video recorded |

### Non-goals

- Medical or fitness claims: the prototype is **not a medical device**, does not assess technique, prescribe activity, or claim health outcomes.
- Motion model training — recognition is thresholds + stability windows, per the brief.
- Multiple games, multiple devices, accounts, or cloud persistence beyond the demo session.
- Building new park infrastructure — the park is already there; Mocha makes it inviting.
- Exercise "scoring", leaderboards, streaks, or any pressure mechanic.

## 4. Personas & Users

**Primary: the demo participant** — a judge or volunteer; in the narrative and potentially in the room, a child, an adult, a family pair or an older adult. Needs: zero onboarding, comfortable movement at any pace, instant audible feedback, and a graceful way to stop at any time. An older adult must be able to walk *slowly* and still have every step count — the detection axis is moving-vs-still, never speed.

**Secondary: judges (non-participants)** — watch the dashboard, not the device. Need: understand cause and effect (movement → world change → voice) without hearing the audio clearly, and trust that the input is real (§8 honesty system).

**Tertiary: the build team** — 3 hours, ~4 people. Needs: a phased plan whose core loop lands by minute 75, a **decision gate at the first hardware check** with a rehearsed fallback, live-tunable motion thresholds, and zero rebuild between modes.

**Design audience (narrative):** intergenerational pairs — a grandparent and grandchild exploring a park together. Every UX decision is checked against "would this feel welcoming to both?"

## 5. User Stories

| # | Story | Priority |
|---|---|---|
| US1 | As a participant, Mocha greets me and explains the activity in one breath, so I know what to do without reading anything. | P0 |
| US2 | As a participant, each stretch of walking visibly advances the park path and Mocha acknowledges me, so my effort feels seen. | P0 |
| US3 | As a participant, standing still or fidgeting never counts, so progress always means I really moved. | P0 |
| US4 | As a participant, I can say "I'm tired" or "pause" and everything genuinely holds — no movement counts — so I feel in control. | P0 |
| US5 | As a participant, I can say "resume" and continue from where I stopped. | P0 |
| US6 | As a participant, I can end the activity at any point and Mocha responds warmly, without making me feel I failed. | P0 |
| US7 | As a participant, finishing the activity opens the park in a celebration that feels worth the effort. | P0 |
| US8 | As a judge, I can see at a glance that the sensor input is live hardware (or explicitly labelled simulation), so I trust what I'm seeing. | P0 |
| US9 | As a judge, I see Mocha's listening/thinking/speaking states and the live transcript, so the voice loop is legible without audio. | P1 |
| US10 | As a participant, I see a live movement meter mirroring my real device motion, so I understand what counts without instruction. | P1 |
| US11 | As a facilitator, I can adjust the activity target (default 3 movement events, range 1–5) and switch interaction mode for the participant's comfort. | P1 |
| US12 | As a participant using the device alone, the 480×480 screen mirrors Mocha's expression and progress pips (where the starter setup permits). | P2 |
| US13 | As an older adult, I can walk slowly and still be counted, and I can pause or stop with one word. | P0 |

## 6. System Architecture

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ Next.js App (laptop / Vercel)                                              │
│  ┌───────────────────────┐   ┌─────────────────────────────────────────┐  │
│  │ Frontend (React)      │   │ Backend (Route Handlers / server)       │  │
│  │ • Meet Mocha / briefing│  │ • POST /api/session/start|stop          │  │
│  │ • Live activity       │◄─►│ • Token minting (RTC+RTM, agora-token)  │  │
│  │   storybook (per mode)│SSE│ • ConvoAI agent lifecycle (join/leave/  │  │
│  │ • Mocha character rig │   │   speak/update)                         │  │
│  │ • Park path / wheel,  │   │ • Telemetry ingest (WS/HTTP from device)│  │
│  │   transcript          │   │ • Activity engine: idle/active/paused/  │  │
│  └───────────────────────┘   │   completed/stopped + progress          │  │
│                              │ • Triggers: movement → agent speech     │  │
│                              │ • LLM tools: pause/resume/end/state     │  │
│                              └─────────────────────────────────────────┘  │
└───────┬──────────────────────────────┬─────────────────────────────────────┘
        │ HTTPS + WebSocket/SSE        │ REST (token auth)
        │                              ▼
┌───────┴────────────────────┐   ┌──────────────────────────────┐
│ ESP-Mosaico device         │   │ Agora ConvoAI Engine         │
│ • IMU sampling ≥50Hz       │   │ • ASR → LLM → TTS            │
│ • Recognition layer,       │   │ • Agent joins RTC channel    │
│   mode-selected:           │   │ • RTM: transcripts, state,   │
│   explore: movement-bout   │   │   tool calls                 │
│   tilt: tilt-and-return    │   │                              │
│ • Telemetry: movement,     │   │                              │
│   orientation ~10Hz, state │   │                              │
│ • Optional RTC audio path  │   │                              │
│   (mic+speaker) OR sensing │   │                              │
│   only + laptop audio      │   │                              │
│ • 480×480 face mirror      │   │                              │
└────────────────────────────┘   └──────────────────────────────┘
```

### 6.1 Data flows

1. **Voice loop** — participant speech → RTC channel → agent (ASR/LLM/TTS) → agent audio → device speaker (path A) or laptop/phone speaker (path B). Path B is the sanctioned fallback from the brief: *real ESP-Mosaico for sensing, Agora voice on laptop/phone*, provided hackathon rules permit.
2. **Event loop** — device movement events → Next.js telemetry ingest → engine validates state → SSE to dashboard (path/paws/landmarks animation) **and** trigger → agent `speak` (acknowledgment). Both legs fire from the same validated event, so screen and voice can never disagree.
3. **Control loop** — participant speech → agent LLM **tool call** (`pause_activity` / `resume_activity` / `end_activity`) → Next.js API → engine state change → broadcast. The words alone never change state; only the tool call does (brief requirement).
4. **Session lifecycle is server-owned** — the client never starts the agent directly; agent `user-joined` in RTC is the "live" signal, not the `/join` HTTP 200.

### 6.2 The mode flag

`interaction_mode: 'explore' | 'tilt'` is set on session start (default `explore`; switched at the hardware check if the check fails). The recognition layer and the **narrative skin** (story copy, briefing illustration, progress metaphor, celebration) are mode-dependent; the engine, telemetry validation, honesty fields and voice-control tools are **mode-independent** — one activity state drives both interactions.

### 6.3 Reuse from the existing build

`mocha/` already contains the proven Royal Quest stack on the identical foundation (Next.js 16, React 19, `agora-rtc-react`, `agora-rtm`, `agora-agent-client-toolkit`, `agora-agents`, `agora-token`, `framer-motion`, `zustand`, `ws`), including the server-authoritative quest engine (`server/quest/engine.ts`), telemetry hub, SSE fan-out, agent wrapper and the full tilt-mode UI. The Park Challenge **extends** this build: it adds the explore recognition path, a mode flag through the stack, mode-aware persona/trigger copy, and the park-day UI skin. The tilt path remains as the fallback — already working is the best possible fallback.

### 6.4 The first hardware check (the decision gate)

At the first hardware check, with the actual device, the team alternates between **carrying Mocha in motion** and **holding her still** and records a confusion matrix (moved-vs-still, 10 repetitions). **Explore is chosen only if** the motion pipeline reliably separates the two (target: ≥9/10 correct both ways, zero false "movement" while deliberately still for 30s) **and** the pipeline can be reused without restarting the build. Otherwise the mode flag switches to `tilt` and the Royal Quest story ships. Both outcomes are fully rehearsed; the checklist below passes identically in both modes.

## 7. Functional Requirements

### 7.1 Device firmware (ESP-Mosaico)

| ID | Requirement | Pri |
|---|---|---|
| F-D1 | Sample the onboard accelerometer/gyroscope at ≥50Hz; maintain a smoothed acceleration-magnitude estimate (high-passed to remove gravity) and orientation (pitch/roll). | P0 |
| F-D2a | **Explore recognition:** compute a movement score from a sliding window of high-passed acceleration magnitude (e.g., std-dev over ~1.5s). A **movement bout** = score above threshold **continuously for ≥ holdMs** (start ~3s), ended by stillness ≥ stillMs (start ~1s). One bout = one `movement` event; refractory ≥4s after a counted bout. Walking slowly must count; standing, sitting or deliberate stillness must not. | P0 |
| F-D2b | **Tilt recognition (fallback):** calibrate a comfortable neutral position on activity start; one cycle = tilt beyond threshold (~30°) → stability hold (~300ms) → return to neutral within window (~2s); refractory ≥1.5s. Exactly one deliberate cycle = one `movement` event. | P0 |
| F-D3 | Thresholds (movement score/hold/still for explore; tilt angle/stability/return/refractory for tilt) adjustable at runtime over the telemetry channel for live calibration. | P0 |
| F-D4 | Stream telemetry to Next.js (WebSocket or HTTP POST): `movement` events, throttled orientation (~10Hz) for the live movement mirror, and device state (RSSI, audio path, battery where available). Every message carries `input_source: "live"`. | P0 |
| F-D5 | Gate counting by activity state mirrored from the server: while `paused`/`stopped`, the device still streams but marks movement candidates `suppressed: true`; server remains the authority. | P0 |
| F-D6 | Audio path A (preferred): join the session RTC channel publishing mic + subscribing to agent audio, using a device token minted by the session API. Path B (fallback): sensing only; laptop/phone carries voice. The active path is reported in device state. | P0 |
| F-D7 | 480×480 screen mirror (where the starter setup permits): Mocha face (eyes + mouth driven by agent state), N progress pips, connection dot. No particles. | P2 |
| F-D8 | Local state resilience: if the network drops, keep sensing and buffer/display local progress on the device screen; on reconnect, resync without double-counting (monotonic `seq` per event). | P1 |
| F-D9 | Mode reporting: device announces its recognition mode (`explore`/`tilt`) in state messages; server rejects events whose mode disagrees with the session mode. | P0 |

### 7.2 Backend (Next.js server)

| ID | Requirement | Pri |
|---|---|---|
| F-B1 | `POST /api/session/start` — create channel + UIDs, mint client RTC+RTM token (`RtcTokenBuilder.buildTokenWithRtm`) and the agent's channel token, start the agent via the proven quickstart path (`agora-agents` SDK shape from `quickstart-nextjs/app/api/invite-agent/route.ts`), store the session, return the client bundle. `target_movements` configurable (default 3, range 1–5) and `interaction_mode` (`explore` default, `tilt` fallback). | P0 |
| F-B2 | `POST /api/session/stop` — stop the agent, then release the session (reverse-order cleanup). | P0 |
| F-B3 | Activity engine (server-authoritative state machine): `idle → active → paused → active → completed`; `active|paused → stopped`; terminal states → `idle` on reset. Counts `movement` events **only** in `active`; validates `seq` monotonic + refractory double-check regardless of mode. Emits state deltas {state, progress, target, last_event, input_source, audio_path, interaction_mode}. | P0 |
| F-B4 | Telemetry ingest (`POST /api/telemetry` or WS): stamp server time, validate (`seq` monotonic, state gating, mode match, refractory), update engine, fan out via SSE, evaluate speech triggers. | P0 |
| F-B5 | Speech triggers per mode: movement acknowledged → persona-flavoured line via agent speak (`APPEND`); stage milestones → `INTERRUPT`-safe celebration; idle 20s in `active` → one gentle nudge (max 1 per idle period); **never** trigger from unvalidated or simulated-without-flag events. | P0 |
| F-B6 | Custom LLM tools registered with the agent: `pause_activity`, `resume_activity`, `end_activity`, `get_activity_state` — handlers call the engine; `get_activity_state` answers "how many left?" from live data so the agent never invents numbers. | P0 |
| F-B7 | Join config enables RTM delivery: `advanced_features.enable_rtm: true` + `parameters.data_channel: "rtm"` (+ `enable_metrics`, `enable_error_message`), matching the proven quickstart config. | P0 |
| F-B8 | `GET /api/events` SSE stream: state deltas, agent state, connection health, input-source changes, mode changes. | P0 |
| F-B9 | Session state store: in-memory (hackathon scope). | P0 |
| F-B10 | Honesty fields: every telemetry message and SSE payload carries `input_source` (`live` \| `simulator`) and `audio_path` (`device` \| `web`); the API rejects `movement` events without a source tag. | P0 |
| F-B11 | Mode switch: `PATCH /api/session/:id` accepts `{ interaction_mode }` while `idle`; switching re-keys the persona/story skin without touching engine state. The hardware-check decision lands here. | P0 |

### 7.3 Web client (Next.js frontend)

| ID | Requirement | Pri |
|---|---|---|
| F-W1 | S1 Meet Mocha screen: living character, activity intro, start CTA. | P0 |
| F-W2 | S2 Briefing (mode-aware): story card, movement coach animation (walking ghost for explore / tilting wheel ghost for tilt), calibration, target selector, audio-path indicator. | P0 |
| F-W3 | S3 Live Activity: Mocha character (agent state embodied), the progress metaphor per mode (explore: winding park path with landmarks; tilt: the royal gates), live movement meter mirroring real device motion, transcript, connection health, source badge, pause/resume/end controls. | P0 |
| F-W4 | S4 Outcome screens: Completed (park celebration) and Ended (gentle sunset) — both warm, both show progress achieved, neither shows failure framing. | P0 |
| F-W5 | Real-time: validated movement → first visible pixel ≤300ms (P95); agent state changes ≤200ms; transcript streams during speech. | P0 |
| F-W6 | Pause behaviour: non-blocking rest overlay; resume via button or voice; progress metaphor holds state visibly. | P0 |
| F-W7 | Source badge: `LIVE DEVICE` (green pulse) or `SIMULATOR` (amber, persistent banner) at all times during a session; SIMULATOR mode is dev-only and never used in the recorded demo. | P0 |
| F-W8 | Offline/degraded banner driven by health telemetry; if telemetry dies entirely, freeze last state under a "reconnecting…" veil — no invented motion. | P0 |
| F-W9 | `prefers-reduced-motion` honoured across all animation per the UX spec. | P0 |
| F-W10 | Participant + web progress visible together: the layout keeps the physical participant, Mocha's reactions and the progress metaphor on screen simultaneously — the judge-facing composition per the brief. | P0 |

Full visual and interaction behaviour is specified in `docs/mocha-park-challenge-ux-specification.md`.

## 8. Honesty & State Indicator (product contract)

The brief's integrity rule — *never present simulated sensor events as live hardware input* — is a visible system, not a footnote:

| Indicator | Live | Degraded/Simulated |
|---|---|---|
| Source badge | `LIVE DEVICE`, leaf green, 2s pulse | `AWAITING DEVICE` muted / `SIMULATOR` amber + persistent banner |
| Movement meter | Full colour, real stream | Hidden (no stream) or desaturated (paused) |
| Voice path chip | "Voice: this device" | "Voice: laptop + real sensor" (path B — legitimate, labelled) |
| Counts/landmarks | Only from validated `movement` events | Never rendered from unvalidated input |

Every indicator is driven by the same SSE state payloads as the rest of the UI — one source of truth, no parallel "demo mode" wiring.

## 9. Non-Functional Requirements

| Category | Requirement |
|---|---|
| Latency | Movement event → dashboard animation < 300ms (P95); event → acknowledgment speech starts < 1s; user stops speaking → agent reply starts < 2.5s |
| Reliability | Explore: a comfortable slow walk is counted ≥95% of the time; 10 minutes of standing/sitting/fidgeting yields 0 counts; deliberate stillness never advances progress. Tilt: a comfortable deliberate cycle counted ≥95%; 10 min stillness/jostling yields 0 counts. Bench-tested before stage in the chosen mode. |
| Resilience | Venue Wi-Fi is hostile: retried network calls with backoff; 15s agent-start watchdog; path-B audio fallback; device keeps sensing through drops (F-D8) |
| Performance | Dashboard 60fps sustained on a mid laptop (budget in UX spec) |
| Scalability | Hackathon scope: 1 device + 1 agent per session; note the ConvoAI default limit of 20 concurrent agents per App ID |
| Security | App Certificate only in server env; token auth only; no secrets in the client bundle |
| Accessibility | `prefers-reduced-motion` honoured; live regions for progress and transcript; AA contrast; gentle-movement guidance in copy; slow walking counts (US13) |
| Ethics & safety | Voluntary participation; comfortable movements only; hardware kept secure; stop requests honoured instantly and warmly; no pressure mechanics anywhere in state or copy |

## 10. Voice Experience Requirements (the judging axis)

1. **Mocha is a dog, not a fitness app.** Curious, playful, warm. Short sentences. She reacts to *you*, not to a script: her excitement is proportional to real events.
2. **Counts come from sensors, not the LLM.** Progress statements are tool-backed (`get_activity_state`) or trigger-driven from validated events. The agent never invents numbers.
3. **Adaptivity is audible.** "I'm tired" → immediate, warm acceptance ("Let's rest — the park will wait for us") **and** a real state change. Resume is greeted like a friend returning, not a task restarting.
4. **No pressure, ever.** Completion is celebrated; stopping early is honoured with the same warmth ("Every step counts — thank you for walking with me"). No guilt, no "are you sure", no streak language.
5. **Proactive but sparse.** One idle nudge maximum per quiet spell; silence during concentration is fine. Effort should breathe.
6. **Barge-in friendly.** The participant can interrupt; Mocha yields gracefully.
7. **Demo-legible lines.** Short, concrete, number-clear sentences that survive a noisy room.
8. **Pace-inclusive.** In explore mode Mocha praises *moving*, never speed — "I love how we wobble along together!" She never comments on how fast or slow anyone walks.

Voice direction: bright, warm female or neutral voice with a slight smile in it; measured pace; TTS voice confirmed against current provider docs in Phase 0 (never assumed). Example register per mode (illustrative — the demo shows real sensor-driven behaviour):

**Explore — *Mocha's Park Wander*:**
- Invite: "Hi, I'm Mocha! I've never been past the park gate — will you carry me exploring? Just walk gently with me, and we'll find the best spots together!"
- Ack: "Yes! I can feel us moving — we're really exploring! I smell flowers already!"
- Milestone: "We found the big tree! Three more wonders and we've seen the whole park!"
- Pause: "Rest time! I'll watch the clouds. Say 'resume' when you're ready."
- Complete: "THE POND! We saw the whole park — best walk ever. You're my favourite explorer."
- Early end: "Thank you for walking with me today. The park will be here whenever you want to explore more."

**Tilt — *Royal Quest* (fallback, from `docs/mocha-prd.md` §9):**
- Invite: "Hi, I'm Mocha! The royal garden gates are stuck, and I can't push them alone. Tilt the wheel gently, and bring it back — every turn helps!"
- Ack / pause / complete / early end per the Royal Quest register.

## 11. Stretch Goals (only after the core loop is green)

1. **Device face mirror** (F-D7) — Mocha's expression on the 480×480 screen; makes the device itself adorable on camera.
2. **Park postcard** — S4 generates a shareable 1200×630 image (static render, no animation).
3. **Landmark persistence** — discovered landmarks stay discovered between demo runs on the attract screen, a quiet reward for the room.
4. **Second explore skin** — same engine, different park story (proves content-driven). Explicitly cut first if the clock bites.

## 12. Risks & Mitigations

| Risk | Likelihood | Mitigation |
|---|---|---|
| Hardware↔agent integration unverified (brief status) | High | Phase 0 hard gate: live IMU readings + two-way voice **in parallel** in the first 30 min; path-B audio fallback sanctioned by the brief |
| Explore mode can't separate slow walking from stillness | Medium | The first hardware check exists exactly for this; decision matrix with a clear bar (§6.4); tilt fallback is already built and rehearsed — mode flag flip, not a restart |
| False movement counts (jostle, hand gestures, putting the device down) | High | High-passed magnitude + hold-time + stillness-exit + refractory; server-side re-validation; thresholds live-tunable from the laptop mid-demo; deliberate-stillness bench test |
| Missed counts (threshold too strict for slow walkers) | Medium | Tune against a real participant's comfortable walk during rehearsal, including the slowest walker on the team (US13); live tuning; drop target before dropping people |
| Agent improvises progress numbers | Medium | Tool-backed state (`get_activity_state`); triggers fire only from validated events; prompt forbids numeric invention |
| Spoken "pause" changes words but not state | Medium | State changes only via tool calls to the engine; acceptance test explicitly checks movement-doesn't-count-while-paused |
| Venue Wi-Fi instability | High | Path-B audio; offline banner + frozen-state veil (never fake data); rehearsed narration of resilience as designed behaviour |
| Participant discomfort / over-exertion | Low | Gentle target (3 events, adjustable down); explore requires only walking at one's own pace; tilt is a seated-friendly tilt; stop honoured instantly; copy reviewed for pressure-free tone |
| 3-hour overrun | High | Phase gates with explicit exit criteria; feature freeze at minute 110; UX ships in tiers (core loop before ambience); stretch strictly gated |
| Simulated events mistaken for live hardware | Low (process) | F-B10/F-W7 honesty fields and badge; SIMULATOR banner is unmissable; demo video shows the physical device in frame |

## 13. Demo Runbook (target choreography, ~3 min)

- **T-0:00** — Dashboard on the attract screen: sunny park, Mocha idling, path unwalked. One line on the problem: the park already invites us to move — Mocha gives us a reason to say yes.
- **T-0:20** — Introduce Mocha. Start the activity; connecting beat; Mocha's greeting lands. Source badge reads LIVE DEVICE; mode chip reads the chosen interaction.
- **T-0:45** — Participant walks gently carrying Mocha (or tilts-and-returns). The movement meter fills gold, the path extends to landmark 1, Mocha acknowledges. Point at the badge: *real sensor, real voice, <1s.*
- **T-1:30** — Second movement. Landmark 2, sky warms, birds gather. Third in progress…
- **T-2:00** — Participant says "I'm tired." Mocha accepts warmly; RESTING overlay; facilitator walks/shakes the device to show **nothing counts while paused**.
- **T-2:30** — "Resume." Final movement → park fully opens, celebration. (Alternative branch: end early → gentle sunset ending, proving adaptivity without pressure.)
- **T-3:00** — Close: today Mocha rides in a handheld device; tomorrow she's beside the real facilities in the park — same loop, real places. Distinguish what works today from the concept illustration.
- **Any point Wi-Fi dies** — offline banner + device keeps sensing; narrate as designed resilience.

## 14. Timeline (3-hour build, from the brief)

| Elapsed | Focus | Exit criterion |
|---|---|---|
| 0–30 min | Configure hardware and Agora **in parallel**; **run the first hardware check and choose the interaction** | Live motion readings visible + working two-way voice session + mode decision made |
| 30–75 min | Connect movement events to the agent | **One real movement triggers one relevant spoken response** |
| 75–110 min | Activity state, personality, pause/resume/stop | A complete adaptive interaction (acceptance tests 4–6 green) |
| 110–135 min | Integrate and test; **feature freeze** | Repeatable demo with real sensor input, three runs in a row |
| 135–180 min | Record demo, update README, submit | Honest demo video + submission ready |

Detailed phase plan in `docs/mocha-park-challenge-implementation-plan.md`.

## 15. Open Questions

1. Does the ESP-Mosaico starter SDK support joining an Agora RTC channel (mic + speaker) within the window? (Decides audio path A vs B — probe in Phase 0, default to B if any doubt.)
2. Event transport: WebSocket vs HTTP POST for device telemetry? (Default: WS if the starter stack has it, else POST; decide in Phase 0.)
3. MyBot starter repository — confirmed compatible with the provided kit before relying on it (brief flag).
4. Which LLM/TTS vendors are enabled on the team's Agora project? (Confirm via console/CLI in Phase 0; per-vendor config from current provider docs.)
5. Do hackathon rules permit path-B (laptop voice + real device sensing)? (Brief says "provided the hackathon rules permit" — confirm with organisers at kickoff.)
6. How tolerant is the explore pipeline of *very* slow walking (older-adult pace)? (Decided at the hardware check with the slowest walker on the team doing the carrying.)

## 16. Demo & Submission Requirements

- Two-minute video: problem → meet Mocha → live movement-to-voice → spoken pause → resume (or stop) → celebration → today's reality vs concept. **Device in frame for every movement.** No simulated events presented as live.
- Four presentation slides; cover image; public GitHub repo with setup instructions describing the verified interaction.
- Submission form links verified by opening each one.

## 17. Acceptance Checklist (from the brief — the contract)

- [ ] Mocha invites the participant to try the activity.
- [ ] The selected movement is detected reliably on the actual device. Stillness leaves progress unchanged. If using tilt-and-return, one deliberate cycle advances progress once.
- [ ] A valid motion event visibly advances the activity and triggers an audible Agora response.
- [ ] Spoken pause holds progress even if the participant moves again. Spoken resume continues from that point. Spoken stop ends the activity.
- [ ] Mocha acknowledges participation at the end.
- [ ] The complete physical interaction works three times in a row on the demo setup.
