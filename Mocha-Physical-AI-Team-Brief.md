# MOCHA — Bringing Movement to Life

**Physical AI Hackathon | Best Innovation | Three-hour build**

Status: proposed prototype; hardware-to-agent integration is not yet verified.

## Problem

Physical inactivity and social disconnection affect people across generations. Parks, playgrounds and outdoor exercise facilities already provide spaces to move, but opportunities for engaging, interactive experiences can be limited.

How might we use Physical AI to inspire young people, older adults and families to move, explore, play and connect in the physical world?

## Concept

Inspired by Mocha, a curious and playful dog, we propose a portable Physical AI companion that invites people to participate in small physical adventures rather than simply telling them to exercise. Mocha needs people to move with her; their real-world actions influence her behaviour.

Instead of AI helping humans do less, we explore how AI can inspire humans to move more.

## Today's prototype: Mocha's Royal Quest

One handheld ESP-Mosaico device, one Agora voice agent and one adaptive physical challenge. A handheld tilt or rotation represents an interaction with an ordinary physical object, such as a park exercise wheel. A securely mounted mock-up is optional.

| Step | Participant experience | System behaviour |
| --- | --- | --- |
| 1. Invite | Mocha asks for help opening the royal garden gates. | Agora starts the activity. |
| 2. Move | Participant gently tilts and returns the device to its starting position. | ESP-Mosaico detects one deliberate movement cycle. |
| 3. Respond | Mocha acknowledges progress through voice. | A real sensor event updates the activity state and triggers an Agora response. |
| 4. Adapt | Participant says they are tired or asks to stop. | The agent pauses the activity; further movement does not advance progress until the participant chooses to resume. |
| 5. Complete | Participant can resume and finish, or end the activity. | Mocha acknowledges the outcome without pressuring the participant. |

Example dialogue is illustrative; the demo must show actual sensor-driven behaviour.

## Technical approach

```text
ESP-Mosaico IMU (motion sensor)
  -> movement recognition
  -> activity state / progress
  -> integration bridge
  -> Agora conversational agent
  -> spoken response

Participant speech -> Agora -> pause/resume/stop action -> activity state
```

- ESP-Mosaico: use its accelerometer and gyroscope to detect device movement. Use the existing screen and audio hardware where the starter setup permits.
- Motion recognition: calibrate a comfortable neutral position; detect a deliberate tilt and return using thresholds, a short stability window and duplicate-event suppression. No model training is required.
- Activity engine: maintain idle, active, paused, completed and stopped states; count only valid movements during active. Start with a small, adjustable target (e.g. three cycles).
- Agora: configure Mocha's voice and personality; send meaningful progress events to the active agent through a supported integration mechanism. Connect spoken pause/resume/stop requests back to the activity engine, rather than relying on the agent's words alone.
- Feedback: voice is essential. Display expressions or progress are optional if the core loop works early.
The exact firmware, event transport and Agora integration method must be confirmed with the available kit and starter code. If direct device audio is blocked, use Agora voice on a laptop or phone and the real ESP-Mosaico for sensing, provided the hackathon rules permit it. Never present simulated sensor events as live hardware input.

## Three-hour execution plan

| Elapsed time | Focus | Exit criterion |
| --- | --- | --- |
| 0–30 min | Configure hardware and Agora in parallel | Live motion readings and a working two-way voice session |
| 30–75 min | Connect movement events to the agent | One real movement triggers one relevant spoken response |
| 75–110 min | Implement quest state, personality and pause/resume/stop | A complete adaptive interaction |
| 110–135 min | Integrate and test; freeze features | Repeatable demonstration with real sensor input |
| 135–180 min | Record demo, update README and submit | Honest demo video and submission ready |

Suggested parallel roles: hardware and sensing; Agora and agent behaviour; event integration and activity logic; experience design, testing and video. Assign roles according to the team's skills. Reuse working starter code; avoid unnecessary installation, custom electronics and additional features.

## Acceptance checklist

- [ ] Two-way Agora voice conversation works.
- [ ] Actual ESP-Mosaico sensor readings are visible during testing.
- [ ] One deliberate tilt-and-return produces one movement event; stillness does not increment progress.
- [ ] Movement updates the activity state and triggers a relevant agent response without manual intervention.
- [ ] Spoken pause or stop changes the activity state; movements no longer count while paused or stopped.
- [ ] Participant can resume from pause or end the session.
- [ ] Complete demo runs successfully at least twice.
- [ ] Video shows the actual physical interaction and explains the human value.

## Judging focus

Prioritise Physical AI execution, meaningful Agora integration and reliability. Demonstrate the innovation through a live closed loop: human movement changes the AI experience, and AI feedback invites further voluntary participation. Use the active-living problem and Mocha's playful personality to explain why the interaction matters.

## Demo and submission

Show the problem briefly, introduce Mocha, then demonstrate the live movement-to-voice response and spoken pause. Explain how the handheld activity represents a possible interaction with existing physical facilities. Distinguish what works today from any illustrative concept. Follow the organisers' video and submission requirements.

The prototype is not a medical device and does not assess exercise technique, prescribe activity or claim health outcomes. Participation is voluntary; use comfortable movements, keep hardware secure and respect requests to stop.

## Resources

- ESP-Mosaico hardware
- Espressif ESP-Mosaico documentation
- Agora Console
- Agora Conversational AI API documentation
- Agora Recipes
- MyBot starter repository — confirm compatibility with the provided kit before relying on it.

## Contribution

Initial concept proposed by Frankie, drawing on existing personal work on Mocha, team discussion and research. Shared as a starting point for collaborative development during the hackathon. Record actual implementation contributions as the team builds.
