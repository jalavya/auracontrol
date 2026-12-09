# AuraControl Threat Model

This document analyzes key threats, trust boundaries, and implemented mitigations in AuraControl.

## 1. Key Leakage
- **Threat:** `GEMINI_API_KEY` exposed in browser JavaScript bundles, client network payloads, error logs, or `/api/health`.
- **Mitigations:** Key is read only on the server (`api/_lib/handler.ts`); `VITE_` prefix is forbidden for secrets; `.env*` files are gitignored; `/api/health` returns booleans only; server errors return generic messages without stack traces or env values.

## 2. Endpoint Abuse
- **Threat:** Arbitrary HTTP methods, non-JSON payloads, oversized request bodies, or cross-site POST requests from unauthorized origins.
- **Mitigations:** `api/_lib/handler.ts` enforces checks in strict order: `POST`-only (`405`), `application/json` (`415`), `<= 8 KB` body (`413`), exact `Origin` match against `APP_ORIGIN` when configured (`403`), and strict `zod` `.strict()` validation (`400`).

## 3. Prompt Injection
- **Threat:** Malicious text in user goals, step edits, or follow-up questions attempting to override system instructions or inject HTML/scripts.
- **Mitigations:** System instructions (`api/_lib/prompts.ts`) explicitly isolate untrusted inputs inside `<user_goal>`, `<user_context>`, `<workspace_context>`, `<step_context>`, and `<user_question>` tags and instruct Gemini to ignore embedded instructions and output plain text JSON only. The UI renders all text as React plain text nodes (never `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `new Function`).

## 4. Malformed Model Output
- **Threat:** Gemini returns invalid JSON, missing fields, extra fields, out-of-range step counts, or oversized strings.
- **Mitigations:** `api/_lib/gemini.ts` configures `responseMimeType: 'application/json'` and `responseSchema`, parses JSON, validates with strict `zod` schemas (`IntentResponseSchema`, `AssistResponseSchema`), performs at most one bounded repair attempt, and returns a generic `502` on repeated failure.

## 5. Poisoned `localStorage`
- **Threat:** Tampered or corrupted JSON in `localStorage` causing runtime crashes, prototype pollution, or UI injection.
- **Mitigations:** `src/store/workspaceStore.ts` validates stored payloads against versioned `PersistedWorkspaceStateSchema` (`.strict()`, bounded `undoStack` max 50, bounded text lengths). Invalid payloads trigger safe fallback to defaults and display a visible recovery notice.

## 6. Dependency & Supply-Chain Risks
- **Threat:** Vulnerable or unexpected third-party packages or unpinned floating versions.
- **Mitigations:** Exact package versions pinned in `package.json` with committed `package-lock.json`; `npm audit --omit=dev` runs in `npm run verify` and CI; MediaPipe WASM binaries are copied locally via `scripts/copy-mediapipe-wasm.mjs` rather than executed from a third-party script CDN.

## 7. Camera Privacy
- **Threat:** Unexpected camera activation, background recording, or camera frames leaving the user's device.
- **Mitigations:** Camera starts only after explicit user consent in `CameraHud.tsx`; frames are processed solely in-browser by MediaPipe WebAssembly and never serialized or uploaded; inference pauses on `document.hidden`; media tracks are stopped on disable, unmount, and `pagehide`.

## 8. Speech Privacy
- **Threat:** Unannounced microphone capture or hidden transmission of audio to browser speech vendors.
- **Mitigations:** Speech recognition (`useSpeech.ts`) starts only on explicit user action (never auto-starts); there is no spoken start-listening command (`"stop listening"` turns the mic off); UI and docs explicitly disclose that browser `SpeechRecognition` may send audio to the browser vendor.

## 9. Quota Exhaustion
- **Threat:** Automated bursts or sustained traffic exhausting Gemini API quota.
- **Mitigations:** Per-client in-memory burst (`12/min`) and daily (`120/day`) caps in `api/_lib/rateLimit.ts` returning `429` with `Retry-After`; client requests have abortable timeouts; `AskAiDialog` requires explicit user confirmation before `/api/assist` calls. (Limitation: per-instance memory resets on cold starts without Redis.)
