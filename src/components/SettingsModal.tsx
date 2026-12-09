import { useEffect, useRef, type ReactElement } from 'react';
import { RotateCcw, X } from 'lucide-react';
import type { Preferences, TextSizePreference, ThemePreference } from '../lib/schemas';

export interface SettingsModalProps {
  isOpen: boolean;
  preferences: Preferences;
  onUpdatePreferences: (patch: Partial<Preferences>) => void;
  onResetAll: () => void;
  onClose: () => void;
}

export function SettingsModal({
  isOpen,
  preferences,
  onUpdatePreferences,
  onResetAll,
  onClose,
}: SettingsModalProps): ReactElement | null {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      closeButtonRef.current?.focus();
    } else if (previousFocusRef.current) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])',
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

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-dialog-title"
        className="aura-surface w-full max-w-lg rounded-2xl p-6 shadow-xl space-y-6 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-4">
          <h2 id="settings-dialog-title" className="text-xl font-bold">
            Display &amp; Accessibility Settings
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="aura-btn-secondary min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl p-2 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-5">
          <div className="space-y-1.5">
            <label htmlFor="setting-theme" className="block text-sm font-semibold">
              Color Theme
            </label>
            <select
              id="setting-theme"
              value={preferences.theme}
              onChange={(event) => {
                onUpdatePreferences({ theme: event.target.value as ThemePreference });
              }}
              className="aura-surface min-h-11 w-full rounded-xl px-3 py-2 text-base"
            >
              <option value="system">Match system setting</option>
              <option value="light">Light theme</option>
              <option value="dark">Dark theme</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="setting-text-size" className="block text-sm font-semibold">
              Text Size
            </label>
            <select
              id="setting-text-size"
              value={preferences.textSize}
              onChange={(event) => {
                onUpdatePreferences({ textSize: event.target.value as TextSizePreference });
              }}
              className="aura-surface min-h-11 w-full rounded-xl px-3 py-2 text-base"
            >
              <option value="standard">Standard (16px base)</option>
              <option value="large">Large (18px base)</option>
              <option value="xlarge">Extra Large (20px base)</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-4 aura-subtle rounded-xl p-3.5">
            <div>
              <label htmlFor="setting-high-contrast" className="block text-sm font-semibold">
                High-Contrast Mode
              </label>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Maximizes foreground, border, and focus-ring contrast.
              </p>
            </div>
            <input
              id="setting-high-contrast"
              type="checkbox"
              checked={preferences.highContrast}
              onChange={(event) => {
                onUpdatePreferences({ highContrast: event.target.checked });
              }}
              className="h-6 w-6 cursor-pointer accent-blue-700"
            />
          </div>

          <div className="flex items-center justify-between gap-4 aura-subtle rounded-xl p-3.5">
            <div>
              <label htmlFor="setting-reduced-motion" className="block text-sm font-semibold">
                Reduce Motion
              </label>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Disables animations and transitions across the workspace.
              </p>
            </div>
            <input
              id="setting-reduced-motion"
              type="checkbox"
              checked={preferences.reducedMotion}
              onChange={(event) => {
                onUpdatePreferences({ reducedMotion: event.target.checked });
              }}
              className="h-6 w-6 cursor-pointer accent-blue-700"
            />
          </div>

          <div className="flex items-center justify-between gap-4 aura-subtle rounded-xl p-3.5">
            <div>
              <label htmlFor="setting-single-key" className="block text-sm font-semibold">
                Single-Key Shortcuts (1–5, P, R, L)
              </label>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Turn off single-character keys to prevent accidental triggers (WCAG 2.1.4). Arrow
                keys and Escape remain active.
              </p>
            </div>
            <input
              id="setting-single-key"
              type="checkbox"
              checked={preferences.singleKeyShortcuts}
              onChange={(event) => {
                onUpdatePreferences({ singleKeyShortcuts: event.target.checked });
              }}
              className="h-6 w-6 cursor-pointer accent-blue-700"
            />
          </div>
        </div>

        <div className="border-t pt-4 flex flex-wrap items-center justify-between gap-3" style={{ borderColor: 'var(--border-color)' }}>
          <button
            type="button"
            onClick={() => {
              onResetAll();
              onClose();
            }}
            className="aura-btn-secondary min-h-11 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Reset Saved Data
          </button>

          <button
            type="button"
            onClick={onClose}
            className="aura-btn-primary min-h-11 rounded-xl px-5 py-2 text-sm font-semibold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
