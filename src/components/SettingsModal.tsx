import { useRef, type ReactElement } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import type { AgentLang } from '../lib/agentSchema';
import type { Preferences, TextSizePreference, ThemePreference } from '../lib/schemas';

export interface SettingsModalProps {
  isOpen: boolean;
  preferences: Preferences;
  language: AgentLang;
  onUpdatePreferences: (patch: Partial<Preferences>) => void;
  onChangeLanguage: (language: AgentLang) => void;
  onResetAll: () => void;
  onClose: () => void;
}

interface ToggleRowProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function SettingToggleRow({
  id,
  label,
  description,
  checked,
  onChange,
}: ToggleRowProps): ReactElement {
  return (
    <div className="flex items-center justify-between gap-4 aura-subtle rounded-xl p-3.5">
      <div>
        <label htmlFor={id} className="block text-sm font-semibold">
          {label}
        </label>
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          {description}
        </p>
      </div>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
        className="h-6 w-6 cursor-pointer accent-blue-700"
      />
    </div>
  );
}

export function SettingsModal({
  isOpen,
  preferences,
  language,
  onUpdatePreferences,
  onChangeLanguage,
  onResetAll,
  onClose,
}: SettingsModalProps): ReactElement | null {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useDialogFocusTrap({
    isOpen,
    dialogRef,
    initialFocusRef: closeButtonRef,
    onEscape: onClose,
  });

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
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
        className="aura-surface w-full max-w-lg rounded-2xl p-6 shadow-xl space-y-5 max-h-[90vh] overflow-y-auto"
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

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="setting-theme" className="block text-sm font-semibold">
                Color Theme
              </label>
              <select
                id="setting-theme"
                value={preferences.theme}
                onChange={(event) => {
                  onUpdatePreferences({ theme: event.target.value as ThemePreference });
                }}
                className="aura-surface min-h-11 w-full rounded-xl px-3 py-2 text-sm"
              >
                <option value="system">System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="setting-text-size" className="block text-sm font-semibold">
                Text Size
              </label>
              <select
                id="setting-text-size"
                value={preferences.textSize}
                onChange={(event) => {
                  onUpdatePreferences({ textSize: event.target.value as TextSizePreference });
                }}
                className="aura-surface min-h-11 w-full rounded-xl px-3 py-2 text-sm"
              >
                <option value="standard">Standard (16px)</option>
                <option value="large">Large (18px)</option>
                <option value="xlarge">Extra Large (20px)</option>
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="setting-language" className="block text-sm font-semibold">
              AI &amp; Voice Language
            </label>
            <select
              id="setting-language"
              value={language}
              onChange={(event) => {
                onChangeLanguage(event.target.value as AgentLang);
              }}
              className="aura-surface min-h-11 w-full rounded-xl px-3 py-2 text-sm"
            >
              <option value="en">English (en-US)</option>
              <option value="hi">Hindi (hi-IN)</option>
            </select>
          </div>

          <SettingToggleRow
            id="setting-high-contrast"
            label="High-Contrast Mode"
            description="Makes cards 100% opaque and maximizes border/focus contrast."
            checked={preferences.highContrast}
            onChange={(checked) => {
              onUpdatePreferences({ highContrast: checked });
            }}
          />

          <SettingToggleRow
            id="setting-hand-lines"
            label="Show Hand Lines"
            description="Draws MediaPipe hand connectors and joint dots over the camera view."
            checked={preferences.showHandLines}
            onChange={(checked) => {
              onUpdatePreferences({ showHandLines: checked });
            }}
          />

          <SettingToggleRow
            id="setting-reduced-motion"
            label="Reduce Motion"
            description="Removes glows, animations, and transitions across cards and HUD."
            checked={preferences.reducedMotion}
            onChange={(checked) => {
              onUpdatePreferences({ reducedMotion: checked });
            }}
          />

          <SettingToggleRow
            id="setting-single-key"
            label="Single-Key Shortcuts (1–5, P, R, L)"
            description="Switch off single-character keys (WCAG 2.1.4). Arrow keys and Escape remain active."
            checked={preferences.singleKeyShortcuts}
            onChange={(checked) => {
              onUpdatePreferences({ singleKeyShortcuts: checked });
            }}
          />
        </div>

        <div
          className="border-t pt-4 flex flex-wrap items-center justify-between gap-3"
          style={{ borderColor: 'var(--border-color)' }}
        >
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
