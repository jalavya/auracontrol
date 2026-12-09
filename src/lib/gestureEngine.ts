import type { Action } from './actions';

export type GestureEngineState = 'IDLE' | 'CANDIDATE' | 'HOLDING' | 'FIRED' | 'COOLDOWN';

export type RecognizedGestureName =
  | 'Open_Palm'
  | 'Pointing_Up'
  | 'Victory'
  | 'Thumb_Up'
  | 'Closed_Fist'
  | 'None'
  | (string & {});

export interface GestureFrame {
  gesture: RecognizedGestureName | null;
  confidence: number;
}

export interface GestureContext {
  locked: boolean;
  hidden: boolean;
  isConfirmationOpen: boolean;
  suppressed?: boolean;
}

export interface GestureEngineConfig {
  minConfidence?: number;
  minConsecutiveFrames?: number;
  holdMs?: number;
  cooldownMs?: number;
  clock?: () => number;
}

export interface GestureTickResult {
  state: GestureEngineState;
  activeGesture: string | null;
  holdProgress: number;
  triggeredAction: Action | null;
  requiresNeutral: boolean;
}

export const DEFAULT_MIN_CONFIDENCE = 0.7;
export const DEFAULT_MIN_CONSECUTIVE_FRAMES = 3;
export const DEFAULT_HOLD_MS = 500;
export const DEFAULT_COOLDOWN_MS = 800;

export function mapGestureToAction(
  gesture: string | null | undefined,
  isConfirmationOpen: boolean,
): Action | null {
  if (!gesture || gesture === 'None') {
    return null;
  }

  switch (gesture) {
    case 'Open_Palm':
      return { type: 'LISTEN_TOGGLE' };
    case 'Pointing_Up':
      return { type: 'NEXT' };
    case 'Victory':
      return { type: 'ASK_AI', mode: 'explain' };
    case 'Thumb_Up':
      return isConfirmationOpen ? { type: 'CONFIRM' } : { type: 'DONE' };
    case 'Closed_Fist':
      return isConfirmationOpen ? { type: 'CANCEL' } : { type: 'UNDO' };
    default:
      return null;
  }
}

export class GestureEngine {
  private readonly minConfidence: number;
  private readonly minConsecutiveFrames: number;
  private readonly holdMs: number;
  private readonly cooldownMs: number;
  private readonly clock: () => number;

  private state: GestureEngineState = 'IDLE';
  private candidateGesture: string | null = null;
  private consecutiveFrames = 0;
  private holdStartMs = 0;
  private cooldownStartMs = 0;
  private requiresNeutral = false;

  constructor(config: GestureEngineConfig = {}) {
    this.minConfidence = config.minConfidence ?? DEFAULT_MIN_CONFIDENCE;
    this.minConsecutiveFrames = config.minConsecutiveFrames ?? DEFAULT_MIN_CONSECUTIVE_FRAMES;
    this.holdMs = config.holdMs ?? DEFAULT_HOLD_MS;
    this.cooldownMs = config.cooldownMs ?? DEFAULT_COOLDOWN_MS;
    this.clock = config.clock ?? (() => Date.now());
  }

  getState(): GestureEngineState {
    return this.state;
  }

  reset(): void {
    this.state = 'IDLE';
    this.candidateGesture = null;
    this.consecutiveFrames = 0;
    this.holdStartMs = 0;
    this.cooldownStartMs = 0;
    this.requiresNeutral = false;
  }

  processFrame(frame: GestureFrame, context: GestureContext): GestureTickResult {
    const now = this.clock();

    // Ignore all frames when locked, hidden, or suppressed (e.g. during pinch-drag).
    if (context.locked || context.hidden || context.suppressed) {
      this.candidateGesture = null;
      this.consecutiveFrames = 0;
      this.holdStartMs = 0;
      if (this.state === 'CANDIDATE' || this.state === 'HOLDING' || this.state === 'FIRED') {
        this.state = 'IDLE';
      }
      return {
        state: this.state,
        activeGesture: null,
        holdProgress: 0,
        triggeredAction: null,
        requiresNeutral: this.requiresNeutral,
      };
    }

    const mappedAction =
      frame.confidence >= this.minConfidence
        ? mapGestureToAction(frame.gesture, context.isConfirmationOpen)
        : null;
    const isNeutral = mappedAction === null;

    if (this.state === 'FIRED') {
      this.state = 'COOLDOWN';
    }

    if (this.state === 'COOLDOWN') {
      if (isNeutral) {
        this.requiresNeutral = false;
      }
      const cooldownElapsed = now - this.cooldownStartMs >= this.cooldownMs;
      if (cooldownElapsed && !this.requiresNeutral) {
        this.state = 'IDLE';
        this.candidateGesture = null;
        this.consecutiveFrames = 0;
      } else {
        return {
          state: 'COOLDOWN',
          activeGesture: null,
          holdProgress: 0,
          triggeredAction: null,
          requiresNeutral: this.requiresNeutral,
        };
      }
    }

    if (isNeutral || !frame.gesture) {
      this.requiresNeutral = false;
      this.state = 'IDLE';
      this.candidateGesture = null;
      this.consecutiveFrames = 0;
      this.holdStartMs = 0;
      return {
        state: 'IDLE',
        activeGesture: null,
        holdProgress: 0,
        triggeredAction: null,
        requiresNeutral: false,
      };
    }

    if (this.requiresNeutral) {
      return {
        state: 'IDLE',
        activeGesture: null,
        holdProgress: 0,
        triggeredAction: null,
        requiresNeutral: true,
      };
    }

    if (this.candidateGesture !== frame.gesture) {
      this.candidateGesture = frame.gesture;
      this.consecutiveFrames = 1;
      this.holdStartMs = 0;
      this.state = this.consecutiveFrames >= this.minConsecutiveFrames ? 'HOLDING' : 'CANDIDATE';
      if (this.state === 'HOLDING') {
        this.holdStartMs = now;
      }
      return {
        state: this.state,
        activeGesture: frame.gesture,
        holdProgress: 0,
        triggeredAction: null,
        requiresNeutral: false,
      };
    }

    if (this.state === 'IDLE' || this.state === 'CANDIDATE') {
      this.consecutiveFrames += 1;
      if (this.consecutiveFrames >= this.minConsecutiveFrames) {
        this.state = 'HOLDING';
        this.holdStartMs = now;
      } else {
        this.state = 'CANDIDATE';
      }
      return {
        state: this.state,
        activeGesture: frame.gesture,
        holdProgress: 0,
        triggeredAction: null,
        requiresNeutral: false,
      };
    }

    // State is HOLDING
    const elapsed = Math.max(0, now - this.holdStartMs);
    const holdProgress = Math.min(1, elapsed / this.holdMs);

    if (elapsed >= this.holdMs) {
      this.state = 'FIRED';
      this.cooldownStartMs = now;
      this.requiresNeutral = true;
      this.candidateGesture = null;
      this.consecutiveFrames = 0;
      return {
        state: 'FIRED',
        activeGesture: frame.gesture,
        holdProgress: 1,
        triggeredAction: mappedAction,
        requiresNeutral: true,
      };
    }

    return {
      state: 'HOLDING',
      activeGesture: frame.gesture,
      holdProgress,
      triggeredAction: null,
      requiresNeutral: false,
    };
  }
}

export function createGestureEngine(config?: GestureEngineConfig): GestureEngine {
  return new GestureEngine(config);
}
