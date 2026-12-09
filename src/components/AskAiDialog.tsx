import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Loader2, Sparkles, X } from 'lucide-react';
import type { AskAiMode } from '../lib/actions';
import type { EffectiveStep } from '../lib/offlineAssist';
import { MAX_ASSIST_QUESTION_LENGTH, type LanguageCode } from '../lib/schemas';

export interface AskAiDialogProps {
  isOpen: boolean;
  mode: AskAiMode;
  workspaceTitle: string;
  step: EffectiveStep;
  language: LanguageCode;
  loading: boolean;
  errorMessage: string | null;
  confirmSignalCounter: number;
  onConfirm: (question?: string) => void;
  onUseOfflineFallback: () => void;
  onCancel: () => void;
}

export function AskAiDialog({
  isOpen,
  mode,
  workspaceTitle,
  step,
  language,
  loading,
  errorMessage,
  confirmSignalCounter,
  onConfirm,
  onUseOfflineFallback,
  onCancel,
}: AskAiDialogProps): ReactElement | null {
  const [question, setQuestion] = useState('');
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const lastSignalRef = useRef(confirmSignalCounter);

  useEffect(() => {
    if (isOpen) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setQuestion('');
      confirmButtonRef.current?.focus();
    } else if (previousFocusRef.current) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [isOpen]);

  useEffect(() => {
    if (confirmSignalCounter !== lastSignalRef.current) {
      lastSignalRef.current = confirmSignalCounter;
      if (isOpen && !loading) {
        onConfirm(question.trim() || undefined);
      }
    }
  }, [confirmSignalCounter, isOpen, loading, onConfirm, question]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCancel();
        return;
      }

      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusable.length === 0) return;

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (!first || !last) return;

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, onCancel]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ask-ai-dialog-title"
        className="aura-surface w-full max-w-lg rounded-2xl p-6 shadow-xl space-y-5"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Confirm AI Request ({mode})
            </span>
            <h2 id="ask-ai-dialog-title" className="text-xl font-bold">
              Ask Gemini about &ldquo;{step.title}&rdquo;?
            </h2>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel AI request"
            className="aura-btn-secondary min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl p-2 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="aura-subtle rounded-xl p-3.5 text-xs space-y-1" style={{ color: 'var(--text-secondary)' }}>
          <p>
            <strong>Privacy check:</strong> Confirming sends the workspace title ({workspaceTitle}),
            this step&apos;s text, language ({language}), and your optional question to Gemini via{' '}
            <code>/api/assist</code>.
          </p>
          <p>
            Hands-free shortcut: <strong>Thumbs Up</strong> or say <strong>&ldquo;yes / haan&rdquo;</strong>{' '}
            to confirm, <strong>Closed Fist</strong> or <strong>&ldquo;no / nahi&rdquo;</strong> to cancel.
          </p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="ask-ai-question" className="block text-sm font-semibold">
            Optional follow-up question (max {String(MAX_ASSIST_QUESTION_LENGTH)} chars)
          </label>
          <input
            id="ask-ai-question"
            type="text"
            value={question}
            maxLength={MAX_ASSIST_QUESTION_LENGTH}
            disabled={loading}
            placeholder="e.g., What if I only have salted butter?"
            onChange={(event) => {
              setQuestion(event.target.value);
            }}
            className="aura-surface min-h-11 w-full rounded-xl px-3.5 py-2 text-base"
          />
        </div>

        {errorMessage ? (
          <div
            role="alert"
            className="rounded-xl p-3 text-sm border"
            style={{
              backgroundColor: 'var(--status-error-bg)',
              color: 'var(--status-error-text)',
              borderColor: 'var(--border-color)',
            }}
          >
            {errorMessage}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={onUseOfflineFallback}
            className="aura-btn-secondary min-h-11 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            Use Offline Helper (Demo)
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="aura-btn-secondary min-h-11 rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              ref={confirmButtonRef}
              type="button"
              disabled={loading}
              onClick={() => {
                onConfirm(question.trim() || undefined);
              }}
              className="aura-btn-primary min-h-11 inline-flex items-center gap-2 rounded-xl px-5 py-2 text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Asking Gemini...
                </>
              ) : (
                'Confirm & Send'
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
