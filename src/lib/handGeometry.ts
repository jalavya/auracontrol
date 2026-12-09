/**
 * Pure geometry helpers mapping MediaPipe normalized hand landmarks into cover-cropped
 * viewport coordinates and computing distance-invariant pinch state with hysteresis.
 * Why: Using the same cover-crop projection for drawing and hit-testing keeps the
 * pinch cursor aligned with video landmarks across aspect ratios and selfie mirroring.
 */
export interface NormalizedPoint {
  x: number;
  y: number;
  z?: number;
}

export interface ViewportPoint {
  x: number;
  y: number;
}

const WRIST_LANDMARK_INDEX = 0;
const THUMB_TIP_LANDMARK_INDEX = 4;
const INDEX_TIP_LANDMARK_INDEX = 8;
const MIDDLE_MCP_LANDMARK_INDEX = 9;
const MIN_PINCH_LANDMARK_COUNT = 10;
const MIN_HAND_SPAN_EPSILON = 1e-6;

const DEFAULT_CLOSE_RATIO_THRESHOLD = 0.25;
const DEFAULT_OPEN_RATIO_THRESHOLD = 0.4;
const DEFAULT_DEBOUNCE_FRAMES = 2;
const DEFAULT_SMOOTHING_ALPHA = 0.45;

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
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Computes ratio of thumb-tip (4) to index-tip (8) distance over hand size (wrist 0 to middle MCP 9).
 */
export function computePinchRatio(landmarks: readonly NormalizedPoint[]): number | null {
  const wrist = landmarks[WRIST_LANDMARK_INDEX];
  const thumbTip = landmarks[THUMB_TIP_LANDMARK_INDEX];
  const indexTip = landmarks[INDEX_TIP_LANDMARK_INDEX];
  const middleMcp = landmarks[MIDDLE_MCP_LANDMARK_INDEX];

  if (!wrist || !thumbTip || !indexTip || !middleMcp) {
    return null;
  }

  const handSize = distance2D(wrist, middleMcp);
  if (handSize <= MIN_HAND_SPAN_EPSILON) {
    return null;
  }

  return distance2D(thumbTip, indexTip) / handSize;
}

function computePinchMidpointNormalized(
  landmarks: readonly NormalizedPoint[],
): NormalizedPoint | null {
  const thumbTip = landmarks[THUMB_TIP_LANDMARK_INDEX];
  const indexTip = landmarks[INDEX_TIP_LANDMARK_INDEX];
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
    this.closeThreshold = config.closeThreshold ?? DEFAULT_CLOSE_RATIO_THRESHOLD;
    this.openThreshold = config.openThreshold ?? DEFAULT_OPEN_RATIO_THRESHOLD;
    this.debounceFrames = config.debounceFrames ?? DEFAULT_DEBOUNCE_FRAMES;
    this.smoothingAlpha = config.smoothingAlpha ?? DEFAULT_SMOOTHING_ALPHA;
  }

  isPinching(): boolean {
    return this.pinching;
  }

  reset(): void {
    this.pinching = false;
    this.transitionCounter = 0;
    this.smoothedPointer = null;
  }

  private lostHandResult(): PinchFrameResult {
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

  private smoothPointer(rawPoint: ViewportPoint): ViewportPoint {
    if (!this.smoothedPointer) {
      this.smoothedPointer = rawPoint;
    } else {
      const a = this.smoothingAlpha;
      this.smoothedPointer = {
        x: this.smoothedPointer.x + a * (rawPoint.x - this.smoothedPointer.x),
        y: this.smoothedPointer.y + a * (rawPoint.y - this.smoothedPointer.y),
      };
    }
    return { ...this.smoothedPointer };
  }

  private updateHysteresis(ratio: number): { justClosed: boolean; justOpened: boolean } {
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
      return { justClosed, justOpened };
    }

    if (ratio > this.openThreshold) {
      this.transitionCounter += 1;
      if (this.transitionCounter >= this.debounceFrames) {
        this.pinching = false;
        this.transitionCounter = 0;
        justOpened = true;
      }
    } else {
      this.transitionCounter = 0;
    }
    return { justClosed, justOpened };
  }

  update(
    landmarks: readonly NormalizedPoint[] | null,
    viewport: { viewW: number; viewH: number; videoW: number; videoH: number; mirrored: boolean },
  ): PinchFrameResult {
    if (!landmarks || landmarks.length < MIN_PINCH_LANDMARK_COUNT) {
      return this.lostHandResult();
    }

    const ratio = computePinchRatio(landmarks);
    const midpoint = computePinchMidpointNormalized(landmarks);
    if (ratio === null || midpoint === null) {
      return this.lostHandResult();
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
    const pointer = this.smoothPointer(rawPoint);
    const { justClosed, justOpened } = this.updateHysteresis(ratio);

    return {
      isPinching: this.pinching,
      justClosed,
      justOpened,
      ratio,
      pointer,
    };
  }
}
