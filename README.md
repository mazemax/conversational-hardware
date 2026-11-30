<div align="center">

<img src="docs/mocha-hero.png" alt="Mocha the dog standing in a park afternoon, next to the title Mocha Park Challenge" width="880">

<br>

<img src="docs/icons/paw.svg" width="28" height="28" alt="">
&nbsp;&nbsp;
<img src="docs/icons/voice.svg" width="28" height="28" alt="">
&nbsp;&nbsp;
<img src="docs/icons/chip.svg" width="28" height="28" alt="">
&nbsp;&nbsp;
<img src="docs/icons/bridge.svg" width="28" height="28" alt="">

<br><br>

<a href="mocha/"><img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-111111?style=for-the-badge&logo=nextdotjs&logoColor=white"></a>
<a href="mocha/"><img alt="React 19" src="https://img.shields.io/badge/React-19-149ECA?style=for-the-badge&logo=react&logoColor=white"></a>
<a href="mocha/"><img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white"></a>
<a href="firmware/mocha-turn/"><img alt="ESP-IDF" src="https://img.shields.io/badge/ESP--IDF-v6.2-E7352D?style=for-the-badge&logo=espressif&logoColor=white"></a>
<a href="bridge/bridge.py"><img alt="Python" src="https://img.shields.io/badge/Python-3-3776AB?style=for-the-badge&logo=python&logoColor=white"></a>

</div>

<br>

<table>
<tr>
<td width="240" valign="top">
<img src="docs/mocha-dog.svg" width="220" alt="Mocha the dog, the idle pose drawn by MochaCharacter">
</td>
<td valign="top">

A short park activity you can hold in your hand. Mocha, a playful companion on an ESP-Mosaico, notices when you walk and when you stand still, shows that on a park screen, and answers in Agora's voice. You can ask her to pause, resume, or stop.

This repository is the Mocha Park Challenge delivery for the Physical AI Hackathon. The portrait is the same drawing the park page uses in [`mocha/components/MochaCharacter.tsx`](mocha/components/MochaCharacter.tsx). The app lives in [`mocha/`](mocha/). An earlier fitness-coach prototype, RepRoar, remains in [`reproar/`](reproar/).

</td>
</tr>
</table>

## The park

These are the four screens of one session, captured from the app running locally.

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/screenshots/meet-mocha.png" alt="Meet Mocha: Mocha the dog sits in a sunny park under the title MOCHA, with Begin the adventure">
<br><strong>Meet Mocha.</strong> The park page. Begin the adventure, or say hello first so her voice starts before the walk.
</td>
<td width="50%" valign="top">
<img src="docs/screenshots/quest-briefing.png" alt="Quest briefing: a story card about carrying Mocha past the park gate, three wonders to discover, and Light the lanterns">
<br><strong>Briefing.</strong> Carry her gently. Three wonders, and you have seen the whole park. Light the lanterns to start.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/screenshots/quest-live.png" alt="Live walk: Mocha beside a winding park path, with her greeting in the transcript">
<br><strong>The walk.</strong> The path waits for the first wonder. Mocha's greeting is already in the transcript.
</td>
<td width="50%" valign="top">
<img src="docs/screenshots/outcome.png" alt="Outcome screen titled The Whole Park, with three green paws and Mocha's thank-you">
<br><strong>The whole park.</strong> Three wonders, and she thanks you. Stopping early is a warm ending too.
</td>
</tr>
</table>

## Architecture

<img src="docs/icons/chip.svg" width="22" height="22" alt=""> The participant starts the park page. That page asks the Mocha server to open a quest and start Agora. Walking, tilting, or holding still is recognised on the handheld. Those events reach the server over USB through `bridge.py`, or over Wi-Fi when the board is connected and has a server URL. The server pushes progress to the page and tells Agora what to say. Spoken pause, resume, and stop come back as tool calls only when `MOCHA_PUBLIC_BASE_URL` is a URL Agora can reach.

<div align="center">

<img src="docs/mocha-park-challenge-architecture.svg" alt="Architecture: participant, mocha-turn handheld, USB bridge, Mocha server, park page, and Agora ConvoAI" width="640">

</div>

## Tech stack

<table>
<tr>
<td width="48" valign="top"><img src="docs/icons/paw.svg" width="32" alt=""></td>
<td valign="top"><strong>Park app</strong> in <a href="mocha/"><code>mocha/</code></a><br>Next.js 16, React 19, TypeScript, Tailwind CSS 3, Zustand, Framer Motion. Node.js 22 or newer, pnpm. Tests with Vitest.</td>
</tr>
<tr>
<td valign="top"><img src="docs/icons/voice.svg" width="32" alt=""></td>
<td valign="top"><strong>Voice</strong><br>Agora Conversational AI. Speech-to-text is Deepgram nova-3, the persona model is OpenAI gpt-4o-mini, and speech is MiniMax <code>speech-2.6-turbo</code>. Agora hosts those models. The browser uses Agora RTC for the microphone and Mocha's voice, and RTM for listening, thinking, and speaking.</td>
</tr>
<tr>
<td valign="top"><img src="docs/icons/paw.svg" width="32" alt=""></td>
<td valign="top"><strong>Quest state</strong><br>An in-memory session map inside the Next.js server. There is no database.</td>
</tr>
<tr>
<td valign="top"><img src="docs/icons/chip.svg" width="32" alt=""></td>
<td valign="top"><strong>Handheld</strong> in <a href="firmware/mocha-turn/"><code>firmware/mocha-turn/</code></a><br>ESP-IDF <code>release/v6.2</code> on an ESP32-S31 (ESP-Mosaico CoreBoard V1.2), the onboard BMI270 IMU, and the vibration motor.</td>
</tr>
<tr>
<td valign="top"><img src="docs/icons/bridge.svg" width="32" alt=""></td>
<td valign="top"><strong>USB bridge</strong> in <a href="bridge/bridge.py"><code>bridge/bridge.py</code></a><br>Python 3 and pyserial. It reads the USB console and posts telemetry.</td>
</tr>
<tr>
<td valign="top"><img src="docs/icons/chip.svg" width="32" alt=""></td>
<td valign="top"><strong>Device setup in the page</strong><br>Web Serial in Chrome or Edge, plus <code>GET /api/network</code> for a LAN address the board can reach.</td>
</tr>
</table>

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
| [`docs/`](docs/) | Brief, PRD, UX spec, implementation plan, device architecture, screenshots |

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

## ESP-Mosaico

[ESP-Mosaico](https://mosaico.ai/en) is Espressif's modular board for putting software on something you can hold. Mocha Park Challenge runs on the CoreBoard V1.2. The core is an ESP32-S31: dual-core RISC-V up to 320 MHz, Wi-Fi 6, Bluetooth 5.4, Thread, and Zigbee. On the board are a 2.16-inch 480×480 AMOLED touchscreen, a BMI270 six-axis IMU, dual magnetometers, a microphone, a speaker, a vibration motor, and a 65 mAh battery. USB-C is power, debug, and data. Expansion modules plug into the side headers. The camera module only fits the left side.

This project uses the IMU to tell a walk from standing still, and the motor buzzes when a movement counts. Agora's voice plays on the laptop. The screens in the photos below are the factory launcher, before Mocha's firmware is flashed. Build and flash notes are in [`firmware/mocha-turn/README.md`](firmware/mocha-turn/README.md). Factory firmware can be restored from [mosaico.ai/en/firmware](https://mosaico.ai/en/firmware).

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/hardware/esp-mosaico-in-hand.jpg" alt="A hand holding an ESP-Mosaico. The camera module is plugged into the left side, and the screen shows Camera detected and an Interaction module.">
<br>Camera module on the left. The screen is the factory launcher.
</td>
<td width="50%" valign="top">
<img src="docs/hardware/esp-mosaico-on-laptop.jpg" alt="An ESP-Mosaico on a laptop palm rest, USB-C connected, screen lit green, with a small module attached on the right.">
<br>Core unit on the desk, USB-C to the laptop.
</td>
</tr>
</table>

### How to buy one

Order from the [ESP-Mosaico store](https://store.mosaico.ai/products/esp-mosaico). The Vision Combo Kit is listed at $59 and includes the Core Unit (v1.2), the Camera Module, and the Interaction Module. When this page was written the store was taking pre-orders, with dispatch estimated at about 15 days. A Battery Module with a 1000 mAh cell is sold separately on the same page. [Espressif's devkit list](https://www.espressif.com/en/products/devkits) also links AliExpress, DigiKey, and Mouser. Check the store for the current price and ship date. Questions: [mosaico@espressif.com](mailto:mosaico@espressif.com).

## Device

Firmware build, flash, and console commands: [`firmware/mocha-turn/README.md`](firmware/mocha-turn/README.md).

The in-app device panel (`DeviceSetup`) uses the Web Serial API in Chrome or Edge. It sends the firmware's own console commands for Wi-Fi, the app URL, and the movement mode. The panel asks `GET /api/network` for a LAN address, because `localhost` on the device means the device itself.

Wi-Fi telemetry posts only after the board has joined Wi-Fi and has an `http://<host>:<port>` URL. The USB alternative is:

```bash
python bridge/bridge.py --app http://localhost:3000
```

Pass `--mode explore` or `--mode tilt` so the bridge matches the session. The server rejects a movement whose mode does not match (HTTP 409).
