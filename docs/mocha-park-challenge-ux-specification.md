# Mocha Park Challenge — UX Specification

**A living park that plays back.** This document is the design source for the Next.js experience (and the mirrored minimal device view). It defines the design language, the Mocha character, screen-by-screen behaviour, the motion system, and the interactivity catalogue. Where a value is stated (durations, spring constants, opacities), it is a deliverable, not a suggestion.

The UI must feel like a sunny park that wakes up when you move with Mocha — bright, tactile, endlessly responsive, *extremely* animated and interactive. The participant's body moves the world; the screen is proof that moving with Mocha matters. Every animation answers a question the user has ("did that count?", "is she listening?", "can I stop?"), and every surface invites a poke, a hover, a drag — but never competes with the physical activity for attention.

---

## 1. Experience Principles

1. **Mocha is alive.** She is the voice orb. Listening, thinking, speaking, exploring, resting — her body says it before any text does. A frozen Mocha is a bug, not a state.
2. **Your body moves the world.** Every real movement visibly changes the park within 300ms: the path draws onward, landmarks pop in, the sky warms, birds scatter then regather. Cause and effect are never ambiguous.
3. **The park plays back.** Every pointer movement, hover, press and drag gets a response — grass parts, butterflies flee and return, letters flinch, buttons lean in. The UI is a toy even before the activity starts.
4. **Gentle by design.** No fail states, no red error theatre, no pressure mechanics. Stopping early gets a beautiful ending too. The UI is incapable of guilt-tripping. Slow walking is celebrated exactly as much as brisk walking.
5. **Storybook-legible.** A judge across the room, with the audio muted, understands everything: progress, state, who's "talking", and that the input is real.
6. **Honest magic.** What is real (live sensor, live voice) is labelled real. What is simulated wears an unmissable amber badge. Delight never depends on deception.

---

## 2. Design Tokens

### 2.1 Color — "park day"

The activity happens on a bright park afternoon that deepens toward golden hour as progress is made. Warmth progression is a *state variable* (0→N movement events), not a static theme.

| Token | Value | Usage |
|---|---|---|
| `sky-top` | `#7EC8E3` | Top of sky gradient (stage 0) → `#5A8FD6` (stage N) |
| `sky-bottom` | `#FDF3D8` | Horizon (stage 0) → `#F6B26B` warm amber (stage N) |
| `bg-panel` | `#FFFDF5` at 92% | Storybook panels (soft paper-cream) |
| `grass` | `#8FCB81` | Ground; deepens `#6FB35F` as warmth rises |
| `gold` | `#F4B860` | Primary accent: path, progress, CTA, Mocha's sound rings |
| `gold-hot` | `#FFD98E` | Celebration flare, landmark glow at full progress |
| `mocha` | `#D9A066` | Mocha's coat (caramel) |
| `cream` | `#FFF3E0` | Mocha's belly/muzzle; panel-tinted surfaces |
| `leaf` | `#4E9B6B` | Growth/success: calibration OK, LIVE DEVICE badge, paw/landmark stamps |
| `blossom` | `#F49AC1` | Celebration petals, butterflies, completion accents |
| `sky-blue` | `#4A90D9` | Participant speech, mic ripples (constant across states) |
| `ember` | `#E15A5A` | Errors only — never for user behaviour, never for stopping |
| `text-ink` | `#2F2A3A` | Primary text on cream panels |
| `text-muted` | `#7A748C` | Labels, captions |
| `rest` | `#8B93C9` | Paused/resting accents (calm periwinkle) |

Contrast: all text-on-panel pairs ≥ 4.5:1 (WCAG AA), dark ink on cream. Numerals and progress marks use solid fills, never glow-only.

### 2.2 Typography

| Style | Spec | Use |
|---|---|---|
| `display-title` | 72–110px, *Fredoka* 600 (rounded, storybook), slight per-letter bounce baseline | "MOCHA", screen titles |
| `display-count` | 96–140px, *Baloo 2* 700, tabular figures | Movement count, countdowns |
| `story` | 26–32px, *Nunito* 600 | Story cards, agent transcript lines |
| `label` | 13px, 700, ALL CAPS, +8% tracking | Badges, gauge labels, buttons |
| `whisper` | 18px, *Nunito* 500 italic | Idle hints ("psst… walk gently with me") |

Numerals never shift width as they change (tabular figures). Titles may use per-letter animation; body copy never does.

### 2.3 Shape, spacing, texture

8px base grid. Panels: 28px radius, 1px inner border `rgba(47,42,58,0.08)`, soft warm shadow at 10% opacity. Everything is round — there are no sharp corners in Mocha's world (the only exception: the SIMULATOR honesty banner, deliberately stark 4px). Optional 2% paper-grain overlay on panels; off under performance pressure (kill-list §14).

---

## 3. Motion Language

Global rules. Components inherit; deviations are documented per component.

| Token | Value | Use |
|---|---|---|
| `spring-pop` | stiffness 420, damping 20, mass 0.9 | Landmark stamps, count ticks, button presses |
| `spring-soft` | stiffness 240, damping 26, mass 1.1 | Panel entrances, overlay slides |
| `spring-character` | stiffness 110, damping 13, mass 1.3 | Mocha's body parts — loose, organic, alive |
| `spring-path` | stiffness 70, damping 14, mass 1.6 | Path draw-on and landmark pop — unhurried, growing |
| `dur-micro` | 140–240ms | Hover, focus, press feedback |
| `dur-choreo` | 700–1400ms | Landmarks, screen transitions, celebration |
| `ease-story` | `cubic-bezier(0.22, 1, 0.36, 1)` | Entering elements |
| `ease-root` | `cubic-bezier(0.34, 1.3, 0.5, 1)` | Landmark pop-ins with a small overshoot (things growing out of the ground) |
| Stagger | 50–80ms per item, cascading outward from the focal point | Letters, path, landmarks, transcript |
| Movement tick | **≤300ms from validated movement event to first visible pixel**; landmark stamp lands in ~220ms with `spring-pop` | Hard requirement (PRD G1) |

**Rules:** animate `transform` and `opacity` only (no layout properties). Enter animations never block interaction. Every choreography is interruptible by newer state — a new movement supersedes a celebration mid-flight; nothing queues behind anything. Looped ambience runs in one `<canvas>` rAF loop, never CSS keyframe storms across many nodes. Idle animation is *asymmetric* (blinks at random 3–6s intervals, ear twitches at random 7–12s, tail at random 4–9s) — perfect loops read as mechanical, and Mocha is not mechanical.

**Reduced motion** (`prefers-reduced-motion: reduce`): springs become 120ms fades; Mocha becomes a 6-pose static character with crossfades; the path crossfades between stage illustrations; parallax, particles, cursor-tracking, magnetic buttons and screen shake are removed; warmth progression becomes a simple opacity shift. All state and content remain fully readable — Tier-1 parity is a P0 requirement.

---

## 4. The Mocha Character (the emotional core)

Mocha replaces the conventional "voice orb". She is a layered SVG puppet (head, ears ×2, eyes ×2 + pupils, brows, snout, jaw, body, tail, front legs) rendered on one canvas/SVG layer, driven by a state machine + spring physics at ~60 articulated updates/sec. One component (`MochaCharacter`) with a pose API.

### 4.1 State machine → body

| State | Trigger | Body behaviour |
|---|---|---|
| `idle` | Agent idle | Breathing (body scaleY 1±1.5%, 3.2s sine), blink every 3–6s (random), tail wag ±8° (1.6s), ear twitch every 7–12s, occasional head tilt 6° held 1.2s. Sniffs the ground every ~15s (snout dip + dust puff). Rare easter egg (~every 45s): a small shake-off or sneeze. |
| `listening` | Agent state / mic active | Ears perk +15° and rotate toward the sound, head tilts 8°, eyes widen 10%, tail *stills* — she's all ears. Sky-blue ripples expand from her toward the screen edge, rate ∝ mic level. |
| `thinking` | Agent state | Nose sniff (snout scale 1→1.08 pulse, 400ms loop), eyes glance up-left, one ear flops. A tiny "…" thought bubble with a paw print inside (bouncing dots, `dur-micro`). |
| `speaking` | Agent state + TTS amplitude | Jaw opens 0–18° driven by audio level (attack 120ms / decay 400ms smoothing); head bobs gently; gold sound rings emit from her muzzle at a rate ∝ loudness; tail wags at amplitude peaks. She *is* the visualizer. |
| `celebrate-move` | Validated movement | 500ms happy hop (translateY −24px, `spring-pop`), tail wag ×3 speed for 1s, mouth open "yip" (rings burst ×3). Supersedable: a second event mid-hop re-triggers, never queues. |
| `celebrate-landmark` | Landmark milestone | Full-body wiggle (rotate ±4°, 3 cycles, 700ms) + bark ring burst + one full tail spin + excited half-turn toward the new landmark. |
| `walking-with-you` | Live movement stream (explore, active) | She *moves* — a gentle trot-in-place (body bob 2× gait, ears flapping ±6° at gait frequency estimated from the movement stream rate), snout forward, tail streaming. This is the signature embodiment of carrying her: the screen trots when you do. |
| `sniffing-around` | Live stillness ≥3s (explore, active) | She drops her snout and sniffs side to side (400ms sweeps) with small dust puffs, occasionally glances up at you ("why have we stopped?") — stillness is visible, never punished. A butterfly may land on her nose (it flees the moment you move). |
| `resting` | Activity `paused` | Lies down over 800ms (`spring-character`), eyes half-mast, breathing slows to 5s period, tail sweeps once every ~6s, occasional "Zzz" bubble drifting up (opacity 0.6, 3s life). Calm periwinkle `rest` tint on her shadow. |
| `completed` | Activity `completed` | Victory spin (360° hop, 900ms), then proud sit with big fast wag; blossom petals burst behind her; butterflies loop her head. |
| `ended` | Activity `stopped` | Gentle sit, soft slow blink, one long warm tail sweep, then calm idle. **Explicitly not a sad pose** — ears stay up, posture open. Ending is a good outcome. |
| `error/offline` | Connection loss | Confused head tilt 12°, one ear raised, "?" bubble. Recovering: she "shakes it off" (300ms) and returns to idle. |

### 4.2 Pointer interactivity (the delight layer — non-negotiable)

- **Gaze tracking:** pupils follow the pointer within ±10° of eye radius; head follows up to 8° with 150ms spring lag. She watches you around the room.
- **Petting:** holding the pointer on Mocha for >600ms triggers a "pet": she leans into the cursor 6px, eyes squint happily, tail burst-wags 1.5s, small heart particle (max 1 per 3s). On touch: tap-and-hold. This teaches "she responds to me" before the activity even starts.
- **Ear flick:** clicking an ear flicks it (120ms) with a soft "boop". Pure easter egg; zero state impact.
- **Tail wag on hover:** hovering her tail wags it once in greeting (220ms, `spring-pop`).
- **Boop:** clicking her nose squishes it 10% for 200ms with a tiny honk sound. Max once per 2s.
- All pointer behaviours pause during `resting` (a resting dog is not poked) and are removed under reduced motion.

### 4.3 Scale & placement

S1: Mocha is 40–55vh tall, centre stage — full repertoire visible. S3: 28–36vh, left-of-centre, facing the path/gates (she looks at what you're opening). Top bar carries a 40px mini-Mocha head mirroring state (ear position + eye state) so attention can leave centre without losing her. The character never renders below 24vh on any viewport — Mocha is non-negotiable.

---

## 5. Screens & Flow

```text
S1 Meet Mocha ──► S2 Briefing ──► S3 Live Activity ──► S4 Outcome
      ▲                │                 │  ▲           │
      └────────────────┴─────────────────┘  └─ rest overlay (non-blocking)
                                               S4 ──► S1 (play again)
```

Transitions: page-turn metaphor — the outgoing screen swings away like a storybook page (rotateY 8° + translateX + fade, 700ms `ease-story`) while the incoming page settles in. A warm gold light sweep travels with every forward transition. A soft paper swish plays (§10).

### S1 — Meet Mocha (the stage entrance / attract screen)

**Layout:** full-bleed park day. Layered parallax: sky → far hills → tree line → hedge → winding path → Mocha → foreground grass. Kinetic title "MOCHA" arched above her — each letter idles on a 3s staggered sine (±4px, ±2° rotation), and letters *flinch* playfully if the pointer sweeps through them (spring back, 400ms).

- Mocha runs her full idle repertoire (§4.1) plus gaze tracking. First visit: she notices the pointer after ~2s (head turn, ear perk) — the room understands she's alive before anyone clicks.
- **Ambient life everywhere:** 4–6 butterflies wander and flee the cursor; clouds drift at three depths; a dandelion sheds seeds on a slow loop; birds perch on the tree line and take off if the pointer gets close. Nothing on this screen is still.
- **Story ribbon** (bottom): three micro-animated steps, mode-aware — explore: a walking device ghost ("walk gently with me"), an ear ("tell Mocha if you need a rest"), a landmark popping in ("discover the park"); tilt: a tilting wheel ghost, an ear, a gate cracking open with light. Each loops a 2.4s illustration, staggered 400ms.
- **CTA:** "BEGIN THE ADVENTURE" — large gold pill. Magnetic hover: the button leans toward the cursor ≤6px; press: squish to 0.94 with `spring-pop`. A secondary "say hello first" chip starts the session with just her greeting (voice in the first 10 seconds, PRD G3).
- **Source badge** (top-right, always): `LIVE DEVICE` (leaf green, soft 2s pulse) once hardware telemetry is seen; `AWAITING DEVICE` (muted) before; `SIMULATOR` (amber, §9) in dev.

### S2 — Briefing (mode-aware, completable in ≤20 seconds)

- **Story card:** explore — "Mocha has never been past the park gate. Carry her gently — every stretch of walking discovers a new park wonder. Three wonders and we've seen the whole park!" Tilt — the Royal Quest card ("The royal garden gates are stuck…"). Typewriter reveal (§6.4), skippable by tap.
- **Movement coach:** a ghost-device illustration loops the exact motion — explore: a walking figure with the device bobbing gently, a gold trail tracing a few steps, a green tick when the ghost "pauses" (stillness shown *not* counting); tilt: tilt ~30°, hold a beat, return — gold arc tracing the path, green tick on return-to-neutral. This is the only instruction the participant needs; it plays until the first real event.
- **Calibration:** explore — "Hold Mocha still for a moment…" — a 2s stability meter fills (gold ring sweep) from live orientation variance; success: meter flashes leaf green, Mocha nods. Tilt — neutral-position calibration, same meter. Failure after 6s: gentle hint ("rest her on your palm"), never an error.
- **Target selector:** paw-print chips 1–5, default 3 ("Three wonders"). Selecting pops the chip (`spring-pop`) and Mocha glances at the chips.
- **Mode chip** (facilitator): shows the chosen interaction from the hardware check; switching re-keys the story skin live (F-B11).
- **Audio path indicator:** small honest chip — "Voice: this device" or "Voice: laptop + real sensor" (path B). Informational, not a warning.
- **Start CTA:** park lanterns by the gate light in sequence (stagger 150ms), Mocha runs to the gate (shared-element flight, 800ms bezier — the signature transition), page-turn to S3.

### S3 — Live Activity (the hero screen, §6)

### S4 — Outcome (two equally warm endings)

**Completed — "The Whole Park!":**
- The final landmark completes in S3; then the page turns to the park vista at full warmth: fountain sparkle (canvas), blossom petals falling (40 petals, 6s life, drift), birdsong light, Mocha's victory spin.
- Summary card rises (`spring-soft`, 40px + fade): movements completed (count ticks up with paw icons), activity time, and **Mocha's thank-you** — a transcript-style card in her voice, typewriter reveal, ink text with a paw bullet.
- Actions: "PLAY AGAIN" (same target, page-turn to S2), "REST" (back to S1 attract).

**Ended early — "Every Step Counts":**
- Warm golden-hour palette (warmer than S3, softer light — *ending is golden, not grey*). Mocha sits, calm and open (§4.1 `ended`).
- Card: paw prints for movements achieved shown **filled**, remaining prints shown as soft outlines — progress honoured, absence never marked as failure. Copy register: "You discovered N wonders with me. The park will be here whenever you want to explore more."
- Same actions. Identical warmth, zero deficit framing — this is a P0 design requirement (PRD US6), reviewed in copy and in colour.

---

## 6. S3 — Live Activity, Full Anatomy

Canvas: 16:9, min 1280×720. Grid (fractions of viewport):

```text
┌────────────────────────────────────────────────────────────────┐
│ Top bar: mini-Mocha + activity badge · SOURCE BADGE · health · │
│          pause · end activity                                  │
├────────────────┬───────────────────────────────┬───────────────┤
│ LEFT 30%       │ CENTER 40%                    │ RIGHT 30%     │
│ MOCHA (hero,   │ PROGRESS METAPHOR (per mode)  │ Park diary    │
│ facing path/   │ explore: winding path +       │ (movement     │
│ gates) with    │   landmarks                   │ log)          │
│ movement meter │ tilt: the royal gates         │ Story ribbon  │
│ at her feet    │                               │ (last lines)  │
├────────────────┴───────────────────────────────┴───────────────┤
│ BOTTOM: transcript ribbon (max 3 turns) + thinking chip        │
└────────────────────────────────────────────────────────────────┘
```

Below 900px the columns stack (Mocha → metaphor → diary); Mocha never shrinks below 24vh.

### 6.1 Explore — The Park Path (progress metaphor)

- A winding dotted path crosses the centre panel from the park gate to the horizon, with N landmark sockets (N = target): the big tree, the flower meadow, the duck pond, the lookout hill, the bandstand.
- **Per validated movement:** the path draws onward ~1/ N of its length (stroke-dashoffset animation, 900ms `ease-root`); the next landmark **grows out of the ground** — scale 0→1.15→1 with `ease-root`, 24px rise, a leaf-green dust puff (8 particles), a ring of grass blades springing up around it (stagger 40ms), and a 1–2px, 120ms screen micro-shake (off under reduced motion). A small name tag pops above the landmark ("The Big Tree!").
- Landmarks have idle life once grown: the pond ripples, the tree sways, the bandstand flags flutter, ducks bob. The park fills up as you move.
- **Final stage:** the path completes, all landmarks glow (`gold-hot`), warm light floods the screen (full-viewport gold bloom, alpha 0→0.35→0 over 900ms), birds cross the sky, camera pushes in slowly (scale 1→1.06 over 3s), Mocha `celebrate-landmark` → `completed`. Then page-turn to S4.
- **While paused:** the path and landmarks hold; the sky gently pulses at `rest` periwinkle (2.5s breath) — the world is waiting, not dead.

### 6.2 Tilt — The Royal Gates (fallback progress metaphor)

- Ornate double gate with scrollwork set in a hedge wall; behind it a radial gold glow (the garden) whose intensity = progress. Two hanging lanterns flank the gate (lit at briefing).
- **Per validated cycle:** both panels swing ~30° on `spring-gate` (1.1s, `ease-creak`, small settle); the light beam widens; 8–12 fireflies spill out (canvas particles, 2.5s life); dust motes drift in the beam; a soft creak + chime plays. Same 300ms first-pixel rule, same honesty contract.
- **Final stage:** panels swing full open (1.4s), light flood, garden reveal, then page-turn to S4 as above.

### 6.3 The Movement Meter (live movement mirror — both modes)

- **Explore — Wander Pulse:** a rounded horizontal capsule at Mocha's feet. Fills left→right with `leaf→gold` gradient while the live movement stream reports motion; drain-back is soft and slow (1.2s ease-out) when still — stillness visibly *decays*, it never snaps. When the bout hold completes (a real event), the capsule flashes `gold-hot`, a ring pulse travels from the meter toward the path (cause → effect), and the landmark stamps. Mocha's trot (§4.1 `walking-with-you`) is driven by the same stream. Slow walking fills the meter at exactly the same rate as fast walking — the meter measures *moving*, never speed.
- **Tilt — Tilt Wheel:** a small brass garden-wheel gauge driven by real orientation (~10Hz, lerped at 60fps): tilting turns the wheel gold in the same direction; returning brings it home. On a completed cycle the wheel flashes gold and a ring pulse fires toward the gates.
- **While paused:** both meters still render real data but at 40% saturation with a small "resting" ribbon — movement visibly *doesn't count*, which is the adaptivity proof made visible (PRD G2).
- **Honesty rule:** meters render only real telemetry. No stream → hidden, not simulated (PRD F-W7/F-B10).

### 6.4 Park Diary & Transcript Ribbon (bottom + right)

- **Right column — Park Diary:** a vertical scroll of stamped entries — one card per validated movement ("Wonder 1 — The Big Tree", time, paw stamp). Cards pop in with `spring-pop` (220ms). The diary is the persistence metaphor: what you did stays written.
- **Bottom — Transcript Ribbon:** max 3 turns visible; older turns collapse upward (300ms fade+rise). New turn: 250ms rise, `spring-soft`.
  - **Mocha's lines:** ink text, paw-print bullet, gold left border; typewriter at ~35ms/char while `speaking`, easing to instant on state flip.
  - **Participant lines:** sky-blue, right-aligned, appear instantly (people don't type).
  - `thinking`: inline "sniffing…" chip — three bouncing dots + a tiny nose icon, `dur-micro`.
  - The ribbon is `aria-live="polite"` with whole-sentence text (never per-character) for screen readers.

### 6.5 Top Bar

- **Mini-Mocha** (40px head): ears/eyes mirror agent state; tapping her scrolls the view to centre stage.
- **Source badge** (§9) and **connection health**: three-bar glyph — green / amber (degraded) / ember pulse (offline); tap expands a diagnostics strip (RTT, agent state, device RSSI, audio path, interaction mode). The build team's on-stage friend.
- **Pause:** toggles the rest overlay (§8). Agent speech for pause comes from the voice pipeline; the UI reflects state, it doesn't perform it.
- **End activity:** two-tap confirm — first tap arms ("tap again to finish") with a 2s shrinking radial timer; second tap ends. Calm styling (`rest` periwinkle), never ember red: ending is a legitimate choice, not an error.

---

## 7. Interactivity Catalogue (the "extremely interactive" contract)

Every surface responds. This table is the acceptance list for engagement:

| Surface | Interaction | Response |
|---|---|---|
| Kinetic title letters | Pointer sweep through | Letter flinches (rotate ±3°, 400ms spring back) |
| CTA buttons | Hover | Magnetic lean toward cursor ≤6px (`dur-micro`) |
| CTA buttons | Press | Squish to 0.94, `spring-pop` release |
| Mocha | Cursor nearby | Gaze + head follow (150ms lag) |
| Mocha | Hold >600ms | Pet: lean-in, squint, burst wag, heart particle |
| Mocha ears | Click | Ear flick + boop |
| Mocha nose | Click | Nose squish + honk (≤1 per 2s) |
| Mocha tail | Hover | Greeting wag |
| Park grass | Cursor drag | Grass blades part and spring back (canvas) |
| Butterflies | Pointer approach | Flee with erratic flight, regroup after 2s |
| Tree-line birds | Pointer approach | Take off, circle, land elsewhere |
| Story ribbon cards | Hover | Card lifts 4px, illustration speeds up briefly |
| Target chips | Select | `spring-pop`, Mocha glances at chips |
| Movement meter | Live data (explore) | Fills/drains, drives Mocha's trot |
| Tilt wheel | Live data (tilt) | Turns with real orientation |
| Landmarks (grown) | Hover | Idle life accentuates (pond ripple, flag flutter) |
| Mini-Mocha (top bar) | Click | Scrolls to centre stage |
| Health glyph | Click | Diagnostics strip expands |

All of it disabled under reduced motion or during `resting` (except structural controls). None of it may add >2ms/frame (§14 budget).

---

## 8. Overlays & Exception States

| State | Behaviour |
|---|---|
| Connecting | Mocha assembles from drifting gold particles into her pose (1.2s); status line cycles "Waking Mocha → Opening the channel → She's almost here". >8s: the line names the failing step (maps to the server watchdog). |
| Agent joined | Her first inhale + greeting surge (rings burst), status hands off to the transcript. |
| **Paused (rest overlay)** | Non-blocking: banner slides 24px down — "RESTING — the park will wait"; Mocha transitions to `resting`; sky dims to periwinkle pulse; movement meter desaturates; controls swap to "Resume". Resume (button or voice): 400ms brighten, Mocha stands, one welcoming tail wag. |
| Device disconnected | Mocha looks off-screen toward the device, worried tilt (§4.1 error pose); banner: "Mocha lost her harness — checking…"; telemetry veil (§ below) if data stops entirely. |
| Offline / telemetry lost | Amber banner: "Wi-Fi trouble — Mocha keeps watch on-device". Last state freezes under a slow-pulsing "reconnecting…" veil. **No invented motion, no fake counts** — a frozen honest screen beats a lying lively one. |
| SIMULATOR mode (dev only) | Persistent amber banner top-centre: "SIMULATED INPUT — development mode". Cannot be dismissed while simulator events flow. Never present in the recorded demo. |
| Error toast | Bottom-right, 5s, `ember` accent, one-tap retry where meaningful; dismissed = cleared. |
| Choreography priority | Validated movement > landmark/gate stage > pet/easter egg > idle. Newest causal event wins; ambient loops never block causal animation. |

---

## 9. Honesty & State Indicator (design contract)

| Indicator | Live | Degraded/Simulated |
|---|---|---|
| Source badge | `LIVE DEVICE`, leaf, 2s pulse | `AWAITING DEVICE` muted / `SIMULATOR` amber + banner |
| Movement meter | Full colour, real stream | Hidden (no stream) or desaturated (paused) |
| Voice path chip | "Voice: this device" | "Voice: laptop + real sensor" (path B — legitimate, labelled) |
| Counts/landmarks | Only from validated `movement` events | Never rendered from unvalidated input |
| Interaction mode chip | "Walking together" / "Wheel turns" | Always labelled; matches the hardware-check decision |

Every indicator is driven by the same SSE state payloads as the rest of the UI — one source of truth, no parallel "demo mode" wiring.

---

## 10. Sound Design (UI layer, under the agent's voice)

| Cue | Sound | Notes |
|---|---|---|
| Landmark stamp | Soft padded thud, 80ms | Low gain; never masks Mocha's count |
| Landmark grow | Tiny "pop" + leaf rustle, 200ms | Synced to `ease-root` overshoot |
| Gate creak (tilt) | Slow wooden creak, 900ms | Synced to `spring-gate` curve |
| Stage chime | Rising two-note music-box chime | Duck agent audio −6dB for 400ms |
| Park complete | 1.6s birdsong + wind swell, then silence | Mocha's celebration voice takes over |
| Page turn | Soft paper swish | Screen transitions |
| Pause | Single warm low tone, 300ms | |
| Resume | Bright upward pluck | |
| Pet | Tiny happy squeak | Max 1 per 3s |
| Boop | Small honk | Max 1 per 2s |
| Error | Dry double-tap knock | Distinct from all positive cues; never harsh |

All cues are redundant with visuals (demo rooms are loud). Master mute in the top bar, remembered per session.

---

## 11. Device Screen Mirror (480×480, where the starter permits — Tier 2)

The device's reduced twin: Mocha's face (eyes + jaw only, driven by agent state), N paw pips, connection dot. Animations: blink, jaw on speech, pip pop per movement. No particles, no parallax. The device must remain truthful standalone: paused face = sleepy eyes; disconnected = worried tilt glyph; moving-with-you = tiny trot bob (the one flourish allowed — it is the product's soul).

---

## 12. Accessibility & Inclusivity

- `prefers-reduced-motion` honoured per §3 with full content parity.
- AA contrast on all text (dark ink on cream); progress marks solid-filled; colour is never the only signal (landmarks pop vs outline; connection has text; badge has words).
- Keyboard: all controls focusable; focus ring = 2px gold outline + 4px offset; S1 CTA and S2 controls are real buttons.
- Screen readers: progress in an `aria-live="polite"` region announced as "2 of 3 wonders" per validated movement (throttled to per-event, not per-stream-tick); transcript `aria-live` per §6.4; agent state changes announced as status text ("Mocha is listening").
- Motion safety: screen shake ≤2px/120ms and off under reduced motion; no flashing above 3Hz anywhere; the gold bloom is luminance-capped (alpha ≤0.35).
- Body inclusivity: explore requires only walking at one's own pace — the meter fills at the same rate however slow the walk; copy never says "exercise", "workout", or "rep" — it's "wonders", "spots", "turns of the wheel"; stop is always one word away; every control has a voice equivalent.

---

## 13. Component Inventory

| Component | Build | Notes |
|---|---|---|
| `MochaCharacter` | Custom SVG/canvas rig + spring engine | §4; pose API driven by agent + activity state + live movement stream |
| `ParkPath` (explore) | Custom SVG + framer-motion | §6.1; draw-on + landmark growth choreography |
| `GateAssembly` (tilt) | Custom SVG + framer-motion | §6.2; `spring-gate` choreography |
| `WanderPulse` / `TiltWheel` | Custom SVG, telemetry-driven | §6.3; renders only real data |
| `ParkDiary` | Custom + framer-motion | §6.4 |
| `StorybookTranscript` | Custom + typewriter | §6.4; may use `agora-agent-uikit` primitives if theming suffices — verify in Phase 1 |
| `AmbientWorld` | One `<canvas>` rAF loop | §14; parallax + butterflies + dandelion + birds |
| `SourceBadge`, `HealthChip`, `VoicePathChip`, `ModeChip` | Custom on token system | §9 |
| `RestOverlay`, `EndConfirm`, `ConnectionVeil` | Custom | §8 |
| Agent state fallback | `AgentVisualizer` (UI kit) | Fallback only, if the rig can't run on the demo laptop — not the design |
| Celebration bloom, page turns, theme warmth | framer-motion + canvas | §5 |

---

## 14. Ambient World & Performance Budget

**Ambient world** (one canvas behind everything): 4 parallax layers (sky, hills, trees, grass) drifting ±10px with the pointer and swaying autonomously (slow sine); ~10 butterflies (cap 20) wandering with soft wing-flap, fleeing the cursor; 1 dandelion shedding ~6 seeds/min; birds that land on the tree line when the device reports stillness ≥5s and take off on movement (the park noticing you); during Mocha's speech, pollen motes rise behind her in a gentle energy column ∝ loudness. Sky warmth is bound to progress (0→N): hue and horizon gold interpolate per §2.1 — the afternoon literally turns golden as the participant moves.

| Metric | Budget |
|---|---|
| Frame rate | 60fps sustained on a mid laptop; 55fps floor during landmark + speech simultaneously |
| JS long tasks | <50ms/frame; character + world share one rAF loop; no per-frame allocation (pools pre-allocated) |
| Movement event → first paint | ≤300ms P95 end-to-end including network |
| Bundle | First screen ≤ 250KB gz JS; S4 celebration assets lazy-loaded |
| Character rig | ≤60 articulated property updates/frame; SVG node count ≤80 |

Kill-list order under frame pressure (rehearsed, not assumed): paper grain → butterfly count → parallax depth → grass-part interactivity → character secondary motion (ear physics). Mocha's core poses, the path/gates, and the movement meter are never cut — they are the product.

---

## 15. Demo Choreography Checklist (what the room sees)

- [ ] S1 idling attractively before anyone touches it: breathing, blinks, gaze following a passing pointer, butterflies wandering
- [ ] A judge pets Mocha; she leans in; the room smiles (the "she's alive" beat); a boop gets a honk
- [ ] Begin → lantern sequence → Mocha's run to the gate → greeting lands within a breath
- [ ] Walk gently (or tilt-and-return) → meter fills gold → ring pulse travels → landmark grows / gates creak → diary entry → voice acknowledgment — all within ~1s, screen leg first (≤300ms)
- [ ] Stand deliberately still (or shake the device) → nothing counts; a butterfly lands on Mocha's nose (cause and effect are honest)
- [ ] "I'm tired" → Mocha accepts warmly, rest overlay, sky dims; walking visibly counts nothing
- [ ] "Resume" → tail wag, final movement → full park opening, light flood, petals, victory spin
- [ ] End-early branch shown once in rehearsal: golden warmth, filled paws, zero guilt
- [ ] Source badge reads LIVE DEVICE throughout; Wi-Fi kill drill → honest frozen veil + banner, narrated as designed resilience
- [ ] Slow-walk beat: the slowest walker on team completes a full activity and every movement counts (US13)
