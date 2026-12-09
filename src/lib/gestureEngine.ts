/**
 * Pure finite-state machine for discrete hand gestures.
 * Why: MediaPipe outputs per-frame labels that jitter at boundaries and repeat while held;
 * requiring consecutive confident frames, a sustained hold window, cooldown, and a neutral
 * frame between triggers prevents accidental double-firing in hands-busy environments.
 */
import type { Action } from './actions';

export type GestureEngineState = 'IDLE' | 'CANDIDATE' | 'HOLDING' | 'FIRED' | 'COOLDOWN';

type RecognizedGestureName =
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

const DEFAULT_MIN_CONFIDENCE = 0.7;
const DEFAULT_MIN_CONSECUTIVE_FRAMES = 3;
const DEFAULT_HOLD_MS = 500;
const DEFAULT_COOLDOWN_MS = 800;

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
    this.resetCandidateCounters();
    this.cooldownStartMs = 0;
    this.requiresNeutral = false;
  }

  private resetCandidateCounters(): void {
    this.candidateGesture = null;
    this.consecutiveFrames = 0;
    this.holdStartMs = 0;
  }

  private makeResult(
    activeGesture: string | null,
    holdProgress: number,
    triggeredAction: Action | null,
  ): GestureTickResult {
    return {
      state: this.state,
      activeGesture,
      holdProgress,
      triggeredAction,
      requiresNeutral: this.requiresNeutral,
    };
  }

  private handleInactiveContext(): GestureTickResult {
    this.resetCandidateCounters();
    if (this.state === 'CANDIDATE' || this.state === 'HOLDING' || this.state === 'FIRED') {
      this.state = 'IDLE';
    }
    return this.makeResult(null, 0, null);
  }

  private advanceCooldown(now: number, isNeutral: boolean): boolean {
    if (isNeutral) {
      this.requiresNeutral = false;
    }
    const cooldownElapsed = now - this.cooldownStartMs >= this.cooldownMs;
    if (cooldownElapsed && !this.requiresNeutral) {
      this.state = 'IDLE';
      this.resetCandidateCounters();
      return false;
    }
    return true;
  }

  private advanceHold(now: number, gesture: string, mappedAction: Action): GestureTickResult {
    const elapsed = Math.max(0, now - this.holdStartMs);
    if (elapsed >= this.holdMs) {
      this.state = 'FIRED';
      this.cooldownStartMs = now;
      this.requiresNeutral = true;
      this.resetCandidateCounters();
      return this.makeResult(gesture, 1, mappedAction);
    }
    const holdProgress = Math.min(1, elapsed / this.holdMs);
    return this.makeResult(gesture, holdProgress, null);
  }

  processFrame(frame: GestureFrame, context: GestureContext): GestureTickResult {
    const now = this.clock();

    // Ignore all frames when locked, hidden, or suppressed (e.g. during pinch-drag).
    if (context.locked || context.hidden || context.suppressed) {
      return this.handleInactiveContext();
    }

    const mappedAction =
      frame.confidence >= this.minConfidence
        ? mapGestureToAction(frame.gesture, context.isConfirmationOpen)
        : null;
    const isNeutral = mappedAction === null;

    if (this.state === 'FIRED') {
      this.state = 'COOLDOWN';
    }

    if (this.state === 'COOLDOWN' && this.advanceCooldown(now, isNeutral)) {
      return this.makeResult(null, 0, null);
    }

    if (isNeutral || !frame.gesture) {
      this.requiresNeutral = false;
      this.state = 'IDLE';
      this.resetCandidateCounters();
      return this.makeResult(null, 0, null);
    }

    if (this.requiresNeutral) {
      this.state = 'IDLE';
      return this.makeResult(null, 0, null);
    }

    if (this.candidateGesture !== frame.gesture) {
      this.candidateGesture = frame.gesture;
      this.consecutiveFrames = 1;
      const reachedHold = this.consecutiveFrames >= this.minConsecutiveFrames;
      this.state = reachedHold ? 'HOLDING' : 'CANDIDATE';
      this.holdStartMs = reachedHold ? now : 0;
      return this.makeResult(frame.gesture, 0, null);
    }

    if (this.state === 'IDLE' || this.state === 'CANDIDATE') {
      this.consecutiveFrames += 1;
      const reachedHold = this.consecutiveFrames >= this.minConsecutiveFrames;
      this.state = reachedHold ? 'HOLDING' : 'CANDIDATE';
      if (reachedHold) {
        this.holdStartMs = now;
      }
      return this.makeResult(frame.gesture, 0, null);
    }

    return this.advanceHold(now, frame.gesture, mappedAction);
  }
}
