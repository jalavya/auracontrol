import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { DrawingUtils, NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { ActionDispatcher } from '../lib/actions';
import {
  GestureEngine,
  type GestureEngineState,
} from '../lib/gestureEngine';
import {
  landmarkToViewport,
  PinchTracker,
  type ViewportPoint,
} from '../lib/handGeometry';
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
  palmPosition: ViewportPoint | null;
  cursorPosition: ViewportPoint | null;
  isPinching: boolean;
  grabbedCardId: string | null;
  errorMessage: string | null;
}

export interface UseGestureLoopOptions {
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  locked: boolean;
  isConfirmationOpen: boolean;
  showHandLines: boolean;
  reducedMotion: boolean;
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

const TARGET_FRAME_INTERVAL_MS = 33; // ~30 FPS ceiling
const MAX_CANVAS_DPR = 1.5;

function mapCameraErrorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
      return 'Camera permission denied. Dark fallback active; keyboard, touch, and voice remain available.';
    }
    if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
      return 'No camera detected. Dark fallback active; keyboard, touch, and voice remain available.';
    }
    if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
      return 'Camera is in use by another app. Keyboard, touch, and voice remain available.';
    }
  }
  return 'Camera or gesture model failed to load. Keyboard, touch, and voice controls remain active.';
}

function findCardHandleAtPoint(x: number, y: number): { cardId: string; cardEl: HTMLElement } | null {
  if (typeof document === 'undefined' || typeof document.elementsFromPoint !== 'function') {
    return null;
  }
  const elements = document.elementsFromPoint(x, y);
  for (const el of elements) {
    if (el instanceof HTMLElement) {
      const handle = el.closest<HTMLElement>('[data-card-drag-handle]');
      if (handle?.dataset.cardDragHandle) {
        const cardEl = handle.closest<HTMLElement>('[data-card-id]');
        if (cardEl) {
          return { cardId: handle.dataset.cardDragHandle, cardEl };
        }
      }
    }
  }
  return null;
}

export function useGestureLoop({
  videoRef,
  canvasRef,
  locked,
  isConfirmationOpen,
  showHandLines,
  reducedMotion,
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
    palmPosition: null,
    cursorPosition: null,
    isPinching: false,
    grabbedCardId: null,
    errorMessage: null,
  });

  const streamRef = useRef<MediaStream | null>(null);
  const recognizerRef = useRef<VisionRecognizerHandle | null>(null);
  const drawingUtilsRef = useRef<DrawingUtils | null>(null);
  const engineRef = useRef<GestureEngine>(new GestureEngine({ clock: () => performance.now() }));
  const pinchRef = useRef<PinchTracker>(new PinchTracker());
  const rafIdRef = useRef<number | null>(null);
  const lastInferenceAtRef = useRef<number>(0);
  const lastTimestampSentRef = useRef<number>(0);
  const lastVideoTimeRef = useRef<number>(-1);
  const activeSessionRef = useRef<boolean>(false);
  const hiddenRef = useRef<boolean>(typeof document !== 'undefined' ? document.hidden : false);
  const lockedRef = useRef(locked);
  const confirmOpenRef = useRef(isConfirmationOpen);
  const showHandLinesRef = useRef(showHandLines);
  const reducedMotionRef = useRef(reducedMotion);
  const grabbedCardRef = useRef<{ id: string; offsetX: number; offsetY: number } | null>(null);
  const lastUiRef = useRef<GestureHudSnapshot>(hud);

  lockedRef.current = locked;
  confirmOpenRef.current = isConfirmationOpen;
  showHandLinesRef.current = showHandLines;
  reducedMotionRef.current = reducedMotion;

  const clearHandCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, [canvasRef]);

  const commitHudIfChanged = useCallback((next: GestureHudSnapshot) => {
    const prev = lastUiRef.current;
    const qHoldPrev = Math.round(prev.holdProgress * 20);
    const qHoldNext = Math.round(next.holdProgress * 20);
    const palmChanged =
      (prev.palmPosition === null) !== (next.palmPosition === null) ||
      (prev.palmPosition !== null &&
        next.palmPosition !== null &&
        (Math.abs(prev.palmPosition.x - next.palmPosition.x) > 12 ||
          Math.abs(prev.palmPosition.y - next.palmPosition.y) > 12));
    const cursorChanged =
      (prev.cursorPosition === null) !== (next.cursorPosition === null) ||
      (prev.cursorPosition !== null &&
        next.cursorPosition !== null &&
        (Math.abs(prev.cursorPosition.x - next.cursorPosition.x) > 4 ||
          Math.abs(prev.cursorPosition.y - next.cursorPosition.y) > 4));

    if (
      prev.status === next.status &&
      prev.delegate === next.delegate &&
      prev.engineState === next.engineState &&
      prev.gestureLabel === next.gestureLabel &&
      prev.errorMessage === next.errorMessage &&
      prev.isPinching === next.isPinching &&
      prev.grabbedCardId === next.grabbedCardId &&
      qHoldPrev === qHoldNext &&
      !palmChanged &&
      !cursorChanged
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

    drawingUtilsRef.current = null;
    grabbedCardRef.current = null;
    engineRef.current.reset();
    pinchRef.current.reset();
    lastInferenceAtRef.current = 0;
    lastTimestampSentRef.current = 0;
    lastVideoTimeRef.current = -1;
    clearHandCanvas();

    commitHudIfChanged({
      status: 'off',
      delegate: null,
      engineState: 'IDLE',
      gestureLabel: null,
      holdProgress: 0,
      palmPosition: null,
      cursorPosition: null,
      isPinching: false,
      grabbedCardId: null,
      errorMessage: null,
    });
  }, [clearHandCanvas, commitHudIfChanged, videoRef]);

  const drawMappedHand = useCallback(
    (
      landmarks: NormalizedLandmark[] | null,
      recognizer: VisionRecognizerHandle,
      viewW: number,
      viewH: number,
      videoW: number,
      videoH: number,
    ) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_CANVAS_DPR);
      const targetW = Math.max(1, Math.round(viewW * dpr));
      const targetH = Math.max(1, Math.round(viewH * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (!landmarks || landmarks.length === 0 || !showHandLinesRef.current) {
        return;
      }

      if (!drawingUtilsRef.current) {
        drawingUtilsRef.current = recognizer.createDrawingUtils(ctx);
      }

      const mappedLandmarks: NormalizedLandmark[] = landmarks.map((lm) => {
        const pt = landmarkToViewport(lm.x, lm.y, viewW, viewH, videoW, videoH, true);
        return {
          ...lm,
          x: pt.x / viewW,
          y: pt.y / viewH,
        };
      });

      const drawer = drawingUtilsRef.current;
      ctx.save();

      // Dark outline stroke for legibility against bright backgrounds
      ctx.shadowBlur = 0;
      drawer.drawConnectors(mappedLandmarks, recognizer.handConnections, {
        color: 'rgba(9, 13, 22, 0.92)',
        lineWidth: 7 * dpr,
      });

      // Glowing bright connector pass
      if (!reducedMotionRef.current) {
        ctx.shadowColor = 'rgba(56, 189, 248, 0.95)';
        ctx.shadowBlur = 12 * dpr;
      }
      drawer.drawConnectors(mappedLandmarks, recognizer.handConnections, {
        color: '#38bdf8',
        lineWidth: 3 * dpr,
      });

      // Joint dots: dark rim + bright core
      ctx.shadowBlur = 0;
      drawer.drawLandmarks(mappedLandmarks, {
        color: '#090d16',
        fillColor: '#090d16',
        radius: 5.5 * dpr,
      });
      drawer.drawLandmarks(mappedLandmarks, {
        color: '#f8fafc',
        fillColor: '#38bdf8',
        radius: 3 * dpr,
      });
      ctx.restore();
    },
    [canvasRef],
  );

  const scheduleNextFrame = useCallback(() => {
    if (!activeSessionRef.current) return;

    rafIdRef.current = window.requestAnimationFrame((rafNowMs) => {
      if (!activeSessionRef.current) return;

      if (hiddenRef.current) {
        clearHandCanvas();
        commitHudIfChanged({
          ...lastUiRef.current,
          status: 'paused',
          engineState: 'IDLE',
          gestureLabel: null,
          holdProgress: 0,
          palmPosition: null,
          cursorPosition: null,
          isPinching: false,
          grabbedCardId: null,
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
        rafNowMs - lastInferenceAtRef.current >= TARGET_FRAME_INTERVAL_MS &&
        video.currentTime !== lastVideoTimeRef.current
      ) {
        lastInferenceAtRef.current = rafNowMs;
        lastVideoTimeRef.current = video.currentTime;
        const monotonicTs = Math.max(rafNowMs, lastTimestampSentRef.current + 1);
        lastTimestampSentRef.current = monotonicTs;

        const viewW = window.innerWidth || 1280;
        const viewH = window.innerHeight || 720;
        const videoW = video.videoWidth || 1280;
        const videoH = video.videoHeight || 720;

        try {
          const detection = recognizer.recognizeVideoFrame(video, monotonicTs);
          drawMappedHand(detection.landmarks, recognizer, viewW, viewH, videoW, videoH);

          let pinchResult = {
            isPinching: false,
            justClosed: false,
            justOpened: false,
            ratio: null as number | null,
            pointer: null as ViewportPoint | null,
          };

          if (!lockedRef.current) {
            pinchResult = pinchRef.current.update(detection.landmarks, {
              viewW,
              viewH,
              videoW,
              videoH,
              mirrored: true,
            });

            if (pinchResult.justClosed && pinchResult.pointer) {
              const hit = findCardHandleAtPoint(pinchResult.pointer.x, pinchResult.pointer.y);
              if (hit) {
                const rect = hit.cardEl.getBoundingClientRect();
                grabbedCardRef.current = {
                  id: hit.cardId,
                  offsetX: pinchResult.pointer.x - rect.left,
                  offsetY: pinchResult.pointer.y - rect.top,
                };
                dispatchAction({ type: 'FOCUS_CARD', id: hit.cardId }, 'gesture');
              }
            } else if (pinchResult.isPinching && pinchResult.pointer && grabbedCardRef.current) {
              const targetX = (pinchResult.pointer.x - grabbedCardRef.current.offsetX) / viewW;
              const targetY = (pinchResult.pointer.y - grabbedCardRef.current.offsetY) / viewH;
              dispatchAction(
                { type: 'MOVE_CARD', id: grabbedCardRef.current.id, x: targetX, y: targetY },
                'gesture',
              );
            } else if (pinchResult.justOpened || !pinchResult.isPinching) {
              grabbedCardRef.current = null;
            }
          } else {
            pinchRef.current.reset();
            grabbedCardRef.current = null;
          }

          const tick = engineRef.current.processFrame(detection.frame, {
            locked: lockedRef.current,
            hidden: hiddenRef.current,
            isConfirmationOpen: confirmOpenRef.current,
            suppressed: pinchResult.isPinching,
          });

          if (tick.triggeredAction) {
            dispatchAction(tick.triggeredAction, 'gesture');
          }

          const palmLandmark = detection.landmarks?.[9];
          const palmPosition = palmLandmark
            ? landmarkToViewport(palmLandmark.x, palmLandmark.y, viewW, viewH, videoW, videoH, true)
            : null;

          commitHudIfChanged({
            status: 'active',
            delegate: recognizer.delegate,
            engineState: tick.state,
            gestureLabel: tick.activeGesture,
            holdProgress: tick.holdProgress,
            palmPosition,
            cursorPosition: lockedRef.current ? null : pinchResult.pointer,
            isPinching: pinchResult.isPinching,
            grabbedCardId: grabbedCardRef.current?.id ?? null,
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
            palmPosition: null,
            cursorPosition: null,
            isPinching: false,
            grabbedCardId: null,
            errorMessage: 'Gesture inference stopped unexpectedly. Keyboard and touch remain active.',
          });
          return;
        }
      }

      scheduleNextFrame();
    });
  }, [clearHandCanvas, commitHudIfChanged, dispatchAction, drawMappedHand, stopCamera, videoRef]);

  const startCamera = useCallback(async () => {
    if (!isSupported) {
      commitHudIfChanged({
        status: 'error',
        delegate: null,
        engineState: 'IDLE',
        gestureLabel: null,
        holdProgress: 0,
        palmPosition: null,
        cursorPosition: null,
        isPinching: false,
        grabbedCardId: null,
        errorMessage: 'Camera API is not supported in this browser. Keyboard and touch remain active.',
      });
      return;
    }

    stopCamera();
    activeSessionRef.current = true;
    const isSessionStopped = (): boolean => !activeSessionRef.current;

    commitHudIfChanged({
      status: 'initializing',
      delegate: null,
      engineState: 'IDLE',
      gestureLabel: null,
      holdProgress: 0,
      palmPosition: null,
      cursorPosition: null,
      isPinching: false,
      grabbedCardId: null,
      errorMessage: null,
    });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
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
      pinchRef.current.reset();

      commitHudIfChanged({
        status: hiddenRef.current ? 'paused' : 'active',
        delegate: recognizer.delegate,
        engineState: 'IDLE',
        gestureLabel: null,
        holdProgress: 0,
        palmPosition: null,
        cursorPosition: null,
        isPinching: false,
        grabbedCardId: null,
        errorMessage: null,
      });
      onAnnounce?.('Camera gesture controls active. Video frames stay on this device.');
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
        palmPosition: null,
        cursorPosition: null,
        isPinching: false,
        grabbedCardId: null,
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
      palmPosition: null,
      cursorPosition: null,
      isPinching: false,
      grabbedCardId: null,
      errorMessage: null,
    });
  }, [commitHudIfChanged]);

  useEffect(() => {
    const handleVisibilityChange = (): void => {
      hiddenRef.current = document.hidden;
      if (document.hidden) {
        engineRef.current.reset();
        pinchRef.current.reset();
        grabbedCardRef.current = null;
        clearHandCanvas();
        if (activeSessionRef.current) {
          commitHudIfChanged({
            ...lastUiRef.current,
            status: 'paused',
            engineState: 'IDLE',
            gestureLabel: null,
            holdProgress: 0,
            palmPosition: null,
            cursorPosition: null,
            isPinching: false,
            grabbedCardId: null,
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
  }, [clearHandCanvas, commitHudIfChanged, stopCamera]);

  return {
    hud,
    isSupported,
    startCamera,
    stopCamera,
    clearError,
  };
}
