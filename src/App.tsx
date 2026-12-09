import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { AskAiDialog } from './components/AskAiDialog';
import { BottomDock } from './components/BottomDock';
import { CameraConsentDialog } from './components/CameraConsentDialog';
import { FloatingCard } from './components/FloatingCard';
import { HandOverlay } from './components/HandOverlay';
import { SettingsModal } from './components/SettingsModal';
import { TopHud } from './components/TopHud';
import { useGestureLoop } from './hooks/useGestureLoop';
import { useKeyboardControl } from './hooks/useKeyboardControl';
import { useSpeech } from './hooks/useSpeech';
import { ApiClientError, fetchApiHealth, sendAgentMessage } from './lib/apiClient';
import { DEMO_SCENARIOS, matchDemoResponse, type DemoScenarioId } from './lib/sampleWorkspaces';
import {
  summarizeCardForAgent,
  useWorkspace,
  WorkspaceProvider,
} from './store/workspaceStore';

const ANNOUNCEMENT_DEBOUNCE_MS = 150;
const HEALTH_TIMEOUT_MS = 5000;
const VOICE_SEND_COUNTDOWN_MS = 1500;
const AGENT_CONTEXT_CARD_LIMIT = 8;
const AGENT_CONTEXT_TURN_LIMIT = 6;

function useResolvedTheme(preference: 'light' | 'dark' | 'system'): 'light' | 'dark' {
  const [systemDark, setSystemDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent): void => {
      setSystemDark(event.matches);
    };
    mq.addEventListener('change', onChange);
    return () => {
      mq.removeEventListener('change', onChange);
    };
  }, []);

  if (preference === 'system') {
    return systemDark ? 'dark' : 'light';
  }
  return preference;
}

function useDebouncedAnnouncement(value: string, delayMs = ANNOUNCEMENT_DEBOUNCE_MS): string {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => {
      window.clearTimeout(timer);
    };
  }, [value, delayMs]);

  return debounced;
}

function AuraControlShell(): ReactElement {
  const { state, focusedCard, dispatchAction, dispatchSystem } = useWorkspace();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const agentAbortRef = useRef<AbortController | null>(null);
  const activeAgentRequestIdRef = useRef(0);
  const voiceTimerRef = useRef<number | null>(null);

  const stateSnapshotRef = useRef(state);
  stateSnapshotRef.current = state;

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [hudMenuOpen, setHudMenuOpen] = useState(false);
  const [cameraConsentOpen, setCameraConsentOpen] = useState(false);
  const [agentLoading, setAgentLoading] = useState(false);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [pendingVoiceText, setPendingVoiceText] = useState<string | null>(null);

  const resolvedTheme = useResolvedTheme(state.preferences.theme);
  const debouncedAnnouncement = useDebouncedAnnouncement(state.liveAnnouncement);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme;
    root.dataset.contrast = state.preferences.highContrast ? 'high' : 'standard';
    root.dataset.textSize = state.preferences.textSize;
    root.dataset.reducedMotion = state.preferences.reducedMotion ? 'true' : 'false';
  }, [
    resolvedTheme,
    state.preferences.highContrast,
    state.preferences.textSize,
    state.preferences.reducedMotion,
  ]);

  useEffect(() => {
    const controller = new AbortController();
    fetchApiHealth({ signal: controller.signal, timeoutMs: HEALTH_TIMEOUT_MS })
      .then((health) => {
        dispatchSystem({
          type: 'SET_DEMO_MODE',
          isDemoMode: !(health.geminiConfigured && health.modelConfigured),
        });
      })
      .catch(() => {
        dispatchSystem({ type: 'SET_DEMO_MODE', isDemoMode: true });
      });
    return () => {
      controller.abort();
    };
  }, [dispatchSystem]);

  const sendToAgent = useCallback(
    async (message: string) => {
      const trimmed = message.trim();
      if (!trimmed) return;

      agentAbortRef.current?.abort();
      const requestId = activeAgentRequestIdRef.current + 1;
      activeAgentRequestIdRef.current = requestId;

      const snapshot = stateSnapshotRef.current;
      dispatchAction({ type: 'SUBMIT_MESSAGE', message: trimmed }, 'system');

      if (snapshot.isDemoMode) {
        const demo = matchDemoResponse(trimmed);
        dispatchAction(
          { type: 'APPLY_AGENT_OPERATIONS', say: demo.say, operations: demo.actions },
          'agent',
        );
        setAgentError(null);
        setAgentLoading(false);
        return;
      }

      const controller = new AbortController();
      agentAbortRef.current = controller;
      setAgentLoading(true);
      setAgentError(null);

      try {
        const reply = await sendAgentMessage(
          {
            message: trimmed,
            lang: snapshot.language,
            context: {
              cards: snapshot.cards.slice(0, AGENT_CONTEXT_CARD_LIMIT).map((c) => ({
                id: c.id,
                type: c.type,
                title: c.title,
                summary: summarizeCardForAgent(c),
              })),
              focusedId: snapshot.focusedCardId,
              recentTurns: snapshot.recentTurns.slice(-AGENT_CONTEXT_TURN_LIMIT),
            },
          },
          { signal: controller.signal },
        );
        if (requestId !== activeAgentRequestIdRef.current) return;
        dispatchAction(
          { type: 'APPLY_AGENT_OPERATIONS', say: reply.say, operations: reply.actions },
          'agent',
        );
      } catch (err) {
        if (requestId !== activeAgentRequestIdRef.current) return;
        if (err instanceof ApiClientError && err.isCancelled) return;
        const fallback = matchDemoResponse(trimmed);
        dispatchSystem({ type: 'SET_DEMO_MODE', isDemoMode: true });
        setAgentError(
          err instanceof Error
            ? `${err.message} Using Demo Mode response.`
            : 'Agent unavailable; using Demo Mode response.',
        );
        dispatchAction(
          { type: 'APPLY_AGENT_OPERATIONS', say: fallback.say, operations: fallback.actions },
          'agent',
        );
      } finally {
        if (requestId === activeAgentRequestIdRef.current) {
          agentAbortRef.current = null;
          setAgentLoading(false);
        }
      }
    },
    [dispatchAction, dispatchSystem],
  );

  const cancelVoiceCountdown = useCallback(() => {
    if (voiceTimerRef.current !== null) {
      window.clearTimeout(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    setPendingVoiceText(null);
  }, []);

  useEffect(() => {
    return () => {
      cancelVoiceCountdown();
      activeAgentRequestIdRef.current += 1;
      agentAbortRef.current?.abort();
    };
  }, [cancelVoiceCountdown]);

  const handleAgentTranscript = useCallback(
    (transcript: string) => {
      cancelVoiceCountdown();
      setPendingVoiceText(transcript);
      voiceTimerRef.current = window.setTimeout(() => {
        voiceTimerRef.current = null;
        setPendingVoiceText(null);
        void sendToAgent(transcript);
      }, VOICE_SEND_COUNTDOWN_MS);
    },
    [cancelVoiceCountdown, sendToAgent],
  );

  const handleListeningChange = useCallback(
    (listening: boolean, announcement?: string) => {
      dispatchSystem({ type: 'SET_LISTENING', listening, announcement });
    },
    [dispatchSystem],
  );

  const handleAnnounce = useCallback(
    (message: string) => {
      dispatchSystem({ type: 'ANNOUNCE', message });
    },
    [dispatchSystem],
  );

  const handleSetMoveMode = useCallback(
    (cardId: string | null) => {
      dispatchSystem({ type: 'SET_MOVE_MODE', cardId });
    },
    [dispatchSystem],
  );

  const speech = useSpeech({
    isListening: state.isListening,
    language: state.language === 'hi' ? 'hi-IN' : 'en-US',
    dispatchAction,
    onListeningChange: handleListeningChange,
    onAgentTranscript: handleAgentTranscript,
  });

  const {
    hud,
    viewportSize,
    isSupported: cameraSupported,
    startCamera,
    stopCamera,
    clearError: clearCameraError,
  } = useGestureLoop({
    videoRef,
    canvasRef,
    locked: state.locked,
    isConfirmationOpen: state.pendingAskAi !== null,
    showHandLines: state.preferences.showHandLines,
    reducedMotion: state.preferences.reducedMotion,
    dispatchAction,
    onAnnounce: handleAnnounce,
  });

  const cameraRunning =
    hud.status === 'active' || hud.status === 'initializing' || hud.status === 'paused';

  const handleCameraButtonClick = useCallback(() => {
    if (cameraRunning) {
      stopCamera();
      return;
    }
    if (stateSnapshotRef.current.hasConsented) {
      void startCamera();
    } else {
      setCameraConsentOpen(true);
    }
  }, [cameraRunning, startCamera, stopCamera]);

  const handleCancelRequest = useCallback(() => {
    activeAgentRequestIdRef.current += 1;
    agentAbortRef.current?.abort();
    agentAbortRef.current = null;
    setAgentLoading(false);
  }, []);

  const handleCancelAskAi = useCallback(() => {
    handleCancelRequest();
    setAgentError(null);
    dispatchAction({ type: 'CANCEL' }, 'system');
  }, [dispatchAction, handleCancelRequest]);

  const handleConfirmAskAi = useCallback(
    (question?: string) => {
      const snap = stateSnapshotRef.current;
      const target = snap.cards.find((c) => c.id === snap.pendingAskAi?.cardId) ?? focusedCard;
      const prompt =
        question ??
        (target
          ? `Explain "${target.title}" simply and highlight the next safe action.`
          : 'Help me plan my next everyday task.');
      void sendToAgent(prompt);
    },
    [focusedCard, sendToAgent],
  );

  const handleEscape = useCallback(() => {
    if (cameraConsentOpen) {
      setCameraConsentOpen(false);
      return;
    }
    if (settingsOpen) {
      setSettingsOpen(false);
      return;
    }
    if (state.pendingAskAi) {
      handleCancelAskAi();
      return;
    }
    if (state.moveModeCardId) {
      dispatchSystem({ type: 'SET_MOVE_MODE', cardId: null });
      return;
    }
    if (hudMenuOpen) {
      setHudMenuOpen(false);
      return;
    }
    if (state.locked) {
      dispatchAction({ type: 'LOCK_TOGGLE' }, 'keyboard');
    }
  }, [
    cameraConsentOpen,
    settingsOpen,
    state.pendingAskAi,
    state.moveModeCardId,
    hudMenuOpen,
    state.locked,
    handleCancelAskAi,
    dispatchSystem,
    dispatchAction,
  ]);

  useKeyboardControl({
    enabled: true,
    singleKeyShortcuts: state.preferences.singleKeyShortcuts,
    isModalOpen:
      settingsOpen || cameraConsentOpen || state.pendingAskAi !== null || state.moveModeCardId !== null,
    dispatchAction,
    onEscape: handleEscape,
  });

  const handleSendMessage = useCallback(
    (msg: string) => {
      void sendToAgent(msg);
    },
    [sendToAgent],
  );

  const handleRunDemoScenario = useCallback(
    (scenarioId: DemoScenarioId) => {
      const scenario = DEMO_SCENARIOS.find((d) => d.id === scenarioId);
      if (!scenario) return;
      dispatchAction({ type: 'SUBMIT_MESSAGE', message: scenario.prompt }, 'touch');
      dispatchAction(
        {
          type: 'APPLY_AGENT_OPERATIONS',
          say: scenario.response.say,
          operations: scenario.response.actions,
        },
        'agent',
      );
    },
    [dispatchAction],
  );

  const cycleTheme = useCallback(() => {
    const order = ['system', 'light', 'dark'] as const;
    const idx = order.indexOf(stateSnapshotRef.current.preferences.theme);
    const next = order[(idx + 1) % order.length] ?? 'system';
    dispatchSystem({ type: 'UPDATE_PREFERENCES', patch: { theme: next } });
  }, [dispatchSystem]);

  const handleToggleHudMenu = useCallback(() => {
    setHudMenuOpen((prev) => !prev);
  }, []);

  const handleCloseHudMenu = useCallback(() => {
    setHudMenuOpen(false);
  }, []);

  const handleOpenSettings = useCallback(() => {
    setSettingsOpen(true);
  }, []);

  return (
    <div className="relative min-h-screen overflow-hidden">
      <a
        href="#dock-input"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 aura-btn-primary rounded-xl px-4 py-2 font-semibold"
      >
        Skip to controls
      </a>

      <HandOverlay
        videoRef={videoRef}
        canvasRef={canvasRef}
        cameraRunning={cameraRunning}
        isPinching={hud.isPinching}
        cursorPosition={hud.cursorPosition}
        gestureLabel={hud.gestureLabel}
        holdProgress={hud.holdProgress}
        palmPosition={hud.palmPosition}
        viewportSize={viewportSize}
      />

      {/* Main focus region ordered: Dock -> Cards */}
      <main id="main-content" tabIndex={-1} className="relative z-20 min-h-screen">
        {state.storageNotice ? (
          <div
            role="alert"
            className="fixed top-16 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,540px)] aura-surface rounded-2xl p-3.5 shadow-xl flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <span className="font-semibold">{state.storageNotice}</span>
            <button
              type="button"
              onClick={() => {
                dispatchSystem({ type: 'DISMISS_STORAGE_NOTICE' });
              }}
              className="aura-btn-secondary min-h-11 rounded-xl px-3 py-1 font-semibold cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {hud.errorMessage ? (
          <div
            role="alert"
            className="fixed top-16 left-4 z-40 w-[min(92vw,420px)] rounded-2xl p-3.5 shadow-xl flex flex-wrap items-center justify-between gap-2 text-xs border"
            style={{
              backgroundColor: 'var(--status-error-bg)',
              color: 'var(--status-error-text)',
              borderColor: 'var(--border-color)',
            }}
          >
            <span className="font-semibold">{hud.errorMessage}</span>
            <button
              type="button"
              onClick={clearCameraError}
              className="aura-btn-secondary min-h-11 rounded-xl px-3 py-1 font-semibold cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        <BottomDock
          locked={state.locked}
          isListening={state.isListening}
          speechSupported={speech.isSupported}
          speechStatus={speech.status}
          transcript={speech.transcript}
          speechError={speech.errorMessage}
          agentLoading={agentLoading}
          agentError={agentError}
          lastAgentSay={state.lastAgentSay}
          pendingVoiceAgentText={pendingVoiceText}
          canUndo={state.undoStack.length > 0}
          hasFocusedStepsCard={focusedCard?.type === 'steps'}
          hasAnyCard={state.cards.length > 0}
          singleKeyShortcuts={state.preferences.singleKeyShortcuts}
          dispatchAction={dispatchAction}
          onSendMessage={handleSendMessage}
          onCancelRequest={handleCancelRequest}
          onCancelVoiceSend={cancelVoiceCountdown}
          onClearSpeechError={speech.clearError}
          onRunDemoScenario={handleRunDemoScenario}
        />

        {/* Layer 3: Floating cards */}
        <section aria-label="Workspace cards">
          {state.cards.length === 0 ? (
            <div className="fixed top-24 left-1/2 -translate-x-1/2 z-20 w-[min(92vw,520px)] aura-card-glass rounded-2xl p-5 shadow-xl space-y-2 text-center">
              <h2 className="text-lg font-bold">Camera-First Hands-Free Workspace</h2>
              <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                Type or speak a task below, turn on your camera for hand gestures &amp; pinch-drag,
                or pick a Demo Mode card set in the dock.
              </p>
            </div>
          ) : (
            state.cards.map((card) => (
              <FloatingCard
                key={card.id}
                card={card}
                isFocused={focusedCard?.id === card.id}
                isMoveMode={state.moveModeCardId === card.id}
                locked={state.locked}
                focusTrigger={state.focusRequestCounter}
                dispatchAction={dispatchAction}
                onSetMoveMode={handleSetMoveMode}
                onAnnounce={handleAnnounce}
              />
            ))
          )}
        </section>

        <div aria-live="polite" aria-atomic="true" className="sr-only">
          {debouncedAnnouncement}
        </div>
      </main>

      <TopHud
        cameraSupported={cameraSupported}
        cameraRunning={cameraRunning}
        cameraStatus={hud.status}
        delegate={hud.delegate}
        isListening={state.isListening}
        isDemoMode={state.isDemoMode}
        hudMenuOpen={hudMenuOpen}
        preferences={state.preferences}
        onCameraButtonClick={handleCameraButtonClick}
        onToggleHudMenu={handleToggleHudMenu}
        onCloseHudMenu={handleCloseHudMenu}
        onOpenSettings={handleOpenSettings}
        onCycleTheme={cycleTheme}
        dispatchSystem={dispatchSystem}
        dispatchAction={dispatchAction}
      />

      <CameraConsentDialog
        isOpen={cameraConsentOpen}
        onAllow={() => {
          setCameraConsentOpen(false);
          dispatchSystem({ type: 'ACCEPT_CONSENT' });
          void startCamera();
        }}
        onCancel={() => {
          setCameraConsentOpen(false);
        }}
      />

      {state.pendingAskAi ? (
        <AskAiDialog
          isOpen
          mode={state.pendingAskAi.mode}
          targetCard={
            state.cards.find((c) => c.id === state.pendingAskAi?.cardId) ?? focusedCard
          }
          language={state.language}
          loading={agentLoading}
          errorMessage={agentError}
          confirmSignalCounter={state.confirmSignalCounter}
          onConfirm={handleConfirmAskAi}
          onCancel={handleCancelAskAi}
        />
      ) : null}

      <SettingsModal
        isOpen={settingsOpen}
        preferences={state.preferences}
        language={state.language}
        onUpdatePreferences={(patch) => {
          dispatchSystem({ type: 'UPDATE_PREFERENCES', patch });
        }}
        onChangeLanguage={(language) => {
          dispatchSystem({ type: 'SET_LANGUAGE', language });
        }}
        onResetAll={() => {
          dispatchSystem({ type: 'RESET_ALL' });
        }}
        onClose={() => {
          setSettingsOpen(false);
        }}
      />
    </div>
  );
}

export function App(): ReactElement {
  return (
    <WorkspaceProvider>
      <AuraControlShell />
    </WorkspaceProvider>
  );
}
