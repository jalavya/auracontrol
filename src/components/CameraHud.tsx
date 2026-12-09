import { useRef, useState, type ReactElement } from 'react';
import { Camera, CameraOff, Hand, Shield } from 'lucide-react';
import { useGestureLoop } from '../hooks/useGestureLoop';
import type { ActionDispatcher } from '../lib/actions';

export interface CameraHudProps {
  locked: boolean;
  isConfirmationOpen: boolean;
  dispatchAction: ActionDispatcher;
  onAnnounce: (message: string) => void;
}

const GESTURE_LEGEND: ReadonlyArray<{ gesture: string; action: string }> = [
  { gesture: 'Open Palm', action: 'Toggle Voice' },
  { gesture: 'Pointing Up', action: 'Next Step' },
  { gesture: 'Victory (V)', action: 'Ask AI' },
  { gesture: 'Thumb Up', action: 'Done / Confirm' },
  { gesture: 'Closed Fist', action: 'Undo / Cancel' },
];

export function CameraHud({
  locked,
  isConfirmationOpen,
  dispatchAction,
  onAnnounce,
}: CameraHudProps): ReactElement {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [consentPromptOpen, setConsentPromptOpen] = useState(false);

  const { hud, isSupported, startCamera, stopCamera, clearError } = useGestureLoop({
    videoRef,
    locked,
    isConfirmationOpen,
    dispatchAction,
    onAnnounce,
  });

  const isRunning = hud.status === 'active' || hud.status === 'initializing' || hud.status === 'paused';
  const holdPercent = Math.round(hud.holdProgress * 100);

  return (
    <section
      aria-labelledby="camera-hud-heading"
      className="aura-surface rounded-2xl p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Hand className="h-5 w-5 shrink-0" aria-hidden="true" />
          <h2 id="camera-hud-heading" className="text-base font-bold">
            Hand Gestures
          </h2>
        </div>

        {isRunning ? (
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold"
            style={{
              backgroundColor: 'var(--status-success-bg)',
              color: 'var(--status-success-text)',
            }}
          >
            <span className="h-2 w-2 rounded-full bg-current" aria-hidden="true" />
            {hud.status === 'initializing'
              ? 'Starting Camera'
              : hud.status === 'paused'
                ? 'Paused (Tab Hidden)'
                : `Camera On (${hud.delegate ?? 'On-Device'})`}
          </span>
        ) : (
          <span className="aura-subtle rounded-full px-2.5 py-0.5 text-xs font-semibold">
            Camera Off
          </span>
        )}
      </div>

      {hud.errorMessage ? (
        <div
          role="alert"
          className="rounded-xl p-3 text-xs space-y-2 border"
          style={{
            backgroundColor: 'var(--status-error-bg)',
            color: 'var(--status-error-text)',
            borderColor: 'var(--border-color)',
          }}
        >
          <p className="font-semibold">{hud.errorMessage}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                void startCamera();
              }}
              className="aura-btn-secondary min-h-11 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Retry Camera
            </button>
            <button
              type="button"
              onClick={clearError}
              className="aura-btn-secondary min-h-11 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      <div className={isRunning ? 'space-y-3' : 'hidden'}>
        <div className="relative overflow-hidden rounded-xl border bg-black" style={{ borderColor: 'var(--border-color)' }}>
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            aria-label="Live on-device hand gesture camera preview"
            className="w-full aspect-video object-cover -scale-x-100"
          />
        </div>

        <div className="aura-subtle rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold">
            <span>
              Gesture: {hud.gestureLabel ?? 'None'}{' '}
              <span style={{ color: 'var(--text-secondary)' }}>({hud.engineState})</span>
            </span>
            <span>{String(holdPercent)}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="Gesture hold progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={holdPercent}
            className="aura-surface h-2.5 w-full overflow-hidden rounded-full"
          >
            <div
              className="h-full transition-all"
              style={{
                width: `${String(holdPercent)}%`,
                backgroundColor: 'var(--accent-primary)',
              }}
            />
          </div>
          {locked ? (
            <p className="text-xs font-semibold" style={{ color: 'var(--status-warn-text)' }}>
              Gestures paused while locked. Unlock via keyboard, touch, or voice.
            </p>
          ) : null}
        </div>

        <button
          type="button"
          onClick={stopCamera}
          className="aura-btn-secondary min-h-11 w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
        >
          <CameraOff className="h-4 w-4" aria-hidden="true" />
          Turn Camera Off
        </button>
      </div>

      {!isRunning ? (
        consentPromptOpen ? (
          <div className="aura-subtle rounded-xl p-3.5 space-y-3">
            <div className="flex items-start gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
              <Shield className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                <strong>Camera Privacy:</strong> Video frames are processed locally in your browser
                using MediaPipe WebAssembly and never leave your device. The gesture model file is
                loaded from Google Cloud Storage on startup.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setConsentPromptOpen(false);
                  void startCamera();
                }}
                className="aura-btn-primary min-h-11 flex-1 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer"
              >
                Allow &amp; Start Camera
              </button>
              <button
                type="button"
                onClick={() => {
                  setConsentPromptOpen(false);
                }}
                className="aura-btn-secondary min-h-11 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={!isSupported}
            onClick={() => {
              setConsentPromptOpen(true);
            }}
            className="aura-btn-secondary min-h-11 w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            {isSupported ? 'Enable Camera Gestures' : 'Camera Unsupported'}
          </button>
        )
      ) : null}

      <ul className="space-y-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
        {GESTURE_LEGEND.map((item) => (
          <li key={item.gesture} className="flex items-center justify-between gap-2">
            <span className="font-semibold">{item.gesture}</span>
            <span>{item.action}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
