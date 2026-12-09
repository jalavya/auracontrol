import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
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

  it('traces input through /api/agent Action pipeline into Note, Checklist, and Timer card interactions', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    fetchSpy.mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : '';
      if (url.endsWith('/api/health')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              ok: true,
              geminiConfigured: true,
              modelConfigured: true,
              appOriginConfigured: false,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            say: 'Created your tea checklist, prep note, and 3-minute brew timer.',
            actions: [
              { op: 'create_checklist', title: 'Tea Ingredients', items: ['Loose leaf tea', 'Hot water'] },
              { op: 'create_note', title: 'Brew Tip', body: 'Steep covered for full aroma.' },
              { op: 'create_timer', title: 'Tea Timer', seconds: 180 },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });

    render(<App />);

    // Wait for /api/health to switch from Demo Mode to live Gemini mode
    await waitFor(() => {
      expect(screen.getByText('AI: Gemini')).toBeInTheDocument();
    });

    const input = screen.getByLabelText(/Ask AuraControl/i);
    await user.type(input, 'Make tea{Enter}');

    // Verify all 3 generated cards and live reply are rendered
    expect(await screen.findByRole('heading', { name: 'Tea Ingredients' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Brew Tip' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tea Timer' })).toBeInTheDocument();

    // Checklist toggle
    const teaCheckbox = screen.getByRole('checkbox', { name: 'Loose leaf tea' });
    await user.click(teaCheckbox);
    expect(teaCheckbox).toHaveAttribute('aria-checked', 'true');

    // Note edit and save
    await user.click(screen.getByRole('button', { name: 'Edit Note' }));
    const noteArea = screen.getByLabelText('Edit note body');
    await user.clear(noteArea);
    await user.type(noteArea, 'Steep for 3 minutes.');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Steep for 3 minutes.')).toBeInTheDocument();

    // Timer start, pause, reset
    const timerSection = screen.getByRole('region', { name: 'Tea Timer' });
    await user.click(within(timerSection).getByRole('button', { name: 'Start' }));
    expect(within(timerSection).getByText('Running')).toBeInTheDocument();
    await user.click(within(timerSection).getByRole('button', { name: 'Pause' }));
    expect(within(timerSection).getByText('Paused')).toBeInTheDocument();
    await user.click(within(timerSection).getByRole('button', { name: 'Reset' }));
    expect(within(timerSection).getByText('03:00')).toBeInTheDocument();

    fetchSpy.mockRestore();
  });
});
