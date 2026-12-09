import { describe, expect, it } from 'vitest';
import { GestureEngine, mapGestureToAction } from '../src/lib/gestureEngine';

describe('gestureEngine', () => {
  it('maps all five gestures and confirmation dialog overrides accurately', () => {
    expect(mapGestureToAction('Open_Palm', false)).toEqual({ type: 'LISTEN_TOGGLE' });
    expect(mapGestureToAction('Pointing_Up', false)).toEqual({ type: 'NEXT' });
    expect(mapGestureToAction('Victory', false)).toEqual({ type: 'ASK_AI', mode: 'explain' });
    expect(mapGestureToAction('Thumb_Up', false)).toEqual({ type: 'DONE' });
    expect(mapGestureToAction('Closed_Fist', false)).toEqual({ type: 'UNDO' });

    expect(mapGestureToAction('Thumb_Up', true)).toEqual({ type: 'CONFIRM' });
    expect(mapGestureToAction('Closed_Fist', true)).toEqual({ type: 'CANCEL' });
    expect(mapGestureToAction('None', false)).toBeNull();
    expect(mapGestureToAction('Unknown_Gesture', false)).toBeNull();
  });

  it('transitions IDLE -> CANDIDATE -> HOLDING -> FIRED -> COOLDOWN -> IDLE with injected clock', () => {
    let now = 1000;
    const engine = new GestureEngine({
      minConfidence: 0.7,
      minConsecutiveFrames: 3,
      holdMs: 500,
      cooldownMs: 800,
      clock: () => now,
    });

    const ctx = { locked: false, hidden: false, isConfirmationOpen: false };

    expect(engine.processFrame({ gesture: 'Pointing_Up', confidence: 0.85 }, ctx).state).toBe('CANDIDATE');
    now += 50;
    expect(engine.processFrame({ gesture: 'Pointing_Up', confidence: 0.85 }, ctx).state).toBe('CANDIDATE');
    now += 50;
    const enteredHold = engine.processFrame({ gesture: 'Pointing_Up', confidence: 0.85 }, ctx);
    expect(enteredHold.state).toBe('HOLDING');
    expect(enteredHold.triggeredAction).toBeNull();

    now += 250;
    const midHold = engine.processFrame({ gesture: 'Pointing_Up', confidence: 0.9 }, ctx);
    expect(midHold.state).toBe('HOLDING');
    expect(midHold.holdProgress).toBeCloseTo(0.5, 2);
    expect(midHold.triggeredAction).toBeNull();

    now += 250;
    const fired = engine.processFrame({ gesture: 'Pointing_Up', confidence: 0.9 }, ctx);
    expect(fired.state).toBe('FIRED');
    expect(fired.holdProgress).toBe(1);
    expect(fired.triggeredAction).toEqual({ type: 'NEXT' });

    // Next frame enters COOLDOWN and cannot re-fire without neutral frame + cooldown elapsed
    now += 100;
    const cooldown = engine.processFrame({ gesture: 'Pointing_Up', confidence: 0.95 }, ctx);
    expect(cooldown.state).toBe('COOLDOWN');
    expect(cooldown.triggeredAction).toBeNull();

    // Even after 800ms cooldown, still in COOLDOWN until a neutral frame is observed
    now += 900;
    const stillWaitingNeutral = engine.processFrame({ gesture: 'Pointing_Up', confidence: 0.95 }, ctx);
    expect(stillWaitingNeutral.state).toBe('COOLDOWN');
    expect(stillWaitingNeutral.triggeredAction).toBeNull();

    // Neutral frame releases to IDLE
    now += 50;
    const released = engine.processFrame({ gesture: 'None', confidence: 0.99 }, ctx);
    expect(released.state).toBe('IDLE');
  });

  it('rejects low confidence frames below 0.7 and ignores frames when locked or hidden', () => {
    let now = 0;
    const engine = new GestureEngine({ clock: () => now });

    const lowConf = engine.processFrame(
      { gesture: 'Thumb_Up', confidence: 0.69 },
      { locked: false, hidden: false, isConfirmationOpen: false },
    );
    expect(lowConf.state).toBe('IDLE');
    expect(lowConf.activeGesture).toBeNull();

    // Start candidate, then lock -> resets and ignores
    engine.processFrame(
      { gesture: 'Thumb_Up', confidence: 0.9 },
      { locked: false, hidden: false, isConfirmationOpen: false },
    );
    now += 100;
    const whileLocked = engine.processFrame(
      { gesture: 'Thumb_Up', confidence: 0.95 },
      { locked: true, hidden: false, isConfirmationOpen: false },
    );
    expect(whileLocked.state).toBe('IDLE');
    expect(whileLocked.triggeredAction).toBeNull();

    const whileHidden = engine.processFrame(
      { gesture: 'Thumb_Up', confidence: 0.95 },
      { locked: false, hidden: true, isConfirmationOpen: false },
    );
    expect(whileHidden.state).toBe('IDLE');
    expect(whileHidden.triggeredAction).toBeNull();

    const whilePinching = engine.processFrame(
      { gesture: 'Closed_Fist', confidence: 0.95 },
      { locked: false, hidden: false, isConfirmationOpen: false, suppressed: true },
    );
    expect(whilePinching.state).toBe('IDLE');
    expect(whilePinching.triggeredAction).toBeNull();
  });

  it('exposes getState, reset, and single-frame immediate hold entry edge cases', () => {
    let now = 500;
    const engine = new GestureEngine({
      minConsecutiveFrames: 1,
      holdMs: 300,
      cooldownMs: 400,
      clock: () => now,
    });
    const ctx = { locked: false, hidden: false, isConfirmationOpen: false };

    const entered = engine.processFrame({ gesture: 'Victory', confidence: 0.9 }, ctx);
    expect(entered.state).toBe('HOLDING');
    expect(engine.getState()).toBe('HOLDING');

    now += 350;
    const fired = engine.processFrame({ gesture: 'Victory', confidence: 0.9 }, ctx);
    expect(fired.triggeredAction).toEqual({ type: 'ASK_AI', mode: 'explain' });

    engine.reset();
    expect(engine.getState()).toBe('IDLE');
  });
});
