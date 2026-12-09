export interface NormalizedPoint {
  x: number;
  y: number;
  z?: number;
}

export interface ViewportPoint {
  x: number;
  y: number;
}

export function landmarkToViewport(
  nx: number,
  ny: number,
  viewW: number,
  viewH: number,
  videoW: number,
  videoH: number,
  mirrored: boolean,
): ViewportPoint {
  if (viewW <= 0 || viewH <= 0 || videoW <= 0 || videoH <= 0) {
    return { x: 0, y: 0 };
  }

  const scale = Math.max(viewW / videoW, viewH / videoH);
  const offsetX = (viewW - videoW * scale) / 2;
  const offsetY = (viewH - videoH * scale) / 2;

  let x = nx * videoW * scale + offsetX;
  const y = ny * videoH * scale + offsetY;

  if (mirrored) {
    x = viewW - x;
  }

  return { x, y };
}

function distance2D(a: NormalizedPoint, b: NormalizedPoint): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/**
 * Computes ratio of thumb-tip (4) to index-tip (8) distance over hand size (wrist 0 to middle MCP 9).
 */
export function computePinchRatio(landmarks: readonly NormalizedPoint[]): number | null {
  const wrist = landmarks[0];
  const thumbTip = landmarks[4];
  const indexTip = landmarks[8];
  const middleMcp = landmarks[9];

  if (!wrist || !thumbTip || !indexTip || !middleMcp) {
    return null;
  }

  const handSize = distance2D(wrist, middleMcp);
  if (handSize <= 1e-6) {
    return null;
  }

  return distance2D(thumbTip, indexTip) / handSize;
}

export function computePinchMidpointNormalized(
  landmarks: readonly NormalizedPoint[],
): NormalizedPoint | null {
  const thumbTip = landmarks[4];
  const indexTip = landmarks[8];
  if (!thumbTip || !indexTip) {
    return null;
  }
  return {
    x: (thumbTip.x + indexTip.x) / 2,
    y: (thumbTip.y + indexTip.y) / 2,
  };
}

export interface PinchTrackerConfig {
  closeThreshold?: number;
  openThreshold?: number;
  debounceFrames?: number;
  smoothingAlpha?: number;
}

export interface PinchFrameResult {
  isPinching: boolean;
  justClosed: boolean;
  justOpened: boolean;
  ratio: number | null;
  pointer: ViewportPoint | null;
}

export class PinchTracker {
  private readonly closeThreshold: number;
  private readonly openThreshold: number;
  private readonly debounceFrames: number;
  private readonly smoothingAlpha: number;

  private pinching = false;
  private transitionCounter = 0;
  private smoothedPointer: ViewportPoint | null = null;

  constructor(config: PinchTrackerConfig = {}) {
    this.closeThreshold = config.closeThreshold ?? 0.25;
    this.openThreshold = config.openThreshold ?? 0.4;
    this.debounceFrames = config.debounceFrames ?? 2;
    this.smoothingAlpha = config.smoothingAlpha ?? 0.45;
  }

  isPinching(): boolean {
    return this.pinching;
  }

  reset(): void {
    this.pinching = false;
    this.transitionCounter = 0;
    this.smoothedPointer = null;
  }

  update(
    landmarks: readonly NormalizedPoint[] | null,
    viewport: { viewW: number; viewH: number; videoW: number; videoH: number; mirrored: boolean },
  ): PinchFrameResult {
    if (!landmarks || landmarks.length < 10) {
      const wasPinching = this.pinching;
      this.reset();
      return {
        isPinching: false,
        justClosed: false,
        justOpened: wasPinching,
        ratio: null,
        pointer: null,
      };
    }

    const ratio = computePinchRatio(landmarks);
    const midpoint = computePinchMidpointNormalized(landmarks);

    if (ratio === null || midpoint === null) {
      const wasPinching = this.pinching;
      this.reset();
      return {
        isPinching: false,
        justClosed: false,
        justOpened: wasPinching,
        ratio: null,
        pointer: null,
      };
    }

    const rawPoint = landmarkToViewport(
      midpoint.x,
      midpoint.y,
      viewport.viewW,
      viewport.viewH,
      viewport.videoW,
      viewport.videoH,
      viewport.mirrored,
    );

    if (!this.smoothedPointer) {
      this.smoothedPointer = rawPoint;
    } else {
      const a = this.smoothingAlpha;
      this.smoothedPointer = {
        x: this.smoothedPointer.x + a * (rawPoint.x - this.smoothedPointer.x),
        y: this.smoothedPointer.y + a * (rawPoint.y - this.smoothedPointer.y),
      };
    }

    let justClosed = false;
    let justOpened = false;

    if (!this.pinching) {
      if (ratio < this.closeThreshold) {
        this.transitionCounter += 1;
        if (this.transitionCounter >= this.debounceFrames) {
          this.pinching = true;
          this.transitionCounter = 0;
          justClosed = true;
        }
      } else {
        this.transitionCounter = 0;
      }
    } else if (ratio > this.openThreshold) {
      this.transitionCounter += 1;
      if (this.transitionCounter >= this.debounceFrames) {
        this.pinching = false;
        this.transitionCounter = 0;
        justOpened = true;
      }
    } else {
      this.transitionCounter = 0;
    }

    return {
      isPinching: this.pinching,
      justClosed,
      justOpened,
      ratio,
      pointer: { ...this.smoothedPointer },
    };
  }
}
