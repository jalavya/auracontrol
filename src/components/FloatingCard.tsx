import { memo, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactElement } from 'react';
import { ChevronDown, ChevronUp, Compass, Move, Pin, PinOff, X } from 'lucide-react';
import type { ActionDispatcher, SnapTarget } from '../lib/actions';
import type { Card } from '../lib/schemas';
import { CardBody } from './CardBody';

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

const MIN_VIEWPORT_DIM_PX = 320;
const FALLBACK_VIEWPORT_W_PX = 1280;
const FALLBACK_VIEWPORT_H_PX = 720;
const MOVE_STEP_FINE = 0.02;
const MOVE_STEP_COARSE = 0.06;
const PERCENT_SCALE = 100;
const BASE_CARD_Z_OFFSET = 20;

const SNAP_OPTIONS: ReadonlyArray<{ target: SnapTarget; label: string }> = [
  { target: 'top-left', label: 'Top Left' },
  { target: 'top-right', label: 'Top Right' },
  { target: 'center', label: 'Center' },
  { target: 'bottom-left', label: 'Bottom Left' },
  { target: 'bottom-right', label: 'Bottom Right' },
];

const ARROW_DELTAS: Readonly<Record<string, { dx: number; dy: number }>> = {
  ArrowLeft: { dx: -1, dy: 0 },
  ArrowRight: { dx: 1, dy: 0 },
  ArrowUp: { dx: 0, dy: -1 },
  ArrowDown: { dx: 0, dy: 1 },
};

function FloatingCardBase({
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
  const dragStateRef = useRef<{ pointerId: number; offsetX: number; offsetY: number } | null>(null);
  const [snapOpen, setSnapOpen] = useState(false);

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
    const viewW = Math.max(MIN_VIEWPORT_DIM_PX, window.innerWidth || FALLBACK_VIEWPORT_W_PX);
    const viewH = Math.max(MIN_VIEWPORT_DIM_PX, window.innerHeight || FALLBACK_VIEWPORT_H_PX);
    dispatchAction(
      {
        type: 'MOVE_CARD',
        id: card.id,
        x: (event.clientX - drag.offsetX) / viewW,
        y: (event.clientY - drag.offsetY) / viewH,
      },
      'touch',
    );
  };

  const handlePointerUp = (event: PointerEvent<HTMLButtonElement>): void => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragStateRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleMoveKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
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

    const dir = ARROW_DELTAS[event.key];
    if (!dir) return;

    event.preventDefault();
    event.stopPropagation();
    const step = event.shiftKey ? MOVE_STEP_COARSE : MOVE_STEP_FINE;
    const nextX = card.layout.x + dir.dx * step;
    const nextY = card.layout.y + dir.dy * step;
    dispatchAction({ type: 'MOVE_CARD', id: card.id, x: nextX, y: nextY }, 'keyboard');
    onAnnounce(
      `Moved ${card.title} to ${String(Math.round(nextX * PERCENT_SCALE))}% across, ${String(Math.round(nextY * PERCENT_SCALE))}% down.`,
    );
  };

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      data-card-id={card.id}
      aria-label={card.title}
      style={{
        left: `${String(card.layout.x * PERCENT_SCALE)}%`,
        top: `${String(card.layout.y * PERCENT_SCALE)}%`,
        zIndex: BASE_CARD_Z_OFFSET + card.layout.z,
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
          <CardBody card={card} locked={locked} dispatchAction={dispatchAction} />
        </div>
      ) : null}
    </section>
  );
}

export const FloatingCard = memo(FloatingCardBase);
