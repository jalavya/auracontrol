/**
 * Pure card layout geometry: viewport clamping, snap coordinates, slot cascade, and open-card cap.
 * Why: Keeps spatial card bounds pure and testable without DOM or React dependencies.
 */
import type { SnapTarget } from './actions';
import { assertNever } from './assertNever';
import { MAX_OPEN_CARDS, type Card, type CardLayout } from './schemas';

const MIN_CLAMP_X = 0.01;
const MAX_DEFAULT_CLAMP_X = 0.92;
const MIN_CLAMP_Y = 0.08;
const MAX_WIDTH_FRACTION = 0.92;
const MAX_HEIGHT_FRACTION = 0.5;
const MIN_SAFE_VIEWPORT_PX = 320;
const DEFAULT_VIEWPORT_W_PX = 1280;
const DEFAULT_VIEWPORT_H_PX = 720;
const DEFAULT_CARD_W_PX = 340;
const DEFAULT_CARD_H_PX = 260;
const PHONE_BREAKPOINT_PX = 640;
const PHONE_CASCADE_MODULO = 6;
const PHONE_CASCADE_BASE_Y = 0.11;
const PHONE_CASCADE_STEP_Y = 0.08;
const PHONE_DEFAULT_X = 0.04;

const DEFAULT_CARD_POSITIONS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 0.04, y: 0.14 },
  { x: 0.36, y: 0.14 },
  { x: 0.68, y: 0.14 },
  { x: 0.04, y: 0.48 },
  { x: 0.36, y: 0.48 },
  { x: 0.68, y: 0.48 },
  { x: 0.2, y: 0.28 },
  { x: 0.52, y: 0.28 },
];

export function clampFraction(value: number, min = MIN_CLAMP_X, max = MAX_DEFAULT_CLAMP_X): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function clampCardLayout(
  layout: CardLayout,
  viewportW = DEFAULT_VIEWPORT_W_PX,
  viewportH = DEFAULT_VIEWPORT_H_PX,
  cardW = DEFAULT_CARD_W_PX,
  cardH = DEFAULT_CARD_H_PX,
): CardLayout {
  const safeW = Math.max(MIN_SAFE_VIEWPORT_PX, viewportW);
  const safeH = Math.max(MIN_SAFE_VIEWPORT_PX, viewportH);
  const maxX = Math.max(MIN_CLAMP_Y / 4, 1 - Math.min(cardW, safeW * MAX_WIDTH_FRACTION) / safeW);
  const maxY = Math.max(MIN_CLAMP_Y, 1 - Math.min(cardH, safeH * MAX_HEIGHT_FRACTION) / safeH);
  return {
    ...layout,
    x: clampFraction(layout.x, MIN_CLAMP_X, maxX),
    y: clampFraction(layout.y, MIN_CLAMP_Y, maxY),
  };
}

export function getSnapCoordinates(target: SnapTarget): { x: number; y: number } {
  switch (target) {
    case 'top-left':
      return { x: 0.03, y: 0.12 };
    case 'top-right':
      return { x: 0.68, y: 0.12 };
    case 'bottom-left':
      return { x: 0.03, y: 0.52 };
    case 'bottom-right':
      return { x: 0.68, y: 0.52 };
    case 'center':
      return { x: 0.34, y: 0.26 };
    default:
      return assertNever(target);
  }
}

export function highestZIndex(cards: readonly Card[]): number {
  let max = 0;
  for (const card of cards) {
    if (card.layout.z > max) max = card.layout.z;
  }
  return max;
}

export function isPhoneViewport(): boolean {
  return typeof window !== 'undefined' && window.innerWidth < PHONE_BREAKPOINT_PX;
}

export function nextCardSlot(existingCount: number, isPhone: boolean): CardLayout {
  if (isPhone) {
    const slot = existingCount % PHONE_CASCADE_MODULO;
    return {
      x: PHONE_DEFAULT_X,
      y: clampFraction(PHONE_CASCADE_BASE_Y + slot * PHONE_CASCADE_STEP_Y),
      z: existingCount + 1,
      collapsed: existingCount > 0,
      pinned: false,
    };
  }
  const slot = DEFAULT_CARD_POSITIONS[existingCount % DEFAULT_CARD_POSITIONS.length] ?? {
    x: 0.08,
    y: 0.16,
  };
  return {
    x: slot.x,
    y: slot.y,
    z: existingCount + 1,
    collapsed: false,
    pinned: false,
  };
}

export function insertCardWithCap(cards: readonly Card[], newCard: Card): Card[] {
  const next = [...cards];
  while (next.length >= MAX_OPEN_CARDS) {
    const unpinnedIdx = next.findIndex((card) => !card.layout.pinned);
    if (unpinnedIdx !== -1) {
      next.splice(unpinnedIdx, 1);
    } else {
      next.shift();
    }
  }
  next.push({
    ...newCard,
    layout: clampCardLayout({
      ...newCard.layout,
      z: Math.max(newCard.layout.z, highestZIndex(next) + 1),
    }),
  });
  return next;
}
