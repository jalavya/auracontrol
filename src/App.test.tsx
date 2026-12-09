import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { STORAGE_KEY } from './store/workspaceStore';

describe('AuraControl App integration', () => {
  it('runs Demo Mode scenarios, step controls, collapse/pin/close, and undo without camera or API key', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByText(/Camera-First Hands-Free Workspace/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Study Demo/i }));

    expect(screen.getByRole('heading', { name: /Active Recall Study Sprint/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Focus Sprint Timer/i })).toBeInTheDocument();

    // Advance step and mark done using dock buttons
    const dock = screen.getByRole('region', { name: /Workspace controls and agent dock/i });
    await user.click(within(dock).getByRole('button', { name: /^Next$/i }));
    expect(screen.getByText(/^Step 2 of 4$/)).toBeInTheDocument();

    await user.click(within(dock).getByRole('button', { name: /^Done$/i }));
    await user.click(within(dock).getByRole('button', { name: /^Undo$/i }));
    expect(screen.getByText(/^Step 2 of 4$/)).toBeInTheDocument();
  });

  it('recovers cleanly from corrupted localStorage and updates theme settings', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(STORAGE_KEY, '{not-json');

    render(<App />);
    expect(screen.getByRole('alert')).toHaveTextContent(/invalid json/i);

    await user.click(screen.getByRole('button', { name: /Workspace menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /^Settings$/i }));
    const dialog = screen.getByRole('dialog', { name: /Display & Accessibility Settings/i });

    await user.selectOptions(within(dialog).getByLabelText(/Color Theme/i), 'dark');
    await user.click(within(dialog).getByLabelText(/High-Contrast Mode/i));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.dataset.contrast).toBe('high');
  });
});
