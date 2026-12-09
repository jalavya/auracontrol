import type { GestureRecognizer, GestureRecognizerResult } from '@mediapipe/tasks-vision';
import type { GestureFrame } from './gestureEngine';

export const MEDIAPIPE_WASM_BASE_PATH = '/wasm';
export const GESTURE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';

export interface VisionRecognizerHandle {
  recognizeVideoFrame(video: HTMLVideoElement, timestampMs: number): GestureFrame;
  delegate: 'GPU' | 'CPU';
  close(): void;
}

export function extractTopGesture(result: GestureRecognizerResult): GestureFrame {
  const firstHand = result.gestures[0];
  const top = firstHand?.[0];
  if (!top) {
    return { gesture: null, confidence: 0 };
  }
  return {
    gesture: top.categoryName || null,
    confidence: typeof top.score === 'number' ? top.score : 0,
  };
}

export async function createVisionRecognizer(): Promise<VisionRecognizerHandle> {
  const visionModule = await import('@mediapipe/tasks-vision');
  const fileset = await visionModule.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_BASE_PATH);

  let recognizer: GestureRecognizer;
  let delegate: 'GPU' | 'CPU' = 'GPU';

  try {
    recognizer = await visionModule.GestureRecognizer.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath: GESTURE_MODEL_URL,
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  } catch {
    delegate = 'CPU';
    recognizer = await visionModule.GestureRecognizer.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath: GESTURE_MODEL_URL,
        delegate: 'CPU',
      },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  }

  return {
    delegate,
    recognizeVideoFrame(video: HTMLVideoElement, timestampMs: number): GestureFrame {
      const result = recognizer.recognizeForVideo(video, timestampMs);
      return extractTopGesture(result);
    },
    close(): void {
      recognizer.close();
    },
  };
}
