# Mocha — Hackathon execution checklist

Work in parallel from **1:00 to 3:00 pm Malaysia time (MYT)**. Yusuf owns hardware, Max owns software and deployment, the Agora lead owns voice, and Frankie owns the video, judging materials and submission. **3:00 pm is the team’s submission target.** Follow the organiser’s submission window.

## Team checkpoints

### 1:00–1:15 pm — Choose the demo and prepare in parallel

- [ ] **Yusuf + Max** · Test movement and stillness on the actual ESP-Mosaico. Choose carry-and-explore only if detection is reliable and the current motion pipeline can be reused without restarting. Otherwise, commit to the existing tilt-and-return interaction. Agree on the event format and build one demo.
- [ ] **Agora lead** · Confirm the session can listen and respond on the demo setup.
- [ ] **Frankie** · Open the submission form, confirm the organiser’s deadline, outline the slides and narration, and check recording audio and framing.

### By 1:45 pm — Show one live hardware-to-voice loop

- [ ] **Yusuf + Max + Agora lead** · Show one valid movement advancing progress on screen and triggering an audible Agora response. Stillness leaves progress unchanged. For tilt-and-return, one cycle advances progress once. If the loop is blocked, name the blocker and focus on getting that one interaction working.
- [ ] **Frankie** · Draft the slides and project description around the chosen interaction. Prepare the opening and closing while the demo is being integrated.

### By 2:10 pm — Verify and hand off the demo

- [ ] **Yusuf + Max + Agora lead** · Verify spoken pause, resume and stop and aim for three consecutive complete runs on the judging setup. At 2:10 pm, freeze demo scope and hand off the best verified run for recording. If anything is unverified, tell Frankie exactly what worked so the video and slides describe it accurately.
- [ ] **Frankie** · Capture the participant’s movement, on-screen progress and Agora audio together. Check playback and take a real screenshot for the cover while the setup is available.

### By 2:40 pm — Have the judge links ready

- [ ] **Max** · Update the public GitHub repo and README with setup instructions for the demonstrated interaction. Send Frankie the repo URL and a tested demo URL if available.
- [ ] **Frankie** · Finish and share the presentation. If using video, export and upload a short demo as a YouTube or direct MP4 link. If the video upload is delayed, use the tested demo URL if available. Have at least one working demo link ready and add the cover or extra links if they are ready.

### By 3:00 pm — Verify, submit and save confirmation

- [ ] **Frankie + Max** · Open the public repo, presentation and each demo or asset link as a judge would. Confirm the demo plays or loads and the slides open without a permission request.
- [ ] **Frankie** · Submit the judging materials and save confirmation if the portal accepts entries. If entries are still closed, keep the verified package ready for the official window.

## Judging materials

The submission form keeps repository, presentation and extra-link entries visible to the team, judges and event staff. The GitHub repository itself must be public so judges can open it.

- [ ] **Repository** · Public GitHub URL with setup instructions.
- [ ] **Demo URL or Demo Video URL** · Add at least one. A video can be a YouTube URL or a direct MP4 link. Include both if both are ready and accessible.
- [ ] **Presentation URL (required)** · Slides judges can open, such as Google Slides, Canva or a linked PDF.
- [ ] **Cover Image URL (optional)** · Link a real screenshot of the build. Use 16:10 if practical.
- [ ] **Extra Links (optional)** · Add only links judges need, one per line as `Label | URL`.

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

### Person 1 — Yusuf: Hardware (0/6)

- [ ] **By 1:15 pm** · Power up and connect ESP-Mosaico.
- [ ] **By 1:15 pm** · Read live accelerometer and gyroscope data.
- [ ] **By 1:15 pm** · Check carry-and-explore with Max and choose the one demo interaction.
- [ ] **By 1:45 pm** · Send live events for the selected interaction to Max.
- [ ] **By 2:10 pm** · Verify motion detection five times in a row. Stillness must leave progress unchanged. For tilt-and-return, verify that one deliberate cycle advances progress once.
- [ ] **By 2:10 pm** · Secure the hardware for recording and judging.

### Person 2 — Agora Conversational AI (0/6)

- [ ] **By 1:15 pm** · Configure the Agora voice agent and check two-way audio.
- [ ] **By 1:45 pm** · Set Mocha’s personality and voice.
- [ ] **By 1:45 pm** · Have Mocha invite the participant to play.
- [ ] **By 1:45 pm** · Trigger an audible Agora response when a real motion event advances the activity.
- [ ] **By 2:10 pm** · Connect spoken pause, resume and stop to the activity state with Max.
- [ ] **By 2:10 pm** · Test the full conversation, including Mocha acknowledging the participant at the end.

### Person 3 — Max: Software & Deployment (0/6)

- [ ] **By 1:15 pm** · Agree on the interaction and motion event format with Yusuf.
- [ ] **By 1:45 pm** · Use one activity state to drive progress, on-screen feedback and Agora responses.
- [ ] **By 2:10 pm** · Count valid movement only while active. Hold progress during pause, resume from that point and end the activity on stop.
- [ ] **By 2:10 pm** · Show activity progress, hardware connection and simple Mocha expressions in the web interface.
- [ ] **By 2:40 pm** · Publish the public repo update and README setup instructions. Send the URL to Frankie.
- [ ] **By 2:40 pm** · If deployment is feasible, send Frankie a tested demo URL.

### Person 4 — Frankie: Experience, Video & Submission (0/8)

- [ ] **By 1:15 pm** · Check the organiser’s form, deadline and any posted upload rules.
- [ ] **By 1:15 pm** · Gather Mocha assets and check recording framing and audio.
- [ ] **By 1:45 pm** · Draft the slides and project description for the chosen interaction.
- [ ] **By 1:45 pm** · Prepare the demo narration and opening and closing lines.
- [ ] **By 2:10 pm** · Capture the verified interaction, check playback and take a real screenshot.
- [ ] **By 2:40 pm** · Finalise and share the presentation. Upload the video if using it and verify at least one demo link.
- [ ] **By 2:40 pm** · Fill the form with Max’s public repo URL, the presentation, the demo link or links, and any optional materials ready to share.
- [ ] **By 3:00 pm** · Check access to every link, submit when the portal accepts entries and save confirmation.

## Minimum success criteria

- [ ] Mocha invites the participant to try the activity.
- [ ] The selected movement is detected reliably on the actual device. Stillness leaves progress unchanged. If using tilt-and-return, one deliberate cycle advances progress once.
- [ ] A valid motion event visibly advances the activity and triggers an audible Agora response.
- [ ] Spoken pause holds progress even if the participant moves again. Spoken resume continues from that point. Spoken stop ends the activity.
- [ ] Mocha acknowledges participation at the end.
- [ ] The complete physical interaction works three times in a row on the demo setup.
- [ ] At least one working demo URL or demo video link is ready.
- [ ] The presentation link opens for judges and the project description reflects the verified build.
- [ ] The public GitHub repository opens and includes setup instructions.
- [ ] Required submission materials and links verified. Submission confirmation saved once the organiser’s portal accepts entries.

**Do not build:** multiple games, camera recognition, complex animations, user accounts, databases or elaborate websites.

## Existing references

- [Mocha Park Challenge brief](mocha-park-challenge-brief.md)
- [Mocha team brief](../Mocha-Physical-AI-Team-Brief.md)
- [Technical implementation plan](mocha-implementation-plan.md)

These are targets, not verified completed work. Update checkboxes only after testing.
