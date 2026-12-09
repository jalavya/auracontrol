# AuraControl agent rules

## Product
AuraControl is a hands-free, multimodal AI workspace. The user states a goal, Gemini returns a validated step-by-step plan, and the user operates the plan by hand gesture, voice, keyboard or touch. All four inputs produce the same typed Action. No single input is ever required to use the app.

## Stack
React, TypeScript (strict), Vite, Tailwind. State with useReducer and Context. Gestures with @mediapipe/tasks-vision (a 0.10.x series; check npm for the current version, do not assume 1.x). Gemini through @google/genai on the server only. zod for validation. Tests with vitest, React Testing Library, user-event, vitest-axe, and Playwright with @axe-core/playwright. Backend is Vercel Functions in /api.
Before installing anything, check the official docs or npm for the current version and API. Pin exact versions and commit the lockfile. Do not invent model ids, SDK methods or asset URLs.

## Non-negotiable rules
1. Secrets. The Gemini key exists only in server environment variables. Never use a VITE_ prefix for a secret. Never read, print or commit .env files. Commit .env.example only.
2. Model id. Read it from GEMINI_MODEL. Look up the currently recommended model in the official Gemini API docs and document it in .env.example. /api/health reports which variables are missing, never their values.
3. Untrusted data. User text, edited card text, model output and localStorage are all untrusted. Validate each with a strict zod schema at the boundary. Render everything as plain text. Never use eval, new Function, innerHTML or dangerouslySetInnerHTML.
4. One pipeline. Every input adapter dispatches the Action type from src/lib/actions.ts through one dispatcher into one reducer. Navigation never calls the network.
5. Performance. Camera inference data lives in refs, never in per-frame React state. Lazy-load MediaPipe. Pause inference when the tab is hidden. Stop all media tracks on disable, unmount and pagehide.
6. Accessibility. Semantic landmarks, labelled controls, visible focus, focus moves to the active card, aria-live polite for meaningful events only, 44px touch targets, 4.5:1 contrast, reduced motion, text-size control. Single-character shortcuts must be switchable off in settings (WCAG 2.1.4). Never use colour alone to convey status.
7. Privacy. Camera frames never leave the device. Say honestly in the UI and docs that browser speech recognition may send audio to the browser vendor, and that prompts go to Gemini.
8. Honesty. Never fabricate test results, coverage, benchmarks, screenshots, URLs or compliance claims. If something cannot be verified in this environment, say so and list it under Known Limitations.
9. Code quality. No any, no dead controls, no TODO stubs, no unused dependencies, no empty placeholder files. Pure logic goes in src/lib, browser integrations in src/hooks, UI in src/components, server code in api/.
10. Done means npm run verify passes. Commit after every passing phase.

## Scripts that must exist
dev, build, lint, typecheck, test, test:coverage, test:e2e, and verify (lint, typecheck, test:coverage, build, npm audit --omit=dev, scorecard check once it exists).