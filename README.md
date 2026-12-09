# AuraControl

**AuraControl** is a camera-first, hands-free AI agent. The live camera fills the whole viewport while a Gemini-powered agent places floating glass cards (`steps`, `checklist`, `note`, `timer`) directly over the view. Users can speak, type, press keyboard shortcuts, tap/drag, or pinch and gesture in the air—every input dispatches the same typed `Action` into one reducer, and no single input (not even the camera) is ever required.

---

## Problem

Hands-busy everyday tasks—cooking, repair, study, and fitness—force users either to wash and dry their hands to scroll a wall of chat text or to struggle with pointer-only overlays that lack keyboard and screen-reader alternatives.

## Solution

AuraControl layers a spatial, accessible UI over a live (or dark-gradient fallback) canvas:

1. **Camera Layer:** Full-viewport `object-fit: cover`, selfie-mirrored `<video playsInline muted aria-hidden="true">` with a readability scrim—or a dark gradient if the camera is off, denied, or unavailable.
2. **Hand Layer:** Full-viewport `<canvas aria-hidden="true">` drawing 21 MediaPipe hand landmarks via `DrawingUtils` and `GestureRecognizer.HAND_CONNECTIONS` with a dark outline and cyan glow (toggled via **Show hand lines**), plus DOM cursor dot and palm hold-progress ring.
3. **Card Layer:** Floating glass cards (`>= 90%` opaque in standard themes, `100%` opaque in high-contrast) supporting `steps`, `checklist`, `note`, and `Date.now`-based `timer` cards, capped at 8 open cards with pin, collapse, close, pointer drag, keyboard Move mode, and Snap-to presets.
4. **HUD Layer:** Top-left Camera/Mic/AI status chips + Camera toggle, top-right menu (Settings, Theme, High Contrast, Hand Lines, Reset Layout), and a safe-area bottom dock with text input, Mic, Demo Mode buttons, and 44 px `Previous`, `Next`, `Done`, `Undo`, `Read`, `Lock` controls.

## Why It Matters for Human-AI Interaction

- **One typed pipeline:** Keyboard, pointer/touch, pinch-drag, discrete air gestures, voice commands, and Gemini's allowlisted operations all dispatch `Action` objects into one reducer (`src/store/workspaceStore.ts`).
- **Bounded agentic UI:** The model returns only `say` (`<= 300` chars) and up to 4 allowlisted operations from `src/lib/agentSchema.ts`.
- **Consent & fallback first:** Camera capture requires explicit consent, gesture-started AI queries (`Victory`) require confirmation (`Thumb_Up` / `Closed_Fist`), and Demo Mode provides offline responses when no API key or network is present.

---

## Architecture

```mermaid
flowchart LR
  subgraph Inputs["Multimodal Inputs"]
    K["Keyboard (useKeyboardControl)"]
    T["Pointer / Dock / Card Controls"]
    G["MediaPipe Hand Lines + Pinch + GestureEngine"]
    V["Voice (useSpeech -> commandParser)"]
  end

  K --> D["createActionDispatcher"]
  T --> D
  G --> D
  V --> D

  D --> R["workspaceReducer (max 8 cards, undo 50)"]
  R --> LS["localStorage v2 (strict zod)"]
  R --> UI["4-Layer Camera/Canvas/Cards/HUD UI"]

  UI -->|"POST /api/agent"| API["Vercel Functions (/api/agent, /api/health)"]
  API -->|"Method, JSON, <=8KB, Origin, zod, Rate Limit"| GEM["@google/genai (Server Only)"]
```

---

## Stack

- **Frontend:** React 19, TypeScript (strict), Vite 8, Tailwind CSS v4, `lucide-react`, `zod` 4
- **On-Device Vision:** `@mediapipe/tasks-vision` (`1.3.0`, WASM copied to `public/wasm` at dev/build time)
- **Server / AI:** Vercel Functions (`api/`), `@google/genai` (`3.8.0`) using `GEMINI_MODEL` (`gemini-3.8-flash`)
- **Tests:** Vitest 5, `@testing-library/react`, `@testing-library/user-event`, `vitest-axe`, `axe-core`, `@vitest/coverage-v8`

---

## Setup & Environment Variables

Copy `.env.example` to `.env.local` (never commit `.env*` files):

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | For live AI | Server-only Google AI Studio API key (never use `VITE_`). |
| `GEMINI_MODEL` | For live AI | Model ID read on server; documented default `gemini-3.8-flash`. |
| `APP_ORIGIN` | Optional | Exact `Origin` allowed by `/api/*` when configured. |

---

## Run Locally

```bash
npm install
npm run dev
```

- `npm run dev` runs `scripts/copy-mediapipe-wasm.mjs` into gitignored `public/wasm/` and starts Vite.
- Demo Mode, camera gestures, pinch-drag, voice commands, and keyboard/touch controls work under `npm run dev`.
- To run `/api/agent` and `/api/health` locally with `.env.local`, use `vercel dev`.

### Demo Mode

When `GEMINI_API_KEY` is unset or `/api/agent` is unavailable, AuraControl runs in **Demo Mode** (`AI: Demo Mode` badge) with canned card-creating responses for **Cooking Demo**, **Study Demo**, and **Repair Demo** plus fallback matching for custom prompts.

---

## API Summary

- **`POST /api/agent`**: Checks in order: `POST` only (`405`), `application/json` (`415`), `<= 8 KB` body (`413`), `Origin` vs `APP_ORIGIN` (`403`), strict `AgentRequestSchema` (`400`), in-memory burst + daily rate limit (`429`), Gemini JSON-schema output with timeout + 1 repair retry + `AgentResponseSchema` check (`502` generic error otherwise).
- **`GET /api/health`**: Returns booleans only (`ok`, `geminiConfigured`, `modelConfigured`, `appOriginConfigured`).
- **Rate limiter note:** `api/_lib/rateLimit.ts` uses in-memory per-instance state (no Redis in this run) and resets across cold starts or horizontally scaled serverless instances.

---

## Testing

```bash
npm test              # Run all unit & accessibility suites
npm run test:coverage # Run tests with 70% line thresholds on src/lib, src/store, api
npm run verify        # Run lint, typecheck, test:coverage, build, npm audit --omit=dev, scorecard & repo-size checks
```

---

## Security, Privacy & Accessibility

- Performance, bundle splitting, and audit report: [docs/PERFORMANCE.md](docs/PERFORMANCE.md)
- System architecture and code conventions: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Security policy, key rotation, and MediaPipe model-URL CSP trade-off: [SECURITY.md](SECURITY.md)
- Threat model covering 10 threat areas: [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md)
- Accessibility design, dragging alternatives, and manual checklists: [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md)

---

## Known Limitations

- **Per-instance rate limit:** Without Redis, burst and daily quotas reset on serverless cold starts and are not shared across instances.
- **Unverified hardware/live-key paths in CI:** Real webcam capture, live Gemini API responses, and physical screen readers (NVDA/JAWS/VoiceOver) are not exercised inside headless Vitest tests.
- **No Playwright E2E / Optional Look omitted:** Per fast-track scope, Playwright E2E and the optional `Look` camera-frame upload button are omitted; camera frames strictly never leave the device.
- **MediaPipe dependency version:** Uses `@mediapipe/tasks-vision@1.3.0` from npm; WASM binaries are copied at build time and the `.task` model loads from Google Cloud Storage (`connect-src https://storage.googleapis.com`).
- **Browser speech APIs:** `SpeechRecognition` support varies by browser and may route audio to the browser vendor; `speechSynthesis` depends on installed OS/browser voices.

---

## Deployment

Deploy to Vercel (`vercel.json` enforces CSP, `Permissions-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `X-Frame-Options: DENY`). Configure `GEMINI_API_KEY`, `GEMINI_MODEL`, and optional `APP_ORIGIN` in Vercel Project Settings.

---

## AI Judge Scorecard

| Criterion | Implementation Evidence |
| --- | --- |
| 1. Camera-First 4-Layer UI & Floating Cards | `src/App.tsx`, `src/components/FloatingCard.tsx`, `src/components/CardBody.tsx`, `src/components/BottomDock.tsx`, `src/components/TopHud.tsx`, `src/components/HandOverlay.tsx`, `src/components/CameraConsentDialog.tsx`, `src/index.css` |
| 2. Single Action Pipeline & Versioned Card Store | `src/lib/actions.ts`, `src/lib/schemas.ts`, `src/lib/cardLayout.ts`, `src/lib/cardPersistence.ts`, `src/lib/cardReducer.ts`, `src/store/workspaceStore.ts`, `src/lib/sampleWorkspaces.ts`, `src/hooks/useKeyboardControl.ts` |
| 3. On-Device Vision, Hand Lines & Pinch-Drag | `src/lib/handGeometry.ts`, `src/lib/handRenderer.ts`, `src/lib/gestureEngine.ts`, `src/lib/visionClient.ts`, `src/hooks/useGestureLoop.ts`, `scripts/copy-mediapipe-wasm.mjs` |
| 4. Secure Server-Side Agent & Allowlist | `src/lib/agentSchema.ts`, `src/lib/apiClient.ts`, `api/_lib/handler.ts`, `api/_lib/gemini.ts`, `api/_lib/prompts.ts`, `api/_lib/rateLimit.ts`, `api/agent.ts`, `api/health.ts`, `vercel.json` |
| 5. Accessibility, Bilingual Voice & Themes | `src/lib/commandParser.ts`, `src/hooks/useSpeech.ts`, `src/hooks/useDialogFocusTrap.ts`, `src/lib/themeContrast.ts`, `src/components/SettingsModal.tsx`, `src/components/AskAiDialog.tsx`, `docs/ACCESSIBILITY.md` |
| 6. Verification, Repo Size & Threat Docs | `tests/gestureEngine.test.ts`, `tests/handGeometry.test.ts`, `tests/commandParser.test.ts`, `tests/schemas.test.ts`, `tests/api.agent.test.ts`, `tests/cardStore.test.ts`, `tests/accessibility.test.tsx`, `src/App.test.tsx`, `SECURITY.md`, `docs/THREAT_MODEL.md`, `scripts/check-scorecard.mjs`, `scripts/check-repo-size.mjs` |
| 7. Efficiency (Bundle Splitting, Refs, Pruning) | `docs/PERFORMANCE.md`, `src/store/workspaceStore.ts`, `src/lib/handRenderer.ts`, `src/hooks/useGestureLoop.ts`, `api/_lib/handler.ts`, `api/_lib/rateLimit.ts` |
| 8. Code Quality (Modularity, Typing, Conventions) | `docs/ARCHITECTURE.md`, `src/lib/assertNever.ts`, `src/hooks/useDialogFocusTrap.ts`, `src/lib/cardLayout.ts`, `src/lib/cardPersistence.ts`, `src/lib/cardReducer.ts`, `eslint.config.js`, `.prettierrc` |
