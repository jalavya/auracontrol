import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { ActionDispatcher } from '../lib/actions';
import {
  GestureEngine,
  type GestureEngineState,
} from '../lib/gestureEngine';
import {
  createVisionRecognizer,
  type VisionRecognizerHandle,
} from '../lib/visionClient';

export type CameraStatus = 'off' | 'initializing' | 'active' | 'paused' | 'error';

export interface GestureHudSnapshot {
  status: CameraStatus;
  delegate: 'GPU' | 'CPU' | null;
  engineState: GestureEngineState;
  gestureLabel: string | null;
  holdProgress: number;
  errorMessage: string | null;
}

export interface UseGestureLoopOptions {
  videoRef: RefObject<HTMLVideoElement | null>;
  locked: boolean;
  isConfirmationOpen: boolean;
  dispatchAction: ActionDispatcher;
  onAnnounce?: (message: string) => void;
}

export interface UseGestureLoopResult {
  hud: GestureHudSnapshot;
  isSupported: boolean;
  startCamera: () => Promise<void>;
  stopCamera: () => void;
  clearError: () => void;
}

const TARGET_FRAME_INTERVAL_MS = 50; // ~20 FPS

function mapCameraErrorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
      return 'Camera permission was denied. You can continue using keyboard, touch, or voice controls.';
    }
    if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
      return 'No camera device was detected. Keyboard, touch, and voice controls remain available.';
    }
    if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
      return 'Your camera is currently in use by another application. Close it or use keyboard/touch.';
    }
  }
  return 'Camera or gesture model failed to start. Keyboard, touch, and voice controls remain fully active.';
}

export function useGestureLoop({
  videoRef,
  locked,
  isConfirmationOpen,
  dispatchAction,
  onAnnounce,
}: UseGestureLoopOptions): UseGestureLoopResult {
  const isSupported =
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices !== 'undefined' &&
    typeof navigator.mediaDevices.getUserMedia === 'function';

  const [hud, setHud] = useState<GestureHudSnapshot>({
    status: 'off',
    delegate: null,
    engineState: 'IDLE',
    gestureLabel: null,
    holdProgress: 0,
    errorMessage: null,
  });

  // High-frequency inference references live in refs, never per-frame React state.
  const streamRef = useRef<MediaStream | null>(null);
  const recognizerRef = useRef<VisionRecognizerHandle | null>(null);
  const engineRef = useRef<GestureEngine>(
    new GestureEngine({ clock: () => performance.now() }),
  );
  const rafIdRef = useRef<number | null>(null);
  const lastInferenceAtRef = useRef<number>(0);
  const lastVideoTimeRef = useRef<number>(-1);
  const activeSessionRef = useRef<boolean>(false);
  const hiddenRef = useRef<boolean>(
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const lockedRef = useRef(locked);
  const confirmOpenRef = useRef(isConfirmationOpen);
  const lastUiRef = useRef<GestureHudSnapshot>(hud);

  lockedRef.current = locked;
  confirmOpenRef.current = isConfirmationOpen;

  const commitHudIfChanged = useCallback((next: GestureHudSnapshot) => {
    const prev = lastUiRef.current;
    const quantizedPrev = Math.round(prev.holdProgress * 20);
    const quantizedNext = Math.round(next.holdProgress * 20);
    if (
      prev.status === next.status &&
      prev.delegate === next.delegate &&
      prev.engineState === next.engineState &&
      prev.gestureLabel === next.gestureLabel &&
      prev.errorMessage === next.errorMessage &&
      quantizedPrev === quantizedNext
    ) {
      return;
    }
    lastUiRef.current = next;
    setHud(next);
  }, []);

  const stopCamera = useCallback(() => {
    activeSessionRef.current = false;

    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    if (recognizerRef.current) {
      try {
        recognizerRef.current.close();
      } catch {
        // Ignore recognizer disposal errors safely.
      }
      recognizerRef.current = null;
    }

    engineRef.current.reset();
    lastInferenceAtRef.current = 0;
    lastVideoTimeRef.current = -1;

    commitHudIfChanged({
      status: 'off',
      delegate: null,
      engineState: 'IDLE',
      gestureLabel: null,
      holdProgress: 0,
      errorMessage: null,
    });
  }, [commitHudIfChanged, videoRef]);

  const scheduleNextFrame = useCallback(() => {
    if (!activeSessionRef.current) return;

    rafIdRef.current = window.requestAnimationFrame((nowMs) => {
      if (!activeSessionRef.current) return;

      if (hiddenRef.current) {
        commitHudIfChanged({
          ...lastUiRef.current,
          status: 'paused',
          engineState: 'IDLE',
          gestureLabel: null,
          holdProgress: 0,
        });
        scheduleNextFrame();
        return;
      }

      const video = videoRef.current;
      const recognizer = recognizerRef.current;

      if (
        video &&
        recognizer &&
        video.readyState >= 2 &&
        nowMs - lastInferenceAtRef.current >= TARGET_FRAME_INTERVAL_MS &&
        video.currentTime !== lastVideoTimeRef.current
      ) {
        lastInferenceAtRef.current = nowMs;
        lastVideoTimeRef.current = video.currentTime;

        try {
          const frame = recognizer.recognizeVideoFrame(video, nowMs);
          const tick = engineRef.current.processFrame(frame, {
            locked: lockedRef.current,
            hidden: hiddenRef.current,
            isConfirmationOpen: confirmOpenRef.current,
          });

          if (tick.triggeredAction) {
            dispatchAction(tick.triggeredAction, 'gesture');
          }

          commitHudIfChanged({
            status: 'active',
            delegate: recognizer.delegate,
            engineState: tick.state,
            gestureLabel: tick.activeGesture,
            holdProgress: tick.holdProgress,
            errorMessage: null,
          });
        } catch {
          stopCamera();
          commitHudIfChanged({
            status: 'error',
            delegate: null,
            engineState: 'IDLE',
            gestureLabel: null,
            holdProgress: 0,
            errorMessage: 'Gesture inference stopped unexpectedly. Keyboard and touch remain active.',
          });
          return;
        }
      }

      scheduleNextFrame();
    });
  }, [commitHudIfChanged, dispatchAction, stopCamera, videoRef]);

  const startCamera = useCallback(async () => {
    if (!isSupported) {
      commitHudIfChanged({
        status: 'error',
        delegate: null,
        engineState: 'IDLE',
        gestureLabel: null,
        holdProgress: 0,
        errorMessage: 'Camera API is not supported in this browser. Keyboard and touch remain active.',
      });
      return;
    }

    stopCamera();
    activeSessionRef.current = true;
    commitHudIfChanged({
      status: 'initializing',
      delegate: null,
      engineState: 'IDLE',
      gestureLabel: null,
      holdProgress: 0,
      errorMessage: null,
    });

    const isSessionStopped = (): boolean => !activeSessionRef.current;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });

      if (isSessionStopped()) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return;
      }

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const recognizer = await createVisionRecognizer();
      if (isSessionStopped()) {
        recognizer.close();
        return;
      }

      recognizerRef.current = recognizer;
      engineRef.current.reset();

      commitHudIfChanged({
        status: hiddenRef.current ? 'paused' : 'active',
        delegate: recognizer.delegate,
        engineState: 'IDLE',
        gestureLabel: null,
        holdProgress: 0,
        errorMessage: null,
      });
      onAnnounce?.('Camera gesture controls active. All frames remain on this device.');
      scheduleNextFrame();
    } catch (error) {
      stopCamera();
      const message = mapCameraErrorMessage(error);
      commitHudIfChanged({
        status: 'error',
        delegate: null,
        engineState: 'IDLE',
        gestureLabel: null,
        holdProgress: 0,
        errorMessage: message,
      });
      onAnnounce?.(message);
    }
  }, [commitHudIfChanged, isSupported, onAnnounce, scheduleNextFrame, stopCamera, videoRef]);

  const clearError = useCallback(() => {
    commitHudIfChanged({
      status: 'off',
      delegate: null,
      engineState: 'IDLE',
      gestureLabel: null,
      holdProgress: 0,
      errorMessage: null,
    });
  }, [commitHudIfChanged]);

  useEffect(() => {
    const handleVisibilityChange = (): void => {
      hiddenRef.current = document.hidden;
      if (document.hidden) {
        engineRef.current.reset();
        if (activeSessionRef.current) {
          commitHudIfChanged({
            ...lastUiRef.current,
            status: 'paused',
            engineState: 'IDLE',
            gestureLabel: null,
            holdProgress: 0,
          });
        }
      } else if (activeSessionRef.current && recognizerRef.current) {
        commitHudIfChanged({
          ...lastUiRef.current,
          status: 'active',
        });
      }
    };

    const handlePageHide = (): void => {
      stopCamera();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      stopCamera();
    };
  }, [commitHudIfChanged, stopCamera]);

  return {
    hud,
    isSupported,
    startCamera,
    stopCamera,
    clearError,
  };
}
