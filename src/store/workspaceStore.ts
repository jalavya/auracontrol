import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer } from 'react';
import {
  createActionDispatcher,
  type Action,
  type ActionDispatcher,
  type AskAiMode,
  type InputSource,
} from '../lib/actions';
import {
  buildOfflineAssistReply,
  resolveEffectiveStep,
  type EffectiveStep,
  type StepAssistReply,
} from '../lib/offlineAssist';
import { SAMPLE_WORKSPACES } from '../lib/sampleWorkspaces';
import {
  MAX_UNDO_STACK_SIZE,
  PERSISTED_STATE_VERSION,
  PersistedWorkspaceStateSchema,
  StepDetailSchema,
  StepTitleSchema,
  TimerSecondsSchema,
  WorkspaceSchema,
  type InputMode,
  type PersistedWorkspaceState,
  type Preferences,
  type StepEditsMap,
  type UndoEntry,
  type Workspace,
} from '../lib/schemas';

export const STORAGE_KEY = 'auracontrol.workspace.v1';

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'system',
  highContrast: false,
  textSize: 'standard',
  reducedMotion: false,
  singleKeyShortcuts: true,
};

export type WorkspaceStatus = 'idle' | 'loading' | 'error';

export interface WorkspaceState {
  hasConsented: boolean;
  workspace: Workspace | null;
  status: WorkspaceStatus;
  errorMessage: string | null;
  activeStepIndex: number;
  completedStepIds: string[];
  edits: StepEditsMap;
  undoStack: UndoEntry[];
  locked: boolean;
  inputMode: InputMode;
  isListening: boolean;
  preferences: Preferences;
  timerSecondsRemaining: number | null;
  timerRunning: boolean;
  aiResponse: StepAssistReply | null;
  pendingAskAi: { mode: AskAiMode } | null;
  confirmSignalCounter: number;
  liveAnnouncement: string;
  storageNotice: string | null;
  lastActionSource: InputSource | null;
  focusRequestCounter: number;
}

export type WorkspaceSystemAction =
  | { type: 'ACCEPT_CONSENT'; sampleId?: string }
  | { type: 'LOAD_SAMPLE'; sampleId: string }
  | { type: 'SET_WORKSPACE'; workspace: Workspace }
  | { type: 'CLEAR_WORKSPACE' }
  | { type: 'SET_LOADING'; message?: string }
  | { type: 'SET_ERROR'; message: string }
  | { type: 'DISMISS_ERROR' }
  | { type: 'DISMISS_STORAGE_NOTICE' }
  | { type: 'UPDATE_PREFERENCES'; patch: Partial<Preferences> }
  | { type: 'RESET_ALL' }
  | { type: 'SELECT_STEP'; index: number }
  | { type: 'TICK_TIMER' }
  | { type: 'TOGGLE_TIMER_RUNNING' }
  | { type: 'CLEAR_TIMER' }
  | { type: 'CLOSE_AI_PANEL' }
  | { type: 'SET_AI_RESPONSE'; reply: StepAssistReply }
  | { type: 'USE_OFFLINE_ASSIST'; mode: AskAiMode }
  | { type: 'SET_LISTENING'; listening: boolean; announcement?: string }
  | { type: 'ANNOUNCE'; message: string }
  | { type: 'RECORD_ACTION_SOURCE'; source: InputSource };

export type StoreAction = Action | WorkspaceSystemAction;

function defaultWorkspace(): Workspace {
  const first = SAMPLE_WORKSPACES[0];
  if (!first) {
    throw new Error('At least one sample workspace must be configured.');
  }
  return first;
}

export function createInitialPersistedState(): PersistedWorkspaceState {
  return {
    version: PERSISTED_STATE_VERSION,
    hasConsented: false,
    workspace: defaultWorkspace(),
    activeStepIndex: 0,
    completedStepIds: [],
    edits: {},
    undoStack: [],
    locked: false,
    inputMode: 'touch',
    preferences: { ...DEFAULT_PREFERENCES },
  };
}

export function createStateFromPersisted(
  persisted: PersistedWorkspaceState,
  storageNotice: string | null = null,
): WorkspaceState {
  const stepCount = persisted.workspace?.steps.length ?? 0;
  const clampedIndex =
    stepCount > 0 ? Math.min(Math.max(0, persisted.activeStepIndex), stepCount - 1) : 0;

  return {
    hasConsented: persisted.hasConsented,
    workspace: persisted.workspace,
    status: 'idle',
    errorMessage: null,
    activeStepIndex: clampedIndex,
    completedStepIds: [...persisted.completedStepIds],
    edits: { ...persisted.edits },
    undoStack: [...persisted.undoStack],
    locked: persisted.locked,
    inputMode: persisted.inputMode,
    isListening: false,
    preferences: { ...persisted.preferences },
    timerSecondsRemaining: null,
    timerRunning: false,
    aiResponse: null,
    pendingAskAi: null,
    confirmSignalCounter: 0,
    liveAnnouncement: '',
    storageNotice,
    lastActionSource: null,
    focusRequestCounter: 0,
  };
}

export interface LoadStorageResult {
  persisted: PersistedWorkspaceState;
  corrupted: boolean;
}

export function loadPersistedState(storage?: Storage): LoadStorageResult {
  const targetStorage = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!targetStorage) {
    return { persisted: createInitialPersistedState(), corrupted: false };
  }

  let raw: string | null = null;
  try {
    raw = targetStorage.getItem(STORAGE_KEY);
  } catch {
    return { persisted: createInitialPersistedState(), corrupted: true };
  }

  if (raw === null) {
    return { persisted: createInitialPersistedState(), corrupted: false };
  }

  try {
    const parsedJson: unknown = JSON.parse(raw);
    const result = PersistedWorkspaceStateSchema.safeParse(parsedJson);
    if (!result.success) {
      return { persisted: createInitialPersistedState(), corrupted: true };
    }
    return { persisted: result.data, corrupted: false };
  } catch {
    return { persisted: createInitialPersistedState(), corrupted: true };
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
    workspace: state.workspace,
    activeStepIndex: state.activeStepIndex,
    completedStepIds: state.completedStepIds,
    edits: state.edits,
    undoStack: state.undoStack.slice(-MAX_UNDO_STACK_SIZE),
    locked: state.locked,
    inputMode: state.inputMode,
    preferences: state.preferences,
  };

  try {
    targetStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota/private-mode storage write failures safely.
  }
}

export function clearPersistedState(storage?: Storage): void {
  const targetStorage = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!targetStorage) {
    return;
  }
  try {
    targetStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage removal errors safely.
  }
}

export function createInitialWorkspaceState(storage?: Storage): WorkspaceState {
  const { persisted, corrupted } = loadPersistedState(storage);
  const notice = corrupted
    ? 'Saved workspace data was invalid or corrupted and has been recovered to safe defaults.'
    : null;
  return createStateFromPersisted(persisted, notice);
}

function pushUndoEntry(stack: UndoEntry[], entry: UndoEntry): UndoEntry[] {
  const next = [...stack, entry];
  if (next.length > MAX_UNDO_STACK_SIZE) {
    return next.slice(next.length - MAX_UNDO_STACK_SIZE);
  }
  return next;
}

function findNextIncompleteIndex(
  workspace: Workspace,
  completedIds: string[],
  currentIndex: number,
): number {
  const completedSet = new Set(completedIds);
  for (let offset = 1; offset < workspace.steps.length; offset += 1) {
    const candidateIndex = currentIndex + offset;
    const step = workspace.steps[candidateIndex];
    if (step && !completedSet.has(step.id)) {
      return candidateIndex;
    }
  }
  if (currentIndex + 1 < workspace.steps.length) {
    return currentIndex + 1;
  }
  return currentIndex;
}

function applyEditToMap(
  edits: StepEditsMap,
  originalStep: Workspace['steps'][number],
  field: 'title' | 'detail',
  value: string,
): StepEditsMap {
  const existing = edits[originalStep.id];
  const nextTitle = field === 'title' ? value : existing?.title;
  const nextDetail = field === 'detail' ? value : existing?.detail;

  const cleanedTitle = nextTitle !== undefined && nextTitle !== originalStep.title ? nextTitle : undefined;
  const cleanedDetail =
    nextDetail !== undefined && nextDetail !== originalStep.detail ? nextDetail : undefined;

  if (cleanedTitle === undefined && cleanedDetail === undefined) {
    return Object.fromEntries(
      Object.entries(edits).filter(([stepId]) => stepId !== originalStep.id),
    );
  }

  return {
    ...edits,
    [originalStep.id]: {
      ...(cleanedTitle !== undefined ? { title: cleanedTitle } : {}),
      ...(cleanedDetail !== undefined ? { detail: cleanedDetail } : {}),
    },
  };
}

export function workspaceReducer(state: WorkspaceState, action: StoreAction): WorkspaceState {
  switch (action.type) {
    case 'RECORD_ACTION_SOURCE':
      return {
        ...state,
        lastActionSource: action.source,
        inputMode:
          action.source === 'keyboard' || action.source === 'touch' || action.source === 'voice'
            ? action.source
            : state.inputMode,
      };

    case 'ACCEPT_CONSENT': {
      const targetSample = action.sampleId
        ? SAMPLE_WORKSPACES.find((s) => s.id === action.sampleId)
        : undefined;
      if (targetSample) {
        return {
          ...state,
          hasConsented: true,
          workspace: targetSample,
          status: 'idle',
          errorMessage: null,
          activeStepIndex: 0,
          completedStepIds: [],
          edits: {},
          undoStack: [],
          timerSecondsRemaining: null,
          timerRunning: false,
          aiResponse: null,
          liveAnnouncement: `Loaded demo workspace: ${targetSample.title}.`,
          focusRequestCounter: state.focusRequestCounter + 1,
        };
      }
      return {
        ...state,
        hasConsented: true,
        liveAnnouncement: 'Workspace ready.',
        focusRequestCounter: state.focusRequestCounter + 1,
      };
    }

    case 'LOAD_SAMPLE': {
      const sample = SAMPLE_WORKSPACES.find((s) => s.id === action.sampleId);
      if (!sample) {
        return {
          ...state,
          status: 'error',
          errorMessage: 'Selected sample workspace was not found.',
          liveAnnouncement: 'Sample workspace could not be loaded.',
        };
      }
      return {
        ...state,
        hasConsented: true,
        workspace: sample,
        status: 'idle',
        errorMessage: null,
        activeStepIndex: 0,
        completedStepIds: [],
        edits: {},
        undoStack: [],
        locked: false,
        timerSecondsRemaining: null,
        timerRunning: false,
        aiResponse: null,
        liveAnnouncement: `Loaded demo workspace: ${sample.title}.`,
        focusRequestCounter: state.focusRequestCounter + 1,
      };
    }

    case 'SET_WORKSPACE': {
      const parsed = WorkspaceSchema.safeParse(action.workspace);
      if (!parsed.success) {
        return {
          ...state,
          status: 'error',
          errorMessage: 'Workspace data failed validation.',
          liveAnnouncement: 'Workspace validation failed.',
        };
      }
      return {
        ...state,
        hasConsented: true,
        workspace: parsed.data,
        status: 'idle',
        errorMessage: null,
        activeStepIndex: 0,
        completedStepIds: [],
        edits: {},
        undoStack: [],
        locked: false,
        timerSecondsRemaining: null,
        timerRunning: false,
        aiResponse: null,
        liveAnnouncement: `Loaded workspace: ${parsed.data.title}.`,
        focusRequestCounter: state.focusRequestCounter + 1,
      };
    }

    case 'CLEAR_WORKSPACE':
      return {
        ...state,
        workspace: null,
        status: 'idle',
        errorMessage: null,
        activeStepIndex: 0,
        completedStepIds: [],
        edits: {},
        undoStack: [],
        locked: false,
        timerSecondsRemaining: null,
        timerRunning: false,
        aiResponse: null,
        liveAnnouncement: 'Workspace cleared. Choose a sample workspace to begin.',
      };

    case 'SET_LOADING':
      return {
        ...state,
        status: 'loading',
        errorMessage: null,
        liveAnnouncement: action.message ?? 'Loading workspace...',
      };

    case 'SET_ERROR':
      return {
        ...state,
        status: 'error',
        errorMessage: action.message,
        liveAnnouncement: `Error: ${action.message}`,
      };

    case 'DISMISS_ERROR':
      return {
        ...state,
        status: 'idle',
        errorMessage: null,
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
        liveAnnouncement: 'Display and accessibility preferences updated.',
      };

    case 'RESET_ALL': {
      const fresh = createStateFromPersisted(createInitialPersistedState(), null);
      return {
        ...fresh,
        liveAnnouncement: 'Workspace and saved preferences reset to defaults.',
      };
    }

    case 'SELECT_STEP': {
      if (!state.workspace) return state;
      if (state.locked) {
        return {
          ...state,
          liveAnnouncement: 'Controls are locked. Unlock controls to change steps.',
        };
      }
      if (action.index < 0 || action.index >= state.workspace.steps.length) {
        return state;
      }
      const step = state.workspace.steps[action.index];
      if (!step) return state;
      const effective = resolveEffectiveStep(step, state.edits);
      return {
        ...state,
        activeStepIndex: action.index,
        timerSecondsRemaining: null,
        timerRunning: false,
        aiResponse: null,
        liveAnnouncement: `Step ${String(action.index + 1)} of ${String(state.workspace.steps.length)}: ${effective.title}.`,
        focusRequestCounter: state.focusRequestCounter + 1,
      };
    }

    case 'LISTEN_TOGGLE': {
      const nextListening = !state.isListening;
      return {
        ...state,
        isListening: nextListening,
        inputMode: nextListening ? 'voice' : state.inputMode,
        liveAnnouncement: nextListening
          ? 'Voice listening enabled.'
          : 'Voice listening turned off.',
      };
    }

    case 'SET_LISTENING':
      return {
        ...state,
        isListening: action.listening,
        inputMode: action.listening ? 'voice' : state.inputMode,
        liveAnnouncement: action.announcement ?? state.liveAnnouncement,
      };

    case 'ANNOUNCE':
      return {
        ...state,
        liveAnnouncement: action.message,
      };

    case 'LOCK_TOGGLE': {
      const nextLocked = !state.locked;
      return {
        ...state,
        locked: nextLocked,
        liveAnnouncement: nextLocked
          ? 'Step navigation and editing locked.'
          : 'Controls unlocked.',
      };
    }

    case 'NEXT': {
      if (!state.workspace) return state;
      if (state.locked) {
        return {
          ...state,
          liveAnnouncement: 'Controls are locked. Unlock controls to move to the next step.',
        };
      }
      if (state.activeStepIndex >= state.workspace.steps.length - 1) {
        return {
          ...state,
          liveAnnouncement: 'Already on the final step.',
        };
      }
      const nextIndex = state.activeStepIndex + 1;
      const nextStep = state.workspace.steps[nextIndex];
      if (!nextStep) return state;
      const effective = resolveEffectiveStep(nextStep, state.edits);
      return {
        ...state,
        activeStepIndex: nextIndex,
        timerSecondsRemaining: null,
        timerRunning: false,
        aiResponse: null,
        liveAnnouncement: `Step ${String(nextIndex + 1)} of ${String(state.workspace.steps.length)}: ${effective.title}.`,
        focusRequestCounter: state.focusRequestCounter + 1,
      };
    }

    case 'PREV': {
      if (!state.workspace) return state;
      if (state.locked) {
        return {
          ...state,
          liveAnnouncement: 'Controls are locked. Unlock controls to move to the previous step.',
        };
      }
      if (state.activeStepIndex <= 0) {
        return {
          ...state,
          liveAnnouncement: 'Already on the first step.',
        };
      }
      const prevIndex = state.activeStepIndex - 1;
      const prevStep = state.workspace.steps[prevIndex];
      if (!prevStep) return state;
      const effective = resolveEffectiveStep(prevStep, state.edits);
      return {
        ...state,
        activeStepIndex: prevIndex,
        timerSecondsRemaining: null,
        timerRunning: false,
        aiResponse: null,
        liveAnnouncement: `Step ${String(prevIndex + 1)} of ${String(state.workspace.steps.length)}: ${effective.title}.`,
        focusRequestCounter: state.focusRequestCounter + 1,
      };
    }

    case 'DONE': {
      if (!state.workspace) return state;
      if (state.locked) {
        return {
          ...state,
          liveAnnouncement: 'Controls are locked. Unlock controls to mark steps done.',
        };
      }
      const activeStep = state.workspace.steps[state.activeStepIndex];
      if (!activeStep) return state;

      if (state.completedStepIds.includes(activeStep.id)) {
        return {
          ...state,
          liveAnnouncement: `${resolveEffectiveStep(activeStep, state.edits).title} is already completed.`,
        };
      }

      const nextCompleted = [...state.completedStepIds, activeStep.id];
      const undoEntry: UndoEntry = {
        kind: 'DONE',
        stepId: activeStep.id,
        previousCompletedIds: [...state.completedStepIds],
        previousActiveIndex: state.activeStepIndex,
      };
      const nextIndex = findNextIncompleteIndex(
        state.workspace,
        nextCompleted,
        state.activeStepIndex,
      );
      const allDone = nextCompleted.length === state.workspace.steps.length;
      const effectiveDone = resolveEffectiveStep(activeStep, state.edits);

      return {
        ...state,
        completedStepIds: nextCompleted,
        activeStepIndex: nextIndex,
        undoStack: pushUndoEntry(state.undoStack, undoEntry),
        timerSecondsRemaining: null,
        timerRunning: false,
        aiResponse: null,
        liveAnnouncement: allDone
          ? `Completed ${effectiveDone.title}. All ${String(state.workspace.steps.length)} steps are complete!`
          : `Marked "${effectiveDone.title}" done. Moved to step ${String(nextIndex + 1)}.`,
        focusRequestCounter: state.focusRequestCounter + 1,
      };
    }

    case 'EDIT_STEP': {
      if (!state.workspace) return state;
      if (state.locked) {
        return {
          ...state,
          liveAnnouncement: 'Controls are locked. Unlock controls to edit steps.',
        };
      }
      const targetStep = state.workspace.steps.find((s) => s.id === action.id);
      if (!targetStep) {
        return {
          ...state,
          errorMessage: 'Cannot edit unknown step.',
          liveAnnouncement: 'Cannot edit unknown step.',
        };
      }

      const schema = action.field === 'title' ? StepTitleSchema : StepDetailSchema;
      const parsed = schema.safeParse(action.value);
      if (!parsed.success) {
        const issue = parsed.error.issues[0]?.message ?? 'Invalid step text.';
        return {
          ...state,
          errorMessage: issue,
          liveAnnouncement: `Edit rejected: ${issue}`,
        };
      }

      const currentEffective = resolveEffectiveStep(targetStep, state.edits);
      const previousValue = currentEffective[action.field];
      if (previousValue === parsed.data) {
        return state;
      }

      const nextEdits = applyEditToMap(state.edits, targetStep, action.field, parsed.data);
      const undoEntry: UndoEntry = {
        kind: 'EDIT_STEP',
        stepId: targetStep.id,
        field: action.field,
        previousValue,
      };

      return {
        ...state,
        edits: nextEdits,
        undoStack: pushUndoEntry(state.undoStack, undoEntry),
        errorMessage: null,
        liveAnnouncement: `Updated step ${action.field}.`,
      };
    }

    case 'UNDO': {
      if (!state.workspace) return state;
      if (state.locked) {
        return {
          ...state,
          liveAnnouncement: 'Controls are locked. Unlock controls to undo.',
        };
      }
      const lastEntry = state.undoStack[state.undoStack.length - 1];
      if (!lastEntry) {
        return {
          ...state,
          liveAnnouncement: 'Nothing to undo.',
        };
      }

      const remainingStack = state.undoStack.slice(0, -1);

      if (lastEntry.kind === 'DONE') {
        const maxIndex = Math.max(0, state.workspace.steps.length - 1);
        const restoredIndex = Math.min(lastEntry.previousActiveIndex, maxIndex);
        return {
          ...state,
          completedStepIds: [...lastEntry.previousCompletedIds],
          activeStepIndex: restoredIndex,
          undoStack: remainingStack,
          liveAnnouncement: `Undid completion. Returned to step ${String(restoredIndex + 1)}.`,
          focusRequestCounter: state.focusRequestCounter + 1,
        };
      }

      const targetStep = state.workspace.steps.find((s) => s.id === lastEntry.stepId);
      if (!targetStep) {
        return {
          ...state,
          undoStack: remainingStack,
          liveAnnouncement: 'Undid previous action.',
        };
      }
      const nextEdits = applyEditToMap(
        state.edits,
        targetStep,
        lastEntry.field,
        lastEntry.previousValue,
      );
      return {
        ...state,
        edits: nextEdits,
        undoStack: remainingStack,
        liveAnnouncement: `Undid edit to step ${lastEntry.field}.`,
      };
    }

    case 'READ': {
      if (!state.workspace) return state;
      const activeStep = state.workspace.steps[state.activeStepIndex];
      if (!activeStep) return state;
      const effective = resolveEffectiveStep(activeStep, state.edits);
      return {
        ...state,
        liveAnnouncement: `Step ${String(state.activeStepIndex + 1)}: ${effective.title}. ${effective.detail}`,
      };
    }

    case 'ASK_AI': {
      if (!state.workspace) return state;
      return {
        ...state,
        pendingAskAi: { mode: action.mode },
        liveAnnouncement: `Confirm AI ${action.mode} request or cancel.`,
      };
    }

    case 'CONFIRM': {
      if (!state.pendingAskAi) return state;
      return {
        ...state,
        confirmSignalCounter: state.confirmSignalCounter + 1,
      };
    }

    case 'CANCEL': {
      if (!state.pendingAskAi) return state;
      return {
        ...state,
        pendingAskAi: null,
        liveAnnouncement: 'AI request cancelled.',
      };
    }

    case 'SET_AI_RESPONSE':
      return {
        ...state,
        pendingAskAi: null,
        aiResponse: action.reply,
        liveAnnouncement: `${action.reply.title} ready.`,
      };

    case 'USE_OFFLINE_ASSIST': {
      if (!state.workspace) return state;
      const activeStep = state.workspace.steps[state.activeStepIndex];
      if (!activeStep) return state;
      const effective = resolveEffectiveStep(activeStep, state.edits);
      const reply = buildOfflineAssistReply(action.mode, effective, state.workspace.title);
      return {
        ...state,
        pendingAskAi: null,
        aiResponse: reply,
        liveAnnouncement: `${reply.title} ready.`,
      };
    }

    case 'CLOSE_AI_PANEL':
      return {
        ...state,
        aiResponse: null,
      };

    case 'SET_TIMER': {
      if (!state.workspace) return state;
      if (state.locked) {
        return {
          ...state,
          liveAnnouncement: 'Controls are locked. Unlock controls to set a timer.',
        };
      }
      const parsed = TimerSecondsSchema.safeParse(action.seconds);
      if (!parsed.success) {
        const msg = parsed.error.issues[0]?.message ?? 'Invalid timer duration.';
        return {
          ...state,
          errorMessage: msg,
          liveAnnouncement: msg,
        };
      }
      return {
        ...state,
        timerSecondsRemaining: parsed.data,
        timerRunning: true,
        errorMessage: null,
        liveAnnouncement: `Step timer started for ${String(parsed.data)} seconds.`,
      };
    }

    case 'TOGGLE_TIMER_RUNNING': {
      if (state.timerSecondsRemaining === null || state.timerSecondsRemaining <= 0) {
        return state;
      }
      const nextRunning = !state.timerRunning;
      return {
        ...state,
        timerRunning: nextRunning,
        liveAnnouncement: nextRunning ? 'Timer resumed.' : 'Timer paused.',
      };
    }

    case 'TICK_TIMER': {
      if (!state.timerRunning || state.timerSecondsRemaining === null) {
        return state;
      }
      if (state.timerSecondsRemaining <= 1) {
        return {
          ...state,
          timerSecondsRemaining: 0,
          timerRunning: false,
          liveAnnouncement: 'Step timer finished!',
        };
      }
      return {
        ...state,
        timerSecondsRemaining: state.timerSecondsRemaining - 1,
      };
    }

    case 'CLEAR_TIMER':
      return {
        ...state,
        timerSecondsRemaining: null,
        timerRunning: false,
        liveAnnouncement: 'Timer cleared.',
      };
  }
}

export interface WorkspaceContextValue {
  state: WorkspaceState;
  activeStep: EffectiveStep | null;
  effectiveSteps: EffectiveStep[];
  dispatchAction: ActionDispatcher;
  dispatchSystem: React.Dispatch<WorkspaceSystemAction>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function speakPlainText(text: string, language: 'en' | 'hi' = 'en'): string | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return 'Speech synthesis is not supported in this browser; step text is shown on screen.';
  }
  const targetLang = language === 'hi' ? 'hi-IN' : 'en-US';
  const langPrefix = language === 'hi' ? 'hi' : 'en';

  try {
    const voices = typeof window.speechSynthesis.getVoices === 'function'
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
      return `No ${language === 'hi' ? 'Hindi' : 'English'} speech synthesis voice was found in this browser; reading with fallback or screen display.`;
    }
    return null;
  } catch {
    return 'Speech synthesis could not play audio in this browser; step text is shown on screen.';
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
    state.workspace,
    state.activeStepIndex,
    state.completedStepIds,
    state.edits,
    state.undoStack,
    state.locked,
    state.inputMode,
    state.preferences,
    initialStorage,
    state,
  ]);

  useEffect(() => {
    if (!state.timerRunning) {
      return;
    }
    const intervalId = window.setInterval(() => {
      dispatch({ type: 'TICK_TIMER' });
    }, 1000);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [state.timerRunning]);

  const effectiveSteps = useMemo<EffectiveStep[]>(() => {
    if (!state.workspace) return [];
    return state.workspace.steps.map((step) => resolveEffectiveStep(step, state.edits));
  }, [state.workspace, state.edits]);

  const activeStep = effectiveSteps[state.activeStepIndex] ?? null;

  const dispatchAction = useMemo<ActionDispatcher>(
    () =>
      createActionDispatcher((action: Action, source: InputSource) => {
        dispatch({ type: 'RECORD_ACTION_SOURCE', source });
        dispatch(action);
        if (action.type === 'READ' && activeStep) {
          const lang = state.workspace?.language ?? 'en';
          const voiceNotice = speakPlainText(
            `Step ${String(state.activeStepIndex + 1)}: ${activeStep.title}. ${activeStep.detail}`,
            lang,
          );
          if (voiceNotice) {
            dispatch({ type: 'ANNOUNCE', message: voiceNotice });
          }
        }
      }),
    [activeStep, state.activeStepIndex, state.workspace?.language],
  );

  const dispatchSystem = useCallback((action: WorkspaceSystemAction) => {
    if (action.type === 'RESET_ALL') {
      clearPersistedState(initialStorage);
    }
    dispatch(action);
  }, [initialStorage]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      state,
      activeStep,
      effectiveSteps,
      dispatchAction,
      dispatchSystem,
    }),
    [state, activeStep, effectiveSteps, dispatchAction, dispatchSystem],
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
