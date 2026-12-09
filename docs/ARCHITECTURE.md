# AuraControl Architecture & Code Conventions

## High-Level System Architecture

AuraControl is organized into four strict runtime layers backed by a single typed `Action` pipeline and an isolated serverless `/api` boundary:

1. **Backdrop & Camera Layer (`HandOverlay` + `useGestureLoop`):** Full-viewport `<video playsInline muted aria-hidden="true">` with dark-gradient fallback when disabled or unavailable. Camera frames are processed strictly on-device.
2. **Hand Landmark & Pinch Layer (`handGeometry.ts`, `handRenderer.ts`, `gestureEngine.ts`, `visionClient.ts`):** Lazy-loaded `@mediapipe/tasks-vision` WASM recognizer feeds normalized landmarks into cover-crop coordinate projection, pinch hysteresis tracking, and a pure finite-state gesture machine.
3. **Floating Card & Dock Layer (`FloatingCard`, `CardBody`, `BottomDock`):** Accessible floating surfaces (`>= 90%` opaque in standard themes, `100%` in high contrast) capped at 8 open cards with bounded 50-entry undo and version 2 strict-zod `localStorage` persistence.
4. **Serverless AI Layer (`api/agent.ts`, `api/health.ts`, `api/_lib/*`):** Factory-built handlers enforce `POST` -> `application/json` -> `<= 8 KB` body -> `Origin` vs `APP_ORIGIN` -> strict `zod` -> rate limit -> Gemini JSON-schema call (with 1 repair retry and generic `502` on failure).

## Code Conventions

### Folder Responsibilities
- `src/lib/`: Pure TypeScript logic, schemas, layout geometry, gesture state machine, voice command parser, persistence, and API client. No React hooks or component imports.
- `src/hooks/`: Browser API integrations (`useGestureLoop`, `useSpeech`, `useKeyboardControl`, `useDialogFocusTrap`) with explicit cleanup on unmount and `pagehide`.
- `src/components/`: Presentational/interactive React UI (`FloatingCard`, `CardBody`, `BottomDock`, `TopHud`, `HandOverlay`, modal dialogs) rendering all untrusted data strictly as plain text.
- `src/store/`: React state/actions context (`workspaceStore.ts`) connecting `workspaceReducer` and debounced persistence to the tree.
- `api/` and `api/_lib/`: Server-only Vercel functions and `@google/genai` client. No `VITE_` secret variables.

### Naming & Typing Rules
- `camelCase` for variables and functions; `PascalCase` for React components, classes, interfaces, and type aliases; `UPPER_SNAKE_CASE` for module constants with unit suffixes (`_MS`, `_PX`, `_BYTES`, `_SECONDS`).
- Prefix booleans cleanly (`isListening`, `hasConsented`, `isPinching`).
- Strict TypeScript (`noUncheckedIndexedAccess`, `noImplicitReturns`, `@typescript-eslint/no-explicit-any: error`); use discriminated unions and `assertNever` ([assertNever.ts](../src/lib/assertNever.ts)) for exhaustive `switch` checks rather than type assertions or double casts.

### Formatting, Linting & Error Handling
- Formatting is standardized via [.prettierrc](../.prettierrc) and strict rules in [eslint.config.js](../eslint.config.js) (`eqeqeq`, `prefer-const`, `no-unused-vars`, `react-hooks/exhaustive-deps`, `no-console` allowing only `warn`/`error`).
- **API Error Shape:** Server endpoints always return `{ "error": "<generic message>" }` with explicit HTTP status codes (`400`, `403`, `405`, `413`, `415`, `429`, `502`), `Cache-Control: no-store`, and `X-Content-Type-Options: nosniff` without leaking keys or stack traces.
- **UI Error Handling:** Camera, speech, storage recovery, and network errors surface as friendly messages and leave every alternative input mode plus Demo Mode functional.
