# AuraControl agent rules

## Product
AuraControl is a camera-first, hands-free AI agent. The live camera fills the whole screen. The user speaks, types or gestures a request about any everyday task (cooking, study, repair, fitness, planning and more). A Gemini-powered agent answers by placing floating cards on top of the camera view: step lists, checklists, notes and timers. Cards can be dragged by mouse, touch, keyboard or by pinching in the air. Hand landmarks are drawn over the user's hand. All inputs produce the same typed Action. No single input, and not even the camera, is ever required.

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
11. Agent output is data. The model may only return the allowlisted UI operations defined in src/lib/agentSchema.ts. Validate with strict zod, cap the number of operations and open cards, and never act on anything else the model returns.
12. Repo size. The hackathon limit is 10 MB for the whole repository. Keep tracked files under 3 MB. Never commit node_modules, dist, coverage, test output, model files, WASM, videos, GIFs, fonts or large images. Vision assets are generated at build time into a gitignored folder. npm run verify runs scripts/check-repo-size.mjs.
## Scripts that must exist
dev, build, lint, typecheck, test, test:coverage, test:e2e, and verify (lint, typecheck, test:coverage, build, npm audit --omit=dev, scorecard check once it exists).