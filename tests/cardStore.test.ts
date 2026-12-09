import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MAX_OPEN_CARDS, type Card } from '../src/lib/schemas';
import {
  LEGACY_STORAGE_KEY_V1,
  STORAGE_KEY,
  WorkspaceProvider,
  clampCardLayout,
  createInitialPersistedState,
  createInitialWorkspaceState,
  createStateFromPersisted,
  describeCardForSpeech,
  loadPersistedState,
  savePersistedState,
  summarizeCardForAgent,
  useWorkspace,
  workspaceReducer,
} from '../src/store/workspaceStore';

function makeNoteCard(id: string, title: string, pinned = false): Card {
  return {
    id,
    type: 'note',
    title,
    layout: { x: 0.1, y: 0.2, z: 1, collapsed: false, pinned },
    content: { body: `Body for ${title}` },
  };
}

function makeStepsCard(id: string): Card {
  return {
    id,
    type: 'steps',
    title: 'Steps Card',
    layout: { x: 0.1, y: 0.2, z: 1, collapsed: false, pinned: false },
    content: {
      activeStepIndex: 0,
      steps: [
        { id: 's1', title: 'Step one', detail: 'First instruction', done: false },
        { id: 's2', title: 'Step two', detail: 'Second instruction', done: false },
      ],
    },
  };
}

function makeState() {
  const persisted = createInitialPersistedState();
  persisted.hasConsented = true;
  return createStateFromPersisted(persisted);
}

describe('cardStore reducer, layout clamping, cap of 8, and v2 persistence', () => {
  it('creates, closes, focuses, and undoes cards while keeping moves non-undoable', () => {
    let state = makeState();
    const note = makeNoteCard('n1', 'First Note');

    state = workspaceReducer(state, { type: 'CREATE_CARD', card: note });
    expect(state.cards).toHaveLength(1);
    expect(state.focusedCardId).toBe('n1');
    expect(state.undoStack).toHaveLength(1);

    // MOVE_CARD updates coordinates clamped, and does NOT push to undoStack
    state = workspaceReducer(state, { type: 'MOVE_CARD', id: 'n1', x: 0.4, y: 0.3 });
    expect(state.cards[0]?.layout.x).toBeCloseTo(0.4, 2);
    expect(state.undoStack).toHaveLength(1);

    // EDIT_NOTE is undoable
    state = workspaceReducer(state, { type: 'EDIT_NOTE', cardId: 'n1', body: 'Edited body' });
    expect(state.undoStack).toHaveLength(2);
    state = workspaceReducer(state, { type: 'UNDO' });
    expect(state.cards[0]?.type === 'note' ? state.cards[0].content.body : '').toBe('Body for First Note');

    // CLOSE_CARD is undoable
    state = workspaceReducer(state, { type: 'CLOSE_CARD', id: 'n1' });
    expect(state.cards).toHaveLength(0);
    state = workspaceReducer(state, { type: 'UNDO' });
    expect(state.cards).toHaveLength(1);
  });

  it('caps open cards at 8 by closing the oldest unpinned card', () => {
    let state = makeState();
    // Card 1 is pinned; Cards 2..8 are unpinned
    state = workspaceReducer(state, { type: 'CREATE_CARD', card: makeNoteCard('c1', 'Pinned 1', true) });
    for (let i = 2; i <= MAX_OPEN_CARDS; i += 1) {
      state = workspaceReducer(state, {
        type: 'CREATE_CARD',
        card: makeNoteCard(`c${String(i)}`, `Card ${String(i)}`, false),
      });
    }
    expect(state.cards).toHaveLength(MAX_OPEN_CARDS);

    // Creating a 9th card closes c2 (oldest unpinned), preserving c1 (pinned)
    state = workspaceReducer(state, { type: 'CREATE_CARD', card: makeNoteCard('c9', 'Card 9', false) });
    expect(state.cards).toHaveLength(MAX_OPEN_CARDS);
    expect(state.cards.some((c) => c.id === 'c1')).toBe(true);
    expect(state.cards.some((c) => c.id === 'c2')).toBe(false);
    expect(state.cards.some((c) => c.id === 'c9')).toBe(true);
  });

  it('clamps card layouts inside viewport bounds on move and resize', () => {
    const clamped = clampCardLayout({ x: 5, y: -2, z: 1, collapsed: false, pinned: false }, 1280, 720);
    expect(clamped.x).toBeLessThanOrEqual(0.92);
    expect(clamped.y).toBeGreaterThanOrEqual(0.08);

    let state = makeState();
    state = workspaceReducer(state, { type: 'CREATE_CARD', card: makeNoteCard('c1', 'Note') });
    state = workspaceReducer(state, { type: 'MOVE_CARD', id: 'c1', x: 2, y: 2 });
    expect(state.cards[0]?.layout.x).toBeLessThan(1);
    expect(state.cards[0]?.layout.y).toBeLessThan(1);

    state = workspaceReducer(state, { type: 'CLAMP_ALL_CARDS', viewportW: 375, viewportH: 667 });
    expect(state.cards[0]?.layout.x).toBeGreaterThanOrEqual(0.01);
  });

  it('handles NEXT, PREV, DONE, READ, TIMER, and LOCK_TOGGLE on focused cards', () => {
    let state = makeState();
    state = workspaceReducer(state, { type: 'CREATE_CARD', card: makeStepsCard('st-1') });

    state = workspaceReducer(state, { type: 'NEXT' });
    expect(state.cards[0]?.type === 'steps' ? state.cards[0].content.activeStepIndex : -1).toBe(1);

    state = workspaceReducer(state, { type: 'PREV' });
    expect(state.cards[0]?.type === 'steps' ? state.cards[0].content.activeStepIndex : -1).toBe(0);

    state = workspaceReducer(state, { type: 'DONE' });
    expect(state.cards[0]?.type === 'steps' ? state.cards[0].content.steps[0]?.done : false).toBe(true);

    state = workspaceReducer(state, { type: 'LOCK_TOGGLE' });
    expect(state.locked).toBe(true);
    const blocked = workspaceReducer(state, { type: 'PREV' });
    expect(blocked.cards[0]?.type === 'steps' ? blocked.cards[0].content.activeStepIndex : -1).toBe(1);
  });

  it('handles APPLY_AGENT_OPERATIONS, checklist, timers, snap/collapse/pin/reset, and speech summaries', () => {
    let state = makeState();

    state = workspaceReducer(state, {
      type: 'APPLY_AGENT_OPERATIONS',
      say: 'Created all four card types.',
      operations: [
        {
          op: 'create_steps',
          title: 'Cook Rice',
          steps: [
            { title: 'Rinse rice', detail: 'Rinse twice in cold water.' },
            { title: 'Boil water', detail: 'Bring pot to boil.', durationMin: 5 },
            { title: 'Simmer covered', detail: 'Simmer on low heat for 15 minutes.' },
          ],
        },
        { op: 'create_checklist', title: 'Ingredients', items: ['Rice', 'Water'] },
        { op: 'create_note', title: 'Tip', body: 'Let rest 5 minutes.' },
        { op: 'create_timer', title: 'Rest Timer', seconds: 30 },
      ],
    });
    expect(state.cards).toHaveLength(4);
    expect(state.lastAgentSay).toBe('Created all four card types.');

    const checklist = state.cards.find((c) => c.type === 'checklist');
    const note = state.cards.find((c) => c.type === 'note');
    const timer = state.cards.find((c) => c.type === 'timer');
    expect(checklist && note && timer).toBeTruthy();
    if (!checklist || !note || !timer) return;

    // Summaries and speech descriptions
    for (const c of state.cards) {
      expect(summarizeCardForAgent(c).length).toBeGreaterThan(0);
      expect(describeCardForSpeech(c).length).toBeGreaterThan(0);
    }

    // Checklist toggle + DONE on checklist
    const firstId = checklist.content.items[0]?.id ?? '';
    state = workspaceReducer(state, { type: 'TOGGLE_CHECK_ITEM', cardId: checklist.id, itemId: firstId });
    state = workspaceReducer(state, { type: 'DONE', cardId: checklist.id });

    // Timer start, sync countdown, finish announcement, pause, reset
    state = workspaceReducer(state, { type: 'TIMER_START', cardId: timer.id });
    const startedTimer = state.cards.find((c) => c.id === timer.id);
    const endAt = startedTimer?.type === 'timer' ? (startedTimer.content.endAtMs ?? Date.now()) : Date.now();
    state = workspaceReducer(state, { type: 'SYNC_TIMERS', nowMs: endAt - 10_000 });
    state = workspaceReducer(state, { type: 'SYNC_TIMERS', nowMs: endAt + 100 });
    expect(state.liveAnnouncement).toContain('Timer finished');
    state = workspaceReducer(state, { type: 'TIMER_PAUSE', cardId: timer.id });
    state = workspaceReducer(state, { type: 'TIMER_RESET', cardId: timer.id });

    // Snap, collapse, pin, focus, read, ask ai confirm/cancel, reset layout
    state = workspaceReducer(state, { type: 'SNAP_CARD', id: note.id, target: 'top-right' });
    state = workspaceReducer(state, { type: 'COLLAPSE_CARD', id: note.id });
    state = workspaceReducer(state, { type: 'PIN_CARD', id: note.id });
    state = workspaceReducer(state, { type: 'FOCUS_CARD', id: note.id });
    state = workspaceReducer(state, { type: 'READ', cardId: note.id });
    expect(state.liveAnnouncement).toContain('Tip');

    state = workspaceReducer(state, { type: 'ASK_AI', mode: 'explain' });
    state = workspaceReducer(state, { type: 'CONFIRM' });
    expect(state.confirmSignalCounter).toBe(1);
    state = workspaceReducer(state, { type: 'CANCEL' });
    expect(state.pendingAskAi).toBeNull();

    state = workspaceReducer(state, { type: 'SET_LANGUAGE', language: 'hi' });
    expect(state.language).toBe('hi');
    state = workspaceReducer(state, { type: 'RESET_LAYOUT' });
    state = workspaceReducer(state, { type: 'RESET_ALL' });
    expect(state.cards).toEqual([]);
  });

  it('discards corrupt data and version 1 localStorage with a notice', () => {
    window.localStorage.setItem(STORAGE_KEY, '{bad-json');
    const badJson = createInitialWorkspaceState(window.localStorage);
    expect(badJson.storageNotice).toMatch(/invalid json/i);
    expect(badJson.cards).toEqual([]);

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, workspace: {} }));
    const v1Result = loadPersistedState(window.localStorage);
    expect(v1Result.notice).toMatch(/version 1/i);
    expect(v1Result.persisted.version).toBe(2);

    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.setItem(LEGACY_STORAGE_KEY_V1, JSON.stringify({ version: 1 }));
    const legacyResult = loadPersistedState(window.localStorage);
    expect(legacyResult.notice).toMatch(/version 1/i);
    expect(window.localStorage.getItem(LEGACY_STORAGE_KEY_V1)).toBeNull();
  });

  it('persists v2 cards through WorkspaceProvider', () => {
    const initial = makeState();
    savePersistedState(initial, window.localStorage);

    function Harness() {
      const { state, dispatchAction } = useWorkspace();
      return React.createElement(
        'div',
        null,
        React.createElement('span', { 'data-testid': 'card-count' }, String(state.cards.length)),
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: () => {
              dispatchAction({ type: 'CREATE_CARD', card: makeNoteCard('n-test', 'Saved') }, 'touch');
            },
          },
          'Add',
        ),
      );
    }

    render(
      React.createElement(WorkspaceProvider, {
        initialStorage: window.localStorage,
        children: React.createElement(Harness),
      }),
    );

    expect(screen.getByTestId('card-count')).toHaveTextContent('0');
    act(() => {
      screen.getByRole('button', { name: 'Add' }).click();
    });
    expect(screen.getByTestId('card-count')).toHaveTextContent('1');

    const stored = loadPersistedState(window.localStorage);
    expect(stored.persisted.version).toBe(2);
    expect(stored.persisted.cards).toHaveLength(1);
  });

  it('debounces MOVE_CARD persistence writes and flushes on unmount/pagehide', () => {
    function MoveHarness() {
      const { state, dispatchAction } = useWorkspace();
      return React.createElement(
        'div',
        null,
        React.createElement('span', { 'data-testid': 'card-x' }, String(state.cards[0]?.layout.x ?? 0)),
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: () => {
              dispatchAction({ type: 'CREATE_CARD', card: makeNoteCard('m1', 'Movable') }, 'touch');
            },
          },
          'Create',
        ),
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: () => {
              dispatchAction({ type: 'MOVE_CARD', id: 'm1', x: 0.45, y: 0.35 }, 'touch');
            },
          },
          'Move',
        ),
      );
    }

    const { unmount } = render(
      React.createElement(WorkspaceProvider, {
        initialStorage: window.localStorage,
        children: React.createElement(MoveHarness),
      }),
    );

    act(() => {
      screen.getByRole('button', { name: 'Create' }).click();
    });
    const afterCreate = loadPersistedState(window.localStorage);
    expect(afterCreate.persisted.cards[0]?.layout.x).toBeCloseTo(0.1, 2);

    // MOVE_CARD is debounced rather than writing synchronously on every frame
    act(() => {
      screen.getByRole('button', { name: 'Move' }).click();
    });
    expect(loadPersistedState(window.localStorage).persisted.cards[0]?.layout.x).toBeCloseTo(0.1, 2);

    // Unmount flushes pending debounced write cleanly
    unmount();
    expect(loadPersistedState(window.localStorage).persisted.cards[0]?.layout.x).toBeCloseTo(0.45, 2);
  });
});
