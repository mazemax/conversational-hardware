# MOCHA — Bringing Movement to Life

## The challenge

How might we use AI to encourage children, adults and older generations to move, play, explore and connect in the physical world?

We already have parks, playgrounds and recreational facilities. Instead of building new infrastructure, we explore how Physical AI can make these existing environments more engaging and interactive.

## What we are building

### Mocha — The Companion

A portable physical AI character inspired by Mocha, a curious and playful dog who needs human companionship to explore the world.

- Conversational voice powered by Agora.
- Recognisable personality and expressions.
- Physical movement awareness through ESP-Mosaico.
- Ability to initiate activities, respond and adapt to people.

### Mocha Play — Intelligent Physical Activities

Mocha turns interactions with everyday physical objects and recreational facilities into playful challenges.

Rather than telling people to exercise, she gives them enjoyable reasons to move.

Activities should be approachable, adaptable and enjoyable for different ages and abilities.

## Who it is for

| Audience | What makes it inviting |
| --- | --- |
| Children | A short, playful challenge with a clear invitation and a response they can hear. |
| Adults | A reason to move and explore a familiar place. |
| Families | A shared activity that children and adults can try together. |
| Older adults | A gentle activity at their own pace, with an easy way to pause or stop. |

## Today's prototype — Mocha Park Challenge

Build one short park-inspired physical activity. Mocha invites the participant to play, responds through Agora when the hardware detects the intended movement, and celebrates their participation. The participant can ask to pause, resume or stop.

**Preferred interaction.** The participant carries Mocha on a short exploration challenge. ESP-Mosaico distinguishes movement from stillness, and Mocha responds as the activity progresses.

**Decide at the first hardware check.** With the actual device, alternate between carrying Mocha in motion and holding her still. Choose exploration only if the current motion pipeline reliably distinguishes the two and the team can reuse it without restarting the build.

**Fallback.** If that check fails, use the deliberate tilt-and-return activity in the [existing implementation plan](mocha-implementation-plan.md). A gentle turn of the handheld device or a simple mock-up represents using a rotating park facility. One valid tilt-and-return advances the activity once. Royal Quest can provide the story. Choose one interaction at that check and take it through to the full demo.

## Software experience

A simple web interface makes the physical interaction visible. It shows Mocha's character and expressions, the current activity and its progress, and the real hardware connection status. The handheld device and Mocha's voice drive the experience.

## Technical requirements

- Use one ESP-Mosaico and one Agora voice agent. Feed live motion events from the selected interaction into the activity state.
- Use the same activity state for progress, on-screen feedback and Agora responses. A valid movement advances progress while the activity is active.
- Connect spoken pause, resume and stop requests to the activity state. Pause holds progress, resume continues from that point, and stop ends the activity.
- Verify the hardware-to-voice loop on the demo setup before presenting it as working.

## Acceptance checklist

- [ ] Mocha invites the participant to try the activity.
- [ ] The selected movement is detected reliably on the actual device. Stillness leaves progress unchanged. If using tilt-and-return, one deliberate cycle advances progress once.
- [ ] A valid motion event visibly advances the activity and triggers an audible Agora response.
- [ ] Spoken pause holds progress even if the participant moves again. Spoken resume continues from that point. Spoken stop ends the activity.
- [ ] Mocha acknowledges participation at the end.
- [ ] The complete physical interaction works three times in a row on the demo setup.

## What to show judges

Show Mocha inviting someone to play, the participant moving, and Mocha responding to what the hardware actually detected. Keep the participant and the web progress visible together. Ask Mocha to pause and show the activity holding, then resume or stop by voice.

The park is already there. Mocha gives children, adults, families and older people a playful reason to move, explore and connect in a place they already use.
