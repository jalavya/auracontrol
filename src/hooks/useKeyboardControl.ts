import { useEffect } from 'react';
import type { Action, ActionDispatcher } from '../lib/actions';

const SINGLE_KEY_ACTIONS: Readonly<Record<string, Action>> = {
  '1': { type: 'LISTEN_TOGGLE' },
  '2': { type: 'NEXT' },
  '3': { type: 'ASK_AI', mode: 'explain' },
  '4': { type: 'DONE' },
  '5': { type: 'UNDO' },
  p: { type: 'PREV' },
  r: { type: 'READ' },
  l: { type: 'LOCK_TOGGLE' },
};

const ARROW_KEY_ACTIONS: Readonly<Record<string, Action>> = {
  ArrowRight: { type: 'NEXT' },
  ArrowLeft: { type: 'PREV' },
};

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tagName = target.tagName;
  if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') {
    return true;
  }
  if (target.isContentEditable) {
    return true;
  }
  return target.closest('[contenteditable="true"], [contenteditable=""]') !== null;
}

export interface UseKeyboardControlOptions {
  enabled: boolean;
  singleKeyShortcuts: boolean;
  isModalOpen: boolean;
  dispatchAction: ActionDispatcher;
  onEscape: () => void;
}

export function useKeyboardControl({
  enabled,
  singleKeyShortcuts,
  isModalOpen,
  dispatchAction,
  onEscape,
}: UseKeyboardControlOptions): void {
  useEffect(() => {
    if (!enabled) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        onEscape();
        return;
      }

      if (isModalOpen || isEditableElement(event.target) || isEditableElement(document.activeElement)) {
        return;
      }

      const arrowAction = ARROW_KEY_ACTIONS[event.key];
      if (arrowAction) {
        event.preventDefault();
        dispatchAction(arrowAction, 'keyboard');
        return;
      }

      if (!singleKeyShortcuts) {
        return;
      }

      const shortcutAction = SINGLE_KEY_ACTIONS[event.key.toLowerCase()];
      if (shortcutAction) {
        event.preventDefault();
        dispatchAction(shortcutAction, 'keyboard');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [enabled, singleKeyShortcuts, isModalOpen, dispatchAction, onEscape]);
}
