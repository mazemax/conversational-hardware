# Mocha — UX Specification

**A living storybook.** This document is the design source for the Next.js experience (and the mirrored minimal device view). It defines the design language, the Mocha character, screen-by-screen behaviour, and the motion system. Where a value is stated (durations, spring constants, opacities), it is a deliverable, not a suggestion.

The UI must feel like a pop-up storybook that a dog lives inside — warm, tactile, and endlessly responsive. The participant's body moves the world; the screen is proof that moving with Mocha matters. It must be *extremely* animated and interactive, but never noisy: every animation answers a question the user has ("did that count?", "is she listening?", "can I stop?").

---

## 1. Experience Principles

1. **Mocha is alive.** She is the voice orb. Listening, thinking, speaking, resting — her body says it before any text does. A frozen Mocha is a bug, not a state.
2. **Your body moves the world.** Every real movement visibly changes the storybook within 300ms: gates swing, paw prints stamp, the sky warms. Cause and effect are never ambiguous.
3. **Gentle by design.** No fail states, no red error theatre, no pressure mechanics. Stopping early gets a beautiful ending too. The UI is incapable of guilt-tripping.
4. **Storybook-legible.** A judge across the room, with the audio muted, understands everything: progress, state, and who's "talking".
5. **Honest magic.** What is real (live sensor, live voice) is labelled real. What is simulated wears an unmissable amber badge. Delight never depends on deception.

## 2. Design Tokens

### 2.1 Color — "dusk garden"

The quest happens at golden dusk: a deep indigo garden that warms toward gold as progress is made. Warmth progression is a *state variable* (0–3 gate stages), not a static theme.

| Token | Value | Usage |
|---|---|---|
| `sky-top` | `#1B2145` | Top of sky gradient (stage 0) → `#3D3260` (stage 3) |
| `sky-bottom` | `#4A3560` | Horizon (stage 0) → `#B06A4A` warm amber (stage 3) |
| `bg-panel` | `#242A47` at 88% | Storybook panels (soft paper-dark) |
| `gold` | `#F4B860` | Primary accent: gate light, progress, CTA, Mocha's sound rings |
| `gold-hot` | `#FFD98E` | Celebration flare, gate light at full open |
| `mocha` | `#D9A066` | Mocha's coat (caramel) |
| `cream` | `#FFF3E0` | Mocha's belly/muzzle; primary text; Mocha's transcript lines |
| `leaf` | `#7FC8A9` | Growth/success: calibration OK, LIVE DEVICE badge, paw stamps |
| `blossom` | `#F49AC1` | Celebration petals, completion accents |
| `sky-blue` | `#7EB6FF` | Participant speech, mic ripples (constant across states) |
| `ember` | `#E15A5A` | Errors only — never for user behaviour, never for stopping |
| `text-muted` | `#9AA0C3` | Labels, captions |
| `rest` | `#6E7BB8` | Paused/resting accents (calm lavender-blue) |

Contrast: all text-on-panel pairs ≥ 4.5:1 (WCAG AA). Numerals and progress marks use solid fills, never glow-only.

### 2.2 Typography

| Style | Spec | Use |
|---|---|---|
| `display-title` | 72–110px, *Fredoka* 600 (rounded, storybook), slight per-letter bounce baseline | "MOCHA", screen titles |
| `display-count` | 96–140px, *Baloo 2* 700, tabular figures | Cycle count, countdowns |
| `story` | 26–32px, *Nunito* 600 | Story cards, agent transcript lines |
| `label` | 13px, 700, ALL CAPS, +8% tracking | Badges, gauge labels, buttons |
| `whisper` | 18px, *Nunito* 500 italic | Idle hints ("psst… tilt gently") |

Numerals never shift width as they change (tabular figures). Titles may use per-letter animation; body copy never does.

### 2.3 Shape, spacing, texture

8px base grid. Panels: 28px radius, 1px inner border `rgba(255,243,224,0.08)`, soft gold-tinted shadow at 10% opacity. Everything is round — there are no sharp corners in Mocha's world (the only exception: the SIMULATOR honesty banner, deliberately stark 4px). Optional 2% paper-grain overlay on panels for storybook tactility; off under performance pressure (kill-list §13).

## 3. Motion Language

Global rules. Components inherit; deviations are documented per component.

| Token | Value | Use |
|---|---|---|
| `spring-pop` | stiffness 420, damping 20, mass 0.9 | Paw stamps, count ticks, button presses |
| `spring-soft` | stiffness 240, damping 26, mass 1.1 | Panel entrances, overlay slides |
| `spring-character` | stiffness 110, damping 13, mass 1.3 | Mocha's body parts — loose, organic, alive |
| `spring-gate` | stiffness 60, damping 11, mass 1.8 | Gate swing — heavy, slow, with a small overshoot "settle" |
| `dur-micro` | 140–240ms | Hover, focus, press feedback |
| `dur-choreo` | 700–1400ms | Gate stages, screen transitions, celebration |
| `ease-story` | `cubic-bezier(0.22, 1, 0.36, 1)` | Entering elements |
| `ease-creak` | `cubic-bezier(0.6, 0.05, 0.3, 1)` | Gate swing (slow start, heavy middle) |
| Stagger | 50–80ms per item, cascading outward from the focal point | Letters, paw trail, transcript |
| Movement tick | **≤300ms from validated cycle event to first visible pixel**; paw stamp lands in ~220ms with `spring-pop` | Hard requirement (PRD G1) |

**Rules:** animate `transform` and `opacity` only (no layout properties). Enter animations never block interaction. Every choreography is interruptible by newer state — a new cycle supersedes a celebration mid-flight; nothing queues behind anything. Looped ambience runs in one `<canvas>` rAF loop, never CSS keyframe storms across many nodes. Idle animation is *asymmetric* (blinks at random 3–6s intervals, ear twitches at random 7–12s) — perfect loops read as mechanical, and Mocha is not mechanical.

**Reduced motion** (`prefers-reduced-motion: reduce`): springs become 120ms fades; Mocha becomes a 6-pose static character with crossfades; gates crossfade between stage illustrations; parallax, particles, screen shake and cursor-tracking are removed; warmth progression becomes a simple opacity shift. All state and content remain fully readable — Tier-1 parity is a P0 requirement (PRD F-W9).

## 4. The Mocha Character (the emotional core)

Mocha replaces the conventional "voice orb". She is a layered SVG puppet (head, ears ×2, eyes ×2 + pupils, brows, snout, jaw, body, tail, front legs) rendered on one `<canvas>`/SVG layer, driven by a state machine + spring physics. Target ~60 articulated updates/sec; the rig is a single component (`MochaCharacter`) with a pose API.

### 4.1 State machine → body

| State | Trigger | Body behaviour |
|---|---|---|
| `idle` | Agent idle | Breathing (body scaleY 1±1.5%, 3.2s sine), blink every 3–6s (random), slow tail wag ±8° (1.6s), ear twitch every 7–12s, occasional head tilt 6° held 1.2s. Rare easter egg (~every 45s): a small shake-off or sneeze. |
| `listening` | Agent state / mic active | Ears perk +15° and rotate toward the sound, head tilts 8°, eyes widen 10%, tail *stills* — she's all ears. Sky-blue ripples expand from her toward the screen edge, rate ∝ mic level. |
| `thinking` | Agent state | Nose sniff (snout scale 1→1.08 pulse, 400ms loop), eyes glance up-left, one ear flops. A tiny "…" thought bubble with a paw print inside (bouncing dots, `dur-micro`). |
| `speaking` | Agent state + TTS amplitude | Jaw opens 0–18° driven by audio level (attack 120ms / decay 400ms smoothing); head bobs gently; gold sound rings emit from her muzzle at a rate ∝ loudness; tail wags at amplitude peaks. This is the amplitude pipeline — she *is* the visualizer. |
| `celebrate-cycle` | Validated cycle | 500ms happy hop (translateY −24px, `spring-pop`), tail wag ×3 speed for 1s, mouth open "yip" (rings burst ×3). Supersedable: a second cycle mid-hop re-triggers, never queues. |
| `celebrate-gate` | Gate stage milestone | Full-body wiggle (rotate ±4°, 3 cycles, 700ms) + bark ring burst + one spin of the tail. |
| `resting` | Quest `paused` | Lies down over 800ms (`spring-character`), eyes half-mast, breathing slows to 5s period, tail sweeps once every ~6s, occasional "Zzz" bubble drifting up (opacity 0.6, 3s life). Calm lavender `rest` tint on her shadow. |
| `completed` | Quest `completed` | Victory spin (360° hop, 900ms), then proud sit with big fast wag; blossom petals burst behind her. |
| `ended` | Quest `stopped` | Gentle sit, soft slow blink, one long warm tail sweep, then calm idle. **Explicitly not a sad pose** — ears stay up, posture open. Ending is a good outcome. |
| `error/offline` | Connection loss | Confused head tilt 12°, one ear raised, "?" bubble. Recovering: she "shakes it off" (300ms) and returns to idle. |

### 4.2 Pointer interactivity (the delight layer)

- **Gaze tracking:** pupils follow the pointer within ±10° of eye radius; head follows up to 8° with 150ms spring lag. She watches you around the room.
- **Petting:** holding the pointer on Mocha for >600ms triggers a "pet": she leans into the cursor 6px, eyes squint happily, tail burst-wags 1.5s, small heart particle (max 1 per 3s). On touch devices: tap-and-hold. This is the interactivity hook that makes judges smile — and it teaches "she responds to me" before the quest even starts.
- **Ear flick:** clicking an ear flicks it (120ms) with a soft "boop" if sound is on. Pure easter egg; zero state impact.
- All pointer behaviours pause during `resting` (a resting dog is not poked) and are removed under reduced motion.

### 4.3 Scale & placement

S1: Mocha is 40–55vh tall, centre stage — full repertoire visible. S3: 28–36vh, left-of-centre, facing the gates (she looks at what you're opening). Top bar carries a 40px mini-Mocha head mirroring state (ear position + eye state) so attention can leave centre without losing her. The character never renders below 24vh on any viewport — Mocha is non-negotiable.

## 5. Screens & Flow

```text
S1 Meet Mocha ──► S2 Quest Briefing ──► S3 Live Quest ──► S4 Outcome
      ▲                  │                   │  ▲            │
      └──────────────────┴───────────────────┘  └─ rest overlay (non-blocking)
                                                 S4 ──► S1 (play again)
```

Transitions: page-turn metaphor — the outgoing screen swings away like a storybook page (rotateY 8° + translateX + fade, 700ms `ease-story`) while the incoming page settles in. A warm gold light sweep travels with every forward transition.

### S1 — Meet Mocha (the stage entrance)

**Layout:** full-bleed dusk garden. Layered parallax: sky → far hills → tree line → hedge → Mocha → foreground grass. Kinetic title "MOCHA" arched above her — each letter idles on a 3s staggered sine (±4px, ±2° rotation), and letters *flinch* playfully if the pointer sweeps through them (spring back, 400ms).

- Mocha runs her full idle repertoire (§4.1) plus gaze tracking. First visit: she notices the pointer after ~2s (head turn, ear perk) — the room understands she's alive before anyone clicks.
- **Story ribbon** (bottom): three micro-animated steps — a tilting device ghost ("tilt gently"), an ear ("tell Mocha if you need a rest"), a gate cracking open with light ("open the garden"). Each loops a 2.4s illustration, staggered 400ms.
- **CTA:** "BEGIN THE QUEST" — large gold pill. Magnetic hover: the button leans toward the cursor ≤6px; press: squish to 0.94 with `spring-pop`. A secondary "say hello first" chip starts the session with just her greeting (same pipeline, no quest start) — voice in the first 10 seconds, per PRD G3.
- **Source badge** (top-right, always): `LIVE DEVICE` (leaf green, soft 2s pulse) once hardware telemetry is seen; `AWAITING DEVICE` (muted) before; `SIMULATOR` (amber, §8) in dev.

### S2 — Quest Briefing

Utility-first, completable in ≤20 seconds, all motion in service of teaching the movement:

- **Story card:** "The royal garden gates are stuck. Mocha can't push them alone — every gentle tilt of the wheel turns the mechanism. Three turns, and the garden opens." Typewriter reveal (§7.4), skippable by tap.
- **Movement coach:** a ghost-device illustration loops the exact motion — tilt ~30°, hold a beat, return — with a gold arc tracing the path and a green tick when the ghost "returns to neutral". This is the only instruction the participant needs; it plays until the first real cycle.
- **Calibration:** "Hold the device still…" — a 2s stability meter fills (gold ring sweep) from live orientation variance; success: meter flashes leaf green, Mocha nods. Failure after 6s: gentle hint ("rest it on your palm"), never an error.
- **Target selector:** paw-print chips 1–5, default 3 ("Three turns"). Selecting pops the chip (`spring-pop`) and Mocha glances at the chips.
- **Audio path indicator:** small honest chip — "Voice: this device" or "Voice: laptop + real sensor" (path B, PRD F-D6). Informational, not a warning.
- **Start CTA:** lanterns by the gates light in sequence (stagger 150ms), Mocha runs to the gates (shared-element flight, 800ms bezier — the signature transition), page-turn to S3.

### S3 — Live Quest (the hero screen, §6)

### S4 — Outcome (two equally warm endings)

**Completed — "The Garden Opens":**
- The final gate stage completes in S3; then the page turns to the garden interior: fountain sparkle (canvas), blossom petals falling (40 petals, 6s life, drift), the sky at full warmth, Mocha's victory spin.
- Summary card rises (`spring-soft`, 40px + fade): cycles completed (count ticks up with paw icons), quest time, and **Mocha's thank-you** — a transcript-style card in her voice, typewriter reveal, cream text with a paw bullet.
- Actions: "PLAY AGAIN" (same target, page-turn to S2), "REST" (back to S1 attract).

**Ended early — "Every Step Counts":**
- Warm sunset palette (warmer than S3, softer light — *ending is golden, not grey*). Mocha sits, calm and open (§4.1 `ended`).
- Card: paw prints for cycles achieved shown **filled**, remaining prints shown as soft outlines — progress honoured, absence never marked as failure. Copy register: "You turned the wheel N times. The garden will be here whenever you want to visit."
- Same actions. Identical warmth, zero deficit framing — this is a P0 design requirement (PRD US6), reviewed in copy and in colour.

## 6. S3 — Live Quest, Full Anatomy

Canvas: 16:9, min 1280×720. Grid (fractions of viewport):

```text
┌────────────────────────────────────────────────────────────────┐
│ Top bar: mini-Mocha + quest badge · SOURCE BADGE · health ·    │
│          pause · end quest                                     │
├────────────────┬───────────────────────────────┬───────────────┤
│ LEFT 30%       │ CENTER 40%                    │ RIGHT 30%     │
│ MOCHA (hero,   │ THE ROYAL GATES               │ Paw trail     │
│ facing gates)  │ staged opening + light spill  │ (progress)    │
│ tilt wheel at  │ garden glow behind            │ Story ribbon  │
│ her feet       │                               │ (last lines)  │
├────────────────┴───────────────────────────────┴───────────────┤
│ BOTTOM: transcript ribbon (max 3 turns) + thinking chip        │
└────────────────────────────────────────────────────────────────┘
```

Below 900px the columns stack (Mocha → gates → trail); Mocha never shrinks below 24vh.

### 6.1 The Royal Gates (the progress metaphor)

- Ornate double gate with scrollwork, set in a hedge wall; behind it a radial gold glow (the garden) whose intensity = stages completed. Two hanging lanterns flank the gate (lit at briefing).
- **Per validated cycle:** both panels swing ~30° on `spring-gate` (1.1s, `ease-creak`, small settle overshoot); the light beam through the gap widens; 8–12 fireflies spill out (canvas particles, 2.5s life); dust motes drift in the beam; a soft creak + chime plays (§9). The swing is *caused* — it starts within 300ms of the event and its first 100ms is unmistakably motion.
- **Final stage:** panels swing to full open (1.4s), warm light floods the screen (full-viewport gold bloom, alpha 0→0.35→0 over 900ms), the garden reveals (fountain + blossoms), camera pushes in slowly (scale 1→1.06 over 3s), Mocha `celebrate-gate` → `completed`. Then page-turn to S4.
- **While paused:** gates hold position; the light beam gently pulses at `rest` lavender (2.5s breath) — the world is waiting, not dead.

### 6.2 Paw Trail (progress, right column)

- A winding dotted path with N paw-print sockets (N = target). Each validated cycle: a paw print drops from above into the next socket — squash-and-stretch (scaleY 1.3→0.85→1, 220ms, `spring-pop`), a leaf-green dust puff (6 particles), and a 1–2px, 120ms screen micro-shake (off under reduced motion).
- Prints are `leaf` green filled; pending sockets are cream outlines at 30%. Under the trail: "2 of 3 turns" in `display-count` small — the numeric twin for accessibility and across-room legibility.
- Progress never decreases. There is no animation for losing progress because there is no losing progress.

### 6.3 The Tilt Wheel (live movement mirror)

- A small brass garden-wheel gauge at Mocha's feet, driven by the device's **real** orientation stream (~10Hz, lerped at 60fps): tilting the device turns the wheel gold in the same direction; returning to neutral brings it home.
- On a completed cycle the wheel flashes gold, a ring pulse fires toward the gates (the visual "cause" travelling to the "effect"), and the paw stamps.
- While paused: the wheel still turns (real data is real) but renders at 40% saturation with a small "resting" ribbon — movement visibly *doesn't count*, which is the adaptivity proof made visible (PRD G2).
- **Honesty rule:** the wheel renders only real telemetry. No stream → the wheel is hidden, not simulated (PRD F-W7/F-B10).

### 6.4 Transcript Ribbon (bottom)

- Max 3 turns visible; older turns collapse upward (300ms fade+rise). New turn: 250ms rise, `spring-soft`.
- **Mocha's lines:** cream text, paw-print bullet, gold left border; typewriter at ~35ms/char while `speaking`, easing to instant on state flip.
- **Participant lines:** sky-blue, right-aligned, appear instantly (people don't type).
- `thinking`: inline "sniffing…" chip — three bouncing dots + a tiny nose icon, `dur-micro`.
- The ribbon is `aria-live="polite"` with whole-sentence text (never per-character) for screen readers.

### 6.5 Top Bar

- **Mini-Mocha** (40px head): ears/eyes mirror agent state; tapping her scrolls the view to centre stage.
- **Source badge** (§8) and **connection health**: three-bar glyph — green / amber (degraded) / ember pulse (offline); tap expands a diagnostics strip (RTT, agent state, device RSSI, audio path). The build team's on-stage friend.
- **Pause:** toggles the rest overlay (§7.2). Agent speech for pause comes from the voice pipeline; the UI reflects state, it doesn't perform it.
- **End quest:** two-tap confirm — first tap arms ("tap again to finish") with a 2s shrinking radial timer; second tap ends. Calm styling (`rest` lavender), never ember red: ending is a legitimate choice, not an error.

## 7. Overlays & Exception States

| State | Behaviour |
|---|---|
| Connecting | Mocha assembles from drifting gold particles into her pose (1.2s); status line cycles "Waking Mocha → Opening the channel → She's almost here". >8s: the line names the failing step (maps to the server watchdog). |
| Agent joined | Her first inhale + greeting surge (rings burst), status hands off to the transcript. |
| **Paused (rest overlay)** | Non-blocking: banner slides 24px down — "RESTING — the garden will wait"; Mocha transitions to `resting`; gates dim to lavender pulse; tilt wheel desaturates; controls swap to "Resume". Resume (button or voice): 400ms brighten, Mocha stands, one welcoming tail wag. |
| Device disconnected | Mocha looks off-screen toward the device, worried tilt (§4.1 error pose); banner: "Mocha lost the wheel — checking…"; telemetry veil (§ below) if data stops entirely. |
| Offline / telemetry lost | Amber banner: "Wi-Fi trouble — Mocha keeps watch on-device". Last state freezes under a slow-pulsing "reconnecting…" veil. **No invented motion, no fake counts** — a frozen honest screen beats a lying lively one. |
| SIMULATOR mode (dev only) | Persistent amber banner top-centre: "SIMULATED INPUT — development mode". Cannot be dismissed while simulator events flow. Never present in the recorded demo. |
| Error toast | Bottom-right, 5s, `ember` accent, one-tap retry where meaningful; dismissed = cleared. |
| Choreography priority | Validated cycle > gate stage > pet/easter egg > idle. Newest causal event wins; ambient loops never block causal animation. |

## 8. Honesty & State Indicator (design contract)

The brief's integrity rule — *never present simulated sensor events as live hardware input* — is a visual system, not a footnote:

| Indicator | Live | Degraded/Simulated |
|---|---|---|
| Source badge | `LIVE DEVICE`, leaf, 2s pulse | `AWAITING DEVICE` muted / `SIMULATOR` amber + banner |
| Tilt wheel | Full gold, real stream | Hidden (no stream) or desaturated (paused) |
| Voice path chip | "Voice: this device" | "Voice: laptop + real sensor" (path B — legitimate, labelled) |
| Counts/paws | Only from validated `cycle` events | Never rendered from unvalidated input |

Every indicator is driven by the same SSE state payloads as the rest of the UI — one source of truth, no parallel "demo mode" wiring.

## 9. Sound Design (UI layer, under the agent's voice)

| Cue | Sound | Notes |
|---|---|---|
| Paw stamp | Soft padded thud, 80ms | Low gain; never masks Mocha's count |
| Gate creak | Slow wooden creak, 900ms | Synced to `spring-gate` curve |
| Stage chime | Rising two-note music-box chime | Duck agent audio −6dB for 400ms |
| Garden open | 1.6s birdsong + wind swell, then silence | Mocha's celebration voice takes over |
| Page turn | Soft paper swish | Screen transitions |
| Pause | Single warm low tone, 300ms | |
| Resume | Bright upward pluck | |
| Pet | Tiny happy squeak | Max 1 per 3s |
| Error | Dry double-tap knock | Distinct from all positive cues; never harsh |

All cues are redundant with visuals (demo rooms are loud). Master mute in the top bar, remembered per session.

## 10. Device Screen Mirror (480×480, where the starter permits — Tier 2)

The device's reduced twin: Mocha's face (eyes + jaw only, driven by agent state), N paw pips, connection dot. Animations: blink, jaw on speech, pip pop per cycle. No particles, no parallax. The device must remain truthful standalone: paused face = sleepy eyes; disconnected = worried tilt glyph.

## 11. Accessibility & Inclusivity

- `prefers-reduced-motion` honoured per §3 with full content parity.
- AA contrast on all text; progress marks solid-filled; colour is never the only signal (paws also fill vs outline; connection has text; badge has words).
- Keyboard: all controls focusable; focus ring = 2px gold outline + 4px offset; S1 CTA and S2 controls are real buttons.
- Screen readers: paw trail in an `aria-live="polite"` region announced as "2 of 3 turns" per validated cycle (throttled to per-cycle, not per-event); transcript `aria-live` per §6.4; agent state changes announced as status text ("Mocha is listening").
- Motion safety: screen shake ≤2px/120ms and off under reduced motion; no flashing above 3Hz anywhere; the gold bloom is luminance-capped (alpha ≤0.35).
- Body inclusivity: the movement is a comfortable seated-friendly tilt; copy never says "exercise", "workout", or "rep" — it's "turns of the wheel"; stop is always one word away.

## 12. Component Inventory

| Component | Build | Notes |
|---|---|---|
| `MochaCharacter` | Custom SVG/canvas rig + spring engine | §4; pose API driven by agent + quest state |
| `GateAssembly` | Custom SVG + framer-motion | §6.1; `spring-gate` choreography |
| `PawTrail` | Custom + framer-motion | §6.2 |
| `TiltWheel` | Custom SVG, telemetry-driven | §6.3; renders only real data |
| `StorybookTranscript` | Custom + typewriter | §6.4; may use `agora-agent-uikit` primitives if theming suffices — verify in Phase 1 |
| `AmbientWorld` | One `<canvas>` rAF loop | §13; parallax + fireflies + petals |
| `SourceBadge`, `HealthChip`, `VoicePathChip` | Custom on token system | §8 |
| `RestOverlay`, `EndConfirm` | Custom | §7 |
| Agent state fallback | `AgentVisualizer` (UI kit) | Fallback only, if the rig can't run on the demo laptop — not the design |
| Celebration bloom, page turns, theme warmth | framer-motion + canvas | §5 |

## 13. Ambient World & Performance Budget

**Ambient world** (one canvas behind everything): 4 parallax layers (sky, hills, trees, grass) drifting ±10px with the pointer and swaying autonomously (slow sine); ~30 fireflies (cap 60) wandering with soft glow pulses; during Mocha's speech, pollen motes rise behind her in a gentle energy column ∝ loudness. Sky warmth is bound to gate stages (0→3): hue and horizon gold interpolate per §2.1 — the world literally brightens as the participant moves.

| Metric | Budget |
|---|---|
| Frame rate | 60fps sustained on a mid laptop; 55fps floor during gate stage + speech simultaneously |
| JS long tasks | <50ms/frame; character + world share one rAF loop; no per-frame allocation (pools pre-allocated) |
| Cycle event → first paint | ≤300ms P95 end-to-end including network |
| Bundle | First screen ≤ 250KB gz JS; S4 celebration assets lazy-loaded |
| Character rig | ≤ 60 articulated property updates/frame; SVG node count ≤ 80 |

Kill-list order under frame pressure (rehearsed, not assumed): paper grain → petal count → firefly count → parallax depth → character secondary motion (ear physics). Mocha's core poses, the gates, and the paw trail are never cut — they are the product.

## 14. Demo Choreography Checklist (what the room sees)

- [ ] S1 idling attractively before anyone touches it: breathing, blinks, gaze following a passing pointer
- [ ] A judge pets Mocha; she leans in; the room smiles (the "she's alive" beat)
- [ ] Begin → lantern sequence → Mocha's run to the gates → greeting lands within a breath
- [ ] Tilt-and-return → wheel turns gold → ring pulse travels → gates creak open → paw stamps → voice acknowledgment — all within ~1s, screen leg first (≤300ms)
- [ ] Stillness and a deliberate device shake → nothing counts (cause and effect are honest)
- [ ] "I'm tired" → Mocha accepts warmly, rest overlay, gates dim; a shake of the device visibly counts nothing
- [ ] "Resume" → tail wag, final turn → full gate opening, light flood, petals, victory spin
- [ ] End-early branch shown once in rehearsal: sunset warmth, filled paws, zero guilt
- [ ] Source badge reads LIVE DEVICE throughout; Wi-Fi kill drill → honest frozen veil + banner, narrated as designed resilience
