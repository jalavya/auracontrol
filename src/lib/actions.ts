import type { AgentOperation } from './agentSchema';
import type { Card } from './schemas';

export type SnapTarget = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center';
export type AskAiMode = 'explain' | 'summarize' | 'clarify';

export type Action =
  | { type: 'LISTEN_TOGGLE' }
  | { type: 'NEXT'; cardId?: string }
  | { type: 'PREV'; cardId?: string }
  | { type: 'DONE'; cardId?: string }
  | { type: 'UNDO' }
  | { type: 'READ'; cardId?: string }
  | { type: 'LOCK_TOGGLE' }
  | { type: 'ASK_AI'; mode: AskAiMode }
  | { type: 'CONFIRM' }
  | { type: 'CANCEL' }
  | { type: 'CREATE_CARD'; card: Card }
  | { type: 'CLOSE_CARD'; id: string }
  | { type: 'FOCUS_CARD'; id: string }
  | { type: 'MOVE_CARD'; id: string; x: number; y: number }
  | { type: 'SNAP_CARD'; id: string; target: SnapTarget }
  | { type: 'COLLAPSE_CARD'; id: string; collapsed?: boolean }
  | { type: 'PIN_CARD'; id: string; pinned?: boolean }
  | { type: 'RESET_LAYOUT' }
  | { type: 'TOGGLE_CHECK_ITEM'; cardId: string; itemId: string }
  | { type: 'EDIT_NOTE'; cardId: string; body: string }
  | { type: 'TIMER_START'; cardId: string }
  | { type: 'TIMER_PAUSE'; cardId: string }
  | { type: 'TIMER_RESET'; cardId: string }
  | { type: 'APPLY_AGENT_OPERATIONS'; say: string; operations: readonly AgentOperation[] }
  | { type: 'SUBMIT_MESSAGE'; message: string };

export type InputSource = 'keyboard' | 'touch' | 'voice' | 'gesture' | 'agent' | 'system';

export type ActionDispatcher = (action: Action, source?: InputSource) => void;

export function createActionDispatcher(
  dispatchFn: (action: Action, source: InputSource) => void,
): ActionDispatcher {
  return (action: Action, source: InputSource = 'system') => {
    dispatchFn(action, source);
  };
}
