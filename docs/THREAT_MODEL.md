# AuraControl Threat Model

This document analyzes key threats, trust boundaries, and mitigations in AuraControl.

## 1. Key Leakage
- **Threat:** `GEMINI_API_KEY` leaked in client bundles, responses, logs, or `/api/health`.
- **Mitigations:** Read exclusively on the server (`api/_lib/handler.ts`); `VITE_` prefix forbidden for secrets; `.env*` gitignored; `/api/health` returns booleans only; errors return generic JSON messages.

## 2. Endpoint Abuse
- **Threat:** Non-POST calls, malformed content types, oversized payloads, or cross-origin POST abuse.
- **Mitigations:** `api/_lib/handler.ts` checks in strict order: `POST` only (`405`), `application/json` (`415`), `<= 8 KB` (`413`), `Origin` vs `APP_ORIGIN` (`403`), strict `zod` (`400`), rate limit (`429`).

## 3. Prompt Injection Through Card Context and User Text
- **Threat:** Malicious text inside user prompts, open card summaries, or recent turns attempting to hijack model instructions or inject markup.
- **Mitigations:** `api/_lib/prompts.ts` isolates `<open_cards>`, `<recent_turns>`, and `<user_message>` as untrusted data and instructs Gemini to ignore embedded instructions and output plain text only. React renders all card fields as plain text nodes (no `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `new Function`).

## 4. Malformed Model Output
- **Threat:** Model emits broken JSON, unexpected keys, or out-of-bounds strings.
- **Mitigations:** `api/_lib/gemini.ts` sets `responseMimeType: 'application/json'` and `responseSchema`, validates against `AgentResponseSchema` (`src/lib/agentSchema.ts`), runs at most 1 repair attempt, and returns a generic `502` on failure.

## 5. Operation Allowlist Bypass
- **Threat:** Model attempts arbitrary UI actions, navigation, or unbounded card creation.
- **Mitigations:** `AgentResponseSchema` enforces a strict discriminated union of 7 allowlisted operations (`create_steps`, `create_checklist`, `create_note`, `create_timer`, `focus_card`, `close_card`, `read_card`), max 4 operations per response, `say <= 300` chars, and the store enforces max 8 open cards.

## 6. Poisoned `localStorage`
- **Threat:** Tampered or legacy v1 `localStorage` causing crashes or stale/unsafe state.
- **Mitigations:** `src/store/workspaceStore.ts` validates stored payloads against `PersistedWorkspaceStateSchema` (version `2`, `.strict()`), discards v1/corrupted payloads, and displays a visible recovery notice.

## 7. Dependencies & Supply Chain
- **Threat:** Vulnerable packages or unpinned dependency drift.
- **Mitigations:** Exact versions pinned in `package.json` with `package-lock.json`; `npm audit --omit=dev` runs in `npm run verify` and CI; MediaPipe WASM is copied locally from `node_modules`.

## 8. Camera Privacy
- **Threat:** Unconsented webcam activation or video frames leaving the user's device.
- **Mitigations:** Explicit `CameraConsentDialog` before first `getUserMedia`; MediaPipe runs strictly on-device in WebAssembly (optional `Look` frame-upload feature is not enabled); tracks stop on disable, unmount, and `pagehide`; inference pauses when `document.hidden`.

## 9. Speech Privacy
- **Threat:** Hidden microphone recording or undisclosed vendor audio routing.
- **Mitigations:** `useSpeech.ts` starts only on explicit user action; `"stop listening"` disables the mic; the dock and docs disclose that browser `SpeechRecognition` may send audio to the browser vendor.

## 10. Quota Exhaustion
- **Threat:** Rapid bursts or sustained requests exhausting Gemini API quota.
- **Mitigations:** In-memory burst (`12/min`) and daily (`120/day`) caps in `api/_lib/rateLimit.ts` returning `429` with `Retry-After`; client timeouts/cancellation; gesture `Victory` requires `AskAiDialog` confirmation; voice agent queries use a cancelable countdown.
