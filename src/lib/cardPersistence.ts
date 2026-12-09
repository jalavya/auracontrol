/**
 * Strict versioned localStorage persistence for workspace cards, layout, and user preferences.
 * Discards legacy v1 or corrupted JSON payloads cleanly and surfaces a recovery notice.
 */
import { MAX_RECENT_TURNS, type AgentLang, type AgentTurn } from './agentSchema';
import {
  MAX_OPEN_CARDS,
  MAX_UNDO_STACK_SIZE,
  PERSISTED_STATE_VERSION,
  PersistedWorkspaceStateSchema,
  type Card,
  type PersistedWorkspaceState,
  type Preferences,
  type UndoSnapshot,
} from './schemas';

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

export interface PersistedSlice {
  hasConsented: boolean;
  cards: Card[];
  focusedCardId: string | null;
  undoStack: UndoSnapshot[];
  locked: boolean;
  language: AgentLang;
  preferences: Preferences;
  recentTurns: AgentTurn[];
}

export interface LoadStorageResult {
  persisted: PersistedWorkspaceState;
  notice: string | null;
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

function discardLegacyV1Key(storage: Storage): boolean {
  try {
    if (storage.getItem(LEGACY_STORAGE_KEY_V1) !== null) {
      storage.removeItem(LEGACY_STORAGE_KEY_V1);
      return true;
    }
  } catch {
    // Ignore storage access errors safely in restricted/private contexts.
  }
  return false;
}

function isLegacyVersionOnePayload(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    'version' in value &&
    (value as { version?: unknown }).version === 1
  );
}

export function loadPersistedState(storage?: Storage): LoadStorageResult {
  const targetStorage = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!targetStorage) {
    return { persisted: createInitialPersistedState(), notice: null };
  }

  const v1Present = discardLegacyV1Key(targetStorage);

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
    if (isLegacyVersionOnePayload(parsedJson)) {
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

export function savePersistedState(state: PersistedSlice, storage?: Storage): void {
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
