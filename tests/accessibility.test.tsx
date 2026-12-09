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

describe('Accessibility, keyboard navigation, dialogs, and theme contrast', () => {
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

  it('passes vitest-axe across welcome, workspace, empty/goal form, Ask AI dialog, and settings modal', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);

    // Skip link & landmarks present
    expect(screen.getByRole('link', { name: /Skip to main content/i })).toBeInTheDocument();
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();

    await expectAccessible(container);

    // Enter workspace
    await user.click(screen.getByRole('button', { name: /I Understand — Open Workspace/i }));
    expect(screen.getByRole('navigation', { name: /Workspace steps/i })).toBeInTheDocument();
    await expectAccessible(container);

    // Open Ask AI confirmation dialog via keyboard shortcut '3', check Escape closes
    await user.keyboard('3');
    const askDialog = screen.getByRole('dialog', { name: /Ask Gemini about/i });
    expect(askDialog).toBeInTheDocument();
    await expectAccessible(container);

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: /Ask Gemini about/i })).not.toBeInTheDocument();

    // Open Settings modal and check axe + focus trap
    await user.click(screen.getByRole('button', { name: /^Settings$/i }));
    const settingsDialog = screen.getByRole('dialog', { name: /Display & Accessibility Settings/i });
    expect(settingsDialog).toBeInTheDocument();
    await expectAccessible(container);

    await user.click(within(settingsDialog).getByRole('button', { name: /^Done$/i }));
    expect(
      screen.queryByRole('dialog', { name: /Display & Accessibility Settings/i }),
    ).not.toBeInTheDocument();

    // Empty workspace + GoalForm heading order & axe check
    await user.click(screen.getByRole('button', { name: /Clear/i }));
    expect(screen.getByRole('heading', { level: 1, name: /No Workspace Active/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /Create AI Plan from Goal/i })).toBeInTheDocument();
    await expectAccessible(container);
  });

  it('supports keyboard navigation, moves focus to active card, and honors single-key toggle', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /I Understand — Open Workspace/i }));

    // Press '2' -> moves to Step 2 and moves focus to active card (<article>)
    await user.keyboard('2');
    expect(screen.getByText(/^Step 2 of 5$/)).toBeInTheDocument();
    expect(document.activeElement?.tagName).toBe('ARTICLE');

    // Press 'l' -> locks controls, Escape unlocks
    await user.keyboard('l');
    expect(screen.getByRole('button', { name: /^Unlock$/i })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: /^Lock$/i })).toBeInTheDocument();

    // Disable single-key shortcuts in Settings (WCAG 2.1.4)
    await user.click(screen.getByRole('button', { name: /^Settings$/i }));
    const settingsDialog = screen.getByRole('dialog', { name: /Display & Accessibility Settings/i });
    await user.click(within(settingsDialog).getByLabelText(/Single-Key Shortcuts/i));
    await user.click(within(settingsDialog).getByRole('button', { name: /^Done$/i }));

    await user.keyboard('p');
    expect(screen.getByText(/^Step 2 of 5$/)).toBeInTheDocument();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByText(/^Step 1 of 5$/)).toBeInTheDocument();
  });
});
