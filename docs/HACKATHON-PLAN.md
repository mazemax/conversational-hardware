# Mocha — Two-hour hackathon execution checklist

Everyone works in parallel. Aim for a working prototype by minute 75, leaving 45 minutes for testing, recording and submission. This is the short execution checklist for the remaining two hours; the existing technical implementation plan remains the engineering reference.

## Mocha vision and demo priorities

What needs adjustment: The PRD describes Mocha primarily through a web-based storybook. Our original vision is a portable physical companion. The web application should amplify the physical experience, not become the product itself.

I've reviewed the PRD, implementation plan and UX specification. The direction aligns really well with the Mocha concept, particularly the sensor-driven interaction, adaptive behaviour and living storybook experience.

One distinction I'd like us to preserve:

**Mocha is the physical companion. Mocha Play is the interactive experience. The Park Challenge is today’s demo. Royal Quest can provide the story for the tilt-and-return fallback.**

The web interface should amplify the physical experience rather than replace it.

Given our remaining time, let's prioritise real motion detection, Agora voice responses, one complete Park Challenge, working spoken pause, resume and stop and simple character expressions.

We can simplify the animations and screens if needed. The most important thing is demonstrating a reliable physical AI interaction and communicating its value.

Let's use the two-hour checklist for execution and retain the detailed specifications as our technical and design references.

## Team checklist (0/26 initially)

### Person 1 — Hardware (0/6)
ESP-Mosaico detects real physical movement.

- [ ] Power up and connect ESP-Mosaico.
- [ ] Read live accelerometer and gyroscope data.
- [ ] At the first hardware check, alternate between carrying Mocha in motion and holding her still. Choose the exploration challenge only if the current motion pipeline reliably distinguishes the two and can be reused without restarting. Otherwise, choose the existing deliberate tilt-and-return activity.
- [ ] Send live motion events for the selected interaction to the software lead.
- [ ] Verify motion detection five times in a row. Stillness must leave progress unchanged. For the fallback, each deliberate tilt-and-return must advance progress once.
- [ ] Secure hardware for the physical demonstration.

### Person 2 — Agora Conversational AI (0/6)
Mocha speaks, listens and responds to physical events.

- [ ] Configure Agora voice agent.
- [ ] Set Mocha's personality and voice.
- [ ] Enable two-way conversation and have Mocha invite the participant to play.
- [ ] Trigger an audible Agora response when a real motion event advances the activity.
- [ ] Connect spoken pause, resume and stop to the activity state with the software lead.
- [ ] Test the full conversation, including Mocha acknowledging the participant at the end.

### Person 3 — Software & Deployment (0/6)
Connect hardware, AI and a deployable interface.

- [ ] Agree on the selected interaction and its motion event format with the hardware lead.
- [ ] Use one activity state to drive progress, on-screen feedback and Agora responses.
- [ ] Count valid movement only while the activity is active. Hold progress during pause, resume from that point and end the activity on stop.
- [ ] Show Mocha’s expressions, activity progress and live hardware connection status in the web interface.
- [ ] Deploy working application and test URL, if feasible.
- [ ] Update public GitHub repository and setup instructions.

### Person 4 — Frankie: Experience & Presentation (0/8)
Make the innovation tangible and compelling.

- [ ] Finalise the Park Challenge script for the chosen interaction. Use Royal Quest as the story if it fits the tilt-and-return fallback.
- [ ] Prepare authentic Mocha images and character assets.
- [ ] Prepare the handheld device or a simple mock-up for the chosen interaction.
- [ ] Create four presentation slides.
- [ ] Prepare video opening, narration and closing.
- [ ] Record the participant’s movement, on-screen progress and Agora’s response together. Explain how a familiar park space can invite people of different ages to move, play and connect.
- [ ] Edit and upload two-minute video.
- [ ] Prepare cover image and complete submission form.

## Two-hour timeline

| Time | Technical team | Frankie |
| --- | --- | --- |
| 0–15 min | Check live hardware and Agora in parallel. Choose the demo interaction at the first hardware check | Gather assets and outline the Park Challenge story |
| 15–45 min | Connect physical movement to voice response | Create slides and video opening |
| 45–60 min | Implement activity progress and spoken pause, resume and stop | Prepare props and demo script |
| 60–75 min | Integrate and deploy if feasible | Complete presentation |
| 75–90 min | Test complete experience together | Record live demonstration |
| 90–105 min | Fix critical bugs and finalise GitHub | Edit and upload video |
| 105–120 min | Verify all technical links | Complete submission together |

## Minimum success criteria

- [ ] Mocha invites the participant to try the activity.
- [ ] The selected movement is detected reliably on the actual device. Stillness leaves progress unchanged. If using tilt-and-return, one deliberate cycle advances progress once.
- [ ] A valid motion event visibly advances the activity and triggers an audible Agora response.
- [ ] Spoken pause holds progress even if the participant moves again. Spoken resume continues from that point. Spoken stop ends the activity.
- [ ] Mocha acknowledges participation at the end.
- [ ] The complete physical interaction works three times in a row on the demo setup.
- [ ] Two-minute video uploaded.
- [ ] Presentation ready.
- [ ] Public GitHub repository updated.
- [ ] Submission completed and links verified.

## Team checkpoints

### 12:40 pm — Choose the demo

- [ ] Test carry-and-explore on the actual ESP-Mosaico. Use it only if the current motion setup reliably distinguishes movement from stillness and can be reused without restarting.
- [ ] If that check fails, commit to one deliberate tilt-and-return activity. Use Royal Quest as the story if it fits.
- [ ] Tell the whole team which interaction goes into the demo, video and submission.

### 1:00 pm — Prove the live interaction

- [ ] Mocha invites the participant to play.
- [ ] A valid movement advances progress on screen and triggers an audible Agora response. Stillness leaves progress unchanged. For tilt-and-return, one complete cycle advances progress once.

### 1:30 pm — Verify and record

- [ ] Show that spoken pause holds progress even when the participant moves, resume picks up from the same point, and stop ends the activity. Mocha acknowledges the participant at the end.
- [ ] Run the full demo three times on the setup you’ll use for judging.
- [ ] Record a verified run with the participant’s movement, on-screen progress and Mocha’s response captured together.

### 2:00 pm — Publish and submit

- [ ] Update the public GitHub repo with setup instructions for the interaction you’re showing. Check that the README and submission describe what the team verified.
- [ ] Upload the two-minute demo video. Finalise the cover image and presentation. Explain how Mocha gives people of different ages a reason to move, play and connect in a park they already use.
- [ ] Open the repo, video and any demo links from the submission form to check that judges can access them. Submit and confirm receipt.

**Do not build:** multiple games, camera recognition, complex animations, user accounts, databases or elaborate websites.

## Existing references

- [Mocha Park Challenge brief](mocha-park-challenge-brief.md)
- [Mocha team brief](../Mocha-Physical-AI-Team-Brief.md)
- [Technical implementation plan](mocha-implementation-plan.md)

These are targets, not verified completed work. Update checkboxes only after testing.
