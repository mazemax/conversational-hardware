# ConvoAI Baseline Proof

Date: 2026-11-28 · Project: "Default Project" (appId `d8662d1463164215bf74b73cf783e80a`) · Region: global

```text
baseline_gate:
  ✓ quickstart_repo_cloned    — agora init quickstart-nextjs --template nextjs
  ✓ official_start_command_run — pnpm install (ERR_PNPM_IGNORED_BUILDS non-blocking), pnpm dev
  ✓ agent_join_verified        — agent RUNNING, state.speaking events, agent_id returned
  ✓ rtc_client_connected       — RTC connected; greeting transcript streamed over RTM
```

Evidence: Playwright drive of the real UI at http://localhost:3000 — clicked "Start Conversation",
agent greeted ("Hi there! I'm Ada…"), TTS TTFB 379ms, `assistant.transcription` and
`turn.finished` (e2eLatencyMs 379) events observed over RTM; conversation ended cleanly.

Environment notes:
- Agora CLI 0.2.10 (≥ 0.2.1), authenticated; `project doctor` all-pass (rtc/rtm/convoai enabled).
- `[ERR_PNPM_IGNORED_BUILDS]` on `pnpm install` was non-blocking: documented `pnpm dev` started
  and served HTTP 200. No `pnpm approve-builds`, no config changes.
- Agent runtime config source of truth: `quickstart-nextjs/app/api/invite-agent/route.ts`
  (agora-agents SDK, Deepgram STT nova-3 → OpenAI gpt-4o-mini → MiniMax speech_2_6_turbo,
  turnDetection.config.start_of_speech/end_of_speech, advancedFeatures.enable_rtm+enable_tools,
  parameters.data_channel='rtm', enable_metrics, enable_error_message).
- Token source of truth: `quickstart-nextjs/app/api/generate-agora-token/route.ts`
  (RtcTokenBuilder.buildTokenWithRtm).
- Client lifecycle source of truth: `quickstart-nextjs/components/LandingPage.tsx`,
  `ConversationComponent.tsx` (StrictMode isReady guard, uid "0" remap, include INTERRUPTED turns).
