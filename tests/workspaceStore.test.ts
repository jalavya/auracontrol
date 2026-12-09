import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MAX_UNDO_STACK_SIZE } from '../src/lib/schemas';
import { SAMPLE_WORKSPACES } from '../src/lib/sampleWorkspaces';
import {
  STORAGE_KEY,
  WorkspaceProvider,
  createInitialPersistedState,
  createInitialWorkspaceState,
  createStateFromPersisted,
  loadPersistedState,
  savePersistedState,
  useWorkspace,
  workspaceReducer,
} from '../src/store/workspaceStore';

function createConsentedState() {
  const persisted = createInitialPersistedState();
  persisted.hasConsented = true;
  return createStateFromPersisted(persisted);
}

describe('workspaceStore reducer and persistence', () => {
  it('navigates steps with NEXT, PREV, and SELECT_STEP within bounds', () => {
    let state = createConsentedState();
    expect(state.activeStepIndex).toBe(0);

    state = workspaceReducer(state, { type: 'PREV' });
    expect(state.activeStepIndex).toBe(0);

    state = workspaceReducer(state, { type: 'NEXT' });
    expect(state.activeStepIndex).toBe(1);

    state = workspaceReducer(state, { type: 'PREV' });
    expect(state.activeStepIndex).toBe(0);

    const lastIdx = (state.workspace?.steps.length ?? 1) - 1;
    state = workspaceReducer(state, { type: 'SELECT_STEP', index: lastIdx });
    expect(state.activeStepIndex).toBe(lastIdx);

    state = workspaceReducer(state, { type: 'NEXT' });
    expect(state.activeStepIndex).toBe(lastIdx);
  });

  it('marks steps DONE, pushes onto undoStack, and restores on UNDO', () => {
    let state = createConsentedState();
    const firstStepId = state.workspace?.steps[0]?.id ?? '';

    state = workspaceReducer(state, { type: 'DONE' });
    expect(state.completedStepIds).toEqual([firstStepId]);
    expect(state.activeStepIndex).toBe(1);
    expect(state.undoStack).toHaveLength(1);
    expect(state.undoStack[0]?.kind).toBe('DONE');

    state = workspaceReducer(state, { type: 'UNDO' });
    expect(state.completedStepIds).toEqual([]);
    expect(state.activeStepIndex).toBe(0);
    expect(state.undoStack).toHaveLength(0);
  });

  it('supports EDIT_STEP with validation and reverts via UNDO', () => {
    let state = createConsentedState();
    const step = state.workspace?.steps[0];
    expect(step).toBeDefined();
    if (!step) return;

    const invalidState = workspaceReducer(state, {
      type: 'EDIT_STEP',
      id: step.id,
      field: 'title',
      value: ' ',
    });
    expect(invalidState.errorMessage).toBeTruthy();
    expect(invalidState.undoStack).toHaveLength(0);

    state = workspaceReducer(state, {
      type: 'EDIT_STEP',
      id: step.id,
      field: 'title',
      value: 'Updated first step title',
    });
    expect(state.edits[step.id]?.title).toBe('Updated first step title');
    expect(state.undoStack).toHaveLength(1);

    state = workspaceReducer(state, {
      type: 'EDIT_STEP',
      id: step.id,
      field: 'detail',
      value: 'Updated instructions for testing undo behavior.',
    });
    expect(state.edits[step.id]?.detail).toBe('Updated instructions for testing undo behavior.');
    expect(state.undoStack).toHaveLength(2);

    state = workspaceReducer(state, { type: 'UNDO' });
    expect(state.edits[step.id]?.detail).toBeUndefined();
    expect(state.edits[step.id]?.title).toBe('Updated first step title');

    state = workspaceReducer(state, { type: 'UNDO' });
    expect(state.edits[step.id]).toBeUndefined();
  });

  it('caps the undo stack at 50 entries across DONE and EDIT_STEP', () => {
    let state = createConsentedState();
    const stepId = state.workspace?.steps[0]?.id ?? '';

    state = workspaceReducer(state, { type: 'DONE' });
    for (let i = 1; i <= 55; i += 1) {
      state = workspaceReducer(state, {
        type: 'EDIT_STEP',
        id: stepId,
        field: 'title',
        value: `Edited title #${String(i)}`,
      });
    }

    expect(state.undoStack).toHaveLength(MAX_UNDO_STACK_SIZE);
    expect(state.undoStack.every((entry) => entry.kind === 'EDIT_STEP')).toBe(true);
    const oldestRemaining = state.undoStack[0];
    expect(oldestRemaining?.kind).toBe('EDIT_STEP');
    if (oldestRemaining?.kind === 'EDIT_STEP') {
      expect(oldestRemaining.previousValue).toBe('Edited title #5');
    }
  });

  it('blocks navigation, completion, edits, undo, and timer when LOCK_TOGGLE is active', () => {
    let state = createConsentedState();
    const stepId = state.workspace?.steps[0]?.id ?? '';

    state = workspaceReducer(state, { type: 'LOCK_TOGGLE' });
    expect(state.locked).toBe(true);

    const afterNext = workspaceReducer(state, { type: 'NEXT' });
    expect(afterNext.activeStepIndex).toBe(0);

    const afterDone = workspaceReducer(afterNext, { type: 'DONE' });
    expect(afterDone.completedStepIds).toEqual([]);

    const afterEdit = workspaceReducer(afterDone, {
      type: 'EDIT_STEP',
      id: stepId,
      field: 'title',
      value: 'Blocked edit',
    });
    expect(afterEdit.edits[stepId]).toBeUndefined();

    const afterTimer = workspaceReducer(afterEdit, { type: 'SET_TIMER', seconds: 30 });
    expect(afterTimer.timerSecondsRemaining).toBeNull();

    const afterRead = workspaceReducer(afterTimer, { type: 'READ' });
    expect(afterRead.liveAnnouncement).toContain('Step 1:');

    const unlocked = workspaceReducer(afterRead, { type: 'LOCK_TOGGLE' });
    expect(unlocked.locked).toBe(false);
  });

  it('handles ASK_AI confirmation flow, timers, listening, and workspace lifecycle actions', () => {
    let state = createConsentedState();

    state = workspaceReducer(state, { type: 'LISTEN_TOGGLE' });
    expect(state.isListening).toBe(true);
    expect(state.inputMode).toBe('voice');

    state = workspaceReducer(state, { type: 'ASK_AI', mode: 'summarize' });
    expect(state.pendingAskAi).toEqual({ mode: 'summarize' });

    state = workspaceReducer(state, { type: 'CONFIRM' });
    expect(state.confirmSignalCounter).toBe(1);

    state = workspaceReducer(state, { type: 'CANCEL' });
    expect(state.pendingAskAi).toBeNull();

    state = workspaceReducer(state, { type: 'USE_OFFLINE_ASSIST', mode: 'summarize' });
    expect(state.aiResponse?.isDemoOffline).toBe(true);

    state = workspaceReducer(state, { type: 'SET_TIMER', seconds: 10 });
    expect(state.timerSecondsRemaining).toBe(10);
    expect(state.timerRunning).toBe(true);

    state = workspaceReducer(state, { type: 'TICK_TIMER' });
    expect(state.timerSecondsRemaining).toBe(9);

    state = workspaceReducer(state, { type: 'TOGGLE_TIMER_RUNNING' });
    expect(state.timerRunning).toBe(false);

    state = workspaceReducer(state, { type: 'CLEAR_TIMER' });
    expect(state.timerSecondsRemaining).toBeNull();

    state = workspaceReducer(state, { type: 'CLEAR_WORKSPACE' });
    expect(state.workspace).toBeNull();

    const sample = SAMPLE_WORKSPACES[1];
    expect(sample).toBeDefined();
    if (sample) {
      state = workspaceReducer(state, { type: 'LOAD_SAMPLE', sampleId: sample.id });
      expect(state.workspace?.id).toBe(sample.id);
    }
  });

  it('recovers gracefully from corrupted localStorage and sets a visible notice', () => {
    window.localStorage.setItem(STORAGE_KEY, '{not-valid-json');
    const badJsonState = createInitialWorkspaceState(window.localStorage);
    expect(badJsonState.storageNotice).toMatch(/corrupted/i);
    expect(badJsonState.workspace?.id).toBe(SAMPLE_WORKSPACES[0]?.id);

    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 99, bogus: true }),
    );
    const badSchemaResult = loadPersistedState(window.localStorage);
    expect(badSchemaResult.corrupted).toBe(true);
    expect(badSchemaResult.persisted.version).toBe(1);
  });

  it('persists and resets state through WorkspaceProvider', () => {
    const initial = createConsentedState();
    savePersistedState(initial, window.localStorage);

    function Harness() {
      const { state, dispatchAction, dispatchSystem } = useWorkspace();
      return React.createElement(
        'div',
        null,
        React.createElement('span', { 'data-testid': 'step-idx' }, String(state.activeStepIndex)),
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: () => {
              dispatchAction({ type: 'NEXT' }, 'touch');
            },
          },
          'Next',
        ),
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: () => {
              dispatchSystem({ type: 'RESET_ALL' });
            },
          },
          'Reset',
        ),
      );
    }

    render(
      React.createElement(WorkspaceProvider, {
        initialStorage: window.localStorage,
        children: React.createElement(Harness),
      }),
    );

    expect(screen.getByTestId('step-idx')).toHaveTextContent('0');

    act(() => {
      screen.getByRole('button', { name: 'Next' }).click();
    });
    expect(screen.getByTestId('step-idx')).toHaveTextContent('1');

    const stored = loadPersistedState(window.localStorage);
    expect(stored.corrupted).toBe(false);
    expect(stored.persisted.activeStepIndex).toBe(1);

    act(() => {
      screen.getByRole('button', { name: 'Reset' }).click();
    });
    expect(screen.getByTestId('step-idx')).toHaveTextContent('0');
  });
});
