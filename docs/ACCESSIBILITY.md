# AuraControl Accessibility Guide

## Implemented Accessibility Features

- **Skip Link & Landmarks:** Skip-to-main-content link targeting `<main id="main-content" tabIndex={-1}>`, plus `<header>`, `<main>`, `<nav aria-label="Workspace steps">`, `<aside aria-label="Hands-free gesture and voice controls">`, and `<footer>`.
- **Heading Hierarchy:** Strict `h1 -> h2 -> h3` ordering across Welcome, Empty/Goal Form, Active Workspace, Step Card, and Dialogs.
- **Focus Management & Traps:**
  - Moving between steps moves focus to the active `<article>` step card (`StepCard.tsx`).
  - `SettingsModal` and `AskAiDialog` trap `Tab` / `Shift+Tab`, close on `Escape`, and restore focus to the invoking control.
  - High-visibility `:focus-visible` outlines (`3px solid var(--accent-focus)`).
- **Debounced Polite Live Region:** One `aria-live="polite" aria-atomic="true"` region debounced (`150 ms`) in `src/App.tsx` for step changes, completion, lock state, and system notices.
- **Touch Targets & Zoom:** Controls use `min-h-11` (`>= 44 px` height), and `<meta name="viewport">` does not disable pinch-zoom.
- **Themes, Contrast & Typography:** Light, Dark, and High-Contrast modes (`>= 4.5:1` verified across all token pairs in `tests/accessibility.test.tsx`), text-size selector (`16px`, `18px`, `20px`), and `Reduce Motion` toggle + `@media (prefers-reduced-motion: reduce)`.
- **WCAG 2.1.4 Character Key Shortcuts:** Single-character shortcuts (`1`–`5`, `P`, `R`, `L`) are ignored inside inputs/textareas and can be switched off in Settings while `ArrowLeft`, `ArrowRight`, and `Escape` remain active.
- **No Colour-Only Status:** Step status, completion, lock, camera, and voice states pair badges/text labels and icons with colour.

## Manual Keyboard Checklist

1. Press `Tab` on initial load: verify `"Skip to main content"` appears visibly and moves focus to `<main>` on `Enter`.
2. Open Settings with `Enter`, cycle `Tab` / `Shift+Tab` inside the modal (verify focus stays trapped), press `Escape` to close and verify focus returns to the `Settings` button.
3. Enter a workspace, press `2` / `ArrowRight` and `P` / `ArrowLeft`: verify step changes and focus moves to the active step card.
4. Press `4` (Done), `5` (Undo), `L` (Lock), `Escape` (Unlock), and `3` (opens Ask AI confirmation dialog).
5. Inside Ask AI dialog, verify `Tab` cycles inside the dialog and `Escape` cancels.
6. In Settings, uncheck `Single-Key Shortcuts` and verify `1`–`5`, `P`, `R`, `L` no longer trigger actions while `ArrowLeft`/`ArrowRight` and `Escape` still work.

## Screen Reader Advice

- Test with NVDA + Firefox/Chrome on Windows or VoiceOver + Safari on macOS.
- Confirm step changes are announced once via the debounced polite live region without cutting off card heading focus.
- Confirm status alerts (`role="alert"`) for corrupted storage, camera denial, or API errors are announced immediately.

## Limitations & Conformance Statement

- **No formal WCAG conformance claim:** While automated checks (`vitest-axe` / `axe-core` and programmatic `>= 4.5:1` contrast token tests) pass in CI, AuraControl has not undergone a manual screen-reader or assistive-technology audit by human testers and therefore makes **no formal WCAG 2.1/2.2 conformance claim**.
- Native browser `<input type="checkbox">` controls in `SettingsModal` rely on browser default hit areas inside labelled rows; custom styling may vary across user agents.
