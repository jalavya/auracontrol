import { useCallback, useState, type ReactElement } from 'react';
import { Mic, MicOff, ShieldAlert } from 'lucide-react';
import { useSpeech, type SpeechLanguage } from '../hooks/useSpeech';
import type { ActionDispatcher } from '../lib/actions';

export interface VoiceHudProps {
  isListening: boolean;
  dispatchAction: ActionDispatcher;
  onListeningChange: (listening: boolean, announcement?: string) => void;
}

export function VoiceHud({
  isListening,
  dispatchAction,
  onListeningChange,
}: VoiceHudProps): ReactElement {
  const [language, setLanguage] = useState<SpeechLanguage>('en-US');

  const handleListeningChange = useCallback(
    (listening: boolean, announcement?: string) => {
      onListeningChange(listening, announcement);
    },
    [onListeningChange],
  );

  const { isSupported, status, transcript, errorMessage, clearError } = useSpeech({
    isListening,
    language,
    dispatchAction,
    onListeningChange: handleListeningChange,
  });

  return (
    <section
      aria-labelledby="voice-hud-heading"
      className="aura-surface rounded-2xl p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {isListening ? (
            <Mic className="h-5 w-5 shrink-0" aria-hidden="true" />
          ) : (
            <MicOff className="h-5 w-5 shrink-0" aria-hidden="true" />
          )}
          <h2 id="voice-hud-heading" className="text-base font-bold">
            Voice Commands
          </h2>
        </div>

        <span
          className="rounded-full px-2.5 py-0.5 text-xs font-bold"
          style={
            isListening
              ? {
                  backgroundColor: 'var(--status-success-bg)',
                  color: 'var(--status-success-text)',
                }
              : undefined
          }
        >
          {isListening ? 'Listening' : status === 'unsupported' ? 'Unsupported' : 'Mic Off'}
        </span>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="voice-language" className="block text-xs font-semibold">
          Speech Language
        </label>
        <select
          id="voice-language"
          value={language}
          onChange={(event) => {
            setLanguage(event.target.value as SpeechLanguage);
          }}
          className="aura-surface min-h-11 w-full rounded-xl px-3 py-2 text-sm font-medium"
        >
          <option value="en-US">English (en-US)</option>
          <option value="hi-IN">Hindi (hi-IN)</option>
        </select>
      </div>

      <button
        type="button"
        disabled={!isSupported}
        aria-pressed={isListening}
        onClick={() => {
          dispatchAction({ type: 'LISTEN_TOGGLE' }, 'touch');
        }}
        className={`min-h-11 w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          isListening ? 'aura-btn-primary' : 'aura-btn-secondary'
        }`}
      >
        {isListening ? (
          <>
            <Mic className="h-4 w-4" aria-hidden="true" />
            Stop Voice Listening
          </>
        ) : (
          <>
            <MicOff className="h-4 w-4" aria-hidden="true" />
            Start Voice Listening
          </>
        )}
      </button>

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-xl p-3 text-xs space-y-2 border"
          style={{
            backgroundColor: 'var(--status-warn-bg)',
            color: 'var(--status-warn-text)',
            borderColor: 'var(--border-color)',
          }}
        >
          <p className="font-semibold">{errorMessage}</p>
          {isSupported ? (
            <button
              type="button"
              onClick={clearError}
              className="aura-btn-secondary min-h-11 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Dismiss
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="aura-subtle rounded-xl p-3 space-y-1">
        <span className="block text-xs font-semibold">Transcript Preview</span>
        <p className="text-xs min-h-4" style={{ color: 'var(--text-secondary)' }}>
          {transcript || (isListening ? 'Speak a command...' : 'Press Start Voice Listening to speak.')}
        </p>
      </div>

      <div className="flex items-start gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
        <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
        <p>
          Browser speech recognition may send audio to your browser vendor. Say{' '}
          <strong>&ldquo;stop listening&rdquo;</strong> to turn the mic off.
        </p>
      </div>

      <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
        Commands (EN/HI): next/agla, previous/back/pichla, done/ho gaya, undo/wapas, read step,
        explain/samjhao, summarize, lock/unlock gestures, yes/haan, no/nahi.
      </p>
    </section>
  );
}
