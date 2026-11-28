# RepRoar — UX Specification

**The coach is alive.** This document is the design source for the Next.js dashboard (and the mirrored minimal device view). It defines the design language, screen-by-screen behavior, and the motion system. Where a value is stated (durations, spring constants, opacities), it is a deliverable, not a suggestion.

The UI must feel like a fitness game broadcast, not a settings panel: big numerals, kinetic type, audio-reactive surfaces, and a personality that visibly changes the room's mood when it switches.

---

## 1. Experience Principles

1. **The coach is alive.** Every agent state (listening/thinking/speaking) is visible from across the room. Silence from the agent never looks like a frozen app.
2. **Motion is feedback.** Nothing animates decoratively — every animation answers a question the user has ("did my rep count?", "did it hear me?", "is it thinking?").
3. **Personality is the brand.** Switching sergeant ↔ physio re-themes the entire UI in under a second, visibly and audibly.
4. **The number is the hero.** Rep count is the largest element on screen at all times during a set. Secondary stats orbit it.
5. **Demo-legible.** A judge who can't hear the audio still understands everything: counts, state, and personality are all on screen.

## 2. Design Tokens

### 2.1 Color

Base canvas is always a deep "gym at night" surface; persona swaps the accent system. Theme transition = 700ms animated gradient + hue-shift of all accent surfaces (see §5.8).

| Token | Sergeant 💂 | Physio 💚 | Usage |
|---|---|---|---|
| `bg-base` | `#0B0D10` | `#0B0D10` | App background |
| `bg-panel` | `#14181D` | `#14181D` | Cards, gauges |
| `accent` | `#FFB000` safety amber | `#3DDC97` mint | Primary accents, progress ring, CTA |
| `accent-hot` | `#FF3B30` alarm red | `#7CF3C4` glow mint | Interrupts, streak heat, alerts |
| `accent-dim` | `#5C4300` | `#0E4D3A` | Disabled/idle accent states |
| `text-primary` | `#F5F1E6` bone white | `#EFFFF8` | Headlines, numerals |
| `text-muted` | `#8A93A0` | `#8FB3A6` | Labels, captions |
| `user` | `#4DA3FF` blue | `#4DA3FF` blue | User speech (constant across personas) |
| `agent` | persona `accent` | persona `accent` | Agent speech, orb core |
| `ok` / `warn` / `bad` | `#34C759` / `#FFB000` / `#FF3B30` | same | Form score, tempo states |

Contrast: all text-on-base pairs ≥ 4.5:1 (WCAG AA). Numerals use solid fills, not glow-only rendering.

### 2.2 Typography

| Style | Spec | Use |
|---|---|---|
| `display-numeral` | 180–260px, DIN-style grotesque (e.g., *Space Grotesk* 700), tabular numerals, slight tight tracking | Rep count (the hero) |
| `display-headline` | 64–96px, same family, 700 | Screen titles |
| `voice` | 28–34px, 500 | Agent transcript lines |
| `label` | 13px, 600, ALL CAPS, +8% tracking | Gauge labels, badges |
| `sergeant-display` | Stencil display face (e.g., *Black Ops One*) for sergeant headlines & badges only | Persona flavor |
| `physio-display` | Rounded humanist (e.g., *Nunito* 800) for physio headlines | Persona flavor |

Numerals must not shift width as they tick (tabular figures) — the odometer effect is achieved with masks/springs, not layout jumps.

### 2.3 Spacing, radii, elevation

8px base grid. Panels: 24px radius, 1px inner border (`rgba(255,255,255,0.06)`), elevation via soft accent-tinted shadow at 8–16% opacity. Gauges sit on circular panels. No sharp rectangles except the sergeant's rank-badge chips (4px).

## 3. Motion Language

Global rules. Components inherit; deviations are documented per component.

| Token | Value | Use |
|---|---|---|
| `spring-pop` | stiffness 400, damping 22, mass 0.9 | Rep ticks, milestone hits, button presses |
| `spring-soft` | stiffness 260, damping 26, mass 1.1 | Panel entrances, layout shifts |
| `spring-orb` | stiffness 120, damping 14, mass 1.4 | Voice orb breathing (loose, organic) |
| `dur-micro` | 150–250ms | Hover, focus, press feedback |
| `dur-choreo` | 600–1200ms | Screen transitions, persona morph, celebrations |
| `ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | Entering elements |
| `ease-snap` | `cubic-bezier(0.83, 0, 0.17, 1)` | Odometer ticks, state flips |
| Stagger | 40–70ms per item, cascades outward from the focal point | Lists, stat rows, transcript |
| Rep tick | **≤300ms from IMU event to first visible pixel**; the number itself lands in ~180ms with `spring-pop` | Hard requirement |

**Rules:** animate `transform` and `opacity` only (no layout properties); enter animations never block interaction; every choreography is interruptible by newer state (a new rep supersedes a milestone animation, it does not queue behind it); looped ambience uses `<canvas>`/rAF, never CSS keyframe storms on many elements.

**Reduced motion:** when `prefers-reduced-motion: reduce` — springs become 120ms fades, the orb becomes a 4-state static glyph, odometer cross-fades instead of rolls, and the particle background is replaced by a static gradient. All content and state remain fully readable.

## 4. Screens & Flow

```text
S1 Persona Select ──► S2 Set Setup ──► S3 Live Workout ──► S4 Results
        ▲                    │                │  ▲
        └────────────────────┴────────────────┘  └── pause overlay (non-blocking)
```

All transitions: shared-element morph, 700ms `ease-out`, the persona accent color sweeps across the screen as a diagonal gradient wipe.

### S1 — Persona Select (the stage entrance)

**Layout:** full-bleed split. Left half = Sergeant card, right = Physio card; center seam hosts the RepRoar logotype (kinetic, letters idle at ±2° breathing rotation).

- Each half shows a **portrait orb** (the voice orb in persona accent, idle-breathing at `spring-orb`) plus 3 flavor lines of persona copy and a sample-voice "hear me" chip button.
- **Hover (pointer):** card lifts (translateY −8px, accent border brightens); portrait orb leans toward the cursor up to 6° (perspective tilt); background particles on that half accelerate 1.5×.
- **Selection:** press → radial accent shockwave from the touch point (500ms), whole-screen theme morph begins immediately, portrait orb **flies along a bezier path** into the top-left corner where it becomes the persistent session orb. This shared-element flight (≈700ms) is the signature transition of the product.
- **Micro-copy:** sergeant side "DROP AND GIVE ME TEN." / physio side "Let's move well, together." Selection CTA: "START SESSION".

### S2 — Set Setup

Compact, utility-first (≤20 seconds to complete):

- **Exercise picker** — three kinetic cards (Squat / Curl / Row). Selected card: accent border sweep + icon does a 2-rep demo loop animation (bob/pump) at the demo tempo.
- **Rep goal** — a horizontal slider 5–30; the numeral pops on each integer (`spring-pop`, 120ms); ring preview updates live.
- **Target tempo** — metronome chip row (Slow / Steady / Beast). Steady = default.
- **Mic check** — live `LiveWaveform`-style bars from the local mic; button arms when level detected >2s. State words: "Check 1-2" → "Loud and clear" with a green flash.
- **Start Set** — big accent CTA; on tap, a 3-2-1 countdown overlay (numerals scale from 120%→100% with `ease-snap`, 600ms each) that hands off to the agent's spoken greeting.

### S3 — Live Workout (the hero screen, specified in §5)

### S4 — Results

- Entry: results panel rises 40px + fade (`spring-soft`), accent confetti burst (one 1.6s burst, then done).
- **Score block:** final reps (odometer settles), completion % ring sweep, avg tempo vs target, best streak.
- **Form trend:** sparkline of per-rep form score; each point dots-in with 60ms stagger; best-rep point pings with a ring pulse.
- **Agent verdict:** transcript-style card with the coach's closing line, rendered with typewriter reveal (`ConvoTextStream` semantics), in persona voice color.
- **Actions:** "GO AGAIN" (restarts S2 with same persona), "SWITCH COACH" (back to S1 with theme morph), "SHARE" (generates a 1200×630 card image with the score — static, no animation needed).
- If offline fallback occurred: a "Resilience badge" chip — narrated on stage as designed behavior.

## 5. S3 — Live Workout, Full Anatomy

Canvas: 16:9, min 1280×720. Grid (fractions of viewport):

```text
┌────────────────────────────────────────────────────────────┐
│ Top bar: session orb + persona badge · connection health   │
│          · pause · persona switch · end set                │
├──────────────┬──────────────────────────────┬──────────────┤
│ LEFT 22%     │ CENTER 44%                   │ RIGHT 22%    │
│ Rep counter  │ VOICE ORB (hero)             │ Form gauge   │
│ (numeral +   │ audio-reactive, agent state  │ Tempo gauge  │
│ goal ring)   │                              │ Streak flame │
├──────────────┴──────────────────────────────┴──────────────┤
│ BOTTOM: live transcript stream (agent/user, max 3 turns)   │
└────────────────────────────────────────────────────────────┘
```

On <900px widths the side columns stack under the orb; the orb never shrinks below 40vh — the orb is non-negotiable.

### 5.1 Voice Orb (the emotional core)

A 3-layer radial construct on `<canvas>` (WebGL if the laptop allows, 2D canvas fallback), driven by agent state + audio amplitude.

| Agent state | Visual | Motion spec |
|---|---|---|
| `idle` | Soft core glow, slow inhale/exhale | Radius ±4% sine loop, 4s period, `spring-orb` feel; particles drift |
| `listening` (user speaking) | Concentric ripples expand outward from core toward the mic direction | Ripple every ~600ms scaled by mic input level; core tints toward `user` blue 30% |
| `thinking` | Core tightens; orbital particles accelerate into a tightening spiral | Spiral angular velocity ramps 1→3 rad/s over 800ms; occasional single "spark" tick |
| `speaking` | Core pulses with agent audio amplitude; waveform rings radiate | Amplitude from agent audio level, 60fps; ring emission rate ∝ loudness; persona accent colors |
| `error` / `offline` | Dashed ring, slow desaturated pulse | 2s period; offline ring in `warn` amber, error in `bad` red |

- **Amplitude pipeline:** audio level (0–1, smoothed 120ms attack / 400ms decay) drives core scale (1.0–1.25×), ring emission, and a `<canvas>` full-screen particle background that flows upward faster with energy.
- **Persona echo:** sergeant orb emits short, sharp angular shards when speaking; physio orb emits soft round bokeh. Same physics, different particle shapes.
- **Milestone surge:** on milestone triggers the orb does one 400ms "shockwave bloom" (radius ×1.6, alpha to 0) — the visual exclamation point on the coach's shout.
- Persistent top-bar mini-orb mirrors state at 40px so attention can leave the center (e.g., judge reads stats) without losing agent state.

### 5.2 Rep Counter (left)

- **Numeral:** `display-numeral` (~240px). Each rep: rolling odometer column (digit strip translateY with `ease-snap`, 180ms) + the whole numeral does `spring-pop` scale 1.0→1.12→1.0.
- **Goal ring:** SVG ring around the numeral panel, accent color, sweep = reps/goal; each rep steps with 220ms `ease-out`; milestone reps (5, 10, …) flash the ring white-hot for 300ms.
- **Per-rep fly-in:** a small "+1" chip spawns at the orb, arcs along a bezier to the numeral (450ms), merges with a 90ms squash — this is the IMU→UI causality cue; **must render ≤300ms after the rep event**.
- **Goal reached:** ring completes with a full 360° accent flare + 1.2s confetti burst from the numeral (canvas particles, capped 400).

### 5.3 Tempo Gauge (right)

- Circular gauge, needle-free: a rotating pulse marker sweeps the circle once per target tempo; each rep lands a dot where the pulse currently is.
- Landing within ±15% of the beat: dot glows green and emits a tiny outward ping. Early/late: amber/red dot with a short radial "wobble" (rotate ±3°, 200ms).
- Drift summary: the last 8 dots form a visible trail; consistent rushing triggers the gauge rim to breathe `warn` amber until tempo recovers (this is the on-screen twin of the agent's tempo cue).

### 5.4 Form Score (right)

- 0–100 ring gauge with a smooth 600ms needle-equivalent arc; label reads `FORM`.
- Score derives from tempo regularity + ROM estimate (per-PRD); displayed value eases toward the live score at 2s time-constant so it reads as stable but alive.
- Tier words animate in on tier change: "SHAKY" (<60), "SOLID" (60–80), "CRISP" (>80) — 300ms letter stagger.

### 5.5 Streak Flame (right, under form)

- Combo counter for consecutive in-tempo, in-form reps. Rendered as a flame glyph whose height scales with streak (log scale, cap 20).
- Every 5-streak: flame flares ×1.4 with ember particles; at 10+: heat shimmer effect over the glyph (cheap: 2 mirrored, blurred, sinuous layers).
- Breaking a streak: single 300ms smoke puff fade — disappointment without punishment (physio persona replaces the flame with a growing "consistency leaf" if product prefers tone-appropriate variants; mechanics identical).

### 5.6 Transcript Stream (bottom)

- Max 3 turns visible; older turns collapse upward with 300ms fade+rise. New turn enters with 250ms rise + `spring-soft`.
- **Agent lines:** persona-colored left border, typewriter streaming while `speaking` (character reveal at ~40ms/char, eases to instant when state flips to `listening`).
- **User lines:** right-aligned, `user` blue, appear instantly (users don't type themselves).
- While `thinking`: an inline three-dot "composing" chip ( bouncing dots, `dur-micro`) — the app's "typing indicator".
- Live region: the transcript container carries `aria-live="polite"` with full text (not per-character) so screen readers get whole sentences.

### 5.7 Top Bar Controls

- **Pause:** pauses goal ring shimmer, dims orb to 60%, shows "HELD" chip on the rep counter; resume restores with a 400ms brighten. Agent speech for pause comes from the voice pipeline, UI merely reflects it.
- **Persona Switch:** two-segment toggle styled as rank badge ↔ leaf badge. Switch triggers the theme morph (§5.8) **and** a 500ms orb "phase" (orb scales down 20%, hue-rotates, scales back). The toggle is disabled while `speaking` completes its sentence (prevents visual thrash; label tooltip "let me finish").
- **Connection Health:** three-bar Wi-Fi glyph colored by telemetry: green (<150ms RTT), amber (degraded), red + pulsing border (offline). Tapping it expands a small diagnostics strip (RTT, agent state, device RSSI) — this is the build team's friend on stage.
- **End Set:** stops session with a two-tap confirm (arm → 2s "tap again" state with shrinking radial timer).

### 5.8 Persona Theme Morph

Full-system recolor in 700ms: background radial gradient re-aims to the new accent, all accent surfaces interpolate hue, typography display faces swap (stencil ↔ rounded) with a 200ms crossfade, particle shapes crossfade shard↔bokeh. During morph, a diagonal accent wipe (gradient band ~18vh tall) travels across the screen — the audience should *hear* the persona flip and *see* the room change color.

## 6. Overlays & Exception States

| State | Behavior |
|---|---|
| Connecting (after Start) | Orb assembles from scattered particles into the core over 1.2s; status line cycles "Minting tokens → Waking the coach → In the channel". If >8s, the status line shows the failing step (this maps to the server watchdog). |
| Agent joined | Orb's first inhale + greeting surge; status line hands off to the spoken greeting (transcript). |
| Pause (voice "pause") | Non-blocking banner slides 24px down from top bar: "PAUSED — take your breath"; rep counter frosted; orb dims. Resume via button or voice. |
| Offline fallback | Top bar red + amber banner: "Wi-Fi down — coach is running on-device". The dashboard continues counting from device telemetry if any path survives; if telemetry also dies, last state freezes with a pulsing "reconnecting…" veil (no fake data, ever). |
| Error toast | Bottom-right, 5s, `bad` accent, includes a one-tap "retry" where meaningful; `clearError()` semantics from the toolkit after dismiss. |
| Milestone choreography | Priority-ordered interruption queue: live rep tick > milestone bloom > streak flare. Never stack; newest wins. |

## 7. Audio-Reactive Background

Full-viewport `<canvas>` behind everything: a slow upward particle field (density ~1 particle / 18k px², capped 500) whose vertical velocity and size distribution scale with blended audio energy (agent + mic). Persona tints the palette. In idle it barely moves; during agent speech it becomes a rising energy column behind the orb. 2D canvas is the default; WebGL upgrade only if the demo laptop has headroom (measure in Phase 7).

## 8. Sound Design (UI-side, layered under the agent's voice)

| Cue | Sound | Notes |
|---|---|---|
| Rep tick | Soft mechanical clack, 60ms | Optional toggle, default ON at low gain; must never mask the agent's count |
| Milestone | Rising two-note chime | Duck agent audio −6dB for its 400ms duration |
| Streak flare | Whoosh-ember | Cap one per 5s |
| Persona switch | Air-whip transition + low confirm tone | Reinforces the morph |
| Pause | Single soft downward tone | |
| Goal complete | 1.4s victory sting, then silence | The agent's celebration voice takes over |
| Error | Dry double-tap knock | Distinct from all positive cues |

All cues are redundant with visual signals (demo rooms are loud). Master mute in the top bar, remembered per session.

## 9. Device Screen Mirror (480×480)

The device's touchscreen shows the reduced twin: persona-colored rep numeral (center, ~120px), mini goal ring, connection dot, "listening" ear icon when agent state = listening. Animations: numeral pop only (rep tick), ring step, no particles. The device must remain usable with the laptop closed.

## 10. Component Inventory

| Component | Build | Notes |
|---|---|---|
| VoiceOrb, MiniOrb | Custom `<canvas>` | §5.1; state + amplitude driven |
| RepCounter (odometer, ring, +1 fly-in) | Custom + framer-motion | §5.2; tabular numerals |
| TempoGauge, FormGauge, StreakFlame | Custom SVG/canvas | §5.3–5.5 |
| TranscriptStream | Custom + typewriter | §5.6; `@agora/agent-ui-kit`'s `ConvoTextStream`/`Conversation` may be used if its theming hooks suffice — verify during Phase 1 |
| Waveform/mic check | `@agora/agent-ui-kit` `LiveWaveform` or custom | §S2 |
| Agent state indicator fallback | `AgentVisualizer` (UI kit) | Used if custom orb can't run (fallback path, not the design) |
| Theme morph, transitions, celebrations | framer-motion + canvas | §5.8, §3 |
| Persona toggle, sliders, buttons | Custom on token system | Micro-interactions per §3 |

## 11. Accessibility & Inclusivity

- `prefers-reduced-motion` honored per §3 (content parity, no motion-dependent meaning).
- AA contrast on all text; numerals solid-fill.
- Keyboard: all controls focusable, focus ring = 2px accent outline + 4px offset; S1 halves are buttons, not divs.
- Screen readers: rep counter in an `aria-live="polite"` region announced as "12 of 20 reps" (throttled to per-rep, not per-event), transcript `aria-live` per §5.6, agent state changes announced as status text.
- Color is never the only signal: tempo dots also differ by ring pattern; form tiers show text labels; connection state shows text next to the glyph.

## 12. Performance Budget

| Metric | Budget |
|---|---|
| Animation frame rate | 60fps sustained on mid-range laptop; 55fps floor during milestone+speech simultaneously |
| JS long tasks | <50ms per frame; orb+background canvas in one rAF loop |
| Rep event → first paint | ≤300ms (P95) end-to-end incl. network |
| Memory | Particle/object pools pre-allocated; no per-frame allocation in the canvas loop |
| Bundle | First screen ≤ 250KB gz JS; orb canvas code lazy-loaded on S1 selection |

Perf is rehearsed, not assumed: Phase 7 includes a 20-rep stress run with devtools FPS overlay — if the laptop drops frames, particle caps and shimmer effects are the first casualties (documented kill-list order: shimmer → confetti count → background density → orb shard count).

## 13. Demo Choreography Checklist (what the room sees)

- [ ] S1 split-screen idling attractively before anyone touches it (orb breathing on both halves)
- [ ] Selection → orb flight → theme morph (the "ohh" moment, ~2s)
- [ ] 3-2-1 → agent greeting lands within a breath of the countdown end
- [ ] Every squat: +1 arc visible on the big screen ≤300ms, voice count follows
- [ ] Tempo rush (deliberate on rep 8) → amber rim + agent cue, judge sees cause/effect
- [ ] Mid-set persona flip → color wipe + voice change without a dropped count
- [ ] "Pause" spoken → banner + dim; resume clean
- [ ] 20/20 → ring flare + confetti + agent celebration + results rise
- [ ] (Stretch) bottle to camera → hydration confirmation on screen and aloud
- [ ] Wi-Fi kill drill → offline banner + device keeps counting (narrated as designed)
