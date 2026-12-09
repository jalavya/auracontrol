import { memo, useState, type ReactElement, type SyntheticEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Lock,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
  Unlock,
  Volume2,
  XCircle,
} from 'lucide-react';
import type { SpeechStatus } from '../hooks/useSpeech';
import type { ActionDispatcher } from '../lib/actions';
import { MAX_AGENT_MESSAGE_LENGTH } from '../lib/agentSchema';
import { DEMO_SCENARIOS, type DemoScenarioId } from '../lib/sampleWorkspaces';

export interface BottomDockProps {
  locked: boolean;
  isListening: boolean;
  speechSupported: boolean;
  speechStatus: SpeechStatus;
  transcript: string;
  speechError: string | null;
  agentLoading: boolean;
  agentError: string | null;
  lastAgentSay: string | null;
  pendingVoiceAgentText: string | null;
  canUndo: boolean;
  hasFocusedStepsCard: boolean;
  hasAnyCard: boolean;
  singleKeyShortcuts: boolean;
  dispatchAction: ActionDispatcher;
  onSendMessage: (message: string) => void;
  onCancelRequest: () => void;
  onCancelVoiceSend: () => void;
  onClearSpeechError: () => void;
  onRunDemoScenario: (scenarioId: DemoScenarioId) => void;
}

function DockBanners({
  pendingVoiceAgentText,
  agentError,
  speechError,
  speechSupported,
  lastAgentSay,
  isListening,
  transcript,
  onCancelVoiceSend,
  onClearSpeechError,
}: {
  pendingVoiceAgentText: string | null;
  agentError: string | null;
  speechError: string | null;
  speechSupported: boolean;
  lastAgentSay: string | null;
  isListening: boolean;
  transcript: string;
  onCancelVoiceSend: () => void;
  onClearSpeechError: () => void;
}): ReactElement {
  return (
    <>
      {pendingVoiceAgentText ? (
        <div
          role="status"
          className="aura-subtle rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <span>
            Sending voice request: <strong>&ldquo;{pendingVoiceAgentText}&rdquo;</strong>
          </span>
          <button
            type="button"
            onClick={onCancelVoiceSend}
            className="aura-btn-secondary min-h-11 rounded-xl px-3 py-1 text-xs font-semibold cursor-pointer"
          >
            Cancel Voice Send
          </button>
        </div>
      ) : null}

      {agentError ? (
        <div
          role="alert"
          className="rounded-xl px-3 py-2 text-xs font-semibold border"
          style={{
            backgroundColor: 'var(--status-error-bg)',
            color: 'var(--status-error-text)',
            borderColor: 'var(--border-color)',
          }}
        >
          {agentError}
        </div>
      ) : null}

      {speechError ? (
        <div
          role="alert"
          className="rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs border"
          style={{
            backgroundColor: 'var(--status-warn-bg)',
            color: 'var(--status-warn-text)',
            borderColor: 'var(--border-color)',
          }}
        >
          <span className="font-semibold">{speechError}</span>
          {speechSupported ? (
            <button
              type="button"
              onClick={onClearSpeechError}
              className="aura-btn-secondary min-h-11 rounded-xl px-3 py-1 text-xs font-semibold cursor-pointer"
            >
              Dismiss
            </button>
          ) : null}
        </div>
      ) : null}

      {lastAgentSay ? (
        <div className="aura-subtle rounded-xl px-3 py-2 text-xs flex items-start gap-2">
          <Sparkles className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="leading-relaxed">{lastAgentSay}</span>
        </div>
      ) : null}

      {isListening || transcript ? (
        <div className="aura-subtle rounded-xl px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span>
            <strong>Transcript:</strong> {transcript || 'Listening for speech...'}
          </span>
          <span style={{ color: 'var(--text-secondary)' }}>
            Browser speech recognition may send audio to your browser vendor.
          </span>
        </div>
      ) : null}
    </>
  );
}

function BottomDockBase({
  locked,
  isListening,
  speechSupported,
  speechStatus,
  transcript,
  speechError,
  agentLoading,
  agentError,
  lastAgentSay,
  pendingVoiceAgentText,
  canUndo,
  hasFocusedStepsCard,
  hasAnyCard,
  singleKeyShortcuts,
  dispatchAction,
  onSendMessage,
  onCancelRequest,
  onCancelVoiceSend,
  onClearSpeechError,
  onRunDemoScenario,
}: BottomDockProps): ReactElement {
  const [draft, setDraft] = useState('');

  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || agentLoading) return;
    setDraft('');
    onSendMessage(trimmed);
  };

  return (
    <section
      aria-label="Workspace controls and agent dock"
      className="fixed bottom-0 inset-x-0 z-30 pb-safe px-3 sm:px-6 pt-2 pointer-events-none"
    >
      <div className="mx-auto max-w-5xl aura-card-glass rounded-2xl p-3 shadow-2xl space-y-2.5 pointer-events-auto">
        <DockBanners
          pendingVoiceAgentText={pendingVoiceAgentText}
          agentError={agentError}
          speechError={speechError}
          speechSupported={speechSupported}
          lastAgentSay={lastAgentSay}
          isListening={isListening}
          transcript={transcript}
          onCancelVoiceSend={onCancelVoiceSend}
          onClearSpeechError={onClearSpeechError}
        />

        <form onSubmit={handleSubmit} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <label htmlFor="dock-input" className="sr-only">
            Ask AuraControl
          </label>
          <input
            id="dock-input"
            type="text"
            value={draft}
            maxLength={MAX_AGENT_MESSAGE_LENGTH}
            disabled={agentLoading}
            placeholder="Ask for steps, a checklist, a note, or a timer..."
            onChange={(event) => {
              setDraft(event.target.value);
            }}
            className="aura-surface min-h-11 flex-1 min-w-[200px] rounded-xl px-3.5 py-2 text-sm"
          />

          <button
            type="button"
            disabled={!speechSupported}
            aria-pressed={isListening}
            aria-label={isListening ? 'Stop microphone' : 'Start microphone'}
            onClick={() => {
              dispatchAction({ type: 'LISTEN_TOGGLE' }, 'touch');
            }}
            className={`min-h-11 min-w-11 inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
              isListening ? 'aura-btn-primary' : 'aura-btn-secondary'
            }`}
          >
            {isListening ? (
              <>
                <Mic className="h-4 w-4" aria-hidden="true" />
                <span>Mic On</span>
              </>
            ) : (
              <>
                <MicOff className="h-4 w-4" aria-hidden="true" />
                <span>{speechStatus === 'unsupported' ? 'No Mic' : 'Mic'}</span>
              </>
            )}
          </button>

          {agentLoading ? (
            <button
              type="button"
              onClick={onCancelRequest}
              className="aura-btn-secondary min-h-11 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              <XCircle className="h-4 w-4" aria-hidden="true" />
              <span>Cancel</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={!draft.trim()}
              className="aura-btn-primary min-h-11 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>Send</span>
            </button>
          )}
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={locked || !hasFocusedStepsCard}
              onClick={() => {
                dispatchAction({ type: 'PREV' }, 'touch');
              }}
              className="aura-btn-secondary min-h-11 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Previous</span>
            </button>

            <button
              type="button"
              disabled={locked || !hasFocusedStepsCard}
              onClick={() => {
                dispatchAction({ type: 'NEXT' }, 'touch');
              }}
              className="aura-btn-secondary min-h-11 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <span>Next</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={locked || !hasAnyCard}
              onClick={() => {
                dispatchAction({ type: 'DONE' }, 'touch');
              }}
              className="aura-btn-primary min-h-11 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>Done</span>
            </button>

            <button
              type="button"
              disabled={locked || !canUndo}
              onClick={() => {
                dispatchAction({ type: 'UNDO' }, 'touch');
              }}
              className="aura-btn-secondary min-h-11 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Undo</span>
            </button>

            <button
              type="button"
              disabled={!hasAnyCard}
              onClick={() => {
                dispatchAction({ type: 'READ' }, 'touch');
              }}
              className="aura-btn-secondary min-h-11 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              <span>Read</span>
            </button>

            <button
              type="button"
              aria-pressed={locked}
              onClick={() => {
                dispatchAction({ type: 'LOCK_TOGGLE' }, 'touch');
              }}
              className="aura-btn-secondary min-h-11 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              {locked ? (
                <>
                  <Unlock className="h-4 w-4" aria-hidden="true" />
                  <span>Unlock</span>
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  <span>Lock</span>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" aria-label="Demo Mode scenarios">
            {DEMO_SCENARIOS.map((demo) => (
              <button
                key={demo.id}
                type="button"
                disabled={locked}
                onClick={() => {
                  onRunDemoScenario(demo.id);
                }}
                className="aura-btn-secondary min-h-11 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {demo.label}
              </button>
            ))}
          </div>
        </div>

        <p className="sr-only">
          {singleKeyShortcuts
            ? 'Shortcuts: 1 Mic, 2 Next, 3 Ask AI, 4 Done, 5 Undo, P Prev, R Read, L Lock, Escape Unlock or Close.'
            : 'Single-key shortcuts disabled in Settings.'}
        </p>
      </div>
    </section>
  );
}

export const BottomDock = memo(BottomDockBase);
