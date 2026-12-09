import { memo, type ReactElement } from 'react';
import {
  Camera,
  CameraOff,
  Contrast,
  Hand,
  LayoutGrid,
  Menu,
  Mic,
  Palette,
  Settings,
  Sparkles,
} from 'lucide-react';
import type { ActionDispatcher } from '../lib/actions';
import type { WorkspaceSystemAction } from '../lib/cardReducer';
import type { Preferences } from '../lib/schemas';

export interface TopHudProps {
  cameraSupported: boolean;
  cameraRunning: boolean;
  cameraStatus: 'off' | 'initializing' | 'active' | 'paused' | 'error';
  delegate: 'GPU' | 'CPU' | null;
  isListening: boolean;
  isDemoMode: boolean;
  hudMenuOpen: boolean;
  preferences: Preferences;
  onCameraButtonClick: () => void;
  onToggleHudMenu: () => void;
  onCloseHudMenu: () => void;
  onOpenSettings: () => void;
  onCycleTheme: () => void;
  dispatchSystem: React.Dispatch<WorkspaceSystemAction>;
  dispatchAction: ActionDispatcher;
}

function getCameraChipText(
  status: TopHudProps['cameraStatus'],
  delegate: TopHudProps['delegate'],
): string {
  if (status === 'active') return `Cam (${delegate ?? 'Local'})`;
  if (status === 'initializing') return 'Cam Starting';
  if (status === 'paused') return 'Cam Paused';
  return 'Cam Off';
}

function TopHudBase({
  cameraSupported,
  cameraRunning,
  cameraStatus,
  delegate,
  isListening,
  isDemoMode,
  hudMenuOpen,
  preferences,
  onCameraButtonClick,
  onToggleHudMenu,
  onCloseHudMenu,
  onOpenSettings,
  onCycleTheme,
  dispatchSystem,
  dispatchAction,
}: TopHudProps): ReactElement {
  return (
    <header className="fixed top-0 inset-x-0 z-30 px-3 sm:px-6 pt-3 pointer-events-none flex flex-wrap items-start justify-between gap-2">
      <div className="aura-card-glass rounded-2xl px-3 py-2 shadow-lg flex flex-wrap items-center gap-2 pointer-events-auto">
        <h1 className="text-sm font-bold tracking-tight pr-1">AuraControl</h1>

        <button
          type="button"
          disabled={!cameraSupported}
          onClick={onCameraButtonClick}
          className={`min-h-11 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
            cameraRunning ? 'aura-btn-primary' : 'aura-btn-secondary'
          }`}
        >
          {cameraRunning ? (
            <>
              <CameraOff className="h-4 w-4" aria-hidden="true" />
              <span>Camera Off</span>
            </>
          ) : (
            <>
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>{cameraSupported ? 'Enable Camera' : 'No Camera'}</span>
            </>
          )}
        </button>

        <span
          className="rounded-full px-2.5 py-1 text-xs font-semibold inline-flex items-center gap-1"
          style={{
            backgroundColor: cameraRunning ? 'var(--status-success-bg)' : 'var(--bg-subtle)',
            color: cameraRunning ? 'var(--status-success-text)' : 'var(--text-primary)',
          }}
        >
          <span className="h-2 w-2 rounded-full bg-current" aria-hidden="true" />
          {getCameraChipText(cameraStatus, delegate)}
        </span>

        <span
          className="rounded-full px-2.5 py-1 text-xs font-semibold inline-flex items-center gap-1"
          style={{
            backgroundColor: isListening ? 'var(--status-success-bg)' : 'var(--bg-subtle)',
            color: isListening ? 'var(--status-success-text)' : 'var(--text-primary)',
          }}
        >
          <Mic className="h-3.5 w-3.5" aria-hidden="true" />
          {isListening ? 'Mic On' : 'Mic Off'}
        </span>

        <span
          className="rounded-full px-2.5 py-1 text-xs font-semibold inline-flex items-center gap-1"
          style={{
            backgroundColor: isDemoMode ? 'var(--status-warn-bg)' : 'var(--status-success-bg)',
            color: isDemoMode ? 'var(--status-warn-text)' : 'var(--status-success-text)',
          }}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          {isDemoMode ? 'AI: Demo Mode' : 'AI: Gemini'}
        </span>
      </div>

      <div className="relative pointer-events-auto flex items-center gap-2">
        <button
          type="button"
          aria-expanded={hudMenuOpen}
          aria-label="Workspace menu"
          onClick={onToggleHudMenu}
          className="aura-card-glass min-h-11 inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-semibold shadow-lg cursor-pointer"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
          <span>Menu</span>
        </button>

        {hudMenuOpen ? (
          <div
            role="menu"
            aria-label="HUD settings menu"
            className="aura-surface absolute right-0 top-13 w-52 rounded-2xl p-2 shadow-2xl space-y-1"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onCloseHudMenu();
                onOpenSettings();
              }}
              className="aura-btn-secondary min-h-11 w-full inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
              <span>Settings</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={onCycleTheme}
              className="aura-btn-secondary min-h-11 w-full inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <Palette className="h-4 w-4" aria-hidden="true" />
              <span>Theme: {preferences.theme}</span>
            </button>

            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={preferences.highContrast}
              onClick={() => {
                dispatchSystem({
                  type: 'UPDATE_PREFERENCES',
                  patch: { highContrast: !preferences.highContrast },
                });
              }}
              className="aura-btn-secondary min-h-11 w-full inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <Contrast className="h-4 w-4" aria-hidden="true" />
              <span>High Contrast: {preferences.highContrast ? 'On' : 'Off'}</span>
            </button>

            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={preferences.showHandLines}
              onClick={() => {
                dispatchSystem({
                  type: 'UPDATE_PREFERENCES',
                  patch: { showHandLines: !preferences.showHandLines },
                });
              }}
              className="aura-btn-secondary min-h-11 w-full inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <Hand className="h-4 w-4" aria-hidden="true" />
              <span>Hand Lines: {preferences.showHandLines ? 'On' : 'Off'}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                dispatchAction({ type: 'RESET_LAYOUT' }, 'touch');
                onCloseHudMenu();
              }}
              className="aura-btn-secondary min-h-11 w-full inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <LayoutGrid className="h-4 w-4" aria-hidden="true" />
              <span>Reset Layout</span>
            </button>
          </div>
        ) : null}
      </div>
    </header>
  );
}

export const TopHud = memo(TopHudBase);
