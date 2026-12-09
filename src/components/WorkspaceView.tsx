import { useState, type ReactElement } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  Loader2,
  Lock,
  Mic,
  MicOff,
  PlusCircle,
  RotateCcw,
  Trash2,
  Unlock,
  Volume2,
} from 'lucide-react';
import { SAMPLE_WORKSPACES } from '../lib/sampleWorkspaces';
import type { ActionDispatcher } from '../lib/actions';
import type { EffectiveStep } from '../lib/offlineAssist';
import type { WorkspaceState, WorkspaceSystemAction } from '../store/workspaceStore';
import { CameraHud } from './CameraHud';
import { GoalForm } from './GoalForm';
import { StepCard } from './StepCard';
import { VoiceHud } from './VoiceHud';

export interface WorkspaceViewProps {
  state: WorkspaceState;
  activeStep: EffectiveStep | null;
  effectiveSteps: EffectiveStep[];
  dispatchAction: ActionDispatcher;
  dispatchSystem: React.Dispatch<WorkspaceSystemAction>;
}

export function WorkspaceView({
  state,
  activeStep,
  effectiveSteps,
  dispatchAction,
  dispatchSystem,
}: WorkspaceViewProps): ReactElement {
  const [goalFormOpen, setGoalFormOpen] = useState(false);
  if (state.status === 'loading') {
    return (
      <section
        role="status"
        aria-busy="true"
        aria-label="Loading workspace"
        className="aura-surface mx-auto max-w-3xl rounded-2xl p-8 text-center space-y-4"
      >
        <Loader2 className="mx-auto h-8 w-8 animate-spin" aria-hidden="true" />
        <h1 className="text-xl font-bold">Loading Workspace</h1>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Validating steps and preparing accessible controls...
        </p>
      </section>
    );
  }

  if (state.status === 'error' && state.errorMessage && !state.workspace) {
    return (
      <section
        role="alert"
        aria-labelledby="workspace-error-heading"
        className="aura-surface mx-auto max-w-2xl rounded-2xl p-6 sm:p-8 space-y-4"
      >
        <div className="flex items-center gap-3">
          <AlertTriangle className="h-6 w-6 shrink-0" aria-hidden="true" />
          <h1 id="workspace-error-heading" className="text-xl font-bold">
            Unable to Load Workspace
          </h1>
        </div>
        <p className="text-base">{state.errorMessage}</p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              dispatchSystem({ type: 'RESET_ALL' });
            }}
            className="aura-btn-primary min-h-11 rounded-xl px-5 py-2 text-sm font-semibold cursor-pointer"
          >
            Restore Safe Default Workspace
          </button>
          <button
            type="button"
            onClick={() => {
              dispatchSystem({ type: 'DISMISS_ERROR' });
            }}
            className="aura-btn-secondary min-h-11 rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      </section>
    );
  }

  if (!state.workspace || !activeStep) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <section
          aria-labelledby="empty-workspace-heading"
          className="aura-surface rounded-2xl p-6 sm:p-8 space-y-5"
        >
          <div className="space-y-2">
            <h1 id="empty-workspace-heading" className="text-2xl font-bold">
              No Workspace Active
            </h1>
            <p className="text-base" style={{ color: 'var(--text-secondary)' }}>
              Load one of the Demo Mode sample workspaces below or create a new AI plan from a goal
              to practice navigation, inline editing, timers, and accessibility preferences.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {SAMPLE_WORKSPACES.map((sample) => (
              <button
                key={sample.id}
                type="button"
                onClick={() => {
                  dispatchSystem({ type: 'LOAD_SAMPLE', sampleId: sample.id });
                }}
                className="aura-btn-secondary min-h-11 rounded-xl p-4 text-left space-y-1 cursor-pointer"
              >
                <span className="block text-xs font-semibold uppercase">{sample.category} (Demo)</span>
                <span className="block text-sm font-bold">{sample.title}</span>
              </button>
            ))}
          </div>
        </section>

        <GoalForm
          onWorkspaceCreated={(workspace) => {
            dispatchSystem({ type: 'SET_WORKSPACE', workspace });
            setGoalFormOpen(false);
          }}
          onFallbackToSample={() => {
            const firstId = SAMPLE_WORKSPACES[0]?.id;
            if (firstId) {
              dispatchSystem({ type: 'LOAD_SAMPLE', sampleId: firstId });
            }
          }}
        />
      </div>
    );
  }

  const totalSteps = effectiveSteps.length;
  const completedCount = state.completedStepIds.length;
  const progressPercent = totalSteps > 0 ? Math.round((completedCount / totalSteps) * 100) : 0;
  const allCompleted = totalSteps > 0 && completedCount === totalSteps;
  const isFirst = state.activeStepIndex === 0;
  const isLast = state.activeStepIndex >= totalSteps - 1;

  return (
    <div className="space-y-6">
      {state.errorMessage ? (
        <div
          role="alert"
          className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 border"
          style={{
            backgroundColor: 'var(--status-error-bg)',
            color: 'var(--status-error-text)',
            borderColor: 'var(--border-color)',
          }}
        >
          <span className="text-sm font-semibold">{state.errorMessage}</span>
          <button
            type="button"
            onClick={() => {
              dispatchSystem({ type: 'DISMISS_ERROR' });
            }}
            className="aura-btn-secondary min-h-11 rounded-xl px-3 py-1.5 text-sm font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <section aria-labelledby="workspace-title" className="aura-surface rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              {state.workspace.isDemo ? (
                <span
                  className="rounded-full px-3 py-0.5 text-xs font-bold"
                  style={{
                    backgroundColor: 'var(--status-warn-bg)',
                    color: 'var(--status-warn-text)',
                  }}
                >
                  Demo Mode
                </span>
              ) : null}
              <span className="aura-subtle rounded-full px-3 py-0.5 text-xs font-semibold capitalize">
                Input: {state.lastActionSource ?? state.inputMode}
              </span>
            </div>
            <h1 id="workspace-title" className="text-xl sm:text-2xl font-bold">
              {state.workspace.title}
            </h1>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              {state.workspace.goal}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-expanded={goalFormOpen}
              onClick={() => {
                setGoalFormOpen((prev) => !prev);
              }}
              className="aura-btn-secondary min-h-11 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold cursor-pointer"
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              {goalFormOpen ? 'Hide Goal Form' : 'New AI Goal'}
            </button>

            <label htmlFor="sample-switcher" className="sr-only">
              Switch Demo Workspace
            </label>
            <select
              id="sample-switcher"
              value={state.workspace.isDemo ? state.workspace.id : ''}
              onChange={(event) => {
                if (event.target.value) {
                  dispatchSystem({ type: 'LOAD_SAMPLE', sampleId: event.target.value });
                }
              }}
              className="aura-surface min-h-11 rounded-xl px-3 py-2 text-sm font-medium"
            >
              {!state.workspace.isDemo ? (
                <option value="">Custom AI Plan</option>
              ) : null}
              {SAMPLE_WORKSPACES.map((sample) => (
                <option key={sample.id} value={sample.id}>
                  Demo: {sample.title}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                dispatchSystem({ type: 'CLEAR_WORKSPACE' });
              }}
              className="aura-btn-secondary min-h-11 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold cursor-pointer"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Clear
            </button>
          </div>
        </div>

        {goalFormOpen ? (
          <GoalForm
            onWorkspaceCreated={(workspace) => {
              dispatchSystem({ type: 'SET_WORKSPACE', workspace });
              setGoalFormOpen(false);
            }}
            onFallbackToSample={() => {
              const firstId = SAMPLE_WORKSPACES[0]?.id;
              if (firstId) {
                dispatchSystem({ type: 'LOAD_SAMPLE', sampleId: firstId });
                setGoalFormOpen(false);
              }
            }}
          />
        ) : null}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
            <span>
              Progress: {String(completedCount)} of {String(totalSteps)} steps completed
            </span>
            <span>{String(progressPercent)}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="Workspace completion progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent}
            className="aura-subtle h-3 w-full overflow-hidden rounded-full"
          >
            <div
              className="h-full transition-all"
              style={{
                width: `${String(progressPercent)}%`,
                backgroundColor: 'var(--accent-primary)',
              }}
            />
          </div>
        </div>
      </section>

      {allCompleted ? (
        <section
          aria-label="Workspace completed"
          className="rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 border"
          style={{
            backgroundColor: 'var(--status-success-bg)',
            color: 'var(--status-success-text)',
            borderColor: 'var(--border-color)',
          }}
        >
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-6 w-6 shrink-0" aria-hidden="true" />
            <div>
              <h2 className="text-lg font-bold">All steps completed</h2>
              <p className="text-sm">
                Great work! You can undo the last completion, review any step, or switch demos.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={state.locked || state.undoStack.length === 0}
            onClick={() => {
              dispatchAction({ type: 'UNDO' }, 'touch');
            }}
            className="aura-btn-secondary min-h-11 rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            Undo Last Step
          </button>
        </section>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_300px] items-start">
        <div className="space-y-4">
          <StepCard
            step={activeStep}
            stepIndex={state.activeStepIndex}
            totalSteps={totalSteps}
            isCompleted={state.completedStepIds.includes(activeStep.id)}
            locked={state.locked}
            focusRequestCounter={state.focusRequestCounter}
            timerSecondsRemaining={state.timerSecondsRemaining}
            timerRunning={state.timerRunning}
            aiResponse={state.aiResponse}
            dispatchAction={dispatchAction}
            onToggleTimer={() => {
              dispatchSystem({ type: 'TOGGLE_TIMER_RUNNING' });
            }}
            onClearTimer={() => {
              dispatchSystem({ type: 'CLEAR_TIMER' });
            }}
            onCloseAiPanel={() => {
              dispatchSystem({ type: 'CLOSE_AI_PANEL' });
            }}
          />

          <section
            aria-label="Workspace actions"
            className="aura-surface rounded-2xl p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={state.locked || isFirst}
                onClick={() => {
                  dispatchAction({ type: 'PREV' }, 'touch');
                }}
                className="aura-btn-secondary min-h-11 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Previous
              </button>

              <button
                type="button"
                disabled={state.locked}
                onClick={() => {
                  dispatchAction({ type: 'DONE' }, 'touch');
                }}
                className="aura-btn-primary min-h-11 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                Mark Step Done
              </button>

              <button
                type="button"
                disabled={state.locked || isLast}
                onClick={() => {
                  dispatchAction({ type: 'NEXT' }, 'touch');
                }}
                className="aura-btn-secondary min-h-11 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Next
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                disabled={state.locked || state.undoStack.length === 0}
                onClick={() => {
                  dispatchAction({ type: 'UNDO' }, 'touch');
                }}
                className="aura-btn-secondary min-h-11 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Undo ({String(state.undoStack.length)})
              </button>

              <button
                type="button"
                onClick={() => {
                  dispatchAction({ type: 'READ' }, 'touch');
                }}
                className="aura-btn-secondary min-h-11 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold cursor-pointer"
              >
                <Volume2 className="h-4 w-4" aria-hidden="true" />
                Read Step
              </button>

              <button
                type="button"
                aria-pressed={state.locked}
                onClick={() => {
                  dispatchAction({ type: 'LOCK_TOGGLE' }, 'touch');
                }}
                className="aura-btn-secondary min-h-11 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold cursor-pointer"
              >
                {state.locked ? (
                  <>
                    <Unlock className="h-4 w-4" aria-hidden="true" />
                    Unlock
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    Lock
                  </>
                )}
              </button>

              <button
                type="button"
                aria-pressed={state.isListening}
                onClick={() => {
                  dispatchAction({ type: 'LISTEN_TOGGLE' }, 'touch');
                }}
                className="aura-btn-secondary min-h-11 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold cursor-pointer"
              >
                {state.isListening ? (
                  <>
                    <Mic className="h-4 w-4" aria-hidden="true" />
                    Voice Standby On
                  </>
                ) : (
                  <>
                    <MicOff className="h-4 w-4" aria-hidden="true" />
                    Voice Standby Off
                  </>
                )}
              </button>
            </div>

            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              {state.preferences.singleKeyShortcuts
                ? 'Keyboard shortcuts: 1 Voice standby, 2 Next, 3 Step Helper, 4 Done, 5 Undo, P/Left Prev, R Read, L Lock, Esc Close/Unlock.'
                : 'Single-key shortcuts are disabled in Settings (Arrow Left/Right and Escape remain active).'}
            </p>
          </section>
        </div>

        <div className="space-y-4">
          <nav aria-label="Workspace steps" className="aura-surface rounded-2xl p-4 space-y-2">
            <h2 className="text-base font-bold px-1">All Steps</h2>
            <ol className="space-y-2">
              {effectiveSteps.map((step, index) => {
                const isCurrent = index === state.activeStepIndex;
                const done = state.completedStepIds.includes(step.id);
                return (
                  <li key={step.id}>
                    <button
                      type="button"
                      disabled={state.locked}
                      aria-current={isCurrent ? 'step' : undefined}
                      onClick={() => {
                        dispatchSystem({ type: 'SELECT_STEP', index });
                      }}
                      className={`min-h-11 w-full rounded-xl px-3 py-2.5 text-left flex items-start gap-2.5 text-sm cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                        isCurrent ? 'aura-btn-primary font-semibold' : 'aura-btn-secondary'
                      }`}
                    >
                      {done ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                      ) : (
                        <Circle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                      )}
                      <span className="flex-1">
                        <span className="block">
                          {String(index + 1)}. {step.title}
                        </span>
                        <span className="block text-xs opacity-85">
                          {done ? 'Completed' : isCurrent ? 'Current step' : 'Pending'}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>

          <aside aria-label="Hands-free gesture and voice controls" className="space-y-4">
            <CameraHud
              locked={state.locked}
              isConfirmationOpen={state.pendingAskAi !== null}
              dispatchAction={dispatchAction}
              onAnnounce={(message) => {
                dispatchSystem({ type: 'ANNOUNCE', message });
              }}
            />

            <VoiceHud
              isListening={state.isListening}
              dispatchAction={dispatchAction}
              onListeningChange={(listening, announcement) => {
                dispatchSystem({ type: 'SET_LISTENING', listening, announcement });
              }}
            />
          </aside>
        </div>
      </div>
    </div>
  );
}
