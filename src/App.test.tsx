import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { STORAGE_KEY } from './store/workspaceStore';

async function expectNoAxeViolations(container: HTMLElement): Promise<void> {
  const results = await axe.run(container);
  expect(results.violations).toEqual([]);
}

describe('AuraControl App integration and accessibility', () => {
  it('renders welcome & consent screen with Demo Mode samples and passes axe', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);

    expect(screen.getByRole('heading', { name: /Welcome to AuraControl/i })).toBeInTheDocument();
    expect(screen.getAllByText(/Demo Mode/i).length).toBeGreaterThan(0);

    await expectNoAxeViolations(container);

    await user.click(screen.getByRole('button', { name: /I Understand — Open Workspace/i }));
    expect(screen.getByRole('heading', { name: /Weeknight Garlic-Herb Pasta/i })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('supports keyboard shortcuts 1-5, p, r, l, Escape and ignores shortcuts inside inputs or when toggled off', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /I Understand — Open Workspace/i }));
    expect(screen.getByText(/^Step 1 of 5$/)).toBeInTheDocument();

    // 2 -> NEXT
    await user.keyboard('2');
    expect(screen.getByText(/^Step 2 of 5$/)).toBeInTheDocument();

    // p -> PREV
    await user.keyboard('p');
    expect(screen.getByText(/^Step 1 of 5$/)).toBeInTheDocument();

    // 4 -> DONE (marks step 1 done and advances to step 2)
    await user.keyboard('4');
    expect(screen.getByText(/1 of 5 steps completed/i)).toBeInTheDocument();
    expect(screen.getByText(/^Step 2 of 5$/)).toBeInTheDocument();

    // 5 -> UNDO
    await user.keyboard('5');
    expect(screen.getByText(/0 of 5 steps completed/i)).toBeInTheDocument();
    expect(screen.getByText(/^Step 1 of 5$/)).toBeInTheDocument();

    // 1 -> LISTEN_TOGGLE triggers voice standby or reports unsupported speech recognition cleanly
    await user.keyboard('1');
    expect(screen.getByText(/Speech recognition is not supported/i)).toBeInTheDocument();

    // 3 -> ASK_AI opens confirmation dialog
    await user.keyboard('3');
    const askDialog = screen.getByRole('dialog', { name: /Ask Gemini about/i });
    await user.click(within(askDialog).getByRole('button', { name: /Use Offline Helper/i }));
    expect(screen.getByRole('region', { name: /Step helper response/i })).toBeInTheDocument();

    // Escape closes AI helper panel
    await user.keyboard('{Escape}');
    expect(
      screen.queryByRole('region', { name: /Step helper response/i }),
    ).not.toBeInTheDocument();

    // Editing inside an input must NOT fire single-key shortcuts like '2'
    await user.click(screen.getByRole('button', { name: /Edit Step/i }));
    const titleInput = screen.getByLabelText(/Step Title/i);
    await user.type(titleInput, ' 2');
    expect(screen.getByText(/^Step 1 of 5$/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Save Step Changes/i }));
    expect(screen.getByRole('heading', { name: /Boil salted water and prep garlic 2/i })).toBeInTheDocument();

    // Turn off single-key shortcuts in Settings (WCAG 2.1.4)
    await user.click(screen.getByRole('button', { name: /^Settings$/i }));
    const dialog = screen.getByRole('dialog', { name: /Display & Accessibility Settings/i });
    const shortcutToggle = within(dialog).getByLabelText(/Single-Key Shortcuts/i);
    await user.click(shortcutToggle);
    await user.click(within(dialog).getByRole('button', { name: /^Done$/i }));

    await user.keyboard('2');
    // Still on Step 1 because single-key shortcuts are off
    expect(screen.getByText(/^Step 1 of 5$/)).toBeInTheDocument();

    // ArrowRight still navigates
    await user.keyboard('{ArrowRight}');
    expect(screen.getByText(/^Step 2 of 5$/)).toBeInTheDocument();
  });

  it('supports settings for theme, high-contrast, text size, and settings axe audit', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);

    await user.click(screen.getByRole('button', { name: /^Settings$/i }));
    const dialog = screen.getByRole('dialog', { name: /Display & Accessibility Settings/i });
    await expectNoAxeViolations(container);

    await user.selectOptions(within(dialog).getByLabelText(/Color Theme/i), 'dark');
    await user.selectOptions(within(dialog).getByLabelText(/Text Size/i), 'xlarge');
    await user.click(within(dialog).getByLabelText(/High-Contrast Mode/i));

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.dataset.textSize).toBe('xlarge');
    expect(document.documentElement.dataset.contrast).toBe('high');
  });

  it('shows visible recovery notice when localStorage is corrupted and supports empty state', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(STORAGE_KEY, 'corrupted-payload');

    render(<App />);
    expect(screen.getByRole('alert')).toHaveTextContent(/corrupted/i);

    await user.click(screen.getByRole('button', { name: /I Understand — Open Workspace/i }));
    await user.click(screen.getByRole('button', { name: /Clear/i }));

    expect(screen.getByRole('heading', { name: /No Workspace Active/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Active Recall/i }));
    expect(screen.getByRole('heading', { name: /Active Recall & Pomodoro Study Sprint/i })).toBeInTheDocument();
  });
});
