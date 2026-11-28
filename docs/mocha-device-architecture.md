# Mocha — device ↔ app ↔ Agora architecture

How the ESP-Mosaico handheld, the Mocha web app and Agora Conversational AI fit together for the Park Challenge demo.

- **Mocha (device)** senses real movement and gives haptic feedback.
- **Mocha app (`mocha/`, Next.js)** owns the activity state, shows the park and runs the voice session.
- **Agora** provides the voice: the Conversational AI agent speaks and listens in an RTC channel; RTM carries agent state.

Status legend: ✅ working on hardware · 🚧 in progress · ⏭ later

Source: *Mocha Park Challenge — a living park that plays back* (Gamma deck, `Copy-of-Mocha-Park-Challenge-a-living-park-that-plays-back.pdf`).

## 0. The experience (from the deck)

```mermaid
flowchart LR
    S1["Screen 1 · Meet Mocha<br/>'A park that is never still'<br/>pet Mocha · Begin the adventure<br/>badge: LIVE DEVICE / AWAITING DEVICE / SIMULATOR"]
    S2["Screen 2 · Briefing<br/>'Ready in 20 seconds'<br/>story card · ghost-device coach ·<br/>2 s calibration · 1–5 wonders (default 3) ·<br/>lanterns light, Mocha runs to the gate"]
    S3["Screen 3 · Live activity (hero)<br/>left: Mocha + movement meter<br/>centre: park path / royal gates (tilt)<br/>right: park diary of wonders<br/>bottom: transcript ribbon · top: pause & end"]
    S4["Screen 4 · Outcome<br/>'The whole park!' or 'Every step counts'<br/>play again · rest"]
    S1 --> S2 --> S3 --> S4
    S3 -- "'I'm tired' → rest, park waits" --> S3
    S4 -- "play again" --> S2
```

### Core principles → where the architecture enforces them

| Deck principle                                                                           | Enforced by                                                                                                                         |
| ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **Mocha is alive** — she is the voice orb; a frozen Mocha is a bug                | Agora agent state over RTM drives the orb (listening / thinking / speaking); device haptics confirm every counted movement          |
| **300 ms response** — every movement changes the park within 300 ms               | Recognition on-device (100 Hz, no cloud), USB/Wi-Fi POST → engine → SSE push; speech follows the same validated event (< 1 s)     |
| **Gentle by design** — no fail states; slow walking counts as much as brisk       | Explore recogniser is moving-vs-still only (std-dev of motion, never speed); tilt thresholds tunable live; two equally warm endings |
| **Honest magic** — live input labelled real, simulated input wears an amber badge | Every message carries `inputSource:"live"`; API rejects untagged movement; UI shows LIVE DEVICE vs SIMULATOR badge                |

### Demo checklist (deck) → system path

| #  | What the room sees                                              | Path through the system                                                                                 | Status                       |
| -- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------- |
| 01 | Pet Mocha, then begin: lanterns light as Mocha runs to the gate | UI → `POST /api/session` → Agora agent joins RTC, greets                                            | app + Agora                  |
| 02 | Walk, then stand still: park responds; stillness counts nothing | device explore recogniser → bridge → `/api/telemetry` → engine → SSE + `speak`                  | device ✅ tilt · 🚧 explore |
| 03 | Say "I'm tired", then resume: rest mode pauses the park         | Agora ASR/LLM → tool call → `/api/tools/quest` pause/resume → engine ignores movement while paused | app + Agora                  |
| 04 | LIVE DEVICE badge throughout; Wi-Fi drill as honest resilience  | `state` heartbeat every 2 s → device connected; drop → "reconnecting" veil, no invented motion      | ✅ USB · 🚧 Wi-Fi           |
| 05 | Slowest pace finishes the whole activity                        | explore threshold on motion presence, not pace; tilt has no speed requirement                           | 🚧 verify with slow walk     |

## 1. System overview

```mermaid
flowchart LR
    subgraph Device["Mocha handheld — ESP-Mosaico CoreBoard V1.2 (ESP32-S31)"]
        IMU["BMI270 IMU<br/>accel + gyro @100 Hz"]
        FW["mocha-turn firmware<br/>tilt-and-return ✅<br/>explore (walk vs still) 🚧<br/>wheel turns ✅"]
        MOTOR["Vibration motor<br/>buzz per movement ✅"]
        IMU --> FW --> MOTOR
    end

    subgraph Laptop["Laptop / venue LAN"]
        BRIDGE["bridge/bridge.py<br/>USB serial → HTTP ✅"]
        subgraph App["Mocha app — Next.js (mocha/)"]
            TEL["POST /api/telemetry<br/>validate · honesty tag"]
            ENG["Quest engine<br/>idle → active ⇄ paused → completed/stopped<br/>seq · mode · refractory gate"]
            TRIG["Speech triggers"]
            SSE["SSE /api/events"]
            SES["POST /api/session<br/>tokens + start agent"]
            TOOLS["/api/tools/quest<br/>pause · resume · end"]
            UI["Browser UI<br/>Meet Mocha → Briefing → Hero → Outcome<br/>voice orb · meter · park path · diary"]
        end
    end

    subgraph Agora["Agora cloud"]
        RTC["RTC channel<br/>audio"]
        RTM["RTM / Signaling<br/>agent state"]
        AGENT["Conversational AI agent<br/>ASR → LLM (Mocha persona) → TTS"]
    end

    FW -- "USB CDC: EVENT / ORIENT / STATE lines" --> BRIDGE
    FW -. "Wi-Fi HTTP POST 🚧" .-> TEL
    BRIDGE -- "movement · orientation · state JSON" --> TEL
    TEL --> ENG
    ENG --> SSE --> UI
    ENG --> TRIG -- "speak(text)" --> AGENT
    UI -- "start session" --> SES -- "start agent (REST)" --> AGENT
    UI <-- "mic / speaker audio" --> RTC <--> AGENT
    AGENT -- "state: listening/thinking/speaking" --> RTM --> UI
    AGENT -- "'I'm tired' → tool call" --> TOOLS --> ENG
```

## 2. One movement, end to end

Target from the PRD: on-screen reaction < 300 ms, spoken acknowledgment < 1 s.

```mermaid
sequenceDiagram
    autonumber
    participant P as Participant
    participant D as Mocha device
    participant B as bridge.py
    participant A as /api/telemetry + engine
    participant U as Browser UI
    participant G as Agora agent

    P->>D: tilt ~30°, hold, return (or walk 3 s)
    D->>D: recogniser emits EVENT (one per deliberate movement)
    D-->>P: haptic buzz
    D->>B: "EVENT cycle seq=4 tilt=42 dur=1500" (USB serial)
    B->>A: POST {type:"movement", mode, seq, meta, inputSource:"live"}
    A->>A: validate · state=active? · mode match · seq ↑ · refractory
    alt counted
        A-->>U: SSE quest {progress+1}
        U-->>P: meter fills, path draws, landmark blooms
        A->>G: speak("Lovely, the gate is creaking open…")
        G-->>P: Mocha's voice (RTC audio)
    else paused / stopped / refractory
        A-->>B: 202 counted:false (progress unchanged)
    end
```

## 3. Voice control: pause, resume, stop

```mermaid
sequenceDiagram
    participant P as Participant
    participant G as Agora agent (LLM)
    participant T as /api/tools/quest
    participant E as Quest engine
    participant D as Mocha device

    P->>G: "I'm tired"
    G->>T: tool call pause
    T->>E: state = paused
    E-->>P: park desaturates, "rest mode"
    P->>D: keeps moving
    D->>E: movement events
    E-->>E: ignored while paused (progress held)
    P->>G: "let's keep going"
    G->>T: tool call resume
    T->>E: state = active (progress kept)
```

## 4. Device firmware internals

```mermaid
flowchart TB
    subgraph Boot
        B1["USB CDC console up<br/>('Mocha Turn Sensor')"] --> B2["IMU init (BMI270, I2C0 0x69)"]
        B2 --> B3["3 s gyro warm-up"] --> B4["Gyro bias calibration<br/>(retry until still)"]
        B4 --> B5["Neutral orientation captured"] --> B6["Ready buzz"]
    end

    subgraph Loop["Main loop — 100 Hz"]
        ACC["accel (g)"] --> TILT["Tilt-and-return<br/>tilt > 30° · hold 300 ms ·<br/>return < 2 s · refractory 1.5 s<br/>auto-neutral when held still 1.5 s"]
        ACC --> EXP["Explore<br/>std-dev(high-pass |a|) > 0.5 m/s²<br/>for 3 s · refractory 4 s · still 1 s ends bout"]
        GYRO["gyro (dps)"] --> TURN["Wheel turns<br/>∫ rate per axis · 90° progress · 360° turn<br/>bias auto-tracking when still"]
        TILT --> OUT["Console lines<br/>EVENT cycle / EVENT explore /<br/>ORIENT ~10 Hz / STATE"]
        EXP --> OUT
        TURN --> OUT
        TILT --> HAP["motor buzz"]
        EXP --> HAP
        TURN --> HAP
    end

    subgraph Console["USB console commands"]
        C1["tilt / stability / return / refractory / neutral / state"]
        C2["explore / hold / still / erefractory"]
        C3["dfu (reboot to ROM download) · reboot"]
        C4["wifi / url / session / wifistatus 🚧"]
    end

    Boot --> Loop
    Console --> Loop
```

### Tilt-and-return state machine

```mermaid
stateDiagram-v2
    [*] --> Neutral
    Neutral --> Leaving: tilt > 12°
    Leaving --> Neutral: back ≤ 12°
    Leaving --> Holding: tilt ≥ 30°
    Holding --> Leaving: drops below 30°
    Holding --> Held: ≥ 30° for 300 ms
    Held --> Neutral: back ≤ 12° (emit EVENT cycle + buzz,<br/>unless within 1.5 s refractory)
    Held --> WaitNeutral: no return within 2 s
    WaitNeutral --> Neutral: back ≤ 12°
```

## 5. Telemetry contract (device → app)

From `mocha/lib/types.ts`. Every message carries `inputSource: "live"` (honesty gate: no tag, no ingest).

| Message            | Shape                                                                                    | Rate                              |
| ------------------ | ---------------------------------------------------------------------------------------- | --------------------------------- |
| movement (tilt)    | `{type:"movement", seq, mode:"tilt", ts, inputSource, meta:{tiltDeg}}`                 | one per deliberate cycle          |
| movement (explore) | `{type:"movement", seq, mode:"explore", ts, inputSource, meta:{durationMs}}`           | one per walking bout (≤ 1 / 4 s) |
| orientation        | `{type:"orientation", pitchDeg, rollDeg, ts, inputSource}`                             | ~10 Hz                            |
| state              | `{type:"state", ts, inputSource, audioPath:"web", thresholds, wifiRssi?, batteryPct?}` | every 2 s                         |

`seq` is assigned by the bridge (monotonic per run) because the board's counters restart on reboot. `sessionId` is optional; without it the app routes to the current session.

## 6. Hardware

| Part                                                  | Use                                                       |
| ----------------------------------------------------- | --------------------------------------------------------- |
| ESP32-S31 (RISC-V, 300 MHz, 32 MB PSRAM, 16 MB flash) | firmware, USB device, Wi-Fi 6                             |
| BMI270 accel + gyro (I2C0 `0x69`, INT GPIO2)        | movement sensing                                          |
| Vibration motor (GPIO8)                               | haptic confirmation                                       |
| Type-C native USB (HS)                                | CDC console + telemetry; ROM download via `dfu` command |
| BQ27220 gauge + battery                               | portable power (battery % ⏭)                             |
| ES8311 codec + mic + speaker                          | ⏭ on-device voice (USB audio or on-device Agora)         |

## 7. Roadmap after the demo

1. 🚧 Wi-Fi telemetry straight to `/api/telemetry` (no laptop bridge, true handheld).
2. ⏭ Board as USB audio device so Mocha's voice comes out of the handheld.
3. ⏭ Agora Agent Studio on-device (RTSA + Signaling) — fully standalone Mocha.
