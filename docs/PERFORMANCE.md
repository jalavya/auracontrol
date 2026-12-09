# AuraControl Performance & Audit Report

This document records verified baseline vs post-audit measurements for AuraControl (`AGENTS.md` compliance, bundle splitting, runtime loop optimizations, and static-analysis health).

## Before vs. After Measurements

| Metric | Baseline (`e204a6a`) | Post-Fix | Notes |
| --- | --- | --- | --- |
| Test Suites / Tests Passing | 8 files / 32 tests | 8 files / 37 tests | +5 branch/error/pipeline integration tests |
| Overall Line Coverage | 64.47% | 73.29% | +8.82 pts (`src/lib` 84.29%, `src/store` 79.61%, `api` 100%, `api/_lib` 92.97%) |
| Component Line Coverage | 48.34% | 70.58% | +22.24 pts via full card/dock pipeline integration test |
| Entry JS Bundle (`vite build`) | 412.19 kB (gzip 121.69 kB) | 412.91 kB (gzip 123.48 kB) | Modals kept in entry (~2 kB gzip) to avoid open flicker; MediaPipe stays lazy |
| Lazy Vision Chunk (`vision_bundle`) | 153.92 kB (gzip 45.35 kB) | 153.92 kB (gzip 45.35 kB) | Loaded dynamically only after camera consent |
| Production CSS (`index.css`) | 25.76 kB (gzip 5.87 kB) | 25.65 kB (gzip 5.86 kB) | Tailwind v4 purged |
| Duplicate Clones (`npx jscpd src`) | 6 clones (85 lines, 1.36%) | 0 clones (0 lines, 0.00%) | Eliminated via shared focus-trap hook, CSS cleanup, and store helper |
| Unused DevDependencies (`npx knip`) | 1 (`axe-core`) | 0 | Removed redundant direct `axe-core` dependency (`vitest-axe` bundles its own) |
| Unused Internal Exports (`npx knip`) | 48 exports, 16 types, 1 duplicate | 0 internal (2 Vercel defaults only) | `api/agent.ts` & `api/health.ts` default exports are Vercel runtime entrypoints; `playwright` script kept per `AGENTS.md` |
| Circular Dependencies (`npx madge`) | 0 (25 files) | 0 (34 files) | Verified acyclic across all modules |
| Static Report Warnings (temporary rules) | 177 warnings | 60 warnings | `no-any`: 0, `as unknown as`: 0, `@ts-ignore`: 0, `eslint-disable`: 0 |
| Tracked Repo Size (`check-repo-size`) | 487.9 KB (60 files) | ~521.4 KB (72 files) | Largest TS module shrank 36.7 KB -> 24.5 KB; well under 5 MB limit |
| Production Vulnerabilities (`npm audit --omit=dev`) | 0 | 0 | Clean dependency tree |

## Optimizations Implemented

1. **Split Context & Eliminated Stale Speech Restart Bug** — [workspaceStore.ts](../src/store/workspaceStore.ts): Separated `WorkspaceStateContext` from `WorkspaceActionsContext` and stored mutable snapshots in refs so `dispatchAction`, `dispatchSystem`, and `speakText` keep stable identities across renders. This stops `BottomDock`, `FloatingCard`, `useKeyboardControl`, and `useSpeech` from re-subscribing or restarting `SpeechRecognition` on card/timer updates.
2. **Debounced Structural-Aware Persistence with `pagehide` Flush** — [workspaceStore.ts](../src/store/workspaceStore.ts), [cardPersistence.ts](../src/lib/cardPersistence.ts): Non-persisted UI announcements never trigger storage writes; high-frequency `MOVE_CARD` drags and timer ticks debounce (`250 ms`) and flush synchronously on `pagehide` and unmount while discrete structural edits persist immediately.
3. **Zero-Allocation Hand Rendering & Cached Viewport Bounds** — [handRenderer.ts](../src/lib/handRenderer.ts), [useGestureLoop.ts](../src/hooks/useGestureLoop.ts): Preallocated a 21-landmark buffer to eliminate per-frame object allocations in the `requestAnimationFrame` loop and cached viewport size on passive `resize` listeners instead of reading `window.innerWidth`/`innerHeight` every frame.
4. **Isolated Render Layers & Memoized UI Children** — [App.tsx](../src/App.tsx), [HandOverlay.tsx](../src/components/HandOverlay.tsx), [TopHud.tsx](../src/components/TopHud.tsx), [FloatingCard.tsx](../src/components/FloatingCard.tsx), [BottomDock.tsx](../src/components/BottomDock.tsx): Memoized card and dock subtrees with `React.memo` and stable callbacks so palm/cursor HUD movement does not re-render cards.
5. **Request Race Guard on Agent Network Calls** — [App.tsx](../src/App.tsx), [apiClient.ts](../src/lib/apiClient.ts): Tracked monotonic `activeAgentRequestIdRef` alongside `AbortController` so cancelled or superseded requests never clear loading state or apply stale replies over newer requests.
6. **Module-Level Gemini Service Cache & Rate-Limiter Eviction** — [handler.ts](../api/_lib/handler.ts), [rateLimit.ts](../api/_lib/rateLimit.ts): Cached SDK `GeminiService` instances by `(apiKey, model)` at module scope (bounded cap of 4) and pruned expired UTC day/window buckets when the rate-limiter map crosses `pruneThreshold` (`512` entries).
7. **Shared Modal Focus Trap & Unused Asset Removal** — [useDialogFocusTrap.ts](../src/hooks/useDialogFocusTrap.ts), [package.json](../package.json): Consolidated duplicated Escape/Tab/focus-restoration logic from three dialogs into one hook and uninstalled the unused `axe-core` direct dependency.
