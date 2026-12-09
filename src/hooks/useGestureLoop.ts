/**
 * Camera + MediaPipe gesture loop hook.
 * Runs a single rAF loop (~30 FPS ceiling), keeps per-frame landmark/engine/pinch state in refs,
 * caches viewport dimensions on resize, pauses when document.hidden, and stops all media tracks
 * on disable, unmount, or pagehide.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { DrawingUtils, NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { ActionDispatcher } from '../lib/actions';
import { GestureEngine, type GestureEngineState } from '../lib/gestureEngine';
import { landmarkToViewport, PinchTracker, type ViewportPoint } from '../lib/handGeometry';
import { clearOverlayCanvas, createLandmarkBuffer, renderMappedHandCanvas } from '../lib/handRenderer';
import { createVisionRecognizer, type VisionRecognizerHandle } from '../lib/visionClient';

type CameraStatus = 'off' | 'initializing' | 'active' | 'paused' | 'error';

interface GestureHudSnapshot {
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
  viewportSize: { width: number; height: number };
  isSupported: boolean;
  startCamera: () => Promise<void>;
  stopCamera: () => void;
  clearError: () => void;
}

const TARGET_FRAME_INTERVAL_MS = 33; // ~30 FPS ceiling
const MIN_VIDEO_HAVE_CURRENT_DATA = 2;
const DEFAULT_VIEWPORT_WIDTH_PX = 1280;
const DEFAULT_VIEWPORT_HEIGHT_PX = 720;
const IDEAL_CAMERA_FPS = 30;
const HOLD_QUANTIZATION_STEPS = 20;
const PALM_JITTER_THRESHOLD_PX = 12;
const CURSOR_JITTER_THRESHOLD_PX = 4;
const MIDDLE_MCP_LANDMARK_INDEX = 9;

function createHudSnapshot(overrides: Partial<GestureHudSnapshot> = {}): GestureHudSnapshot {
  return {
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
    ...overrides,
  };
}

function pointMovedBeyond(
  prev: ViewportPoint | null,
  next: ViewportPoint | null,
  thresholdPx: number,
): boolean {
  if ((prev === null) !== (next === null)) return true;
  if (!prev || !next) return false;
  return Math.abs(prev.x - next.x) > thresholdPx || Math.abs(prev.y - next.y) > thresholdPx;
}

function hasHudChanged(prev: GestureHudSnapshot, next: GestureHudSnapshot): boolean {
  if (
    prev.status !== next.status ||
    prev.delegate !== next.delegate ||
    prev.engineState !== next.engineState ||
    prev.gestureLabel !== next.gestureLabel ||
    prev.errorMessage !== next.errorMessage ||
    prev.isPinching !== next.isPinching ||
    prev.grabbedCardId !== next.grabbedCardId
  ) {
    return true;
  }
  const qPrev = Math.round(prev.holdProgress * HOLD_QUANTIZATION_STEPS);
  const qNext = Math.round(next.holdProgress * HOLD_QUANTIZATION_STEPS);
  if (qPrev !== qNext) return true;
  if (pointMovedBeyond(prev.palmPosition, next.palmPosition, PALM_JITTER_THRESHOLD_PX)) return true;
  return pointMovedBeyond(prev.cursorPosition, next.cursorPosition, CURSOR_JITTER_THRESHOLD_PX);
}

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
  for (const el of document.elementsFromPoint(x, y)) {
    if (!(el instanceof HTMLElement)) continue;
    const handle = el.closest<HTMLElement>('[data-card-drag-handle]');
    const cardId = handle?.dataset.cardDragHandle;
    if (!cardId) continue;
    const cardEl = handle.closest<HTMLElement>('[data-card-id]');
    if (cardEl) return { cardId, cardEl };
  }
  return null;
}

function getCurrentViewportSize(): { width: number; height: number } {
  if (typeof window === 'undefined') {
    return { width: DEFAULT_VIEWPORT_WIDTH_PX, height: DEFAULT_VIEWPORT_HEIGHT_PX };
  }
  return {
    width: window.innerWidth || DEFAULT_VIEWPORT_WIDTH_PX,
    height: window.innerHeight || DEFAULT_VIEWPORT_HEIGHT_PX,
  };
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

  const [hud, setHud] = useState<GestureHudSnapshot>(() => createHudSnapshot());
  const [viewportSize, setViewportSize] = useState(getCurrentViewportSize);

  const streamRef = useRef<MediaStream | null>(null);
  const recognizerRef = useRef<VisionRecognizerHandle | null>(null);
  const drawingUtilsRef = useRef<DrawingUtils | null>(null);
  const landmarkBufferRef = useRef<NormalizedLandmark[]>(createLandmarkBuffer());
  const engineRef = useRef<GestureEngine>(new GestureEngine({ clock: () => performance.now() }));
  const pinchRef = useRef<PinchTracker>(new PinchTracker());
  const rafIdRef = useRef<number | null>(null);
  const lastInferenceAtRef = useRef(0);
  const lastTimestampSentRef = useRef(0);
  const lastVideoTimeRef = useRef(-1);
  const activeSessionRef = useRef(false);
  const hiddenRef = useRef(typeof document !== 'undefined' ? document.hidden : false);
  const viewportSizeRef = useRef(viewportSize);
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

  const commitHudIfChanged = useCallback((next: GestureHudSnapshot) => {
    if (!hasHudChanged(lastUiRef.current, next)) return;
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
    clearOverlayCanvas(canvasRef.current);

    commitHudIfChanged(createHudSnapshot());
  }, [canvasRef, commitHudIfChanged, videoRef]);

  const handlePinchDrag = useCallback(
    (
      landmarks: NormalizedLandmark[] | null,
      viewW: number,
      viewH: number,
      videoW: number,
      videoH: number,
    ) => {
      if (lockedRef.current) {
        pinchRef.current.reset();
        grabbedCardRef.current = null;
        return { isPinching: false, pointer: null as ViewportPoint | null };
      }

      const pinch = pinchRef.current.update(landmarks, {
        viewW,
        viewH,
        videoW,
        videoH,
        mirrored: true,
      });

      if (pinch.justClosed && pinch.pointer) {
        const hit = findCardHandleAtPoint(pinch.pointer.x, pinch.pointer.y);
        if (hit) {
          const rect = hit.cardEl.getBoundingClientRect();
          grabbedCardRef.current = {
            id: hit.cardId,
            offsetX: pinch.pointer.x - rect.left,
            offsetY: pinch.pointer.y - rect.top,
          };
          dispatchAction({ type: 'FOCUS_CARD', id: hit.cardId }, 'gesture');
        }
      } else if (pinch.isPinching && pinch.pointer && grabbedCardRef.current) {
        dispatchAction(
          {
            type: 'MOVE_CARD',
            id: grabbedCardRef.current.id,
            x: (pinch.pointer.x - grabbedCardRef.current.offsetX) / viewW,
            y: (pinch.pointer.y - grabbedCardRef.current.offsetY) / viewH,
          },
          'gesture',
        );
      } else if (pinch.justOpened || !pinch.isPinching) {
        grabbedCardRef.current = null;
      }

      return { isPinching: pinch.isPinching, pointer: pinch.pointer };
    },
    [dispatchAction],
  );

  const scheduleNextFrame = useCallback(() => {
    if (!activeSessionRef.current) return;

    rafIdRef.current = window.requestAnimationFrame((rafNowMs) => {
      if (!activeSessionRef.current) return;

      if (hiddenRef.current) {
        clearOverlayCanvas(canvasRef.current);
        commitHudIfChanged(createHudSnapshot({ ...lastUiRef.current, status: 'paused', engineState: 'IDLE', gestureLabel: null, holdProgress: 0, palmPosition: null, cursorPosition: null, isPinching: false, grabbedCardId: null }));
        scheduleNextFrame();
        return;
      }

      const video = videoRef.current;
      const recognizer = recognizerRef.current;

      if (
        video &&
        recognizer &&
        video.readyState >= MIN_VIDEO_HAVE_CURRENT_DATA &&
        rafNowMs - lastInferenceAtRef.current >= TARGET_FRAME_INTERVAL_MS &&
        video.currentTime !== lastVideoTimeRef.current
      ) {
        lastInferenceAtRef.current = rafNowMs;
        lastVideoTimeRef.current = video.currentTime;
        const monotonicTs = Math.max(rafNowMs, lastTimestampSentRef.current + 1);
        lastTimestampSentRef.current = monotonicTs;

        const { width: viewW, height: viewH } = viewportSizeRef.current;
        const videoW = video.videoWidth || DEFAULT_VIEWPORT_WIDTH_PX;
        const videoH = video.videoHeight || DEFAULT_VIEWPORT_HEIGHT_PX;

        try {
          const detection = recognizer.recognizeVideoFrame(video, monotonicTs);
          drawingUtilsRef.current = renderMappedHandCanvas({
            canvas: canvasRef.current,
            landmarks: detection.landmarks,
            recognizer,
            drawingUtils: drawingUtilsRef.current,
            landmarkBuffer: landmarkBufferRef.current,
            viewW,
            viewH,
            videoW,
            videoH,
            showHandLines: showHandLinesRef.current,
            reducedMotion: reducedMotionRef.current,
          });

          const pinch = handlePinchDrag(detection.landmarks, viewW, viewH, videoW, videoH);
          const tick = engineRef.current.processFrame(detection.frame, {
            locked: lockedRef.current,
            hidden: hiddenRef.current,
            isConfirmationOpen: confirmOpenRef.current,
            suppressed: pinch.isPinching,
          });

          if (tick.triggeredAction) {
            dispatchAction(tick.triggeredAction, 'gesture');
          }

          const palmLandmark = detection.landmarks?.[MIDDLE_MCP_LANDMARK_INDEX];
          const palmPosition = palmLandmark
            ? landmarkToViewport(palmLandmark.x, palmLandmark.y, viewW, viewH, videoW, videoH, true)
            : null;

          commitHudIfChanged(
            createHudSnapshot({
              status: 'active',
              delegate: recognizer.delegate,
              engineState: tick.state,
              gestureLabel: tick.activeGesture,
              holdProgress: tick.holdProgress,
              palmPosition,
              cursorPosition: lockedRef.current ? null : pinch.pointer,
              isPinching: pinch.isPinching,
              grabbedCardId: grabbedCardRef.current?.id ?? null,
            }),
          );
        } catch {
          stopCamera();
          commitHudIfChanged(
            createHudSnapshot({
              status: 'error',
              errorMessage: 'Gesture inference stopped unexpectedly. Keyboard and touch remain active.',
            }),
          );
          return;
        }
      }

      scheduleNextFrame();
    });
  }, [canvasRef, commitHudIfChanged, dispatchAction, handlePinchDrag, stopCamera, videoRef]);

  const startCamera = useCallback(async () => {
    if (!isSupported) {
      commitHudIfChanged(
        createHudSnapshot({
          status: 'error',
          errorMessage: 'Camera API is not supported in this browser. Keyboard and touch remain active.',
        }),
      );
      return;
    }

    stopCamera();
    activeSessionRef.current = true;
    const isSessionStopped = (): boolean => !activeSessionRef.current;
    commitHudIfChanged(createHudSnapshot({ status: 'initializing' }));

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: DEFAULT_VIEWPORT_WIDTH_PX },
          height: { ideal: DEFAULT_VIEWPORT_HEIGHT_PX },
          frameRate: { ideal: IDEAL_CAMERA_FPS },
        },
        audio: false,
      });

      if (isSessionStopped()) {
        for (const track of stream.getTracks()) track.stop();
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

      commitHudIfChanged(
        createHudSnapshot({
          status: hiddenRef.current ? 'paused' : 'active',
          delegate: recognizer.delegate,
        }),
      );
      onAnnounce?.('Camera gesture controls active. Video frames stay on this device.');
      scheduleNextFrame();
    } catch (error) {
      stopCamera();
      const message = mapCameraErrorMessage(error);
      commitHudIfChanged(createHudSnapshot({ status: 'error', errorMessage: message }));
      onAnnounce?.(message);
    }
  }, [commitHudIfChanged, isSupported, onAnnounce, scheduleNextFrame, stopCamera, videoRef]);

  const clearError = useCallback(() => {
    commitHudIfChanged(createHudSnapshot());
  }, [commitHudIfChanged]);

  useEffect(() => {
    const handleResize = (): void => {
      const nextSize = getCurrentViewportSize();
      viewportSizeRef.current = nextSize;
      setViewportSize(nextSize);
    };

    const handleVisibilityChange = (): void => {
      hiddenRef.current = document.hidden;
      if (document.hidden) {
        engineRef.current.reset();
        pinchRef.current.reset();
        grabbedCardRef.current = null;
        clearOverlayCanvas(canvasRef.current);
        if (activeSessionRef.current) {
          commitHudIfChanged(createHudSnapshot({ ...lastUiRef.current, status: 'paused', engineState: 'IDLE', gestureLabel: null, holdProgress: 0, palmPosition: null, cursorPosition: null, isPinching: false, grabbedCardId: null }));
        }
      } else if (activeSessionRef.current && recognizerRef.current) {
        commitHudIfChanged({ ...lastUiRef.current, status: 'active' });
      }
    };

    const handlePageHide = (): void => {
      stopCamera();
    };

    window.addEventListener('resize', handleResize, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      stopCamera();
    };
  }, [canvasRef, commitHudIfChanged, stopCamera]);

  return {
    hud,
    viewportSize,
    isSupported,
    startCamera,
    stopCamera,
    clearError,
  };
}
