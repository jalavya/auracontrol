import { useEffect, useRef, useState, type PointerEvent, type ReactElement, type SyntheticEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Move,
  Pencil,
  Pin,
  PinOff,
  Play,
  Pause,
  RotateCcw,
  X,
} from 'lucide-react';
import type { ActionDispatcher, SnapTarget } from '../lib/actions';
import { MAX_NOTE_BODY_LENGTH } from '../lib/agentSchema';
import type { Card } from '../lib/schemas';

export interface FloatingCardProps {
  card: Card;
  isFocused: boolean;
  isMoveMode: boolean;
  locked: boolean;
  focusTrigger: number;
  dispatchAction: ActionDispatcher;
  onSetMoveMode: (cardId: string | null) => void;
  onAnnounce: (message: string) => void;
}

function formatTimerClock(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hrs > 0) {
    return `${String(hrs)}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const SNAP_OPTIONS: ReadonlyArray<{ target: SnapTarget; label: string }> = [
  { target: 'top-left', label: 'Top Left' },
  { target: 'top-right', label: 'Top Right' },
  { target: 'center', label: 'Center' },
  { target: 'bottom-left', label: 'Bottom Left' },
  { target: 'bottom-right', label: 'Bottom Right' },
];

export function FloatingCard({
  card,
  isFocused,
  isMoveMode,
  locked,
  focusTrigger,
  dispatchAction,
  onSetMoveMode,
  onAnnounce,
}: FloatingCardProps): ReactElement {
  const sectionRef = useRef<HTMLElement | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const [snapOpen, setSnapOpen] = useState(false);
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(card.type === 'note' ? card.content.body : '');

  useEffect(() => {
    if (card.type === 'note') {
      setNoteDraft(card.content.body);
      setEditingNote(false);
    }
  }, [card]);

  useEffect(() => {
    if (isFocused && focusTrigger > 0) {
      sectionRef.current?.focus();
    }
  }, [isFocused, focusTrigger]);

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>): void => {
    if (locked || !sectionRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = sectionRef.current.getBoundingClientRect();
    dragStateRef.current = {
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    dispatchAction({ type: 'FOCUS_CARD', id: card.id }, 'touch');
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>): void => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== event.pointerId || locked) return;
    const viewW = Math.max(320, window.innerWidth || 1280);
    const viewH = Math.max(320, window.innerHeight || 720);
    const x = (event.clientX - drag.offsetX) / viewW;
    const y = (event.clientY - drag.offsetY) / viewH;
    dispatchAction({ type: 'MOVE_CARD', id: card.id, x, y }, 'touch');
  };

  const handlePointerUp = (event: PointerEvent<HTMLButtonElement>): void => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragStateRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleMoveKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>): void => {
    if (locked) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      onSetMoveMode(isMoveMode ? null : card.id);
      return;
    }
    if (!isMoveMode) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onSetMoveMode(null);
      return;
    }

    const delta = event.shiftKey ? 0.06 : 0.02;
    let dx = 0;
    let dy = 0;
    if (event.key === 'ArrowLeft') dx = -delta;
    else if (event.key === 'ArrowRight') dx = delta;
    else if (event.key === 'ArrowUp') dy = -delta;
    else if (event.key === 'ArrowDown') dy = delta;
    else return;

    event.preventDefault();
    event.stopPropagation();
    dispatchAction(
      { type: 'MOVE_CARD', id: card.id, x: card.layout.x + dx, y: card.layout.y + dy },
      'keyboard',
    );
    onAnnounce(
      `Moved ${card.title} to ${String(Math.round((card.layout.x + dx) * 100))}% across, ${String(Math.round((card.layout.y + dy) * 100))}% down.`,
    );
  };

  const handleSaveNote = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    dispatchAction({ type: 'EDIT_NOTE', cardId: card.id, body: noteDraft }, 'touch');
    setEditingNote(false);
  };

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      data-card-id={card.id}
      aria-label={card.title}
      style={{
        left: `${String(card.layout.x * 100)}%`,
        top: `${String(card.layout.y * 100)}%`,
        zIndex: 20 + card.layout.z,
      }}
      className={`aura-card-glass fixed w-[min(92vw,400px)] sm:w-[350px] rounded-2xl shadow-xl transition-shadow ${
        isFocused ? 'ring-2 ring-blue-500' : ''
      }`}
    >
      <div
        className="flex flex-wrap items-center justify-between gap-1.5 border-b px-3 py-2"
        style={{ borderColor: 'var(--border-color)' }}
      >
        <div className="min-w-0 flex-1 pr-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="aura-subtle rounded-full px-2 py-0.5 text-[11px] font-bold uppercase">
              {card.type}
            </span>
            {isFocused ? (
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-bold"
                style={{
                  backgroundColor: 'var(--status-success-bg)',
                  color: 'var(--status-success-text)',
                }}
              >
                Focused
              </span>
            ) : null}
            {card.layout.pinned ? (
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-bold"
                style={{
                  backgroundColor: 'var(--status-warn-bg)',
                  color: 'var(--status-warn-text)',
                }}
              >
                Pinned
              </span>
            ) : null}
          </div>
          <h2 className="truncate text-sm font-bold mt-0.5">
            <button
              type="button"
              onClick={() => {
                dispatchAction({ type: 'FOCUS_CARD', id: card.id }, 'touch');
              }}
              className="text-left hover:underline cursor-pointer"
            >
              {card.title}
            </button>
          </h2>
        </div>

        <div className="relative flex items-center gap-1">
          <button
            type="button"
            disabled={locked}
            data-card-drag-handle={card.id}
            aria-label={`Move ${card.title}${isMoveMode ? ' (Move mode active)' : ''}`}
            aria-pressed={isMoveMode}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onKeyDown={handleMoveKeyDown}
            style={{ touchAction: 'none' }}
            className={`min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl p-2 cursor-grab active:cursor-grabbing disabled:opacity-50 ${
              isMoveMode ? 'aura-btn-primary' : 'aura-btn-secondary'
            }`}
          >
            <Move className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={locked}
            aria-label={`Snap ${card.title} position`}
            aria-expanded={snapOpen}
            onClick={() => {
              setSnapOpen((prev) => !prev);
            }}
            className="aura-btn-secondary min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl p-2 cursor-pointer disabled:opacity-50"
          >
            <Compass className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-label={card.layout.collapsed ? `Expand ${card.title}` : `Collapse ${card.title}`}
            aria-expanded={!card.layout.collapsed}
            onClick={() => {
              dispatchAction({ type: 'COLLAPSE_CARD', id: card.id }, 'touch');
            }}
            className="aura-btn-secondary min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl p-2 cursor-pointer"
          >
            {card.layout.collapsed ? (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            aria-label={card.layout.pinned ? `Unpin ${card.title}` : `Pin ${card.title}`}
            aria-pressed={card.layout.pinned}
            onClick={() => {
              dispatchAction({ type: 'PIN_CARD', id: card.id }, 'touch');
            }}
            className="aura-btn-secondary min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl p-2 cursor-pointer"
          >
            {card.layout.pinned ? (
              <PinOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Pin className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            disabled={locked}
            aria-label={`Close ${card.title}`}
            onClick={() => {
              dispatchAction({ type: 'CLOSE_CARD', id: card.id }, 'touch');
            }}
            className="aura-btn-secondary min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl p-2 cursor-pointer disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>

          {snapOpen ? (
            <div
              role="menu"
              aria-label={`Snap ${card.title} to preset`}
              className="aura-surface absolute right-0 top-12 z-40 w-40 rounded-xl p-1.5 shadow-lg space-y-1"
            >
              {SNAP_OPTIONS.map((opt) => (
                <button
                  key={opt.target}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    dispatchAction({ type: 'SNAP_CARD', id: card.id, target: opt.target }, 'touch');
                    setSnapOpen(false);
                  }}
                  className="aura-btn-secondary min-h-11 w-full rounded-lg px-3 py-1.5 text-left text-xs font-semibold cursor-pointer"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {!card.layout.collapsed ? (
        <div className="p-3.5 space-y-3 text-sm">
          {card.type === 'steps' ? (
            (() => {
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
            })()
          ) : null}

          {card.type === 'checklist' ? (
            <ul className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {card.content.items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={locked}
                    role="checkbox"
                    aria-checked={item.done}
                    onClick={() => {
                      dispatchAction(
                        { type: 'TOGGLE_CHECK_ITEM', cardId: card.id, itemId: item.id },
                        'touch',
                      );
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
          ) : null}

          {card.type === 'note' ? (
            editingNote ? (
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
            ) : (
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
            )
          ) : null}

          {card.type === 'timer' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-3xl font-bold tracking-tight">
                  {formatTimerClock(card.content.remainingSeconds)}
                </span>
                <span className="aura-subtle rounded-full px-2.5 py-0.5 text-xs font-semibold">
                  {card.content.remainingSeconds === 0
                    ? 'Finished'
                    : card.content.running
                      ? 'Running'
                      : 'Paused'}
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
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
