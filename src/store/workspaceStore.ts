import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer } from 'react';
import {
  createActionDispatcher,
  type Action,
  type ActionDispatcher,
  type InputSource,
  type SnapTarget,
} from '../lib/actions';
import {
  MAX_RECENT_TURNS,
  MAX_RECENT_TURN_LENGTH,
  type AgentLang,
  type AgentOperation,
  type AgentTurn,
} from '../lib/agentSchema';
import {
  MAX_OPEN_CARDS,
  MAX_UNDO_STACK_SIZE,
  PERSISTED_STATE_VERSION,
  PersistedWorkspaceStateSchema,
  type Card,
  type CardLayout,
  type PersistedWorkspaceState,
  type Preferences,
  type UndoSnapshot,
} from '../lib/schemas';

export const STORAGE_KEY = 'auracontrol.workspace.v2';
export const LEGACY_STORAGE_KEY_V1 = 'auracontrol.workspace.v1';

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'system',
  highContrast: false,
  textSize: 'standard',
  reducedMotion: false,
  singleKeyShortcuts: true,
  showHandLines: true,
};

export interface WorkspaceState {
  hasConsented: boolean;
  cards: Card[];
  focusedCardId: string | null;
  undoStack: UndoSnapshot[];
  locked: boolean;
  language: AgentLang;
  isListening: boolean;
  preferences: Preferences;
  recentTurns: AgentTurn[];
  pendingAskAi: { mode: 'explain' | 'summarize' | 'clarify'; cardId: string | null } | null;
  confirmSignalCounter: number;
  liveAnnouncement: string;
  lastAgentSay: string | null;
  storageNotice: string | null;
  lastActionSource: InputSource | null;
  focusRequestCounter: number;
  moveModeCardId: string | null;
  isDemoMode: boolean;
}

export type WorkspaceSystemAction =
  | { type: 'ACCEPT_CONSENT' }
  | { type: 'DISMISS_STORAGE_NOTICE' }
  | { type: 'UPDATE_PREFERENCES'; patch: Partial<Preferences> }
  | { type: 'SET_LANGUAGE'; language: AgentLang }
  | { type: 'SET_DEMO_MODE'; isDemoMode: boolean }
  | { type: 'RESET_ALL' }
  | { type: 'SET_LISTENING'; listening: boolean; announcement?: string }
  | { type: 'ANNOUNCE'; message: string }
  | { type: 'SET_MOVE_MODE'; cardId: string | null }
  | { type: 'RECORD_TURN'; turn: AgentTurn }
  | { type: 'SYNC_TIMERS'; nowMs: number }
  | { type: 'CLAMP_ALL_CARDS'; viewportW: number; viewportH: number }
  | { type: 'RECORD_ACTION_SOURCE'; source: InputSource };

export type StoreAction = Action | WorkspaceSystemAction;

const DEFAULT_CARD_POSITIONS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 0.04, y: 0.14 },
  { x: 0.36, y: 0.14 },
  { x: 0.68, y: 0.14 },
  { x: 0.04, y: 0.48 },
  { x: 0.36, y: 0.48 },
  { x: 0.68, y: 0.48 },
  { x: 0.2, y: 0.28 },
  { x: 0.52, y: 0.28 },
];

export function clampFraction(value: number, min = 0.01, max = 0.92): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function clampCardLayout(
  layout: CardLayout,
  viewportW = 1280,
  viewportH = 720,
  cardW = 340,
  cardH = 260,
): CardLayout {
  const safeW = Math.max(320, viewportW);
  const safeH = Math.max(320, viewportH);
  const maxX = Math.max(0.02, 1 - Math.min(cardW, safeW * 0.92) / safeW);
  const maxY = Math.max(0.08, 1 - Math.min(cardH, safeH * 0.5) / safeH);
  return {
    ...layout,
    x: clampFraction(layout.x, 0.01, maxX),
    y: clampFraction(layout.y, 0.08, maxY),
  };
}

export function getSnapCoordinates(target: SnapTarget): { x: number; y: number } {
  switch (target) {
    case 'top-left':
      return { x: 0.03, y: 0.12 };
    case 'top-right':
      return { x: 0.68, y: 0.12 };
    case 'bottom-left':
      return { x: 0.03, y: 0.52 };
    case 'bottom-right':
      return { x: 0.68, y: 0.52 };
    case 'center':
      return { x: 0.34, y: 0.26 };
  }
}

export function createInitialPersistedState(): PersistedWorkspaceState {
  return {
    version: PERSISTED_STATE_VERSION,
    hasConsented: false,
    cards: [],
    focusedCardId: null,
    undoStack: [],
    locked: false,
    language: 'en',
    preferences: { ...DEFAULT_PREFERENCES },
    recentTurns: [],
  };
}

export function createStateFromPersisted(
  persisted: PersistedWorkspaceState,
  storageNotice: string | null = null,
): WorkspaceState {
  return {
    hasConsented: persisted.hasConsented,
    cards: persisted.cards.map((card) => ({
      ...card,
      layout: clampCardLayout(card.layout),
    })),
    focusedCardId: persisted.focusedCardId,
    undoStack: persisted.undoStack,
    locked: persisted.locked,
    language: persisted.language,
    isListening: false,
    preferences: { ...persisted.preferences },
    recentTurns: persisted.recentTurns,
    pendingAskAi: null,
    confirmSignalCounter: 0,
    liveAnnouncement: '',
    lastAgentSay: null,
    storageNotice,
    lastActionSource: null,
    focusRequestCounter: 0,
    moveModeCardId: null,
    isDemoMode: true,
  };
}

export interface LoadStorageResult {
  persisted: PersistedWorkspaceState;
  notice: string | null;
}

export function loadPersistedState(storage?: Storage): LoadStorageResult {
  const targetStorage = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!targetStorage) {
    return { persisted: createInitialPersistedState(), notice: null };
  }

  let v1Present = false;
  try {
    if (targetStorage.getItem(LEGACY_STORAGE_KEY_V1) !== null) {
      v1Present = true;
      targetStorage.removeItem(LEGACY_STORAGE_KEY_V1);
    }
  } catch {
    // Ignore storage access errors safely.
  }

  let raw: string | null = null;
  try {
    raw = targetStorage.getItem(STORAGE_KEY);
  } catch {
    return {
      persisted: createInitialPersistedState(),
      notice: 'Saved workspace storage could not be read and was reset to safe defaults.',
    };
  }

  if (raw === null) {
    return {
      persisted: createInitialPersistedState(),
      notice: v1Present
        ? 'Legacy version 1 workspace data was discarded for the new card layout.'
        : null,
    };
  }

  try {
    const parsedJson: unknown = JSON.parse(raw);
    if (
      typeof parsedJson === 'object' &&
      parsedJson !== null &&
      'version' in parsedJson &&
      (parsedJson as { version?: unknown }).version === 1
    ) {
      return {
        persisted: createInitialPersistedState(),
        notice: 'Version 1 workspace data was discarded after upgrading to version 2 cards.',
      };
    }

    const result = PersistedWorkspaceStateSchema.safeParse(parsedJson);
    if (!result.success) {
      return {
        persisted: createInitialPersistedState(),
        notice: 'Saved workspace data was invalid or corrupted and has been reset to defaults.',
      };
    }

    return {
      persisted: result.data,
      notice: v1Present
        ? 'Legacy version 1 workspace data was discarded for the new card layout.'
        : null,
    };
  } catch {
    return {
      persisted: createInitialPersistedState(),
      notice: 'Saved workspace data was invalid JSON and has been reset to defaults.',
    };
  }
}

export function savePersistedState(state: WorkspaceState, storage?: Storage): void {
  const targetStorage = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!targetStorage) {
    return;
  }

  const payload: PersistedWorkspaceState = {
    version: PERSISTED_STATE_VERSION,
    hasConsented: state.hasConsented,
    cards: state.cards.slice(-MAX_OPEN_CARDS),
    focusedCardId: state.focusedCardId,
    undoStack: state.undoStack.slice(-MAX_UNDO_STACK_SIZE),
    locked: state.locked,
    language: state.language,
    preferences: state.preferences,
    recentTurns: state.recentTurns.slice(-MAX_RECENT_TURNS),
  };

  try {
    targetStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota/private-mode errors safely.
  }
}

export function clearPersistedState(storage?: Storage): void {
  const targetStorage = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!targetStorage) {
    return;
  }
  try {
    targetStorage.removeItem(STORAGE_KEY);
    targetStorage.removeItem(LEGACY_STORAGE_KEY_V1);
  } catch {
    // Ignore storage removal errors safely.
  }
}

export function createInitialWorkspaceState(storage?: Storage): WorkspaceState {
  const { persisted, notice } = loadPersistedState(storage);
  return createStateFromPersisted(persisted, notice);
}

function pushUndoSnapshot(state: WorkspaceState): UndoSnapshot[] {
  const snapshot: UndoSnapshot = {
    cards: state.cards,
    focusedCardId: state.focusedCardId,
  };
  const next = [...state.undoStack, snapshot];
  if (next.length > MAX_UNDO_STACK_SIZE) {
    return next.slice(next.length - MAX_UNDO_STACK_SIZE);
  }
  return next;
}

function highestZIndex(cards: readonly Card[]): number {
  let max = 0;
  for (const card of cards) {
    if (card.layout.z > max) max = card.layout.z;
  }
  return max;
}

function nextCardSlot(existingCount: number, isPhone: boolean): CardLayout {
  if (isPhone) {
    const slot = existingCount % 6;
    return {
      x: 0.04,
      y: clampFraction(0.11 + slot * 0.08),
      z: existingCount + 1,
      collapsed: existingCount > 0,
      pinned: false,
    };
  }
  const slot = DEFAULT_CARD_POSITIONS[existingCount % DEFAULT_CARD_POSITIONS.length] ?? {
    x: 0.08,
    y: 0.16,
  };
  return {
    x: slot.x,
    y: slot.y,
    z: existingCount + 1,
    collapsed: false,
    pinned: false,
  };
}

function isPhoneViewport(): boolean {
  return typeof window !== 'undefined' && window.innerWidth < 640;
}

function insertCardWithCap(cards: readonly Card[], newCard: Card): Card[] {
  const next = [...cards];
  while (next.length >= MAX_OPEN_CARDS) {
    const unpinnedIdx = next.findIndex((card) => !card.layout.pinned);
    if (unpinnedIdx !== -1) {
      next.splice(unpinnedIdx, 1);
    } else {
      next.shift();
    }
  }
  next.push({
    ...newCard,
    layout: clampCardLayout({
      ...newCard.layout,
      z: Math.max(newCard.layout.z, highestZIndex(next) + 1),
    }),
  });
  return next;
}

function createId(prefix: string, seed: number): string {
  return `${prefix}-${Date.now().toString(36)}-${String(seed)}`;
}

function materializeAgentOperation(
  op: AgentOperation,
  existingCards: readonly Card[],
  seed: number,
  isPhone: boolean,
): Card | null {
  const layout = nextCardSlot(existingCards.length, isPhone);
  layout.z = highestZIndex(existingCards) + 1;

  switch (op.op) {
    case 'create_steps':
      return {
        id: createId('steps', seed),
        type: 'steps',
        title: op.title,
        layout,
        content: {
          activeStepIndex: 0,
          steps: op.steps.map((s, idx) => ({
            id: `s-${String(seed)}-${String(idx + 1)}`,
            title: s.title,
            detail: s.detail,
            ...(s.durationMin !== undefined ? { durationMin: s.durationMin } : {}),
            done: false,
          })),
        },
      };
    case 'create_checklist':
      return {
        id: createId('check', seed),
        type: 'checklist',
        title: op.title,
        layout,
        content: {
          items: op.items.map((text, idx) => ({
            id: `c-${String(seed)}-${String(idx + 1)}`,
            text,
            done: false,
          })),
        },
      };
    case 'create_note':
      return {
        id: createId('note', seed),
        type: 'note',
        title: op.title,
        layout,
        content: {
          body: op.body,
        },
      };
    case 'create_timer':
      return {
        id: createId('timer', seed),
        type: 'timer',
        title: op.title,
        layout,
        content: {
          totalSeconds: op.seconds,
          remainingSeconds: op.seconds,
          running: false,
          endAtMs: null,
        },
      };
    default:
      return null;
  }
}

export function summarizeCardForAgent(card: Card): string {
  switch (card.type) {
    case 'steps': {
      const idx = card.content.activeStepIndex;
      const step = card.content.steps[idx];
      const doneCount = card.content.steps.filter((s) => s.done).length;
      return `${String(doneCount)}/${String(card.content.steps.length)} done; active step ${String(idx + 1)}: ${step?.title ?? ''}`.slice(
        0,
        200,
      );
    }
    case 'checklist': {
      const doneCount = card.content.items.filter((i) => i.done).length;
      return `${String(doneCount)}/${String(card.content.items.length)} items checked`.slice(0, 200);
    }
    case 'note':
      return card.content.body.slice(0, 200);
    case 'timer':
      return `${String(card.content.remainingSeconds)}s remaining (${card.content.running ? 'running' : 'paused'})`.slice(
        0,
        200,
      );
  }
}

export function describeCardForSpeech(card: Card): string {
  switch (card.type) {
    case 'steps': {
      const idx = card.content.activeStepIndex;
      const step = card.content.steps[idx];
      if (!step) return `${card.title}.`;
      return `${card.title}, step ${String(idx + 1)} of ${String(card.content.steps.length)}: ${step.title}. ${step.detail}`;
    }
    case 'checklist': {
      const pending = card.content.items.filter((i) => !i.done).map((i) => i.text);
      return pending.length > 0
        ? `${card.title}. Remaining items: ${pending.join(', ')}.`
        : `${card.title}. All checklist items are complete.`;
    }
    case 'note':
      return `${card.title}. ${card.content.body}`;
    case 'timer':
      return `${card.title}. ${String(card.content.remainingSeconds)} seconds remaining.`;
  }
}

function getTargetCard(state: WorkspaceState, cardId?: string): Card | null {
  const id = cardId ?? state.focusedCardId ?? state.cards[state.cards.length - 1]?.id ?? null;
  if (!id) return null;
  return state.cards.find((c) => c.id === id) ?? null;
}

export function workspaceReducer(state: WorkspaceState, action: StoreAction): WorkspaceState {
  switch (action.type) {
    case 'RECORD_ACTION_SOURCE':
      return {
        ...state,
        lastActionSource: action.source,
      };

    case 'ACCEPT_CONSENT':
      return {
        ...state,
        hasConsented: true,
        liveAnnouncement: 'Workspace ready.',
      };

    case 'DISMISS_STORAGE_NOTICE':
      return {
        ...state,
        storageNotice: null,
      };

    case 'UPDATE_PREFERENCES':
      return {
        ...state,
        preferences: {
          ...state.preferences,
          ...action.patch,
        },
        liveAnnouncement: 'Preferences updated.',
      };

    case 'SET_LANGUAGE':
      return {
        ...state,
        language: action.language,
        liveAnnouncement: action.language === 'hi' ? 'Language set to Hindi.' : 'Language set to English.',
      };

    case 'SET_DEMO_MODE':
      return {
        ...state,
        isDemoMode: action.isDemoMode,
      };

    case 'RESET_ALL': {
      const fresh = createStateFromPersisted(createInitialPersistedState(), null);
      return {
        ...fresh,
        hasConsented: state.hasConsented,
        liveAnnouncement: 'All cards and preferences reset.',
      };
    }

    case 'SET_LISTENING':
      return {
        ...state,
        isListening: action.listening,
        liveAnnouncement: action.announcement ?? state.liveAnnouncement,
      };

    case 'ANNOUNCE':
      return {
        ...state,
        liveAnnouncement: action.message,
      };

    case 'SET_MOVE_MODE':
      return {
        ...state,
        moveModeCardId: action.cardId,
        liveAnnouncement: action.cardId
          ? 'Move mode active. Use arrow keys to move card, Shift plus arrow for larger steps, Enter or Escape to finish.'
          : 'Exited move mode.',
      };

    case 'RECORD_TURN': {
      const text = action.turn.text.trim().slice(0, MAX_RECENT_TURN_LENGTH);
      if (!text) return state;
      const entry: AgentTurn = { role: action.turn.role, text };
      const nextTurns: AgentTurn[] = [...state.recentTurns, entry].slice(-MAX_RECENT_TURNS);
      return {
        ...state,
        recentTurns: nextTurns,
      };
    }

    case 'LISTEN_TOGGLE': {
      const nextListening = !state.isListening;
      return {
        ...state,
        isListening: nextListening,
        liveAnnouncement: nextListening ? 'Voice listening enabled.' : 'Voice listening turned off.',
      };
    }

    case 'LOCK_TOGGLE': {
      const nextLocked = !state.locked;
      return {
        ...state,
        locked: nextLocked,
        moveModeCardId: nextLocked ? null : state.moveModeCardId,
        liveAnnouncement: nextLocked ? 'Controls locked.' : 'Controls unlocked.',
      };
    }

    case 'CREATE_CARD': {
      if (state.locked) {
        return { ...state, liveAnnouncement: 'Controls are locked.' };
      }
      const nextUndo = pushUndoSnapshot(state);
      const nextCards = insertCardWithCap(state.cards, action.card);
      return {
        ...state,
        cards: nextCards,
        focusedCardId: action.card.id,
        undoStack: nextUndo,
        liveAnnouncement: `Created ${action.card.type} card: ${action.card.title}.`,
        focusRequestCounter: state.focusRequestCounter + 1,
      };
    }

    case 'CLOSE_CARD': {
      if (state.locked) {
        return { ...state, liveAnnouncement: 'Controls are locked.' };
      }
      const target = state.cards.find((c) => c.id === action.id);
      if (!target) return state;
      const nextUndo = pushUndoSnapshot(state);
      const nextCards = state.cards.filter((c) => c.id !== action.id);
      const nextFocused =
        state.focusedCardId === action.id
          ? (nextCards[nextCards.length - 1]?.id ?? null)
          : state.focusedCardId;
      return {
        ...state,
        cards: nextCards,
        focusedCardId: nextFocused,
        moveModeCardId: state.moveModeCardId === action.id ? null : state.moveModeCardId,
        undoStack: nextUndo,
        liveAnnouncement: `Closed card: ${target.title}.`,
      };
    }

    case 'FOCUS_CARD': {
      const exists = state.cards.some((c) => c.id === action.id);
      if (!exists) return state;
      const topZ = highestZIndex(state.cards);
      return {
        ...state,
        focusedCardId: action.id,
        cards: state.cards.map((c) =>
          c.id === action.id
            ? { ...c, layout: { ...c.layout, z: topZ + 1, collapsed: false } }
            : c,
        ),
        focusRequestCounter: state.focusRequestCounter + 1,
      };
    }

    case 'MOVE_CARD': {
      if (state.locked) return state;
      return {
        ...state,
        cards: state.cards.map((c) =>
          c.id === action.id
            ? {
                ...c,
                layout: clampCardLayout({
                  ...c.layout,
                  x: action.x,
                  y: action.y,
                }),
              }
            : c,
        ),
      };
    }

    case 'SNAP_CARD': {
      if (state.locked) return state;
      const coords = getSnapCoordinates(action.target);
      return {
        ...state,
        cards: state.cards.map((c) =>
          c.id === action.id
            ? {
                ...c,
                layout: clampCardLayout({
                  ...c.layout,
                  x: coords.x,
                  y: coords.y,
                }),
              }
            : c,
        ),
        liveAnnouncement: `Moved card to ${action.target}.`,
      };
    }

    case 'COLLAPSE_CARD':
      return {
        ...state,
        cards: state.cards.map((c) =>
          c.id === action.id
            ? {
                ...c,
                layout: {
                  ...c.layout,
                  collapsed: action.collapsed ?? !c.layout.collapsed,
                },
              }
            : c,
        ),
      };

    case 'PIN_CARD':
      return {
        ...state,
        cards: state.cards.map((c) =>
          c.id === action.id
            ? {
                ...c,
                layout: {
                  ...c.layout,
                  pinned: action.pinned ?? !c.layout.pinned,
                },
              }
            : c,
        ),
      };

    case 'RESET_LAYOUT': {
      const isPhone = isPhoneViewport();
      return {
        ...state,
        moveModeCardId: null,
        cards: state.cards.map((card, index) => ({
          ...card,
          layout: {
            ...nextCardSlot(index, isPhone),
            pinned: card.layout.pinned,
          },
        })),
        liveAnnouncement: 'Card layout reset.',
      };
    }

    case 'CLAMP_ALL_CARDS':
      return {
        ...state,
        cards: state.cards.map((card) => ({
          ...card,
          layout: clampCardLayout(card.layout, action.viewportW, action.viewportH),
        })),
      };

    case 'NEXT': {
      if (state.locked) {
        return { ...state, liveAnnouncement: 'Controls are locked.' };
      }
      const target = getTargetCard(state, action.cardId);
      if (!target || target.type !== 'steps') return state;
      const nextIndex = Math.min(
        target.content.steps.length - 1,
        target.content.activeStepIndex + 1,
      );
      if (nextIndex === target.content.activeStepIndex) {
        return { ...state, liveAnnouncement: 'Already on the last step.' };
      }
      const nextStep = target.content.steps[nextIndex];
      return {
        ...state,
        focusedCardId: target.id,
        cards: state.cards.map((c) =>
          c.id === target.id && c.type === 'steps'
            ? { ...c, content: { ...c.content, activeStepIndex: nextIndex } }
            : c,
        ),
        liveAnnouncement: `Step ${String(nextIndex + 1)}: ${nextStep?.title ?? ''}.`,
      };
    }

    case 'PREV': {
      if (state.locked) {
        return { ...state, liveAnnouncement: 'Controls are locked.' };
      }
      const target = getTargetCard(state, action.cardId);
      if (!target || target.type !== 'steps') return state;
      const prevIndex = Math.max(0, target.content.activeStepIndex - 1);
      if (prevIndex === target.content.activeStepIndex) {
        return { ...state, liveAnnouncement: 'Already on the first step.' };
      }
      const prevStep = target.content.steps[prevIndex];
      return {
        ...state,
        focusedCardId: target.id,
        cards: state.cards.map((c) =>
          c.id === target.id && c.type === 'steps'
            ? { ...c, content: { ...c.content, activeStepIndex: prevIndex } }
            : c,
        ),
        liveAnnouncement: `Step ${String(prevIndex + 1)}: ${prevStep?.title ?? ''}.`,
      };
    }

    case 'DONE': {
      if (state.locked) {
        return { ...state, liveAnnouncement: 'Controls are locked.' };
      }
      const target = getTargetCard(state, action.cardId);
      if (!target) return state;

      if (target.type === 'steps') {
        const idx = target.content.activeStepIndex;
        const step = target.content.steps[idx];
        if (!step) return state;
        const nextUndo = pushUndoSnapshot(state);
        const updatedSteps = target.content.steps.map((s, i) =>
          i === idx ? { ...s, done: true } : s,
        );
        const nextPendingIdx = updatedSteps.findIndex((s, i) => i > idx && !s.done);
        const nextIndex =
          nextPendingIdx !== -1
            ? nextPendingIdx
            : Math.min(updatedSteps.length - 1, idx + 1);
        return {
          ...state,
          focusedCardId: target.id,
          undoStack: nextUndo,
          cards: state.cards.map((c) =>
            c.id === target.id && c.type === 'steps'
              ? { ...c, content: { steps: updatedSteps, activeStepIndex: nextIndex } }
              : c,
          ),
          liveAnnouncement: `Completed step: ${step.title}.`,
        };
      }

      if (target.type === 'checklist') {
        const firstPending = target.content.items.find((item) => !item.done);
        if (!firstPending) return { ...state, liveAnnouncement: 'All checklist items are done.' };
        const nextUndo = pushUndoSnapshot(state);
        return {
          ...state,
          focusedCardId: target.id,
          undoStack: nextUndo,
          cards: state.cards.map((c) =>
            c.id === target.id && c.type === 'checklist'
              ? {
                  ...c,
                  content: {
                    items: c.content.items.map((item) =>
                      item.id === firstPending.id ? { ...item, done: true } : item,
                    ),
                  },
                }
              : c,
          ),
          liveAnnouncement: `Checked off: ${firstPending.text}.`,
        };
      }

      return state;
    }

    case 'TOGGLE_CHECK_ITEM': {
      if (state.locked) return { ...state, liveAnnouncement: 'Controls are locked.' };
      const target = state.cards.find((c) => c.id === action.cardId);
      if (!target || target.type !== 'checklist') return state;
      const nextUndo = pushUndoSnapshot(state);
      return {
        ...state,
        undoStack: nextUndo,
        cards: state.cards.map((c) =>
          c.id === action.cardId && c.type === 'checklist'
            ? {
                ...c,
                content: {
                  items: c.content.items.map((item) =>
                    item.id === action.itemId ? { ...item, done: !item.done } : item,
                  ),
                },
              }
            : c,
        ),
      };
    }

    case 'EDIT_NOTE': {
      if (state.locked) return { ...state, liveAnnouncement: 'Controls are locked.' };
      const trimmed = action.body.trim();
      if (!trimmed) return state;
      const target = state.cards.find((c) => c.id === action.cardId);
      if (!target || target.type !== 'note') return state;
      if (target.content.body === trimmed) return state;
      const nextUndo = pushUndoSnapshot(state);
      return {
        ...state,
        undoStack: nextUndo,
        cards: state.cards.map((c) =>
          c.id === action.cardId && c.type === 'note'
            ? { ...c, content: { body: trimmed.slice(0, 800) } }
            : c,
        ),
        liveAnnouncement: `Updated note: ${target.title}.`,
      };
    }

    case 'TIMER_START': {
      if (state.locked) return { ...state, liveAnnouncement: 'Controls are locked.' };
      const now = Date.now();
      return {
        ...state,
        cards: state.cards.map((c) => {
          if (c.id !== action.cardId || c.type !== 'timer') return c;
          const remaining = c.content.remainingSeconds > 0 ? c.content.remainingSeconds : c.content.totalSeconds;
          return {
            ...c,
            content: {
              ...c.content,
              remainingSeconds: remaining,
              running: true,
              endAtMs: now + remaining * 1000,
            },
          };
        }),
      };
    }

    case 'TIMER_PAUSE':
      return {
        ...state,
        cards: state.cards.map((c) => {
          if (c.id !== action.cardId || c.type !== 'timer' || !c.content.running) return c;
          const rem =
            c.content.endAtMs !== null
              ? Math.max(0, Math.ceil((c.content.endAtMs - Date.now()) / 1000))
              : c.content.remainingSeconds;
          return {
            ...c,
            content: {
              ...c.content,
              remainingSeconds: rem,
              running: false,
              endAtMs: null,
            },
          };
        }),
      };

    case 'TIMER_RESET':
      return {
        ...state,
        cards: state.cards.map((c) =>
          c.id === action.cardId && c.type === 'timer'
            ? {
                ...c,
                content: {
                  ...c.content,
                  remainingSeconds: c.content.totalSeconds,
                  running: false,
                  endAtMs: null,
                },
              }
            : c,
        ),
        liveAnnouncement: 'Timer reset.',
      };

    case 'SYNC_TIMERS': {
      let finishedTitle: string | null = null;
      let changed = false;
      const nextCards: Card[] = [];

      for (const card of state.cards) {
        if (card.type !== 'timer' || !card.content.running || card.content.endAtMs === null) {
          nextCards.push(card);
          continue;
        }
        const remaining = Math.max(0, Math.ceil((card.content.endAtMs - action.nowMs) / 1000));
        if (remaining === card.content.remainingSeconds && remaining > 0) {
          nextCards.push(card);
          continue;
        }
        changed = true;
        if (remaining === 0) {
          finishedTitle = card.title;
          nextCards.push({
            ...card,
            content: {
              ...card.content,
              remainingSeconds: 0,
              running: false,
              endAtMs: null,
            },
          });
        } else {
          nextCards.push({
            ...card,
            content: {
              ...card.content,
              remainingSeconds: remaining,
            },
          });
        }
      }

      if (!changed) return state;
      return {
        ...state,
        cards: nextCards,
        liveAnnouncement: finishedTitle ? `Timer finished: ${finishedTitle}!` : state.liveAnnouncement,
      };
    }

    case 'UNDO': {
      if (state.locked) {
        return { ...state, liveAnnouncement: 'Controls are locked.' };
      }
      const lastSnapshot = state.undoStack[state.undoStack.length - 1];
      if (!lastSnapshot) {
        return { ...state, liveAnnouncement: 'Nothing to undo.' };
      }
      return {
        ...state,
        cards: lastSnapshot.cards,
        focusedCardId: lastSnapshot.focusedCardId,
        undoStack: state.undoStack.slice(0, -1),
        liveAnnouncement: 'Undid last card change.',
      };
    }

    case 'READ': {
      const target = getTargetCard(state, action.cardId);
      if (!target) {
        return { ...state, liveAnnouncement: 'No active card to read.' };
      }
      return {
        ...state,
        liveAnnouncement: describeCardForSpeech(target),
      };
    }

    case 'ASK_AI': {
      const target = getTargetCard(state);
      return {
        ...state,
        pendingAskAi: { mode: action.mode, cardId: target?.id ?? null },
        liveAnnouncement: 'Confirm sending request to Gemini or cancel.',
      };
    }

    case 'CONFIRM':
      if (!state.pendingAskAi) return state;
      return {
        ...state,
        confirmSignalCounter: state.confirmSignalCounter + 1,
      };

    case 'CANCEL':
      if (!state.pendingAskAi) return state;
      return {
        ...state,
        pendingAskAi: null,
        liveAnnouncement: 'AI request cancelled.',
      };

    case 'APPLY_AGENT_OPERATIONS': {
      const isPhone = isPhoneViewport();
      let nextCards = [...state.cards];
      let nextFocused = state.focusedCardId;
      const nextUndo = action.operations.some(
        (op) =>
          op.op === 'create_steps' ||
          op.op === 'create_checklist' ||
          op.op === 'create_note' ||
          op.op === 'create_timer' ||
          op.op === 'close_card',
      )
        ? pushUndoSnapshot(state)
        : state.undoStack;

      let seed = 1;
      let explicitFocusId: string | null = null;
      let createdStepsId: string | null = null;
      let lastCreatedId: string | null = null;

      for (const op of action.operations) {
        if (op.op === 'focus_card') {
          if (nextCards.some((c) => c.id === op.id)) {
            explicitFocusId = op.id;
            const topZ = highestZIndex(nextCards);
            nextCards = nextCards.map((c) =>
              c.id === op.id ? { ...c, layout: { ...c.layout, z: topZ + 1, collapsed: false } } : c,
            );
          }
          continue;
        }
        if (op.op === 'close_card') {
          nextCards = nextCards.filter((c) => c.id !== op.id);
          if (nextFocused === op.id) {
            nextFocused = nextCards[nextCards.length - 1]?.id ?? null;
          }
          continue;
        }
        if (op.op === 'read_card') {
          if (nextCards.some((c) => c.id === op.id)) {
            explicitFocusId = op.id;
          }
          continue;
        }
        const created = materializeAgentOperation(op, nextCards, seed, isPhone);
        seed += 1;
        if (created) {
          nextCards = insertCardWithCap(nextCards, created);
          lastCreatedId = created.id;
          if (created.type === 'steps' && !createdStepsId) {
            createdStepsId = created.id;
          }
        }
      }

      nextFocused = explicitFocusId ?? createdStepsId ?? lastCreatedId ?? nextFocused;

      const assistantTurn: AgentTurn = {
        role: 'assistant',
        text: action.say.slice(0, MAX_RECENT_TURN_LENGTH),
      };
      const nextTurns: AgentTurn[] = [...state.recentTurns, assistantTurn].slice(-MAX_RECENT_TURNS);

      return {
        ...state,
        pendingAskAi: null,
        cards: nextCards,
        focusedCardId: nextFocused,
        undoStack: nextUndo,
        recentTurns: nextTurns,
        lastAgentSay: action.say,
        liveAnnouncement: action.say,
        focusRequestCounter: state.focusRequestCounter + 1,
      };
    }

    case 'SUBMIT_MESSAGE': {
      const entry: AgentTurn = {
        role: 'user',
        text: action.message.trim().slice(0, MAX_RECENT_TURN_LENGTH),
      };
      const nextTurns: AgentTurn[] = [...state.recentTurns, entry].slice(-MAX_RECENT_TURNS);
      return {
        ...state,
        recentTurns: nextTurns,
      };
    }
  }
}

export interface WorkspaceContextValue {
  state: WorkspaceState;
  focusedCard: Card | null;
  dispatchAction: ActionDispatcher;
  dispatchSystem: React.Dispatch<WorkspaceSystemAction>;
  speakText: (text: string, lang?: AgentLang) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function speakPlainText(text: string, language: AgentLang = 'en'): string | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return null;
  }
  const targetLang = language === 'hi' ? 'hi-IN' : 'en-US';
  const langPrefix = language === 'hi' ? 'hi' : 'en';

  try {
    const voices =
      typeof window.speechSynthesis.getVoices === 'function'
        ? window.speechSynthesis.getVoices()
        : [];
    const hasMatchingVoice =
      voices.length === 0 ||
      voices.some((voice) => voice.lang.toLowerCase().startsWith(langPrefix));

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = targetLang;
    window.speechSynthesis.speak(utterance);

    if (!hasMatchingVoice) {
      return `No ${language === 'hi' ? 'Hindi' : 'English'} speech synthesis voice found; showing text on screen.`;
    }
    return null;
  } catch {
    return null;
  }
}

export function WorkspaceProvider({
  children,
  initialStorage,
}: {
  children: React.ReactNode;
  initialStorage?: Storage;
}): React.ReactElement {
  const [state, dispatch] = useReducer(
    workspaceReducer,
    initialStorage,
    createInitialWorkspaceState,
  );

  useEffect(() => {
    savePersistedState(state, initialStorage);
  }, [
    state.hasConsented,
    state.cards,
    state.focusedCardId,
    state.undoStack,
    state.locked,
    state.language,
    state.preferences,
    state.recentTurns,
    initialStorage,
    state,
  ]);

  const hasRunningTimer = state.cards.some((c) => c.type === 'timer' && c.content.running);

  useEffect(() => {
    if (!hasRunningTimer) {
      return;
    }
    const intervalId = window.setInterval(() => {
      dispatch({ type: 'SYNC_TIMERS', nowMs: Date.now() });
    }, 500);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [hasRunningTimer]);

  useEffect(() => {
    const handleResize = (): void => {
      dispatch({
        type: 'CLAMP_ALL_CARDS',
        viewportW: window.innerWidth,
        viewportH: window.innerHeight,
      });
    };
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  const focusedCard = useMemo<Card | null>(() => {
    return getTargetCard(state);
  }, [state]);

  const speakText = useCallback(
    (text: string, lang: AgentLang = state.language) => {
      const notice = speakPlainText(text, lang);
      if (notice) {
        dispatch({ type: 'ANNOUNCE', message: notice });
      }
    },
    [state.language],
  );

  const dispatchAction = useMemo<ActionDispatcher>(
    () =>
      createActionDispatcher((action: Action, source: InputSource) => {
        dispatch({ type: 'RECORD_ACTION_SOURCE', source });
        dispatch(action);
        if (action.type === 'READ') {
          const target = getTargetCard(state, action.cardId);
          if (target) {
            speakText(describeCardForSpeech(target));
          }
        } else if (action.type === 'APPLY_AGENT_OPERATIONS') {
          speakText(action.say);
        }
      }),
    [state, speakText],
  );

  const dispatchSystem = useCallback(
    (action: WorkspaceSystemAction) => {
      if (action.type === 'RESET_ALL') {
        clearPersistedState(initialStorage);
      }
      dispatch(action);
    },
    [initialStorage],
  );

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      state,
      focusedCard,
      dispatchAction,
      dispatchSystem,
      speakText,
    }),
    [state, focusedCard, dispatchAction, dispatchSystem, speakText],
  );

  return React.createElement(WorkspaceContext.Provider, { value }, children);
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside a WorkspaceProvider.');
  }
  return ctx;
}
