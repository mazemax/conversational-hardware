# Mocha — Two-hour hackathon execution checklist

Everyone works in parallel. Aim for a working prototype by minute 75, leaving 45 minutes for testing, recording and submission. This is the short execution checklist for the remaining two hours; the existing technical implementation plan remains the engineering reference.

## Mocha vision and demo priorities

What needs adjustment: The PRD describes Mocha primarily through a web-based storybook. Our original vision is a portable physical companion. The web application should amplify the physical experience, not become the product itself.

I've reviewed the PRD, implementation plan and UX specification. The direction aligns really well with the Mocha concept, particularly the sensor-driven interaction, adaptive behaviour and living storybook experience.

One distinction I'd like us to preserve:

**Mocha is the physical companion. Mocha Play is the interactive experience. Royal Quest is the activity we're demonstrating today.**

The web interface should amplify the physical experience rather than replace it.

Given our remaining time, let's prioritise real motion detection, Agora voice responses, one complete quest, genuine pause/resume functionality and simple character expressions.

We can simplify the animations and screens if needed. The most important thing is demonstrating a reliable physical AI interaction and communicating its value.

Let's use the two-hour checklist for execution and retain the detailed specifications as our technical and design references.

## Team checklist (0/26 initially)

### Person 1 — Hardware (0/6)
ESP-Mosaico detects real physical movement.

- [ ] Power up and connect ESP-Mosaico.
- [ ] Read live accelerometer and gyroscope data.
- [ ] Detect one deliberate tilt or rotation.
- [ ] Send movement events to the software integration layer.
- [ ] Test movement detection five consecutive times.
- [ ] Secure hardware for the physical demonstration.

### Person 2 — Agora Conversational AI (0/6)
Mocha speaks, listens and responds to physical events.

- [ ] Configure Agora voice agent.
- [ ] Set Mocha's personality and voice.
- [ ] Enable two-way conversation.
- [ ] Connect incoming movement events to agent responses.
- [ ] Implement spoken pause and stop requests.
- [ ] Test complete conversational interaction.

### Person 3 — Software & Deployment (0/6)
Connect hardware, AI and a deployable interface.

- [ ] Agree on movement event format with hardware lead.
- [ ] Connect sensor events to activity logic and Agora.
- [ ] Track quest progress, pause and completion.
- [ ] Build minimal web interface with Mocha and activity progress.
- [ ] Deploy working application and test URL, if feasible.
- [ ] Update public GitHub repository and setup instructions.

### Person 4 — Frankie: Experience & Presentation (0/8)
Make the innovation tangible and compelling.

- [ ] Finalise Royal Quest interaction script.
- [ ] Prepare authentic Mocha images and character assets.
- [ ] Prepare physical props for the demonstration.
- [ ] Create four presentation slides.
- [ ] Prepare video opening, narration and closing.
- [ ] Record working hardware and Agora interaction.
- [ ] Edit and upload two-minute video.
- [ ] Prepare cover image and complete submission form.

## Two-hour timeline

| Time | Technical team | Frankie |
| --- | --- | --- |
| 0–15 min | Hardware and Agora working independently | Finalise story and gather assets |
| 15–45 min | Connect physical movement to voice response | Create slides and video opening |
| 45–60 min | Implement quest progress and pause | Prepare props and demo script |
| 60–75 min | Integrate and deploy if feasible | Complete presentation |
| 75–90 min | Test complete experience together | Record live demonstration |
| 90–105 min | Fix critical bugs and finalise GitHub | Edit and upload video |
| 105–120 min | Verify all technical links | Complete submission together |

## Minimum success criteria

- [ ] Mocha initiates a physical challenge.
- [ ] Actual hardware detects movement.
- [ ] Movement triggers a real Agora response.
- [ ] Activity progress changes.
- [ ] Spoken request to pause is respected.
- [ ] Entire interaction works three times consecutively.
- [ ] Two-minute video uploaded.
- [ ] Presentation ready.
- [ ] Public GitHub repository updated.
- [ ] Submission completed and links verified.

## Important checkpoints

- **Minute 30:** Hardware and Agora must be working independently.
- **Minute 60:** Physical movement must trigger an Agora response. If integration is blocked, use laptop-based voice interaction if permitted by the organisers.
- **Minute 75:** Feature freeze. Stop adding capabilities.
- **Minute 105:** Video uploaded and submission ready.

**Do not build:** multiple games, camera recognition, complex animations, user accounts, databases or elaborate websites.

## Existing references

- [Mocha team brief](../Mocha-Physical-AI-Team-Brief.md)
- [Technical implementation plan](mocha-implementation-plan.md)

These are targets, not verified completed work. Update checkboxes only after testing.
