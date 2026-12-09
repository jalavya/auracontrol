/**
 * Pure reducer, state initialization, agent operation materializer, and card summaries.
 * Every user, keyboard, voice, gesture, and AI operation funnels through workspaceReducer.
 */
import type { Action, InputSource } from './actions';
import {
  MAX_CARD_SUMMARY_LENGTH,
  MAX_NOTE_BODY_LENGTH,
  MAX_RECENT_TURNS,
  MAX_RECENT_TURN_LENGTH,
  type AgentLang,
  type AgentOperation,
  type AgentTurn,
} from './agentSchema';
import { assertNever } from './assertNever';
import {
  clampCardLayout,
  getSnapCoordinates,
  highestZIndex,
  insertCardWithCap,
  isPhoneViewport,
  nextCardSlot,
} from './cardLayout';
import { createInitialPersistedState, loadPersistedState } from './cardPersistence';
import {
  MAX_UNDO_STACK_SIZE,
  type Card,
  type PersistedWorkspaceState,
  type Preferences,
  type UndoSnapshot,
} from './schemas';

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

const MS_PER_SECOND = 1000;
const ID_RADIX = 36;
const LOCKED_ANNOUNCEMENT = 'Controls are locked.';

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

export function createInitialWorkspaceState(storage?: Storage): WorkspaceState {
  const { persisted, notice } = loadPersistedState(storage);
  return createStateFromPersisted(persisted, notice);
}

export function getTargetCard(state: WorkspaceState, cardId?: string): Card | null {
  const id = cardId ?? state.focusedCardId ?? state.cards[state.cards.length - 1]?.id ?? null;
  if (!id) return null;
  return state.cards.find((c) => c.id === id) ?? null;
}

export function summarizeCardForAgent(card: Card): string {
  switch (card.type) {
    case 'steps': {
      const idx = card.content.activeStepIndex;
      const step = card.content.steps[idx];
      const doneCount = card.content.steps.filter((s) => s.done).length;
      return `${String(doneCount)}/${String(card.content.steps.length)} done; active step ${String(idx + 1)}: ${step?.title ?? ''}`.slice(
        0,
        MAX_CARD_SUMMARY_LENGTH,
      );
    }
    case 'checklist': {
      const doneCount = card.content.items.filter((i) => i.done).length;
      return `${String(doneCount)}/${String(card.content.items.length)} items checked`.slice(
        0,
        MAX_CARD_SUMMARY_LENGTH,
      );
    }
    case 'note':
      return card.content.body.slice(0, MAX_CARD_SUMMARY_LENGTH);
    case 'timer':
      return `${String(card.content.remainingSeconds)}s remaining (${card.content.running ? 'running' : 'paused'})`.slice(
        0,
        MAX_CARD_SUMMARY_LENGTH,
      );
    default:
      return assertNever(card);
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
    default:
      return assertNever(card);
  }
}

function pushUndoSnapshot(state: WorkspaceState): UndoSnapshot[] {
  const snapshot: UndoSnapshot = { cards: state.cards, focusedCardId: state.focusedCardId };
  const next = [...state.undoStack, snapshot];
  return next.length > MAX_UNDO_STACK_SIZE ? next.slice(next.length - MAX_UNDO_STACK_SIZE) : next;
}

function createId(prefix: string, seed: number): string {
  return `${prefix}-${Date.now().toString(ID_RADIX)}-${String(seed)}`;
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
        content: { body: op.body },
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
    case 'focus_card':
    case 'close_card':
    case 'read_card':
      return null;
    default:
      return assertNever(op);
  }
}

function navigateStep(state: WorkspaceState, cardId: string | undefined, delta: 1 | -1): WorkspaceState {
  if (state.locked) {
    return { ...state, liveAnnouncement: LOCKED_ANNOUNCEMENT };
  }
  const target = getTargetCard(state, cardId);
  if (!target || target.type !== 'steps') return state;

  const nextIndex = Math.max(
    0,
    Math.min(target.content.steps.length - 1, target.content.activeStepIndex + delta),
  );
  if (nextIndex === target.content.activeStepIndex) {
    return {
      ...state,
      liveAnnouncement: delta > 0 ? 'Already on the last step.' : 'Already on the first step.',
    };
  }
  const step = target.content.steps[nextIndex];
  return {
    ...state,
    focusedCardId: target.id,
    cards: state.cards.map((c) =>
      c.id === target.id && c.type === 'steps'
        ? { ...c, content: { ...c.content, activeStepIndex: nextIndex } }
        : c,
    ),
    liveAnnouncement: `Step ${String(nextIndex + 1)}: ${step?.title ?? ''}.`,
  };
}

function applyDoneAction(state: WorkspaceState, cardId?: string): WorkspaceState {
  if (state.locked) return { ...state, liveAnnouncement: LOCKED_ANNOUNCEMENT };
  const target = getTargetCard(state, cardId);
  if (!target) return state;

  if (target.type === 'steps') {
    const idx = target.content.activeStepIndex;
    const step = target.content.steps[idx];
    if (!step) return state;
    const updatedSteps = target.content.steps.map((s, i) => (i === idx ? { ...s, done: true } : s));
    const nextPendingIdx = updatedSteps.findIndex((s, i) => i > idx && !s.done);
    const nextIndex =
      nextPendingIdx !== -1 ? nextPendingIdx : Math.min(updatedSteps.length - 1, idx + 1);
    return {
      ...state,
      focusedCardId: target.id,
      undoStack: pushUndoSnapshot(state),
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
    return {
      ...state,
      focusedCardId: target.id,
      undoStack: pushUndoSnapshot(state),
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

function applyTimerAction(
  state: WorkspaceState,
  action: Extract<Action, { type: 'TIMER_START' | 'TIMER_PAUSE' | 'TIMER_RESET' }>,
): WorkspaceState {
  switch (action.type) {
    case 'TIMER_START': {
      if (state.locked) return { ...state, liveAnnouncement: LOCKED_ANNOUNCEMENT };
      const now = Date.now();
      return {
        ...state,
        cards: state.cards.map((c) => {
          if (c.id !== action.cardId || c.type !== 'timer') return c;
          const remaining =
            c.content.remainingSeconds > 0 ? c.content.remainingSeconds : c.content.totalSeconds;
          return {
            ...c,
            content: {
              ...c.content,
              remainingSeconds: remaining,
              running: true,
              endAtMs: now + remaining * MS_PER_SECOND,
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
              ? Math.max(0, Math.ceil((c.content.endAtMs - Date.now()) / MS_PER_SECOND))
              : c.content.remainingSeconds;
          return {
            ...c,
            content: { ...c.content, remainingSeconds: rem, running: false, endAtMs: null },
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
    default:
      return assertNever(action);
  }
}

function syncRunningTimers(state: WorkspaceState, nowMs: number): WorkspaceState {
  let finishedTitle: string | null = null;
  let changed = false;
  const nextCards: Card[] = [];

  for (const card of state.cards) {
    if (card.type !== 'timer' || !card.content.running || card.content.endAtMs === null) {
      nextCards.push(card);
      continue;
    }
    const remaining = Math.max(0, Math.ceil((card.content.endAtMs - nowMs) / MS_PER_SECOND));
    if (remaining === card.content.remainingSeconds && remaining > 0) {
      nextCards.push(card);
      continue;
    }
    changed = true;
    if (remaining === 0) {
      finishedTitle = card.title;
      nextCards.push({
        ...card,
        content: { ...card.content, remainingSeconds: 0, running: false, endAtMs: null },
      });
    } else {
      nextCards.push({ ...card, content: { ...card.content, remainingSeconds: remaining } });
    }
  }

  if (!changed) return state;
  return {
    ...state,
    cards: nextCards,
    liveAnnouncement: finishedTitle ? `Timer finished: ${finishedTitle}!` : state.liveAnnouncement,
  };
}

function applyAgentOperations(
  state: WorkspaceState,
  say: string,
  operations: readonly AgentOperation[],
): WorkspaceState {
  const isPhone = isPhoneViewport();
  let nextCards = [...state.cards];
  let nextFocused = state.focusedCardId;
  const hasMutation = operations.some(
    (op) =>
      op.op === 'create_steps' ||
      op.op === 'create_checklist' ||
      op.op === 'create_note' ||
      op.op === 'create_timer' ||
      op.op === 'close_card',
  );
  const nextUndo = hasMutation ? pushUndoSnapshot(state) : state.undoStack;

  let seed = 1;
  let explicitFocusId: string | null = null;
  let createdStepsId: string | null = null;
  let lastCreatedId: string | null = null;

  for (const op of operations) {
    if (op.op === 'focus_card' && nextCards.some((c) => c.id === op.id)) {
      explicitFocusId = op.id;
      const topZ = highestZIndex(nextCards);
      nextCards = nextCards.map((c) =>
        c.id === op.id ? { ...c, layout: { ...c.layout, z: topZ + 1, collapsed: false } } : c,
      );
      continue;
    }
    if (op.op === 'close_card') {
      nextCards = nextCards.filter((c) => c.id !== op.id);
      if (nextFocused === op.id) nextFocused = nextCards[nextCards.length - 1]?.id ?? null;
      continue;
    }
    if (op.op === 'read_card' && nextCards.some((c) => c.id === op.id)) {
      explicitFocusId = op.id;
      continue;
    }
    const created = materializeAgentOperation(op, nextCards, seed, isPhone);
    seed += 1;
    if (created) {
      nextCards = insertCardWithCap(nextCards, created);
      lastCreatedId = created.id;
      if (created.type === 'steps' && !createdStepsId) createdStepsId = created.id;
    }
  }

  const assistantTurn: AgentTurn = {
    role: 'assistant',
    text: say.slice(0, MAX_RECENT_TURN_LENGTH),
  };

  return {
    ...state,
    pendingAskAi: null,
    cards: nextCards,
    focusedCardId: explicitFocusId ?? createdStepsId ?? lastCreatedId ?? nextFocused,
    undoStack: nextUndo,
    recentTurns: [...state.recentTurns, assistantTurn].slice(-MAX_RECENT_TURNS),
    lastAgentSay: say,
    liveAnnouncement: say,
    focusRequestCounter: state.focusRequestCounter + 1,
  };
}

export function workspaceReducer(state: WorkspaceState, action: StoreAction): WorkspaceState {
  switch (action.type) {
    case 'RECORD_ACTION_SOURCE':
      return { ...state, lastActionSource: action.source };
    case 'ACCEPT_CONSENT':
      return { ...state, hasConsented: true, liveAnnouncement: 'Workspace ready.' };
    case 'DISMISS_STORAGE_NOTICE':
      return { ...state, storageNotice: null };
    case 'UPDATE_PREFERENCES':
      return {
        ...state,
        preferences: { ...state.preferences, ...action.patch },
        liveAnnouncement: 'Preferences updated.',
      };
    case 'SET_LANGUAGE':
      return {
        ...state,
        language: action.language,
        liveAnnouncement: action.language === 'hi' ? 'Language set to Hindi.' : 'Language set to English.',
      };
    case 'SET_DEMO_MODE':
      return { ...state, isDemoMode: action.isDemoMode };
    case 'RESET_ALL': {
      const fresh = createStateFromPersisted(createInitialPersistedState(), null);
      return { ...fresh, hasConsented: state.hasConsented, liveAnnouncement: 'All cards and preferences reset.' };
    }
    case 'SET_LISTENING':
      return {
        ...state,
        isListening: action.listening,
        liveAnnouncement: action.announcement ?? state.liveAnnouncement,
      };
    case 'ANNOUNCE':
      return { ...state, liveAnnouncement: action.message };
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
      return {
        ...state,
        recentTurns: [...state.recentTurns, { role: action.turn.role, text }].slice(-MAX_RECENT_TURNS),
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
    case 'CREATE_CARD':
      if (state.locked) return { ...state, liveAnnouncement: LOCKED_ANNOUNCEMENT };
      return {
        ...state,
        cards: insertCardWithCap(state.cards, action.card),
        focusedCardId: action.card.id,
        undoStack: pushUndoSnapshot(state),
        liveAnnouncement: `Created ${action.card.type} card: ${action.card.title}.`,
        focusRequestCounter: state.focusRequestCounter + 1,
      };
    case 'CLOSE_CARD': {
      if (state.locked) return { ...state, liveAnnouncement: LOCKED_ANNOUNCEMENT };
      const target = state.cards.find((c) => c.id === action.id);
      if (!target) return state;
      const nextCards = state.cards.filter((c) => c.id !== action.id);
      return {
        ...state,
        cards: nextCards,
        focusedCardId:
          state.focusedCardId === action.id ? (nextCards[nextCards.length - 1]?.id ?? null) : state.focusedCardId,
        moveModeCardId: state.moveModeCardId === action.id ? null : state.moveModeCardId,
        undoStack: pushUndoSnapshot(state),
        liveAnnouncement: `Closed card: ${target.title}.`,
      };
    }
    case 'FOCUS_CARD': {
      if (!state.cards.some((c) => c.id === action.id)) return state;
      const topZ = highestZIndex(state.cards);
      return {
        ...state,
        focusedCardId: action.id,
        cards: state.cards.map((c) =>
          c.id === action.id ? { ...c, layout: { ...c.layout, z: topZ + 1, collapsed: false } } : c,
        ),
        focusRequestCounter: state.focusRequestCounter + 1,
      };
    }
    case 'MOVE_CARD':
      if (state.locked) return state;
      return {
        ...state,
        cards: state.cards.map((c) =>
          c.id === action.id
            ? { ...c, layout: clampCardLayout({ ...c.layout, x: action.x, y: action.y }) }
            : c,
        ),
      };
    case 'SNAP_CARD': {
      if (state.locked) return state;
      const coords = getSnapCoordinates(action.target);
      return {
        ...state,
        cards: state.cards.map((c) =>
          c.id === action.id
            ? { ...c, layout: clampCardLayout({ ...c.layout, x: coords.x, y: coords.y }) }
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
            ? { ...c, layout: { ...c.layout, collapsed: action.collapsed ?? !c.layout.collapsed } }
            : c,
        ),
      };
    case 'PIN_CARD':
      return {
        ...state,
        cards: state.cards.map((c) =>
          c.id === action.id
            ? { ...c, layout: { ...c.layout, pinned: action.pinned ?? !c.layout.pinned } }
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
          layout: { ...nextCardSlot(index, isPhone), pinned: card.layout.pinned },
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
    case 'NEXT':
      return navigateStep(state, action.cardId, 1);
    case 'PREV':
      return navigateStep(state, action.cardId, -1);
    case 'DONE':
      return applyDoneAction(state, action.cardId);
    case 'TOGGLE_CHECK_ITEM': {
      if (state.locked) return { ...state, liveAnnouncement: LOCKED_ANNOUNCEMENT };
      const target = state.cards.find((c) => c.id === action.cardId);
      if (!target || target.type !== 'checklist') return state;
      return {
        ...state,
        undoStack: pushUndoSnapshot(state),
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
      if (state.locked) return { ...state, liveAnnouncement: LOCKED_ANNOUNCEMENT };
      const trimmed = action.body.trim();
      if (!trimmed) return state;
      const target = state.cards.find((c) => c.id === action.cardId);
      if (!target || target.type !== 'note' || target.content.body === trimmed) return state;
      return {
        ...state,
        undoStack: pushUndoSnapshot(state),
        cards: state.cards.map((c) =>
          c.id === action.cardId && c.type === 'note'
            ? { ...c, content: { body: trimmed.slice(0, MAX_NOTE_BODY_LENGTH) } }
            : c,
        ),
        liveAnnouncement: `Updated note: ${target.title}.`,
      };
    }
    case 'TIMER_START':
    case 'TIMER_PAUSE':
    case 'TIMER_RESET':
      return applyTimerAction(state, action);
    case 'SYNC_TIMERS':
      return syncRunningTimers(state, action.nowMs);
    case 'UNDO': {
      if (state.locked) return { ...state, liveAnnouncement: LOCKED_ANNOUNCEMENT };
      const lastSnapshot = state.undoStack[state.undoStack.length - 1];
      if (!lastSnapshot) return { ...state, liveAnnouncement: 'Nothing to undo.' };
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
      return {
        ...state,
        liveAnnouncement: target ? describeCardForSpeech(target) : 'No active card to read.',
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
      return state.pendingAskAi
        ? { ...state, confirmSignalCounter: state.confirmSignalCounter + 1 }
        : state;
    case 'CANCEL':
      return state.pendingAskAi
        ? { ...state, pendingAskAi: null, liveAnnouncement: 'AI request cancelled.' }
        : state;
    case 'APPLY_AGENT_OPERATIONS':
      return applyAgentOperations(state, action.say, action.operations);
    case 'SUBMIT_MESSAGE': {
      const entry: AgentTurn = { role: 'user', text: action.message.trim().slice(0, MAX_RECENT_TURN_LENGTH) };
      return { ...state, recentTurns: [...state.recentTurns, entry].slice(-MAX_RECENT_TURNS) };
    }
    default:
      return assertNever(action);
  }
}
