# Mocha — Two-hour hackathon execution checklist

Everyone works in parallel. Use the [four team checkpoints](#team-checkpoints) for the demo, recording and submission. All times are Malaysia time (MYT). **2:00 pm is the team's submission target.** Confirm the organiser’s deadline and submission requirements at the first checkpoint. The existing technical implementation plan remains the engineering reference.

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

- [ ] **By 12:40 pm** · Power up and connect ESP-Mosaico.
- [ ] **By 12:40 pm** · Read live accelerometer and gyroscope data.
- [ ] **By 12:40 pm** · At the first hardware check, alternate between carrying Mocha in motion and holding her still. Choose the exploration challenge only if the current motion pipeline reliably distinguishes the two and can be reused without restarting. Otherwise, choose the existing deliberate tilt-and-return activity.
- [ ] **By 1:00 pm** · Send live motion events for the selected interaction to the software lead.
- [ ] **By 1:30 pm** · Verify motion detection five times in a row. Stillness must leave progress unchanged. For the fallback, each deliberate tilt-and-return must advance progress once.
- [ ] **By 1:30 pm** · Secure hardware for the physical demonstration.

### Person 2 — Agora Conversational AI (0/6)
Mocha speaks, listens and responds to physical events.

- [ ] **By 12:40 pm** · Configure Agora voice agent.
- [ ] **By 1:00 pm** · Set Mocha's personality and voice.
- [ ] **By 1:00 pm** · Enable two-way conversation and have Mocha invite the participant to play.
- [ ] **By 1:00 pm** · Trigger an audible Agora response when a real motion event advances the activity.
- [ ] **By 1:30 pm** · Connect spoken pause, resume and stop to the activity state with the software lead.
- [ ] **By 1:30 pm** · Test the full conversation, including Mocha acknowledging the participant at the end.

### Person 3 — Software & Deployment (0/6)
Connect hardware, AI and a deployable interface.

- [ ] **By 12:40 pm** · Agree on the selected interaction and its motion event format with the hardware lead.
- [ ] **By 1:00 pm** · Use one activity state to drive progress, on-screen feedback and Agora responses.
- [ ] **By 1:30 pm** · Count valid movement only while the activity is active. Hold progress during pause, resume from that point and end the activity on stop.
- [ ] **By 1:30 pm** · Show Mocha’s expressions, activity progress and live hardware connection status in the web interface.
- [ ] **By 2:00 pm** · Deploy working application and test URL, if feasible.
- [ ] **By 2:00 pm** · Update public GitHub repository and setup instructions.

### Person 4 — Frankie: Experience, Video & Submission (0/8)

Own the demo story, recording, presentation materials and submission. Prepare the materials in parallel with the technical build.

- [ ] **By 12:40 pm** · Open the organiser’s submission form or briefing. Confirm the deadline, track, required fields and uploads, video length and format, and link-access rules. Use those requirements to check the final package.
- [ ] **By 12:40 pm** · Gather authentic Mocha images and character assets. Set up the recording and check framing and audio with the handheld device or mock-up.
- [ ] **By 1:00 pm** · Lock the script for the chosen interaction after seeing the first live loop. Prepare the video opening, narration and closing while the technical team finishes the demo.
- [ ] **By 1:00 pm** · Draft the four presentation slides, cover image and submission text. Explain the park problem, who Mocha is for, how ESP-Mosaico and Agora work together, and what the judges will see.
- [ ] **By 1:30 pm** · After the team's three successful demo runs, record a verified run with the participant’s movement, on-screen progress and audible Agora response together. Check playback before releasing the setup.
- [ ] **By 1:30 pm** · Finish the slides, cover and project description using the interaction the team actually verified. Fill in all available form fields while the final links are being prepared.
- [ ] **By 2:00 pm** · Edit, export and upload the demo video. Aim for two minutes and follow the organiser’s stated format and limit. Check that the finished video plays and judges can access it.
- [ ] **By 2:00 pm** · Collect the public repo and setup instructions from Software & Deployment. Attach the video, required materials and accessible links. Submit when the portal accepts entries and save confirmation. If it has yet to open, keep the completed package ready for the official submission window.

## Minimum success criteria

- [ ] Mocha invites the participant to try the activity.
- [ ] The selected movement is detected reliably on the actual device. Stillness leaves progress unchanged. If using tilt-and-return, one deliberate cycle advances progress once.
- [ ] A valid motion event visibly advances the activity and triggers an audible Agora response.
- [ ] Spoken pause holds progress even if the participant moves again. Spoken resume continues from that point. Spoken stop ends the activity.
- [ ] Mocha acknowledges participation at the end.
- [ ] The complete physical interaction works three times in a row on the demo setup.
- [ ] Demo video uploaded in the organiser’s required format.
- [ ] Presentation, cover image and project description ready.
- [ ] Public GitHub repository and setup instructions updated.
- [ ] Required submission materials and links verified. Submission confirmation saved once the organiser’s portal accepts entries.

## Team checkpoints

### 12:40 pm — Choose the demo

- [ ] Test carry-and-explore on the actual ESP-Mosaico. Use it only if the current motion setup reliably distinguishes movement from stillness and can be reused without restarting.
- [ ] If that check fails, commit to one deliberate tilt-and-return activity. Use Royal Quest as the story if it fits.
- [ ] Tell the whole team which interaction goes into the demo, video and submission.
- [ ] **Frankie** · Confirm the organiser’s submission requirements and deadline. Have the Mocha assets and recording setup ready.

### 1:00 pm — Prove the live interaction

- [ ] Mocha invites the participant to play.
- [ ] A valid movement advances progress on screen and triggers an audible Agora response. Stillness leaves progress unchanged. For tilt-and-return, one complete cycle advances progress once.
- [ ] **Frankie** · Lock the video script for the chosen interaction. Have the narration, slide draft, cover draft and submission copy ready for the verified recording.

### 1:30 pm — Verify and record

- [ ] Show that spoken pause holds progress even when the participant moves, resume picks up from the same point, and stop ends the activity. Mocha acknowledges the participant at the end.
- [ ] Run the full demo three times on the setup you’ll use for judging.
- [ ] **Frankie** · Record and check playback of a verified run with the participant’s movement, on-screen progress and Mocha’s response together. Have the slides, cover, project description and available form fields ready.

### 2:00 pm — Publish and submit

- [ ] **Software & Deployment** · Publish the public repo updates and setup instructions for the verified interaction. Send Frankie the repo link and a working demo URL if available.
- [ ] **Frankie** · Upload the finished demo video. Assemble the cover, slides, project description, repo and any required files or links in the organiser’s form. Explain how Mocha gives people of different ages a reason to move, play and connect in a park they already use.
- [ ] **Frankie** · Open all submitted links with judge-level access and check that they play or load. Submit and save confirmation if the portal is open. If it is still closed, have the package ready for the official submission window.

**Do not build:** multiple games, camera recognition, complex animations, user accounts, databases or elaborate websites.

## Existing references

- [Mocha Park Challenge brief](mocha-park-challenge-brief.md)
- [Mocha team brief](../Mocha-Physical-AI-Team-Brief.md)
- [Technical implementation plan](mocha-implementation-plan.md)

These are targets, not verified completed work. Update checkboxes only after testing.
