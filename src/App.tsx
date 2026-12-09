import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { AlertTriangle, Settings, SlidersHorizontal } from 'lucide-react';
import { useKeyboardControl } from './hooks/useKeyboardControl';
import { ApiClientError, requestStepAssist } from './lib/apiClient';
import { AskAiDialog } from './components/AskAiDialog';
import { SettingsModal } from './components/SettingsModal';
import { WelcomeConsent } from './components/WelcomeConsent';
import { WorkspaceView } from './components/WorkspaceView';
import { useWorkspace, WorkspaceProvider } from './store/workspaceStore';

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
  const { state, activeStep, effectiveSteps, dispatchAction, dispatchSystem } = useWorkspace();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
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

  const handleCancelAskAi = useCallback(() => {
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    setAiLoading(false);
    setAiError(null);
    dispatchAction({ type: 'CANCEL' }, 'system');
  }, [dispatchAction]);

  const handleConfirmAskAi = useCallback(
    async (question?: string) => {
      if (!state.workspace || !activeStep || !state.pendingAskAi) return;
      aiAbortRef.current?.abort();
      const controller = new AbortController();
      aiAbortRef.current = controller;
      setAiLoading(true);
      setAiError(null);

      try {
        const reply = await requestStepAssist(
          {
            mode: state.pendingAskAi.mode,
            workspaceTitle: state.workspace.title,
            stepId: activeStep.id,
            stepTitle: activeStep.title,
            stepDetail: activeStep.detail,
            language: state.workspace.language ?? 'en',
            question,
          },
          { signal: controller.signal },
        );
        dispatchSystem({
          type: 'SET_AI_RESPONSE',
          reply: {
            mode: state.pendingAskAi.mode,
            stepId: activeStep.id,
            title: reply.title,
            body: reply.answer,
            keyPoints: reply.keyPoints,
            isDemoOffline: false,
          },
        });
      } catch (err) {
        if (err instanceof ApiClientError && err.isCancelled) {
          return;
        }
        setAiError(
          err instanceof Error
            ? err.message
            : 'Unable to reach Gemini right now. You can use the Offline Helper instead.',
        );
      } finally {
        setAiLoading(false);
      }
    },
    [state.workspace, activeStep, state.pendingAskAi, dispatchSystem],
  );

  const handleEscape = useCallback(() => {
    if (settingsOpen) {
      setSettingsOpen(false);
      return;
    }
    if (state.pendingAskAi) {
      handleCancelAskAi();
      return;
    }
    if (state.aiResponse) {
      dispatchSystem({ type: 'CLOSE_AI_PANEL' });
      return;
    }
    if (state.locked) {
      dispatchAction({ type: 'LOCK_TOGGLE' }, 'keyboard');
    }
  }, [settingsOpen, state.pendingAskAi, state.aiResponse, state.locked, handleCancelAskAi, dispatchSystem, dispatchAction]);

  useKeyboardControl({
    enabled: state.hasConsented && state.workspace !== null,
    singleKeyShortcuts: state.preferences.singleKeyShortcuts,
    isModalOpen: settingsOpen || state.pendingAskAi !== null,
    dispatchAction,
    onEscape: handleEscape,
  });

  return (
    <div className="min-h-screen flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 aura-btn-primary rounded-xl px-4 py-2 font-semibold"
      >
        Skip to main content
      </a>

      <header className="aura-surface border-x-0 border-t-0">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <SlidersHorizontal className="h-6 w-6 shrink-0" aria-hidden="true" />
            <div>
              <span className="text-lg font-bold tracking-tight block">AuraControl</span>
              <span className="text-xs block" style={{ color: 'var(--text-secondary)' }}>
                Accessible Multimodal Workspace
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSettingsOpen(true);
              }}
              className="aura-btn-secondary min-h-11 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
              Settings
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 py-6 space-y-4">
        {state.storageNotice ? (
          <div
            role="alert"
            className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 border"
            style={{
              backgroundColor: 'var(--status-warn-bg)',
              color: 'var(--status-warn-text)',
              borderColor: 'var(--border-color)',
            }}
          >
            <div className="flex items-center gap-2.5 text-sm font-semibold">
              <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{state.storageNotice}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  dispatchSystem({ type: 'RESET_ALL' });
                }}
                className="aura-btn-secondary min-h-11 rounded-xl px-3.5 py-1.5 text-sm font-semibold cursor-pointer"
              >
                Reset Data
              </button>
              <button
                type="button"
                onClick={() => {
                  dispatchSystem({ type: 'DISMISS_STORAGE_NOTICE' });
                }}
                className="aura-btn-secondary min-h-11 rounded-xl px-3.5 py-1.5 text-sm font-semibold cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        ) : null}

        {!state.hasConsented ? (
          <WelcomeConsent
            onAcceptConsent={(sampleId) => {
              dispatchSystem({ type: 'ACCEPT_CONSENT', sampleId });
            }}
            onOpenSettings={() => {
              setSettingsOpen(true);
            }}
          />
        ) : (
          <WorkspaceView
            state={state}
            activeStep={activeStep}
            effectiveSteps={effectiveSteps}
            dispatchAction={dispatchAction}
            dispatchSystem={dispatchSystem}
          />
        )}

        <div aria-live="polite" aria-atomic="true" className="sr-only">
          {debouncedAnnouncement}
        </div>
      </main>

      <footer className="aura-surface border-x-0 border-b-0 mt-auto">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
          <span>AuraControl — Multimodal Accessible AI Workspace</span>
          <span>Camera frames stay on-device; AI prompts go to Gemini only on submit/confirm.</span>
        </div>
      </footer>

      {state.workspace && activeStep && state.pendingAskAi ? (
        <AskAiDialog
          isOpen
          mode={state.pendingAskAi.mode}
          workspaceTitle={state.workspace.title}
          step={activeStep}
          language={state.workspace.language ?? 'en'}
          loading={aiLoading}
          errorMessage={aiError}
          confirmSignalCounter={state.confirmSignalCounter}
          onConfirm={(question) => {
            void handleConfirmAskAi(question);
          }}
          onUseOfflineFallback={() => {
            if (!state.pendingAskAi) return;
            setAiError(null);
            dispatchSystem({ type: 'USE_OFFLINE_ASSIST', mode: state.pendingAskAi.mode });
          }}
          onCancel={handleCancelAskAi}
        />
      ) : null}

      <SettingsModal
        isOpen={settingsOpen}
        preferences={state.preferences}
        onUpdatePreferences={(patch) => {
          dispatchSystem({ type: 'UPDATE_PREFERENCES', patch });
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
