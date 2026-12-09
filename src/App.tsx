import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import {
  Camera,
  CameraOff,
  Contrast,
  Hand,
  LayoutGrid,
  Menu,
  Mic,
  Palette,
  Settings,
  Sparkles,
} from 'lucide-react';
import { AskAiDialog } from './components/AskAiDialog';
import { BottomDock } from './components/BottomDock';
import { CameraConsentDialog } from './components/CameraConsentDialog';
import { FloatingCard } from './components/FloatingCard';
import { SettingsModal } from './components/SettingsModal';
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

function useDebouncedAnnouncement(value: string, delayMs = 150): string {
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
  const voiceTimerRef = useRef<number | null>(null);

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
    fetchApiHealth({ signal: controller.signal, timeoutMs: 5000 })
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
      const controller = new AbortController();
      agentAbortRef.current = controller;
      setAgentLoading(true);
      setAgentError(null);
      dispatchAction({ type: 'SUBMIT_MESSAGE', message: trimmed }, 'system');

      if (state.isDemoMode) {
        const demo = matchDemoResponse(trimmed);
        dispatchAction(
          { type: 'APPLY_AGENT_OPERATIONS', say: demo.say, operations: demo.actions },
          'agent',
        );
        setAgentLoading(false);
        return;
      }

      try {
        const reply = await sendAgentMessage(
          {
            message: trimmed,
            lang: state.language,
            context: {
              cards: state.cards.slice(0, 8).map((c) => ({
                id: c.id,
                type: c.type,
                title: c.title,
                summary: summarizeCardForAgent(c),
              })),
              focusedId: state.focusedCardId,
              recentTurns: state.recentTurns.slice(-6),
            },
          },
          { signal: controller.signal },
        );
        dispatchAction(
          { type: 'APPLY_AGENT_OPERATIONS', say: reply.say, operations: reply.actions },
          'agent',
        );
      } catch (err) {
        if (err instanceof ApiClientError && err.isCancelled) {
          return;
        }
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
        setAgentLoading(false);
      }
    },
    [
      state.isDemoMode,
      state.language,
      state.cards,
      state.focusedCardId,
      state.recentTurns,
      dispatchAction,
      dispatchSystem,
    ],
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
      }, 1500);
    },
    [cancelVoiceCountdown, sendToAgent],
  );

  const handleListeningChange = useCallback(
    (listening: boolean, announcement?: string) => {
      dispatchSystem({ type: 'SET_LISTENING', listening, announcement });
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

  const { hud, isSupported: cameraSupported, startCamera, stopCamera, clearError: clearCameraError } =
    useGestureLoop({
      videoRef,
      canvasRef,
      locked: state.locked,
      isConfirmationOpen: state.pendingAskAi !== null,
      showHandLines: state.preferences.showHandLines,
      reducedMotion: state.preferences.reducedMotion,
      dispatchAction,
      onAnnounce: (message) => {
        dispatchSystem({ type: 'ANNOUNCE', message });
      },
    });

  const cameraRunning =
    hud.status === 'active' || hud.status === 'initializing' || hud.status === 'paused';

  const handleCameraButtonClick = (): void => {
    if (cameraRunning) {
      stopCamera();
      return;
    }
    if (state.hasConsented) {
      void startCamera();
    } else {
      setCameraConsentOpen(true);
    }
  };

  const handleCancelAskAi = useCallback(() => {
    agentAbortRef.current?.abort();
    agentAbortRef.current = null;
    setAgentLoading(false);
    setAgentError(null);
    dispatchAction({ type: 'CANCEL' }, 'system');
  }, [dispatchAction]);

  const handleConfirmAskAi = useCallback(
    (question?: string) => {
      const target =
        state.cards.find((c) => c.id === state.pendingAskAi?.cardId) ?? focusedCard;
      const prompt =
        question ??
        (target
          ? `Explain "${target.title}" simply and highlight the next safe action.`
          : 'Help me plan my next everyday task.');
      void sendToAgent(prompt);
    },
    [state.cards, state.pendingAskAi?.cardId, focusedCard, sendToAgent],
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

  const handleRunDemoScenario = (scenarioId: DemoScenarioId): void => {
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
  };

  const palmClamped = hud.palmPosition
    ? {
        x: Math.min(Math.max(70, hud.palmPosition.x), (typeof window !== 'undefined' ? window.innerWidth : 1280) - 90),
        y: Math.min(Math.max(80, hud.palmPosition.y), (typeof window !== 'undefined' ? window.innerHeight : 720) - 160),
      }
    : null;

  const holdRadius = 14;
  const holdCircumference = 2 * Math.PI * holdRadius;
  const holdOffset = holdCircumference * (1 - Math.min(1, Math.max(0, hud.holdProgress)));

  const cycleTheme = (): void => {
    const order = ['system', 'light', 'dark'] as const;
    const idx = order.indexOf(state.preferences.theme);
    const next = order[(idx + 1) % order.length] ?? 'system';
    dispatchSystem({ type: 'UPDATE_PREFERENCES', patch: { theme: next } });
  };

  return (
    <div className="relative min-h-screen overflow-hidden">
      <a
        href="#dock-input"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 aura-btn-primary rounded-xl px-4 py-2 font-semibold"
      >
        Skip to controls
      </a>

      {/* Layer 1: Camera backdrop / dark gradient fallback */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950"
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          aria-hidden="true"
          className={`h-full w-full object-cover -scale-x-100 ${cameraRunning ? 'opacity-100' : 'opacity-0'}`}
        />
        {cameraRunning ? <div className="fixed inset-0 bg-slate-950/35 pointer-events-none" /> : null}
      </div>

      {/* Layer 2: Hand canvas + DOM gesture ring & pinch cursor */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="fixed inset-0 z-10 h-full w-full pointer-events-none"
      />

      {hud.isPinching && hud.cursorPosition ? (
        <div
          aria-hidden="true"
          style={{
            left: `${String(hud.cursorPosition.x)}px`,
            top: `${String(hud.cursorPosition.y)}px`,
          }}
          className="fixed z-25 -translate-x-1/2 -translate-y-1/2 h-5 w-5 rounded-full border-2 border-white bg-sky-400 shadow-lg pointer-events-none"
        />
      ) : null}

      {hud.gestureLabel && palmClamped ? (
        <div
          aria-hidden="true"
          style={{
            left: `${String(palmClamped.x)}px`,
            top: `${String(palmClamped.y)}px`,
          }}
          className="fixed z-25 -translate-x-1/2 -translate-y-1/2 aura-card-glass rounded-full px-3 py-1.5 flex items-center gap-2 shadow-lg pointer-events-none"
        >
          <svg className="h-8 w-8 -rotate-90" viewBox="0 0 36 36">
            <circle
              cx="18"
              cy="18"
              r={holdRadius}
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.25"
              strokeWidth="3"
            />
            <circle
              cx="18"
              cy="18"
              r={holdRadius}
              fill="none"
              stroke="var(--accent-primary)"
              strokeWidth="3"
              strokeDasharray={holdCircumference}
              strokeDashoffset={holdOffset}
            />
          </svg>
          <span className="text-xs font-bold">{hud.gestureLabel.replace('_', ' ')}</span>
        </div>
      ) : null}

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
          onSendMessage={(msg) => {
            void sendToAgent(msg);
          }}
          onCancelRequest={() => {
            agentAbortRef.current?.abort();
            setAgentLoading(false);
          }}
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
                onSetMoveMode={(cardId) => {
                  dispatchSystem({ type: 'SET_MOVE_MODE', cardId });
                }}
                onAnnounce={(message) => {
                  dispatchSystem({ type: 'ANNOUNCE', message });
                }}
              />
            ))
          )}
        </section>

        <div aria-live="polite" aria-atomic="true" className="sr-only">
          {debouncedAnnouncement}
        </div>
      </main>

      {/* Layer 4: Top-left status chips & Top-right menu */}
      <header className="fixed top-0 inset-x-0 z-30 px-3 sm:px-6 pt-3 pointer-events-none flex flex-wrap items-start justify-between gap-2">
        <div className="aura-card-glass rounded-2xl px-3 py-2 shadow-lg flex flex-wrap items-center gap-2 pointer-events-auto">
          <h1 className="text-sm font-bold tracking-tight pr-1">AuraControl</h1>

          <button
            type="button"
            disabled={!cameraSupported}
            onClick={handleCameraButtonClick}
            className={`min-h-11 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
              cameraRunning ? 'aura-btn-primary' : 'aura-btn-secondary'
            }`}
          >
            {cameraRunning ? (
              <>
                <CameraOff className="h-4 w-4" aria-hidden="true" />
                <span>Camera Off</span>
              </>
            ) : (
              <>
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>{cameraSupported ? 'Enable Camera' : 'No Camera'}</span>
              </>
            )}
          </button>

          <span
            className="rounded-full px-2.5 py-1 text-xs font-semibold inline-flex items-center gap-1"
            style={{
              backgroundColor: cameraRunning ? 'var(--status-success-bg)' : 'var(--bg-subtle)',
              color: cameraRunning ? 'var(--status-success-text)' : 'var(--text-primary)',
            }}
          >
            <span className="h-2 w-2 rounded-full bg-current" aria-hidden="true" />
            {hud.status === 'active'
              ? `Cam (${hud.delegate ?? 'Local'})`
              : hud.status === 'initializing'
                ? 'Cam Starting'
                : hud.status === 'paused'
                  ? 'Cam Paused'
                  : 'Cam Off'}
          </span>

          <span
            className="rounded-full px-2.5 py-1 text-xs font-semibold inline-flex items-center gap-1"
            style={{
              backgroundColor: state.isListening ? 'var(--status-success-bg)' : 'var(--bg-subtle)',
              color: state.isListening ? 'var(--status-success-text)' : 'var(--text-primary)',
            }}
          >
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            {state.isListening ? 'Mic On' : 'Mic Off'}
          </span>

          <span
            className="rounded-full px-2.5 py-1 text-xs font-semibold inline-flex items-center gap-1"
            style={{
              backgroundColor: state.isDemoMode ? 'var(--status-warn-bg)' : 'var(--status-success-bg)',
              color: state.isDemoMode ? 'var(--status-warn-text)' : 'var(--status-success-text)',
            }}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {state.isDemoMode ? 'AI: Demo Mode' : 'AI: Gemini'}
          </span>
        </div>

        <div className="relative pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            aria-expanded={hudMenuOpen}
            aria-label="Workspace menu"
            onClick={() => {
              setHudMenuOpen((prev) => !prev);
            }}
            className="aura-card-glass min-h-11 inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-semibold shadow-lg cursor-pointer"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
            <span>Menu</span>
          </button>

          {hudMenuOpen ? (
            <div
              role="menu"
              aria-label="HUD settings menu"
              className="aura-surface absolute right-0 top-13 w-52 rounded-2xl p-2 shadow-2xl space-y-1"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setHudMenuOpen(false);
                  setSettingsOpen(true);
                }}
                className="aura-btn-secondary min-h-11 w-full inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <Settings className="h-4 w-4" aria-hidden="true" />
                <span>Settings</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={cycleTheme}
                className="aura-btn-secondary min-h-11 w-full inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <Palette className="h-4 w-4" aria-hidden="true" />
                <span>Theme: {state.preferences.theme}</span>
              </button>

              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={state.preferences.highContrast}
                onClick={() => {
                  dispatchSystem({
                    type: 'UPDATE_PREFERENCES',
                    patch: { highContrast: !state.preferences.highContrast },
                  });
                }}
                className="aura-btn-secondary min-h-11 w-full inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <Contrast className="h-4 w-4" aria-hidden="true" />
                <span>High Contrast: {state.preferences.highContrast ? 'On' : 'Off'}</span>
              </button>

              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={state.preferences.showHandLines}
                onClick={() => {
                  dispatchSystem({
                    type: 'UPDATE_PREFERENCES',
                    patch: { showHandLines: !state.preferences.showHandLines },
                  });
                }}
                className="aura-btn-secondary min-h-11 w-full inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <Hand className="h-4 w-4" aria-hidden="true" />
                <span>Hand Lines: {state.preferences.showHandLines ? 'On' : 'Off'}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  dispatchAction({ type: 'RESET_LAYOUT' }, 'touch');
                  setHudMenuOpen(false);
                }}
                className="aura-btn-secondary min-h-11 w-full inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                <span>Reset Layout</span>
              </button>
            </div>
          ) : null}
        </div>
      </header>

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

export default App;
