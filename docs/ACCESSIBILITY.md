# AuraControl Accessibility Guide

## Implemented Accessibility Features

- **No-Camera Mode:** Every feature—agent chat, Demo Mode cards, keyboard shortcuts, dock controls, and timers—works with the camera off, denied, or unavailable.
- **Decorative Media:** `<video>` and `<canvas>` layers carry `aria-hidden="true"`, and the DOM palm gesture badge is `aria-hidden="true"` so screen readers focus on real semantic controls.
- **Focus Order & Landmarks:** Skip link (`Skip to controls` -> `#dock-input`), `<main>` ordered Dock then labelled `<section>` cards, and `<header>` HUD bar.
- **Card Surface Contrast & High Contrast:** Cards use `>= 90%` opaque glass surfaces in standard themes and `100%` opaque surfaces in High-Contrast mode (`>= 4.5:1` contrast verified against card surface tokens in `tests/accessibility.test.tsx`, never measured against video).
- **Reduced Motion:** Removes glows (`backdrop-filter: none`, `box-shadow: none`, canvas `shadowBlur = 0`) and animations under `prefers-reduced-motion` or the `Reduce Motion` setting.
- **44 px Touch Targets & Zoom:** Interactive dock, card header, and modal buttons use `min-h-11` (`>= 44 px`); viewport zoom is never disabled.
- **WCAG 2.1.4 Single-Key Shortcuts:** `1`–`5`, `P`, `R`, `L` can be switched off in Settings while `Escape` and modal/move-mode arrow keys remain active.
- **Debounced Polite Live Region:** One `aria-live="polite" aria-atomic="true"` region (`150 ms` debounce) announces agent replies, step changes, move mode, and timer completion.

## Accessible Dragging Alternatives

Pointer dragging (`setPointerCapture`, `touch-action: none`) is never required to position cards:

1. **Keyboard Move Mode:** Focus any card's `Move <title>` button and press `Enter` to activate Move Mode (announced via live region). Press `ArrowUp`/`ArrowDown`/`ArrowLeft`/`ArrowRight` to nudge (`Shift` + arrow for larger steps), then press `Enter` or `Escape` to exit.
2. **Snap-to Menu:** Activate any card's `Snap <title> position` menu button and choose `Top Left`, `Top Right`, `Center`, `Bottom Left`, or `Bottom Right`.
3. **Reset Layout:** Open the top-right `Menu` -> `Reset Layout` to restore non-overlapping default slots (cascaded and auto-collapsed on narrow phone viewports).

## Manual Keyboard Checklist

1. Press `Tab` on load -> verify `Skip to controls` jumps to `#dock-input`, then tabs through dock controls before floating cards.
2. Trigger a Demo Mode scenario, tab to a card's `Move` button, press `Enter`, move with `ArrowRight` / `Shift+ArrowDown`, and press `Escape` to exit Move Mode.
3. Open a card's `Snap` menu and move it to `Center`.
4. Press `3` (`Victory` equivalent) -> confirm `AskAiDialog` traps `Tab` and closes on `Escape`.
5. Open `Menu -> Settings`, disable `Single-Key Shortcuts`, and confirm `1`–`5`, `P`, `R`, `L` no longer fire.

## Screen Reader Advice

- Test with NVDA (Chrome/Firefox on Windows) or VoiceOver (Safari on macOS).
- Verify that agent replies and finished timers are announced once via the polite live region without interrupting active typing in `#dock-input`.

## Limitations & Conformance Statement

- **No formal WCAG conformance claim:** Automated `vitest-axe` checks and token contrast calculations pass in CI, but no human screen-reader or manual assistive-technology audit has been conducted in this environment.
