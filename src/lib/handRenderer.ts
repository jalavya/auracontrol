/**
 * Canvas 2D hand landmark renderer using MediaPipe DrawingUtils and HAND_CONNECTIONS.
 * Why: Reuses a fixed 21-landmark buffer across frames so 20-30 FPS rendering creates
 * zero per-frame landmark objects and only resizes the backing store when viewport/DPR changes.
 */
import type { DrawingUtils, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { landmarkToViewport } from './handGeometry';
import type { VisionRecognizerHandle } from './visionClient';

const MAX_CANVAS_DPR = 1.5;
const OUTLINE_WIDTH_PX = 7;
const GLOW_WIDTH_PX = 3;
const GLOW_BLUR_PX = 12;
const JOINT_RIM_RADIUS_PX = 5.5;
const JOINT_CORE_RADIUS_PX = 3;

export function clearOverlayCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

export function createLandmarkBuffer(): NormalizedLandmark[] {
  return Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0, visibility: 1 }));
}

export interface DrawHandFrameParams {
  canvas: HTMLCanvasElement | null;
  landmarks: NormalizedLandmark[] | null;
  recognizer: VisionRecognizerHandle;
  drawingUtils: DrawingUtils | null;
  landmarkBuffer: NormalizedLandmark[];
  viewW: number;
  viewH: number;
  videoW: number;
  videoH: number;
  showHandLines: boolean;
  reducedMotion: boolean;
}

export function renderMappedHandCanvas(params: DrawHandFrameParams): DrawingUtils | null {
  const {
    canvas,
    landmarks,
    recognizer,
    landmarkBuffer,
    viewW,
    viewH,
    videoW,
    videoH,
    showHandLines,
    reducedMotion,
  } = params;
  if (!canvas) return params.drawingUtils;

  const dpr = Math.min(window.devicePixelRatio || 1, MAX_CANVAS_DPR);
  const targetW = Math.max(1, Math.round(viewW * dpr));
  const targetH = Math.max(1, Math.round(viewH * dpr));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return params.drawingUtils;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!landmarks || landmarks.length === 0 || !showHandLines) {
    return params.drawingUtils;
  }

  const drawer = params.drawingUtils ?? recognizer.createDrawingUtils(ctx);
  const count = Math.min(landmarks.length, landmarkBuffer.length);
  for (let i = 0; i < count; i += 1) {
    const src = landmarks[i];
    const dst = landmarkBuffer[i];
    if (!src || !dst) continue;
    const pt = landmarkToViewport(src.x, src.y, viewW, viewH, videoW, videoH, true);
    dst.x = pt.x / viewW;
    dst.y = pt.y / viewH;
    dst.z = src.z;
    dst.visibility = src.visibility;
  }

  const activeBuffer = count === landmarkBuffer.length ? landmarkBuffer : landmarkBuffer.slice(0, count);

  ctx.save();
  // Dark outline pass ensures high visibility over bright video backgrounds.
  ctx.shadowBlur = 0;
  drawer.drawConnectors(activeBuffer, recognizer.handConnections, {
    color: 'rgba(9, 13, 22, 0.92)',
    lineWidth: OUTLINE_WIDTH_PX * dpr,
  });

  if (!reducedMotion) {
    ctx.shadowColor = 'rgba(56, 189, 248, 0.95)';
    ctx.shadowBlur = GLOW_BLUR_PX * dpr;
  }
  drawer.drawConnectors(activeBuffer, recognizer.handConnections, {
    color: '#38bdf8',
    lineWidth: GLOW_WIDTH_PX * dpr,
  });

  ctx.shadowBlur = 0;
  drawer.drawLandmarks(activeBuffer, {
    color: '#090d16',
    fillColor: '#090d16',
    radius: JOINT_RIM_RADIUS_PX * dpr,
  });
  drawer.drawLandmarks(activeBuffer, {
    color: '#f8fafc',
    fillColor: '#38bdf8',
    radius: JOINT_CORE_RADIUS_PX * dpr,
  });
  ctx.restore();

  return drawer;
}
