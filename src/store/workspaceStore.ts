/**
 * Workspace React store: hosts WorkspaceState & stable WorkspaceActions contexts,
 * manages debounced v2 localStorage persistence with pagehide flush, timer ticks,
 * and speech synthesis read-aloud.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from 'react';
import { createActionDispatcher, type Action, type ActionDispatcher, type InputSource } from '../lib/actions';
import type { AgentLang } from '../lib/agentSchema';
import { clampCardLayout } from '../lib/cardLayout';
import {
  LEGACY_STORAGE_KEY_V1,
  STORAGE_KEY,
  clearPersistedState,
  createInitialPersistedState,
  loadPersistedState,
  savePersistedState,
} from '../lib/cardPersistence';
import {
  createInitialWorkspaceState,
  createStateFromPersisted,
  describeCardForSpeech,
  getTargetCard,
  summarizeCardForAgent,
  workspaceReducer,
  type WorkspaceState,
  type WorkspaceSystemAction,
} from '../lib/cardReducer';
import type { Card } from '../lib/schemas';

export {
  LEGACY_STORAGE_KEY_V1,
  STORAGE_KEY,
  clampCardLayout,
  createInitialPersistedState,
  createInitialWorkspaceState,
  createStateFromPersisted,
  describeCardForSpeech,
  loadPersistedState,
  savePersistedState,
  summarizeCardForAgent,
  workspaceReducer,
};

const TIMER_SYNC_INTERVAL_MS = 500;
const STORAGE_DEBOUNCE_MS = 250;

export interface WorkspaceActionsValue {
  dispatchAction: ActionDispatcher;
  dispatchSystem: React.Dispatch<WorkspaceSystemAction>;
  speakText: (text: string, lang?: AgentLang) => void;
}

export interface WorkspaceContextValue extends WorkspaceActionsValue {
  state: WorkspaceState;
  focusedCard: Card | null;
}

const WorkspaceStateContext = createContext<{ state: WorkspaceState; focusedCard: Card | null } | null>(null);
const WorkspaceActionsContext = createContext<WorkspaceActionsValue | null>(null);

function speakPlainText(text: string, language: AgentLang = 'en'): string | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return null;
  }
  const targetLang = language === 'hi' ? 'hi-IN' : 'en-US';
  const langPrefix = language === 'hi' ? 'hi' : 'en';

  try {
    const voices =
      typeof window.speechSynthesis.getVoices === 'function' ? window.speechSynthesis.getVoices() : [];
    const hasMatchingVoice =
      voices.length === 0 || voices.some((voice) => voice.lang.toLowerCase().startsWith(langPrefix));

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
  const [state, dispatch] = useReducer(workspaceReducer, initialStorage, createInitialWorkspaceState);

  const stateRef = useRef(state);
  stateRef.current = state;

  const persistTimerRef = useRef<number | null>(null);
  const debounceNextPersistRef = useRef(false);
  const lastPersistedSnapshotRef = useRef({
    hasConsented: state.hasConsented,
    cards: state.cards,
    focusedCardId: state.focusedCardId,
    undoStack: state.undoStack,
    locked: state.locked,
    language: state.language,
    preferences: state.preferences,
    recentTurns: state.recentTurns,
  });

  const flushPersist = useCallback(() => {
    if (persistTimerRef.current !== null) {
      window.clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }
    savePersistedState(stateRef.current, initialStorage);
  }, [initialStorage]);

  useEffect(() => {
    const prev = lastPersistedSnapshotRef.current;
    const persistedChanged =
      prev.hasConsented !== state.hasConsented ||
      prev.cards !== state.cards ||
      prev.focusedCardId !== state.focusedCardId ||
      prev.undoStack !== state.undoStack ||
      prev.locked !== state.locked ||
      prev.language !== state.language ||
      prev.preferences !== state.preferences ||
      prev.recentTurns !== state.recentTurns;

    if (!persistedChanged) {
      return;
    }

    lastPersistedSnapshotRef.current = {
      hasConsented: state.hasConsented,
      cards: state.cards,
      focusedCardId: state.focusedCardId,
      undoStack: state.undoStack,
      locked: state.locked,
      language: state.language,
      preferences: state.preferences,
      recentTurns: state.recentTurns,
    };

    if (debounceNextPersistRef.current) {
      debounceNextPersistRef.current = false;
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
      }
      persistTimerRef.current = window.setTimeout(() => {
        persistTimerRef.current = null;
        savePersistedState(stateRef.current, initialStorage);
      }, STORAGE_DEBOUNCE_MS);
      return;
    }

    flushPersist();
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
    flushPersist,
  ]);

  useEffect(() => {
    const handlePageHide = (): void => {
      if (persistTimerRef.current !== null) {
        flushPersist();
      }
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      if (persistTimerRef.current !== null) {
        flushPersist();
      }
    };
  }, [flushPersist]);

  const hasRunningTimer = state.cards.some((c) => c.type === 'timer' && c.content.running);

  useEffect(() => {
    if (!hasRunningTimer) return;
    const intervalId = window.setInterval(() => {
      debounceNextPersistRef.current = true;
      dispatch({ type: 'SYNC_TIMERS', nowMs: Date.now() });
    }, TIMER_SYNC_INTERVAL_MS);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [hasRunningTimer]);

  useEffect(() => {
    const handleResize = (): void => {
      debounceNextPersistRef.current = true;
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

  const speakText = useCallback((text: string, lang?: AgentLang) => {
    const notice = speakPlainText(text, lang ?? stateRef.current.language);
    if (notice) {
      dispatch({ type: 'ANNOUNCE', message: notice });
    }
  }, []);

  const dispatchAction = useMemo<ActionDispatcher>(
    () =>
      createActionDispatcher((action: Action, source: InputSource) => {
        if (action.type === 'MOVE_CARD') {
          debounceNextPersistRef.current = true;
        }
        dispatch({ type: 'RECORD_ACTION_SOURCE', source });
        dispatch(action);
        if (action.type === 'READ') {
          const target = getTargetCard(stateRef.current, action.cardId);
          if (target) {
            speakText(describeCardForSpeech(target));
          }
        } else if (action.type === 'APPLY_AGENT_OPERATIONS') {
          speakText(action.say);
        }
      }),
    [speakText],
  );

  const dispatchSystem = useCallback(
    (action: WorkspaceSystemAction) => {
      if (action.type === 'RESET_ALL') {
        if (persistTimerRef.current !== null) {
          window.clearTimeout(persistTimerRef.current);
          persistTimerRef.current = null;
        }
        clearPersistedState(initialStorage);
      }
      dispatch(action);
    },
    [initialStorage],
  );

  const focusedCard = useMemo<Card | null>(() => getTargetCard(state), [state]);
  const stateValue = useMemo(() => ({ state, focusedCard }), [state, focusedCard]);
  const actionsValue = useMemo<WorkspaceActionsValue>(
    () => ({ dispatchAction, dispatchSystem, speakText }),
    [dispatchAction, dispatchSystem, speakText],
  );

  return React.createElement(
    WorkspaceActionsContext.Provider,
    { value: actionsValue },
    React.createElement(WorkspaceStateContext.Provider, { value: stateValue }, children),
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const stateCtx = useContext(WorkspaceStateContext);
  const actionsCtx = useContext(WorkspaceActionsContext);
  if (!stateCtx || !actionsCtx) {
    throw new Error('useWorkspace must be used inside a WorkspaceProvider.');
  }
  return { ...stateCtx, ...actionsCtx };
}
