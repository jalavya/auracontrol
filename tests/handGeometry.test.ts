import { describe, expect, it } from 'vitest';
import {
  PinchTracker,
  computePinchRatio,
  landmarkToViewport,
  type NormalizedPoint,
} from '../src/lib/handGeometry';

function makeHandLandmarks(thumbToIndexDist: number, handSize = 0.2): NormalizedPoint[] {
  const pts: NormalizedPoint[] = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  pts[0] = { x: 0.5, y: 0.7 };
  pts[9] = { x: 0.5, y: 0.7 - handSize };
  pts[4] = { x: 0.5 - thumbToIndexDist / 2, y: 0.4 };
  pts[8] = { x: 0.5 + thumbToIndexDist / 2, y: 0.4 };
  return pts;
}

describe('handGeometry', () => {
  it('maps normalized landmarks using cover crop and optional selfie mirroring', () => {
    // 1280x720 video in 800x1000 portrait viewport:
    // scale = max(800/1280, 1000/720) = 1000/720 ≈ 1.38889
    // scaled video width = 1280 * (1000/720) ≈ 1777.78 -> offsetX = (800 - 1777.78)/2 ≈ -488.89
    const unmirrored = landmarkToViewport(0.5, 0.5, 800, 1000, 1280, 720, false);
    expect(unmirrored.x).toBeCloseTo(400, 3);
    expect(unmirrored.y).toBeCloseTo(500, 3);

    const leftEdgeUnmirrored = landmarkToViewport(0.25, 0.0, 800, 1000, 1280, 720, false);
    const leftEdgeMirrored = landmarkToViewport(0.25, 0.0, 800, 1000, 1280, 720, true);
    expect(leftEdgeMirrored.x).toBeCloseTo(800 - leftEdgeUnmirrored.x, 3);
    expect(leftEdgeMirrored.y).toBeCloseTo(0, 3);

    expect(landmarkToViewport(0.5, 0.5, 0, 1000, 1280, 720, false)).toEqual({ x: 0, y: 0 });
  });

  it('computes pinch ratio relative to hand size (wrist 0 to middle MCP 9)', () => {
    const tight = makeHandLandmarks(0.03, 0.2);
    expect(computePinchRatio(tight)).toBeCloseTo(0.15, 4);

    const wide = makeHandLandmarks(0.1, 0.2);
    expect(computePinchRatio(wide)).toBeCloseTo(0.5, 4);

    expect(computePinchRatio([])).toBeNull();
  });

  it('enforces pinch hysteresis, debounce, and pointer smoothing', () => {
    const tracker = new PinchTracker({
      closeThreshold: 0.25,
      openThreshold: 0.4,
      debounceFrames: 2,
      smoothingAlpha: 0.5,
    });
    const vp = { viewW: 1000, viewH: 1000, videoW: 1000, videoH: 1000, mirrored: false };

    // Frame 1 below 0.25: debouncing, not pinching yet
    const f1 = tracker.update(makeHandLandmarks(0.03, 0.2), vp);
    expect(f1.isPinching).toBe(false);
    expect(f1.justClosed).toBe(false);

    // Frame 2 below 0.25: closes pinch
    const f2 = tracker.update(makeHandLandmarks(0.03, 0.2), vp);
    expect(f2.isPinching).toBe(true);
    expect(f2.justClosed).toBe(true);

    // Ratio in deadband (0.32): stays pinching due to hysteresis
    const deadband = tracker.update(makeHandLandmarks(0.064, 0.2), vp);
    expect(deadband.isPinching).toBe(true);
    expect(deadband.justOpened).toBe(false);

    // Move midpoint right and verify smoothing pulls partway from 500 -> 700
    const movedHand = makeHandLandmarks(0.03, 0.2).map((p) => ({ ...p, x: p.x + 0.2 }));
    const smoothed = tracker.update(movedHand, vp);
    expect(smoothed.pointer?.x).toBeGreaterThan(500);
    expect(smoothed.pointer?.x).toBeLessThan(700);

    // Two frames above 0.40 open the pinch
    const o1 = tracker.update(makeHandLandmarks(0.1, 0.2), vp);
    expect(o1.isPinching).toBe(true);
    const o2 = tracker.update(makeHandLandmarks(0.1, 0.2), vp);
    expect(o2.isPinching).toBe(false);
    expect(o2.justOpened).toBe(true);

    // Null hand resets cleanly
    const lost = tracker.update(null, vp);
    expect(lost.pointer).toBeNull();
    expect(tracker.isPinching()).toBe(false);

    // Zero hand span -> computePinchRatio returns null
    expect(computePinchRatio(makeHandLandmarks(0.05, 0))).toBeNull();

    // Hand lost while actively pinching reports justOpened = true
    tracker.update(makeHandLandmarks(0.02, 0.2), vp);
    tracker.update(makeHandLandmarks(0.02, 0.2), vp);
    expect(tracker.isPinching()).toBe(true);
    const lostMidPinch = tracker.update(makeHandLandmarks(0.02, 0), vp);
    expect(lostMidPinch.isPinching).toBe(false);
    expect(lostMidPinch.justOpened).toBe(true);
  });
});
