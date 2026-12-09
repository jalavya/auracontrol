import { useEffect } from 'react';
import type { ActionDispatcher } from '../lib/actions';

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

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        dispatchAction({ type: 'NEXT' }, 'keyboard');
        return;
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        dispatchAction({ type: 'PREV' }, 'keyboard');
        return;
      }

      if (!singleKeyShortcuts) {
        return;
      }

      const key = event.key.toLowerCase();
      switch (key) {
        case '1':
          event.preventDefault();
          dispatchAction({ type: 'LISTEN_TOGGLE' }, 'keyboard');
          break;
        case '2':
          event.preventDefault();
          dispatchAction({ type: 'NEXT' }, 'keyboard');
          break;
        case '3':
          event.preventDefault();
          dispatchAction({ type: 'ASK_AI', mode: 'explain' }, 'keyboard');
          break;
        case '4':
          event.preventDefault();
          dispatchAction({ type: 'DONE' }, 'keyboard');
          break;
        case '5':
          event.preventDefault();
          dispatchAction({ type: 'UNDO' }, 'keyboard');
          break;
        case 'p':
          event.preventDefault();
          dispatchAction({ type: 'PREV' }, 'keyboard');
          break;
        case 'r':
          event.preventDefault();
          dispatchAction({ type: 'READ' }, 'keyboard');
          break;
        case 'l':
          event.preventDefault();
          dispatchAction({ type: 'LOCK_TOGGLE' }, 'keyboard');
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [enabled, singleKeyShortcuts, isModalOpen, dispatchAction, onEscape]);
}
