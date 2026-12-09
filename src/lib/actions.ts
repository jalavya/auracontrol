export type AskAiMode = 'explain' | 'summarize' | 'clarify';
export type EditableStepField = 'title' | 'detail';

export type Action =
  | { type: 'LISTEN_TOGGLE' }
  | { type: 'NEXT' }
  | { type: 'PREV' }
  | { type: 'DONE' }
  | { type: 'UNDO' }
  | { type: 'READ' }
  | { type: 'LOCK_TOGGLE' }
  | { type: 'ASK_AI'; mode: AskAiMode }
  | { type: 'CONFIRM' }
  | { type: 'CANCEL' }
  | { type: 'SET_TIMER'; seconds: number }
  | { type: 'EDIT_STEP'; id: string; field: EditableStepField; value: string };

export type InputSource = 'keyboard' | 'touch' | 'voice' | 'gesture' | 'system';

export type ActionDispatcher = (action: Action, source?: InputSource) => void;

export function createActionDispatcher(
  dispatchFn: (action: Action, source: InputSource) => void,
): ActionDispatcher {
  return (action: Action, source: InputSource = 'system') => {
    dispatchFn(action, source);
  };
}
