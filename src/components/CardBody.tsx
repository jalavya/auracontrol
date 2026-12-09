import { useEffect, useState, type ReactElement, type SyntheticEvent } from 'react';
import { ArrowLeft, ArrowRight, Check, Pause, Pencil, Play, RotateCcw } from 'lucide-react';
import type { ActionDispatcher } from '../lib/actions';
import { MAX_NOTE_BODY_LENGTH } from '../lib/agentSchema';
import { assertNever } from '../lib/assertNever';
import type { Card } from '../lib/schemas';

const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_MINUTE = 60;
const CLOCK_PAD_DIGITS = 2;

function formatTimerClock(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / SECONDS_PER_HOUR);
  const mins = Math.floor((totalSeconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const secs = totalSeconds % SECONDS_PER_MINUTE;
  const pad = (n: number): string => String(n).padStart(CLOCK_PAD_DIGITS, '0');
  if (hrs > 0) {
    return `${String(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

type StepsCard = Extract<Card, { type: 'steps' }>;
type ChecklistCard = Extract<Card, { type: 'checklist' }>;
type NoteCard = Extract<Card, { type: 'note' }>;
type TimerCard = Extract<Card, { type: 'timer' }>;

function StepsCardBody({
  card,
  locked,
  dispatchAction,
}: {
  card: StepsCard;
  locked: boolean;
  dispatchAction: ActionDispatcher;
}): ReactElement | null {
  const total = card.content.steps.length;
  const idx = Math.min(card.content.activeStepIndex, Math.max(0, total - 1));
  const active = card.content.steps[idx];
  if (!active) return null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
        <span>
          Step {String(idx + 1)} of {String(total)}
        </span>
        {active.durationMin ? (
          <span className="aura-subtle rounded-full px-2 py-0.5">
            ~{String(active.durationMin)} min
          </span>
        ) : null}
      </div>
      <div className="space-y-1">
        <h3 className="text-base font-bold leading-snug">
          {active.done ? `✓ ${active.title}` : active.title}
        </h3>
        <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {active.detail}
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={locked || idx === 0}
          onClick={() => {
            dispatchAction({ type: 'PREV', cardId: card.id }, 'touch');
          }}
          className="aura-btn-secondary min-h-11 inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Prev
        </button>
        <button
          type="button"
          disabled={locked}
          onClick={() => {
            dispatchAction({ type: 'DONE', cardId: card.id }, 'touch');
          }}
          className="aura-btn-primary min-h-11 inline-flex items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          Done
        </button>
        <button
          type="button"
          disabled={locked || idx >= total - 1}
          onClick={() => {
            dispatchAction({ type: 'NEXT', cardId: card.id }, 'touch');
          }}
          className="aura-btn-secondary min-h-11 inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          Next
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function ChecklistCardBody({
  card,
  locked,
  dispatchAction,
}: {
  card: ChecklistCard;
  locked: boolean;
  dispatchAction: ActionDispatcher;
}): ReactElement {
  return (
    <ul className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
      {card.content.items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            disabled={locked}
            role="checkbox"
            aria-checked={item.done}
            onClick={() => {
              dispatchAction({ type: 'TOGGLE_CHECK_ITEM', cardId: card.id, itemId: item.id }, 'touch');
            }}
            className="aura-subtle min-h-11 w-full rounded-xl px-3 py-2 text-left flex items-center gap-2.5 text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            <span
              aria-hidden="true"
              className={`h-5 w-5 shrink-0 rounded-md border flex items-center justify-center ${
                item.done ? 'aura-btn-primary' : ''
              }`}
              style={{ borderColor: 'var(--border-color)' }}
            >
              {item.done ? <Check className="h-3.5 w-3.5" /> : null}
            </span>
            <span className={item.done ? 'line-through opacity-75' : ''}>{item.text}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function NoteCardBody({
  card,
  locked,
  dispatchAction,
}: {
  card: NoteCard;
  locked: boolean;
  dispatchAction: ActionDispatcher;
}): ReactElement {
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(card.content.body);

  useEffect(() => {
    setNoteDraft(card.content.body);
    setEditingNote(false);
  }, [card.content.body]);

  const handleSaveNote = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    dispatchAction({ type: 'EDIT_NOTE', cardId: card.id, body: noteDraft }, 'touch');
    setEditingNote(false);
  };

  if (editingNote) {
    return (
      <form onSubmit={handleSaveNote} className="space-y-2">
        <label htmlFor={`note-edit-${card.id}`} className="sr-only">
          Edit note body
        </label>
        <textarea
          id={`note-edit-${card.id}`}
          rows={4}
          value={noteDraft}
          maxLength={MAX_NOTE_BODY_LENGTH}
          onChange={(event) => {
            setNoteDraft(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              setNoteDraft(card.content.body);
              setEditingNote(false);
            }
          }}
          className="aura-surface w-full rounded-xl px-3 py-2 text-sm"
        />
        <div className="flex gap-2">
          <button
            type="submit"
            className="aura-btn-primary min-h-11 rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => {
              setNoteDraft(card.content.body);
              setEditingNote(false);
            }}
            className="aura-btn-secondary min-h-11 rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-sm whitespace-pre-wrap leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
        {card.content.body}
      </p>
      <button
        type="button"
        disabled={locked}
        onClick={() => {
          setEditingNote(true);
        }}
        className="aura-btn-secondary min-h-11 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
        Edit Note
      </button>
    </div>
  );
}

function TimerCardBody({
  card,
  locked,
  dispatchAction,
}: {
  card: TimerCard;
  locked: boolean;
  dispatchAction: ActionDispatcher;
}): ReactElement {
  const statusLabel =
    card.content.remainingSeconds === 0
      ? 'Finished'
      : card.content.running
        ? 'Running'
        : 'Paused';

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-3xl font-bold tracking-tight">
          {formatTimerClock(card.content.remainingSeconds)}
        </span>
        <span className="aura-subtle rounded-full px-2.5 py-0.5 text-xs font-semibold">
          {statusLabel}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={locked}
          onClick={() => {
            dispatchAction(
              { type: card.content.running ? 'TIMER_PAUSE' : 'TIMER_START', cardId: card.id },
              'touch',
            );
          }}
          className="aura-btn-primary min-h-11 inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          {card.content.running ? (
            <>
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              Pause
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Start
            </>
          )}
        </button>
        <button
          type="button"
          disabled={locked}
          onClick={() => {
            dispatchAction({ type: 'TIMER_RESET', cardId: card.id }, 'touch');
          }}
          className="aura-btn-secondary min-h-11 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset
        </button>
      </div>
    </div>
  );
}

export function CardBody({
  card,
  locked,
  dispatchAction,
}: {
  card: Card;
  locked: boolean;
  dispatchAction: ActionDispatcher;
}): ReactElement | null {
  switch (card.type) {
    case 'steps':
      return <StepsCardBody card={card} locked={locked} dispatchAction={dispatchAction} />;
    case 'checklist':
      return <ChecklistCardBody card={card} locked={locked} dispatchAction={dispatchAction} />;
    case 'note':
      return <NoteCardBody card={card} locked={locked} dispatchAction={dispatchAction} />;
    case 'timer':
      return <TimerCardBody card={card} locked={locked} dispatchAction={dispatchAction} />;
    default:
      return assertNever(card);
  }
}
