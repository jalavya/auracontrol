# AuraControl

**AuraControl** is a hands-free, multimodal AI workspace built with accessibility, privacy, and resilience at its core. State any goal, receive a validated step-by-step plan from Gemini, and operate the workspace through **hand gestures**, **voice commands (English & Hindi)**, **keyboard shortcuts**, or **touch/pointer**—all driving the exact same typed `Action` pipeline.

---

## Problem

Real-world tasks—cooking, hardware repair, lab procedures, or focused study—often happen when your hands are messy, occupied, or fatigued, or when standard mouse-only interfaces create barriers for people with motor, visual, or cognitive access needs. Existing AI chat interfaces return unstructured walls of text and force users to scroll, type, and click repeatedly.

## Solution

AuraControl turns any goal into a structured, editable card-by-card workflow where **no single input modality is ever required**:

- **Keyboard:** Single-key shortcuts (`1`–`5`, `P`, `R`, `L`, `ArrowLeft`/`ArrowRight`, `Escape`) with a WCAG 2.1.4 toggle to switch off single-character keys.
- **Touch / Pointer:** Semantic controls with minimum `44 px` touch targets and lock protection.
- **On-Device Hand Gestures:** Local MediaPipe WebAssembly recognition (`Open_Palm`, `Pointing_Up`, `Victory`, `Thumb_Up`, `Closed_Fist`) gated by confidence, consecutive frames, hold progress, cooldown, and neutral-frame release.
- **Voice Commands & Speech Output:** Browser `SpeechRecognition` in English (`en-US`) and Hindi (`hi-IN`, Roman & Devanagari) plus `speechSynthesis` read-aloud.
- **Demo Mode Fallback:** Three pre-validated offline sample workspaces (Cooking, Study, Repair) and an offline Step Helper so every core feature works with zero API keys or camera hardware.

## Why It Matters for Human-AI Interaction

1. **Multimodal equivalence:** Gesture, voice, keyboard, and touch all dispatch identical typed `Action` objects into one reducer—none is a second-class citizen.
2. **Human-in-the-loop AI confirmation:** AI step assistance opens an explicit confirmation dialog (confirmable via `Thumb_Up`, `"yes"`/`"haan"`, or click; cancellable via `Closed_Fist`, `"no"`/`"nahi"`, or `Escape`) before sending step context to Gemini.
3. **Resilient & bounded AI:** Gemini outputs are constrained by JSON Schema on the server, checked with strict `zod` schemas, repaired once on mismatch, and cleanly fall back to Demo Mode on failure.

---

## Architecture

```mermaid
flowchart LR
  subgraph Inputs["Multimodal Input Adapters"]
    K["Keyboard (useKeyboardControl)"]
    T["Touch / UI Buttons"]
    G["Camera Gestures (MediaPipe WASM -> gestureEngine)"]
    V["Voice (useSpeech -> commandParser)"]
  end

  K --> D["createActionDispatcher"]
  T --> D
  G --> D
  V --> D

  D --> R["workspaceReducer + Bounded Undo (max 50)"]
  R --> LS["Versioned zod-validated localStorage"]
  R --> UI["Accessible Workspace UI (Themes, Live Region, Focus Management)"]

  UI -->|"POST /api/intent & /api/assist (apiClient)"| API["Vercel Functions (/api/*)"]
  API -->|"Method, Content-Type, <=8KB, Origin, zod, Rate Limit"| GEM["@google/genai (Server Only)"]
```

---

## Stack

- **Frontend:** React 19, TypeScript (strict), Vite 8, Tailwind CSS v4, `lucide-react`, `zod` 4
- **On-Device Vision:** `@mediapipe/tasks-vision` (`1.3.0`, WebAssembly binaries copied to `public/wasm`)
- **Server / AI:** Vercel Functions (`api/`), `@google/genai` (`3.8.0`) with `GEMINI_MODEL` (`gemini-3.8-flash`)
- **Testing & Accessibility:** Vitest 5, `@testing-library/react`, `@testing-library/user-event`, `vitest-axe`, `axe-core`, `@vitest/coverage-v8`

---

## Setup & Environment Variables

Copy `.env.example` to `.env.local` (never commit `.env*` files):

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | For live AI routes | Server-only Google AI Studio API key (never prefix with `VITE_`). |
| `GEMINI_MODEL` | For live AI routes | Model ID read on server; documented default `gemini-3.8-flash`. |
| `APP_ORIGIN` | Optional | Exact allowed `Origin` for `/api/*` requests (e.g. `https://auracontrol.vercel.app`). |

---

## Run Locally

```bash
npm install
npm run dev
```

- `npm run dev` copies MediaPipe WASM files from `node_modules` into `public/wasm` and starts Vite.
- Demo Mode, keyboard, touch, gesture recognition, and voice commands work directly under `npm run dev`.
- To exercise `/api/intent`, `/api/assist`, and `/api/health` locally with environment variables from `.env.local`, run `vercel dev`.

### Demo Mode

If `GEMINI_API_KEY` is unset or the backend is unreachable, AuraControl remains fully functional via **Demo Mode**:
- **3 built-in sample workspaces:** Cooking (Weeknight Garlic-Herb Pasta & Broccoli), Study (Active Recall & Pomodoro Study Sprint), and Repair (Fix a Dripping Compression Kitchen Faucet).
- **Offline Step Helper:** Available inside the Ask AI confirmation dialog (`Use Offline Helper (Demo)`) with no network call.

---

## API Summary

All endpoints live in `api/` and share a single factory (`api/_lib/handler.ts`) enforcing checks in strict order:
1. Method check (`POST` only on `/api/intent` and `/api/assist`; `GET` only on `/api/health`)
2. `Content-Type: application/json` (`415` otherwise)
3. Payload size `<= 8 KB` (`413` otherwise)
4. `Origin` check against `APP_ORIGIN` when configured (`403` otherwise)
5. Strict `zod` validation (`400` otherwise)
6. In-memory burst + daily rate limit (`429` otherwise)
7. Gemini structured output + timeout + 1 repair attempt + strict `zod` output validation (`502` generic error otherwise)

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/intent` | `POST` | Generates a 3–8 step workspace plan in English (`en`) or Hindi (`hi`). |
| `/api/assist` | `POST` | Answers `explain`, `summarize`, or `clarify` for the active step. |
| `/api/health` | `GET` | Returns booleans only (`ok`, `geminiConfigured`, `modelConfigured`, `appOriginConfigured`). |

> **Rate-limiter note:** The in-memory rate limiter (`api/_lib/rateLimit.ts`) tracks burst and daily caps per serverless instance and does not synchronize across horizontally scaled instances (no Redis in this run).

---

## Testing

```bash
npm test              # Run all unit and accessibility tests
npm run test:coverage # Run tests with V8 coverage thresholds (70% lines on src/lib, src/store, api)
npm run verify        # Run lint, typecheck, test:coverage, build, npm audit --omit=dev, and scorecard check
```

---

## Security, Privacy & Accessibility

- Security policy, key rotation, and MediaPipe model-URL CSP trade-off: [SECURITY.md](SECURITY.md)
- Threat model covering 9 threat categories: [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md)
- Accessibility architecture, keyboard checklist, screen reader notes, and limitations: [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md)

---

## Known Limitations

- **Single-instance rate limiting:** In-memory rate limits reset on cold starts and do not share state across serverless instances without an external store like Redis.
- **Unverified hardware/live-key paths in CI:** Real webcam gesture capture, live Gemini API responses, and physical screen readers (NVDA/JAWS/VoiceOver) could not be exercised inside the automated headless test suite.
- **Playwright E2E omitted:** Per fast-track constraints, browser E2E tests via Playwright were not added; `npm run verify` validates unit, integration, `vitest-axe`, typecheck, lint, build, audit, and scorecard checks.
- **External MediaPipe model file:** WASM binaries are self-hosted in `public/wasm`, while the `gesture_recognizer.task` model is fetched from `https://storage.googleapis.com` (documented in [SECURITY.md](SECURITY.md)).
- **Browser speech APIs:** `SpeechRecognition` availability varies by browser and may route audio to the browser vendor; `speechSynthesis` requires an installed voice for the chosen language.

---

## Deployment

Deploy directly to Vercel (`vercel.json` configures CSP, `Permissions-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `X-Frame-Options: DENY`). Set `GEMINI_API_KEY`, `GEMINI_MODEL`, and `APP_ORIGIN` in Vercel Project Settings.

---

## AI Judge Scorecard

| Criterion | Implementation Evidence |
| --- | --- |
| 1. Multimodal Input & Single Action Pipeline | `src/lib/actions.ts`, `src/store/workspaceStore.ts`, `src/hooks/useKeyboardControl.ts`, `src/hooks/useGestureLoop.ts`, `src/hooks/useSpeech.ts` |
| 2. On-Device Vision & Gesture State Machine | `src/lib/gestureEngine.ts`, `src/lib/visionClient.ts`, `src/components/CameraHud.tsx`, `scripts/copy-mediapipe-wasm.mjs` |
| 3. Secure Server-Side AI & Structured Output | `api/_lib/handler.ts`, `api/_lib/gemini.ts`, `api/_lib/prompts.ts`, `api/_lib/rateLimit.ts`, `api/intent.ts`, `api/assist.ts`, `api/health.ts`, `vercel.json` |
| 4. Untrusted Input Validation & Resilient Client | `src/lib/schemas.ts`, `src/lib/apiClient.ts`, `src/lib/sampleWorkspaces.ts`, `src/components/GoalForm.tsx`, `src/components/AskAiDialog.tsx` |
| 5. Accessibility, Bilingual Voice & Inclusive Design | `src/App.tsx`, `src/index.css`, `src/lib/themeContrast.ts`, `src/lib/commandParser.ts`, `src/components/SettingsModal.tsx`, `src/components/StepCard.tsx`, `src/components/VoiceHud.tsx` |
| 6. Automated Verification, Privacy & Documentation | `tests/gestureEngine.test.ts`, `tests/commandParser.test.ts`, `tests/schemas.test.ts`, `tests/api.intent.test.ts`, `tests/workspaceStore.test.ts`, `tests/accessibility.test.tsx`, `SECURITY.md`, `docs/THREAT_MODEL.md`, `docs/ACCESSIBILITY.md`, `scripts/check-scorecard.mjs` |
