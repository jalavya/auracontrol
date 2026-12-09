import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { App } from '../src/App';
import { computeContrastRatio, THEME_TOKEN_SETS } from '../src/lib/themeContrast';

async function expectAccessible(container: HTMLElement): Promise<void> {
  const results = await axe(container);
  expect(results.violations).toEqual([]);
}

describe('Accessibility, keyboard move mode, shortcut toggle, no-camera mode, and contrast', () => {
  it('verifies >= 4.5:1 WCAG contrast ratio for every token pair in all themes', () => {
    for (const theme of THEME_TOKEN_SETS) {
      const pairs: ReadonlyArray<[string, string, string]> = [
        ['textPrimary on bgCanvas', theme.textPrimary, theme.bgCanvas],
        ['textPrimary on bgSurface', theme.textPrimary, theme.bgSurface],
        ['textPrimary on bgSubtle', theme.textPrimary, theme.bgSubtle],
        ['textSecondary on bgCanvas', theme.textSecondary, theme.bgCanvas],
        ['textSecondary on bgSurface', theme.textSecondary, theme.bgSurface],
        ['textSecondary on bgSubtle', theme.textSecondary, theme.bgSubtle],
        ['accentText on accentPrimary', theme.accentText, theme.accentPrimary],
        ['accentText on accentPrimaryHover', theme.accentText, theme.accentPrimaryHover],
        ['statusSuccessText on statusSuccessBg', theme.statusSuccessText, theme.statusSuccessBg],
        ['statusWarnText on statusWarnBg', theme.statusWarnText, theme.statusWarnBg],
        ['statusErrorText on statusErrorBg', theme.statusErrorText, theme.statusErrorBg],
      ];

      for (const [label, fg, bg] of pairs) {
        const ratio = computeContrastRatio(fg, bg);
        expect(ratio, `${theme.name}: ${label} (${fg} on ${bg})`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('passes vitest-axe in no-camera mode across dock, Demo Mode cards, Ask AI dialog, Camera consent, and Settings', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);

    expect(screen.getByRole('link', { name: /Skip to controls/i })).toBeInTheDocument();
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    await expectAccessible(container);

    // Launch Cooking Demo with camera completely off (no-camera mode)
    await user.click(screen.getByRole('button', { name: /Cooking Demo/i }));
    expect(screen.getByRole('heading', { name: /Garlic-Herb Skillet Pasta/i })).toBeInTheDocument();
    await expectAccessible(container);

    // Open Ask AI confirmation dialog via '3', verify Escape closes
    await user.keyboard('3');
    const askDialog = screen.getByRole('dialog', { name: /Ask AuraControl/i });
    expect(askDialog).toBeInTheDocument();
    await expectAccessible(container);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: /Ask AuraControl/i })).not.toBeInTheDocument();

    // Open Camera consent dialog and close cleanly
    await user.click(screen.getByRole('button', { name: /Enable Camera|No Camera/i }));
    const camDialog = screen.queryByRole('dialog', { name: /Enable On-Device Camera/i });
    if (camDialog) {
      await expectAccessible(container);
      await user.click(within(camDialog).getByRole('button', { name: /Keep Camera Off/i }));
    }

    // Open HUD Menu -> Settings modal and audit with axe
    await user.click(screen.getByRole('button', { name: /Workspace menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /^Settings$/i }));
    const settingsDialog = screen.getByRole('dialog', { name: /Display & Accessibility Settings/i });
    await expectAccessible(container);
    await user.click(within(settingsDialog).getByRole('button', { name: /^Done$/i }));
  });

  it('supports keyboard move mode on card Move handle and single-key shortcut toggle', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /Repair Demo/i }));
    const moveBtn = screen.getByRole('button', { name: /Move Fix Dripping Compression Faucet/i });

    // Enter starts move mode; arrow keys move; Escape exits
    moveBtn.focus();
    await user.keyboard('{Enter}');
    expect(moveBtn).toHaveAttribute('aria-pressed', 'true');
    await user.keyboard('{ArrowRight}{Shift>}{ArrowDown}{/Shift}{Escape}');
    expect(moveBtn).toHaveAttribute('aria-pressed', 'false');

    // Single-key shortcuts work initially ('2' -> NEXT), and stop when disabled in Settings
    await user.keyboard('2');
    expect(screen.getByText(/^Step 2 of 4$/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Workspace menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /^Settings$/i }));
    const settingsDialog = screen.getByRole('dialog', { name: /Display & Accessibility Settings/i });
    await user.click(within(settingsDialog).getByLabelText(/Single-Key Shortcuts/i));
    await user.click(within(settingsDialog).getByRole('button', { name: /^Done$/i }));

    await user.keyboard('p');
    expect(screen.getByText(/^Step 2 of 4$/)).toBeInTheDocument();
  });
});
