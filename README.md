# Mocha Park Challenge

A short park activity you can hold in your hand. Mocha, a playful companion on an ESP-Mosaico, notices when you walk and when you stand still, shows that on a park screen, and answers in Agora's voice. You can ask her to pause, resume, or stop.

This repository is the Mocha Park Challenge delivery for the Physical AI Hackathon. The app lives in [`mocha/`](mocha/). An earlier fitness-coach prototype, RepRoar, remains in [`reproar/`](reproar/) and is not this delivery.

## What a session does

1. Someone opens the park page and starts the adventure. The Next.js server opens an in-memory quest and starts an Agora Conversational AI agent on an RTC channel.
2. The browser joins that channel: the microphone goes up, Mocha's voice comes back, and agent state (listening, thinking, speaking) arrives over RTM.
3. The handheld recognises the session's movement mode. **Explore** (carry and walk) is the default. **Tilt-and-return** is the fallback. A counted movement buzzes the motor.
4. Movement reaches `POST /api/telemetry` either from the device over Wi-Fi, or from the laptop USB bridge. The quest engine counts it only while the quest is active, the mode matches, the sequence is new, and the refractory window has passed. Progress is pushed to the page over SSE, and the server asks the agent to speak.
5. If `MOCHA_PUBLIC_BASE_URL` is set to a URL Agora can reach, spoken pause, resume, and stop call `POST /api/tools/quest` and update the same quest the screen reads. Without that URL the agent still starts, but those voice controls are not registered.

Do not run Wi-Fi telemetry and the USB bridge at the same time. Both post the same movements, so progress would advance twice.

## Repository

| Path | Role |
| --- | --- |
| [`mocha/`](mocha/) | Next.js 16 app: park UI, session API, quest engine, telemetry, Agora agent |
| [`firmware/mocha-turn/`](firmware/mocha-turn/) | ESP32-S31 firmware: IMU recognisers, haptic, USB console, optional Wi-Fi telemetry |
| [`bridge/bridge.py`](bridge/bridge.py) | USB serial console to `POST /api/telemetry` |
| [`docs/`](docs/) | Brief, PRD, UX spec, implementation plan, device architecture |

Product writing: [`docs/mocha-park-challenge-brief.md`](docs/mocha-park-challenge-brief.md), [`docs/mocha-park-challenge-prd.md`](docs/mocha-park-challenge-prd.md), [`docs/mocha-park-challenge-ux-specification.md`](docs/mocha-park-challenge-ux-specification.md). How the device, app, and Agora connect: [`docs/mocha-device-architecture.md`](docs/mocha-device-architecture.md).

## Run the app

Requires Node.js 22 or newer and pnpm. From `mocha/`:

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

Fill `NEXT_PUBLIC_AGORA_APP_ID`, `AGORA_APP_ID`, and `AGORA_APP_CERTIFICATE` in `.env.local`. `lib/env.ts` also accepts `NEXT_AGORA_APP_CERTIFICATE`. The dev server is [http://localhost:3000](http://localhost:3000).

For spoken pause, resume, and stop, set `MOCHA_PUBLIC_BASE_URL` to a public origin Agora's cloud can call (a deploy URL or a tunnel).

```bash
pnpm test
pnpm typecheck
```

`pnpm sim` posts scripted device telemetry while the app is running.

## Device

Firmware build, flash, and console commands: [`firmware/mocha-turn/README.md`](firmware/mocha-turn/README.md).

The in-app device panel (`DeviceSetup`) uses the Web Serial API in Chrome or Edge. It sends the firmware's own console commands for Wi-Fi, the app URL, and the movement mode. The panel asks `GET /api/network` for a LAN address, because `localhost` on the device means the device itself.

Wi-Fi telemetry posts only after the board has joined Wi-Fi and has an `http://<host>:<port>` URL. The USB alternative is:

```bash
python bridge/bridge.py --app http://localhost:3000
```

Pass `--mode explore` or `--mode tilt` so the bridge matches the session. The server rejects a movement whose mode does not match (HTTP 409).
