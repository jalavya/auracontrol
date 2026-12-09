import { useEffect, useRef, useState, type ReactElement, type SyntheticEvent } from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  Lock,
  Pause,
  Pencil,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import type { ActionDispatcher, AskAiMode } from '../lib/actions';
import {
  formatDurationLabel,
  type EffectiveStep,
  type StepAssistReply,
} from '../lib/offlineAssist';
import { MAX_STEP_DETAIL_LENGTH, MAX_STEP_TITLE_LENGTH } from '../lib/schemas';

export interface StepCardProps {
  step: EffectiveStep;
  stepIndex: number;
  totalSteps: number;
  isCompleted: boolean;
  locked: boolean;
  focusRequestCounter: number;
  timerSecondsRemaining: number | null;
  timerRunning: boolean;
  aiResponse: StepAssistReply | null;
  dispatchAction: ActionDispatcher;
  onToggleTimer: () => void;
  onClearTimer: () => void;
  onCloseAiPanel: () => void;
}

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function StepCard({
  step,
  stepIndex,
  totalSteps,
  isCompleted,
  locked,
  focusRequestCounter,
  timerSecondsRemaining,
  timerRunning,
  aiResponse,
  dispatchAction,
  onToggleTimer,
  onClearTimer,
  onCloseAiPanel,
}: StepCardProps): ReactElement {
  const cardRef = useRef<HTMLElement | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(step.title);
  const [draftDetail, setDraftDetail] = useState(step.detail);

  useEffect(() => {
    setIsEditing(false);
    setDraftTitle(step.title);
    setDraftDetail(step.detail);
  }, [step.id, step.title, step.detail]);

  useEffect(() => {
    if (focusRequestCounter > 0) {
      cardRef.current?.focus();
    }
  }, [focusRequestCounter]);

  const handleSaveEdit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (draftTitle.trim() !== step.title) {
      dispatchAction(
        { type: 'EDIT_STEP', id: step.id, field: 'title', value: draftTitle },
        'touch',
      );
    }
    if (draftDetail.trim() !== step.detail) {
      dispatchAction(
        { type: 'EDIT_STEP', id: step.id, field: 'detail', value: draftDetail },
        'touch',
      );
    }
    setIsEditing(false);
  };

  const suggestedTimerSeconds =
    step.durationSeconds && step.durationSeconds >= 5 ? step.durationSeconds : 60;

  return (
    <article
      ref={cardRef}
      tabIndex={-1}
      aria-labelledby="active-step-heading"
      className="aura-surface rounded-2xl p-6 sm:p-8 shadow-sm space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="aura-subtle rounded-full px-3 py-1 text-sm font-bold">
            Step {String(stepIndex + 1)} of {String(totalSteps)}
          </span>
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold"
            style={
              isCompleted
                ? {
                    backgroundColor: 'var(--status-success-bg)',
                    color: 'var(--status-success-text)',
                  }
                : undefined
            }
          >
            {isCompleted ? (
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Circle className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{isCompleted ? 'Completed' : 'In Progress'}</span>
          </span>
          {step.isEdited ? (
            <span className="aura-subtle rounded-full px-3 py-1 text-xs font-semibold">
              Edited
            </span>
          ) : null}
          {locked ? (
            <span
              className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold"
              style={{
                backgroundColor: 'var(--status-warn-bg)',
                color: 'var(--status-warn-text)',
              }}
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Locked
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
          <Clock className="h-4 w-4" aria-hidden="true" />
          <span>Duration: {formatDurationLabel(step.durationSeconds)}</span>
        </div>
      </div>

      {isEditing ? (
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="edit-step-title" className="block text-sm font-semibold">
              Step Title (max {String(MAX_STEP_TITLE_LENGTH)} chars)
            </label>
            <input
              id="edit-step-title"
              type="text"
              value={draftTitle}
              maxLength={MAX_STEP_TITLE_LENGTH}
              required
              onChange={(event) => {
                setDraftTitle(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  setDraftTitle(step.title);
                  setDraftDetail(step.detail);
                  setIsEditing(false);
                }
              }}
              className="aura-surface min-h-11 w-full rounded-xl px-3.5 py-2 text-base"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="edit-step-detail" className="block text-sm font-semibold">
              Step Instructions (max {String(MAX_STEP_DETAIL_LENGTH)} chars)
            </label>
            <textarea
              id="edit-step-detail"
              rows={4}
              value={draftDetail}
              maxLength={MAX_STEP_DETAIL_LENGTH}
              required
              onChange={(event) => {
                setDraftDetail(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  setDraftTitle(step.title);
                  setDraftDetail(step.detail);
                  setIsEditing(false);
                }
              }}
              className="aura-surface w-full rounded-xl px-3.5 py-2.5 text-base"
            />
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              className="aura-btn-primary min-h-11 rounded-xl px-5 py-2 text-sm font-semibold cursor-pointer"
            >
              Save Step Changes
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftTitle(step.title);
                setDraftDetail(step.detail);
                setIsEditing(false);
              }}
              className="aura-btn-secondary min-h-11 rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <h2 id="active-step-heading" className="text-2xl sm:text-3xl font-bold leading-snug">
              {step.title}
            </h2>
            <button
              type="button"
              disabled={locked}
              onClick={() => {
                setDraftTitle(step.title);
                setDraftDetail(step.detail);
                setIsEditing(true);
              }}
              className="aura-btn-secondary min-h-11 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Edit Step
            </button>
          </div>

          <p className="text-lg leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {step.detail}
          </p>
        </div>
      )}

      <div className="aura-subtle rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-semibold">Step Timer:</span>
          {timerSecondsRemaining !== null ? (
            <span
              className="font-mono text-lg font-bold"
              aria-label={`Remaining timer ${formatClock(timerSecondsRemaining)}`}
            >
              {formatClock(timerSecondsRemaining)}
            </span>
          ) : (
            <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              Not running
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={locked}
            onClick={() => {
              dispatchAction({ type: 'SET_TIMER', seconds: suggestedTimerSeconds }, 'touch');
            }}
            className="aura-btn-secondary min-h-11 rounded-xl px-3.5 py-2 text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Start {formatDurationLabel(suggestedTimerSeconds)}
          </button>
          <button
            type="button"
            disabled={locked}
            onClick={() => {
              dispatchAction({ type: 'SET_TIMER', seconds: 60 }, 'touch');
            }}
            className="aura-btn-secondary min-h-11 rounded-xl px-3.5 py-2 text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            1m Timer
          </button>
          {timerSecondsRemaining !== null ? (
            <>
              <button
                type="button"
                onClick={onToggleTimer}
                className="aura-btn-secondary min-h-11 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold cursor-pointer"
              >
                {timerRunning ? (
                  <>
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" aria-hidden="true" />
                    Resume
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onClearTimer}
                className="aura-btn-secondary min-h-11 rounded-xl px-3.5 py-2 text-sm font-semibold cursor-pointer"
              >
                Clear
              </button>
            </>
          ) : null}
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Step Helper:
          </span>
          {(['explain', 'summarize', 'clarify'] as const satisfies readonly AskAiMode[]).map(
            (mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  dispatchAction({ type: 'ASK_AI', mode }, 'touch');
                }}
                className="aura-btn-secondary min-h-11 rounded-xl px-4 py-2 text-sm font-semibold capitalize cursor-pointer"
              >
                {mode}
              </button>
            ),
          )}
        </div>

        {aiResponse && aiResponse.stepId === step.id ? (
          <div
            role="region"
            aria-label="Step helper response"
            className="aura-subtle rounded-xl p-4 space-y-2"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <span
                  className="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  style={{
                    backgroundColor: aiResponse.isDemoOffline
                      ? 'var(--status-warn-bg)'
                      : 'var(--status-success-bg)',
                    color: aiResponse.isDemoOffline
                      ? 'var(--status-warn-text)'
                      : 'var(--status-success-text)',
                  }}
                >
                  {aiResponse.isDemoOffline
                    ? 'Offline Step Helper (Demo — No AI Call)'
                    : 'Gemini AI Step Helper'}
                </span>
                <h3 className="text-base font-bold">{aiResponse.title}</h3>
              </div>
              <button
                type="button"
                onClick={onCloseAiPanel}
                aria-label="Close helper response"
                className="aura-btn-secondary min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl p-2 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="text-sm">{aiResponse.body}</p>
            {aiResponse.keyPoints && aiResponse.keyPoints.length > 0 ? (
              <ul className="list-disc pl-5 text-sm space-y-1">
                {aiResponse.keyPoints.map((point, idx) => (
                  <li key={`${aiResponse.stepId}-kp-${String(idx)}`}>{point}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}
