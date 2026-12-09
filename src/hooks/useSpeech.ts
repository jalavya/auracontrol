import { useCallback, useEffect, useRef, useState } from 'react';
import type { ActionDispatcher } from '../lib/actions';
import { parseVoiceCommand } from '../lib/commandParser';

export type SpeechLanguage = 'en-US' | 'hi-IN';
export type SpeechStatus = 'idle' | 'listening' | 'unsupported' | 'denied' | 'error';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike | undefined;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export interface UseSpeechOptions {
  isListening: boolean;
  language: SpeechLanguage;
  dispatchAction: ActionDispatcher;
  onListeningChange: (listening: boolean, announcement?: string) => void;
}

export interface UseSpeechResult {
  isSupported: boolean;
  status: SpeechStatus;
  transcript: string;
  errorMessage: string | null;
  clearError: () => void;
}

export function useSpeech({
  isListening,
  language,
  dispatchAction,
  onListeningChange,
}: UseSpeechOptions): UseSpeechResult {
  const isSupported = getSpeechRecognitionConstructor() !== null;
  const [status, setStatus] = useState<SpeechStatus>(isSupported ? 'idle' : 'unsupported');
  const [transcript, setTranscript] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(
    isSupported
      ? null
      : 'Speech recognition is not supported in this browser. Keyboard, touch, and gesture controls remain available.',
  );

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const manualStopRef = useRef(false);
  const isListeningRef = useRef(isListening);
  isListeningRef.current = isListening;

  const stopRecognition = useCallback(() => {
    manualStopRef.current = true;
    const instance = recognitionRef.current;
    recognitionRef.current = null;
    if (instance) {
      instance.onresult = null;
      instance.onerror = null;
      instance.onend = null;
      try {
        instance.stop();
      } catch {
        // Ignore stop errors if recognition already ended.
      }
    }
  }, []);

  useEffect(() => {
    if (!isListening) {
      stopRecognition();
      if (isSupported) {
        setStatus((prev) => (prev === 'denied' || prev === 'error' ? prev : 'idle'));
      }
      return;
    }

    const Ctor = getSpeechRecognitionConstructor();
    if (!Ctor) {
      setStatus('unsupported');
      const msg =
        'Speech recognition is not supported in this browser. Use keyboard, touch, or hand gestures.';
      setErrorMessage(msg);
      onListeningChange(false, msg);
      return;
    }

    manualStopRef.current = false;
    setErrorMessage(null);
    setStatus('listening');

    const recognition = new Ctor();
    recognition.lang = language;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    recognition.onresult = (event) => {
      let latestText = '';
      let isFinal = false;

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const alt = result?.[0];
        if (alt?.transcript) {
          latestText = alt.transcript;
          if (result?.isFinal) {
            isFinal = true;
          }
        }
      }

      if (latestText) {
        setTranscript(latestText.trim());
      }

      if (isFinal && latestText) {
        const action = parseVoiceCommand(latestText);
        if (action) {
          dispatchAction(action, 'voice');
        }
      }
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        manualStopRef.current = true;
        setStatus('denied');
        const msg =
          'Microphone permission for speech recognition was denied. Keyboard, touch, and gesture controls remain active.';
        setErrorMessage(msg);
        onListeningChange(false, msg);
        return;
      }

      if (event.error === 'no-speech' || event.error === 'aborted') {
        return;
      }

      setStatus('error');
      const msg = `Speech recognition error (${event.error}). You can retry or use keyboard/touch.`;
      setErrorMessage(msg);
      onListeningChange(false, msg);
    };

    recognition.onend = () => {
      if (!manualStopRef.current && isListeningRef.current) {
        try {
          recognition.start();
        } catch {
          setStatus('idle');
          onListeningChange(false);
        }
      } else {
        setStatus((prev) => (prev === 'listening' ? 'idle' : prev));
      }
    };

    try {
      recognition.start();
    } catch {
      setStatus('error');
      const msg = 'Unable to start speech recognition. Please try again or use keyboard/touch.';
      setErrorMessage(msg);
      onListeningChange(false, msg);
    }

    return () => {
      stopRecognition();
    };
  }, [isListening, language, isSupported, dispatchAction, onListeningChange, stopRecognition]);

  useEffect(() => {
    const handlePageHide = (): void => {
      stopRecognition();
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      stopRecognition();
    };
  }, [stopRecognition]);

  const clearError = useCallback(() => {
    setErrorMessage(null);
    setStatus(isSupported ? 'idle' : 'unsupported');
  }, [isSupported]);

  return {
    isSupported,
    status,
    transcript,
    errorMessage,
    clearError,
  };
}
