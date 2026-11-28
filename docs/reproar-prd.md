# RepRoar — Product Requirements Document

**AI Voice Fitness Coach — motion in, motivation out.**

| | |
|---|---|
| Project | RepRoar |
| Event | Physical AI Hackathon Malaysia 2026 · Kuala Lumpur · Nov 28, 2026 |
| Track | Voice-First AI — Conversational AI + Hardware (Agora × Espressif) |
| Team | 2–4 people · 4.5-hour build window (11:00–15:30) after 1-hr workshop |
| Stack | ESP-Mosaico dev kit (ESP32-S31) · Agora Conversational AI · Next.js |
| Status | Approved build — deck decision: *"Build RepRoar. Steal Mata's best trick."* |

---

## 1. Background & Problem

Hackathon judging is weighted toward **voice experience quality** — *"the project whose voice interaction feels magical wins."* The team evaluated two candidates:

- **RepRoar** — AI fitness companion (IMU + voice). Dead-center theme fit, HIGH feasibility in 4.5h, <1s feedback latency, low demo risk. Risk: it's a common trope — it wins or loses on **personality**.
- **Mata** — wearable vision assistant for the visually impaired. High empathy, but a 6-hop cloud pipeline (capture → upload → VLM → TTS) with venue-Wi-Fi risk, and depends on hardware (ToF, vibration motor) **not in the Mosaico box**.

**Decision:** RepRoar is the core. One Mata-style camera moment (hydration logging) is a stretch bonus, never a dependency.

The problem RepRoar solves for the demo: exercise reps are solitary and boring, and counting/form feedback usually needs a human coach or a phone app that stares back at you. RepRoar makes the *device* the coach: you move, it sees the movement (IMU), and it talks to you like a living trainer.

## 2. Product Vision

A participant picks up the ESP-Mosaico device, picks a coach personality, and starts an exercise (e.g., squats, bicep curls, or device "rows"). The onboard IMU tracks every rep — count, tempo, and range of motion. An **Agora Conversational AI agent** in a selectable persona — **drill sergeant 💂** or **supportive physio 💚** — counts reps out loud, comments on tempo and form, responds to spoken commands ("pause", "how many left?"), and celebrates milestones in real time.

A **Next.js dashboard** is the judge-facing showpiece: a large, heavily animated live view with the rep counter, form score, tempo gauge, live transcript, and a voice-reactive "energy orb" visualizing the agent's speaking/listening state. The device's 480×480 touchscreen mirrors a minimal rep counter so the experience also works device-only.

### Why Next.js when the hardware has a screen?

- The 480×480 device screen cannot carry a demo for a room of judges; the Next.js UI runs on a laptop/projector as the live stage.
- Next.js is the **control plane**: agent session lifecycle, token minting, persona config, IMU telemetry ingestion, and the trigger layer that turns rep events into agent speech.
- The same app serves the results screen, session history, and demo runbook.

## 3. Goals & Success Criteria

| ID | Goal | Success criterion |
|---|---|---|
| G1 | Real-time rep sensing | IMU rep counting (squat/curl/row) with ≥90% count accuracy on a live demo participant; rep→voice feedback loop **< 1s** |
| G2 | A coach that feels alive | Agent speaks persona-consistent coaching without scripted feel; responds to "pause", "how am I doing", "switch to physio"; latency of a spoken answer < 2.5s after the user stops talking |
| G3 | Personality differentiation | Two selectable personas (sergeant/physio) with distinct prompts **and distinct TTS voices**; mid-session switch works without leaving the channel |
| G4 | Animated live dashboard | Rep counter, form score, tempo, transcript, and voice orb all update live; every rep triggers a visible animation within 300ms of the IMU event |
| G5 | Demo insurance | If venue Wi-Fi dies, device falls back to canned local TTS coaching and the UI shows a clear offline banner; core rep counting never depends on the network |
| G6 | Sponsor alignment | Voice interaction is the visible core of the demo; Agora ConvoAI lifecycle (join → converse → leave) is exercised live on stage |

### Non-goals

- Medical/clinical accuracy of form analysis (heuristics, not biomechanics).
- Multi-user or multiplayer workouts.
- Full workout-program planning, accounts, or cloud persistence beyond the demo session.
- Mata as a standalone build. Camera features beyond the single hydration moment.

## 4. Personas & Users

**Primary: demo participant** — a judge or volunteer on stage doing 10–20 squats. Needs: zero onboarding friction, audible feedback, fun.
**Secondary: judges (non-participants)** — watch the dashboard, not the device. Need: understand what's happening without hearing the coach clearly.
**Tertiary: the build team** — 4.5 hours, 2–4 people. Needs: a plan with a robust core, live-tunable thresholds, and a fallback path.

## 5. User Stories

| # | Story | Priority |
|---|---|---|
| US1 | As a participant, I pick up the device and the coach greets me by persona, so I immediately know how to start. | P0 |
| US2 | As a participant, every rep I complete is counted out loud and shown on the big screen, so effort feels acknowledged. | P0 |
| US3 | As a participant, I can say "pause" and the coach holds my progress and offers a break. | P0 |
| US4 | As a participant, I can ask "how many reps left?" and get an answer from live session data. | P0 |
| US5 | As a judge, I can flip the persona between drill sergeant and physio mid-set and hear the coaching style change. | P0 |
| US6 | As a participant, I get corrected when my tempo is too fast and encouraged when my range improves. | P1 |
| US7 | As a judge, if the Wi-Fi dies, I still see rep counting continue on device with canned voice, so the demo survives. | P0 |
| US8 | As a participant, at the end I see a results screen with my score, best streak, and a shareable summary. | P1 |
| US9 | As a participant, I can show my water bottle to the camera and the coach logs hydration (stretch). | P2 |
| US10 | As a judge, I see a live transcript and agent state on the dashboard, so the voice loop is legible. | P1 |

## 6. System Architecture

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ Next.js App (Vercel/laptop)                                                │
│  ┌───────────────────────┐   ┌─────────────────────────────────────────┐  │
│  │ Frontend (React)      │   │ Backend (Route Handlers / server)       │  │
│  │ • Persona select      │   │ • POST /api/session/start|stop          │  │
│  │ • Live workout screen │   │ • Token minting (RTC+RTM, agora-token)  │  │
│  │ • Voice orb, rep UI   │◄─►│ • ConvoAI agent lifecycle (REST /join,  │  │
│  │ • Results + transcript│SSE│   /leave, /speak, /update)              │  │
│  └───────────────────────┘   │ • Telemetry ingest (device WS/RTM)      │  │
│                              │ • Rep-event → agent speech triggers     │  │
│                              └─────────────────────────────────────────┘  │
└───────┬──────────────────────────────────────────────┬─────────────────────┘
        │ HTTPS + WebSocket/SSE                          │ REST (token auth)
        │                                                ▼
┌───────┴───────────────────┐                  ┌──────────────────────┐
│ ESP-Mosaico device        │                  │ Agora ConvoAI Engine │
│ • IMU sampling + rep math │                  │ • ASR → LLM → TTS    │
│ • RTC join (mic/speaker)  │◄──── RTC channel ─►│ • Agent joins same   │
│ • Rep telemetry outbound  │   (voice in/out)  │   RTC channel        │
│ • 480×480 counter mirror  │◄──── RTM channel ─►│ • RTM: transcripts,  │
│ • Local TTS fallback      │   (events)        │   state, metrics     │
└───────────────────────────┘                  └──────────────────────┘
```

**Data flows**

1. **Voice loop** — participant mic → RTC channel → agent (ASR/LLM/TTS) → agent audio → device speaker. Enabled by the device joining the same RTC channel as the agent.
2. **Event loop** — device rep events → Next.js telemetry endpoint → dashboard (SSE) and agent triggers (`/speak` for milestone broadcasts, custom LLM tools for data-driven answers).
3. **Control loop** — dashboard/device → Next.js session API → ConvoAI REST (`/join`, `/leave`, `/update`, `/interrupt`).

**Key lifecycle (server-owned):** the client never starts the agent directly; it calls the app's session API, which mints tokens and calls ConvoAI REST. Agent `user-joined` in RTC is the signal that the session is live, not the `/join` HTTP response.

## 7. Functional Requirements

### 7.1 Device firmware (ESP-Mosaico / ESP32-S31)

| ID | Requirement | Pri |
|---|---|---|
| F-D1 | Sample onboard IMU at ≥50Hz; compute smoothed acceleration magnitude and orientation for rep detection. | P0 |
| F-D2 | Rep-detection heuristic: dynamic threshold + peak detection with debounce window (tunable live over the telemetry channel). Emit `rep` events {exercise, count, tempo_ms, rom_estimate, ts}. | P0 |
| F-D3 | Connect to venue Wi-Fi; join the session's Agora RTC channel with mic publish + agent audio subscribe (device SDK). | P0 |
| F-D4 | Stream rep/telemetry events to the Next.js backend (WebSocket or RTM data message) with device clock timestamps. | P0 |
| F-D5 | Render minimal 480×480 UI: rep count (large), connection state, persona badge. | P0 |
| F-D6 | Offline fallback: if Wi-Fi/agent unreachable >5s, switch to canned local TTS rep counting from on-device rep math; flag `offline: true` in any telemetry that does get through. | P0 |
| F-D7 | Stretch: camera module capture on demand for the hydration moment. | P2 |
| F-D8 | Stretch: drive 8×8 RGB LED matrix as a rep-progress bar / tempo pulse. | P2 |

### 7.2 Backend (Next.js server)

| ID | Requirement | Pri |
|---|---|---|
| F-B1 | `POST /api/session/start` — create channel name + UIDs, mint RTC+RTM client tokens (`RtcTokenBuilder.buildTokenWithRtm`) and the agent's channel token, then start the agent via ConvoAI REST with token auth (`Authorization: agora token=…`). Return `{channel, rtcToken, rtmToken, agentId, persona}` to the client. | P0 |
| F-B2 | `POST /api/session/stop` — stop agent (`POST /agents/{id}/leave`), then release session. Reverse-order cleanup. | P0 |
| F-B3 | Persona config service: two curated profiles — system prompt, greeting, TTS voice/model, style params. Mid-session switch issues `POST /update` with the **complete** params object (the endpoint overwrites params entirely). | P0 |
| F-B4 | Telemetry ingest endpoint (WS or HTTP): receive rep events; publish to dashboard via SSE; evaluate triggers (milestone reps every 5, tempo too fast, idle >10s) and fire `POST /agents/{id}/speak` (priority `APPEND` for milestones, `INTERRUPT` for urgent form cues). | P0 |
| F-B5 | Custom LLM tool (`get_workout_state`) so the agent can answer data questions ("how many left?") from live session state instead of hallucinating. | P0 |
| F-B6 | Session state store (in-memory for hackathon): reps, tempo history, form score, persona, agent status; expose via SSE and REST. | P0 |
| F-B7 | Join config must enable RTM event delivery: `advanced_features.enable_rtm: true` + `parameters.data_channel: "rtm"` (+ `enable_metrics`, `enable_error_message`) so the dashboard receives transcripts/state. | P0 |
| F-B8 | `POST /api/session/:id/interrupt` passthrough for barge-in UX. | P1 |
| F-B9 | Stretch: hydration endpoint — receive camera frame, forward to an MLLM (Gemini Live MLLM path) with a logging tool; confirm to the user via agent speech. | P2 |

### 7.3 Web client (Next.js frontend)

| ID | Requirement | Pri |
|---|---|---|
| F-W1 | Persona-select screen: two animated persona cards; selection starts session with that persona. | P0 |
| F-W2 | Live workout screen: voice orb (agent state), rep counter, progress ring, tempo gauge, form score, streak/combo indicator, live transcript, connection health. | P0 |
| F-W3 | Real-time updates: rep events render within 300ms via SSE; agent state (`idle/listening/thinking/speaking`) via RTM toolkit hooks. | P0 |
| F-W4 | Pause/resume and persona-switch controls that call the backend (never the agent directly). | P0 |
| F-W5 | Results screen: animated summary (reps, avg tempo, best streak, form trend), share card. | P1 |
| F-W6 | Offline banner state driven by connection health telemetry. | P0 |
| F-W7 | Stretch: hydration camera moment UI with live capture feedback. | P2 |

Full visual/interaction behavior is specified in `reproar-ux-specification.md`.

## 8. Non-Functional Requirements

| Category | Requirement |
|---|---|
| Latency | Rep event → dashboard animation < 300ms; rep event → coach speech starts < 1s; user ends speech → agent answer starts < 2.5s |
| Resilience | Venue Wi-Fi with 40 kits is hostile: all network calls retried with backoff; agent start has a 15s watchdog; device degrades to local TTS without network |
| Performance | Dashboard animations hold 60fps on a mid laptop (see UX spec performance budget) |
| Scalability | Hackathon scope: 1 device + 1 agent per session; note ConvoAI default limit of 20 concurrent agents per App ID |
| Security | App Certificate only in server env; tokens short-lived; no secrets in client bundles; Basic Auth not used — token auth only |
| Accessibility | `prefers-reduced-motion` honored; live regions for rep count and agent speech (see UX spec) |

## 9. Voice Experience Requirements (the judging axis)

1. **Persona is audible in the first 3 seconds** — distinct greeting per persona, distinct TTS voice.
2. **The coach knows the workout** — counts are driven by IMU events, not by the LLM; the agent never invents rep numbers (tool-backed answers).
3. **Proactive coaching** — tempo drift, shallow range, and idle time trigger unprompted agent speech; milestones (5, 10, halfway, personal best) are celebrated.
4. **Interruptible and barge-in friendly** — participant can cut the coach off; coach can interrupt with `INTERRUPT` priority for form cues.
5. **Graceful silence** — the agent doesn't pad every rep with chatter; it lets effort breathe and picks high-value moments.

Persona voice direction:
- **Sergeant Roar 💂** — clipped commands, rank-based address ("MAGNUM!"), mock push with respect, celebrates loudly. TTS: lower-pitch, punchy voice; fast.
- **Physio Pip 💚** — warm, precise, health-literate; focuses on range, breathing, joints. TTS: softer, measured voice; slower.

## 10. Stretch Goals (only after core demo works)

1. **Hydration camera moment** — "Show me your bottle" → camera frame → MLLM confirm → logged. Mata's wow as a bonus.
2. **LED matrix rep bar** — 8×8 RGB fills with reps; pulses with tempo.
3. **Session history** — persisted results across demos on the results screen.

## 11. Risks & Mitigations

| Risk | Likelihood | Mitigation |
|---|---|---|
| Rep-detection thresholds misfire live (too strict/loose) | High | Live-tunable thresholds over telemetry channel; calibrate in the first 5 minutes; count a demo participant's natural cadence during rehearsal |
| Venue Wi-Fi instability | High | Demo insurance: canned local TTS fallback (F-D6); wired hotspot backup; rehearsed live-squat demo |
| Agent doesn't join / RTM events missing | Medium | Both RTM join flags verified at start; CLI `project doctor` before stage; wait for RTC `user-joined`, not just `/join` 200 |
| Persona sounds generic | Medium | Distinct TTS voices + strong prompt writing; polish voice persona in the 14:30–15:00 slot (the deck's "judging axis" window) |
| `/update` wipes persona config | Medium | Backend always sends the full `params` object on switch |
| Agent name 409 collisions | Low | Unique agent names with short UUID suffix; retry with new name |
| RTM enablement lags console state | Low | Bounded wait/retry (~5 min) treated as readiness, not failure |
| 4.5h time overrun | High | **Feature freeze 15:00**; stretch goals strictly gated on core demo working by ~13:30 |

## 12. Demo Runbook (target choreography)

- **T-0:00** — Dashboard on projector. Persona cards idle-animating. Team intro: "motion in, motivation out."
- **T-0:30** — Judge picks persona (sergeant). Session starts; connecting animation; agent greets.
- **T-1:00** — Volunteer does 10 squats. Dashboard counts every rep; orb speaks; milestone at 5; tempo cue if rushing.
- **T-2:00** — Mid-set persona flip to physio on the dashboard — the room hears the coaching style change.
- **T-2:45** — "Pause" command honored. Resume. "How many left?" answered from live data.
- **T-3:30** — Results screen with animated score. Optional: hydration camera moment if stretch is green.
- **Any point Wi-Fi dies** — Offline banner + device local TTS counting continues; narrate it as designed resilience.

## 13. Timeline (4.5-hour game plan)

| Time | Slot | Deliverable |
|---|---|---|
| 11:00–11:30 | Foundation | Quickstart baseline proven (Phase 0); Next.js repo + session API skeleton |
| 11:30–13:30 | Core | Token minting + agent start/stop; device IMU → rep events → dashboard; voice loop on device |
| 13:30–13:45 | Go/no-go | Core demo works end to end → green-light stretch; else harden core |
| 13:45–14:30 | Stretch | Hydration camera moment and/or LED matrix |
| 14:30–15:00 | Voice polish | Persona prompts, greetings, TTS voices, trigger copy — the judging axis |
| 15:00–15:30 | Freeze & rehearse | Feature freeze, runbook rehearsal, live-squat calibration |

## 14. Open Questions

1. Which LLM/TTS vendors are available on the team's Agora project? (Confirm in console/CLI during Phase 0; per-vendor config must come from the current provider docs.)
2. Does the Mosaico SDK expose RTM on device, or should device telemetry ride a plain WebSocket to Next.js? (Decision in Phase 1; default: WebSocket for telemetry, RTC for audio.)
3. Exercise set for the demo: squats (most robust IMU signature) as default; curls as backup if the volunteer is seated?
