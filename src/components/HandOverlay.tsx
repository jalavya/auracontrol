import { memo, type ReactElement, type RefObject } from 'react';
import type { ViewportPoint } from '../lib/handGeometry';

const PALM_MARGIN_LEFT_PX = 70;
const PALM_MARGIN_RIGHT_PX = 90;
const PALM_MARGIN_TOP_PX = 80;
const PALM_MARGIN_BOTTOM_PX = 160;
const HOLD_RING_RADIUS_PX = 14;
const HOLD_RING_CIRCUMFERENCE_PX = 2 * Math.PI * HOLD_RING_RADIUS_PX;

export interface HandOverlayProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  cameraRunning: boolean;
  isPinching: boolean;
  cursorPosition: ViewportPoint | null;
  gestureLabel: string | null;
  holdProgress: number;
  palmPosition: ViewportPoint | null;
  viewportSize: { width: number; height: number };
}

function HandOverlayBase({
  videoRef,
  canvasRef,
  cameraRunning,
  isPinching,
  cursorPosition,
  gestureLabel,
  holdProgress,
  palmPosition,
  viewportSize,
}: HandOverlayProps): ReactElement {
  const palmClamped = palmPosition
    ? {
        x: Math.min(
          Math.max(PALM_MARGIN_LEFT_PX, palmPosition.x),
          Math.max(PALM_MARGIN_LEFT_PX, viewportSize.width - PALM_MARGIN_RIGHT_PX),
        ),
        y: Math.min(
          Math.max(PALM_MARGIN_TOP_PX, palmPosition.y),
          Math.max(PALM_MARGIN_TOP_PX, viewportSize.height - PALM_MARGIN_BOTTOM_PX),
        ),
      }
    : null;

  const holdOffset =
    HOLD_RING_CIRCUMFERENCE_PX * (1 - Math.min(1, Math.max(0, holdProgress)));

  return (
    <>
      {/* Layer 1: Camera backdrop / dark gradient fallback */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950"
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          aria-hidden="true"
          className={`h-full w-full object-cover -scale-x-100 ${cameraRunning ? 'opacity-100' : 'opacity-0'}`}
        />
        {cameraRunning ? <div className="fixed inset-0 bg-slate-950/35 pointer-events-none" /> : null}
      </div>

      {/* Layer 2: Hand canvas + DOM gesture ring & pinch cursor */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="fixed inset-0 z-10 h-full w-full pointer-events-none"
      />

      {isPinching && cursorPosition ? (
        <div
          aria-hidden="true"
          style={{
            left: `${String(cursorPosition.x)}px`,
            top: `${String(cursorPosition.y)}px`,
          }}
          className="fixed z-25 -translate-x-1/2 -translate-y-1/2 h-5 w-5 rounded-full border-2 border-white bg-sky-400 shadow-lg pointer-events-none"
        />
      ) : null}

      {gestureLabel && palmClamped ? (
        <div
          aria-hidden="true"
          style={{
            left: `${String(palmClamped.x)}px`,
            top: `${String(palmClamped.y)}px`,
          }}
          className="fixed z-25 -translate-x-1/2 -translate-y-1/2 aura-card-glass rounded-full px-3 py-1.5 flex items-center gap-2 shadow-lg pointer-events-none"
        >
          <svg className="h-8 w-8 -rotate-90" viewBox="0 0 36 36">
            <circle
              cx="18"
              cy="18"
              r={HOLD_RING_RADIUS_PX}
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.25"
              strokeWidth="3"
            />
            <circle
              cx="18"
              cy="18"
              r={HOLD_RING_RADIUS_PX}
              fill="none"
              stroke="var(--accent-primary)"
              strokeWidth="3"
              strokeDasharray={HOLD_RING_CIRCUMFERENCE_PX}
              strokeDashoffset={holdOffset}
            />
          </svg>
          <span className="text-xs font-bold">{gestureLabel.replace('_', ' ')}</span>
        </div>
      ) : null}
    </>
  );
}

export const HandOverlay = memo(HandOverlayBase);
