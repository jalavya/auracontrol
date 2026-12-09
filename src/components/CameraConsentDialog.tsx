import { useEffect, useRef, type ReactElement } from 'react';
import { Camera, ShieldCheck, X } from 'lucide-react';

export interface CameraConsentDialogProps {
  isOpen: boolean;
  onAllow: () => void;
  onCancel: () => void;
}

export function CameraConsentDialog({
  isOpen,
  onAllow,
  onCancel,
}: CameraConsentDialogProps): ReactElement | null {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const allowRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      allowRef.current?.focus();
    }
  }, [isOpen]);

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
          dialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled)'),
        );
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

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="camera-consent-title"
        className="aura-surface w-full max-w-md rounded-2xl p-6 shadow-xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 shrink-0" aria-hidden="true" />
            <h2 id="camera-consent-title" className="text-lg font-bold">
              Enable On-Device Camera?
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close camera consent"
            className="aura-btn-secondary min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl p-2 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="aura-subtle rounded-xl p-3.5 text-sm space-y-2" style={{ color: 'var(--text-secondary)' }}>
          <div className="flex items-center gap-2 font-semibold" style={{ color: 'var(--text-primary)' }}>
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Camera frames stay on your device</span>
          </div>
          <p className="text-xs leading-relaxed">
            AuraControl uses your webcam strictly inside your browser with MediaPipe WebAssembly to
            draw hand lines and detect gestures or pinch-drag. Video frames are never uploaded or
            saved. You can turn the camera off anytime or use the app with the camera off.
          </p>
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="aura-btn-secondary min-h-11 rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
          >
            Keep Camera Off
          </button>
          <button
            ref={allowRef}
            type="button"
            onClick={onAllow}
            className="aura-btn-primary min-h-11 rounded-xl px-5 py-2 text-sm font-semibold cursor-pointer"
          >
            Allow &amp; Start Camera
          </button>
        </div>
      </div>
    </div>
  );
}
