import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision';

export type ClientFaceDetectionStatus =
  | 'idle'
  | 'loading'
  | 'matched'
  | 'no_face'
  | 'multiple_faces'
  | 'too_small'
  | 'unavailable';

export type ClientFaceDetectionResult = {
  status: ClientFaceDetectionStatus;
  faceCount: number;
  confidence: number;
  faceWidthRatio: number;
  message: string;
};

const WASM_BASE_URL = '/mediapipe/wasm';
const MODEL_ASSET_PATH = '/mediapipe/blaze_face_short_range.tflite';
const MIN_CONFIDENCE = 0.68;
const MIN_FACE_RATIO = 0.1;

let detectorPromise: Promise<FaceDetector> | null = null;

async function getFaceDetector(): Promise<FaceDetector> {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks(WASM_BASE_URL);
      return FaceDetector.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: MODEL_ASSET_PATH,
        },
        runningMode: 'IMAGE',
        minDetectionConfidence: MIN_CONFIDENCE,
      });
    })().catch((error) => {
      detectorPromise = null;
      throw error;
    });
  }
  return detectorPromise;
}

export async function warmupClientFaceDetector(): Promise<boolean> {
  try {
    await getFaceDetector();
    return true;
  } catch {
    return false;
  }
}

export async function detectFaceOnCanvas(canvas: HTMLCanvasElement): Promise<ClientFaceDetectionResult> {
  if (canvas.width <= 0 || canvas.height <= 0) {
    return {
      status: 'no_face',
      faceCount: 0,
      confidence: 0,
      faceWidthRatio: 0,
      message: 'Frame kamera belum siap.',
    };
  }

  let detector: FaceDetector;
  try {
    detector = await getFaceDetector();
  } catch {
    return {
      status: 'unavailable',
      faceCount: 0,
      confidence: 0,
      faceWidthRatio: 0,
      message: 'Deteksi wajah lokal tidak tersedia di browser; verifikasi wajah tetap dilakukan di server.',
    };
  }

  const output = detector.detect(canvas);
  const detections = output.detections ?? [];

  if (detections.length === 0) {
    return {
      status: 'no_face',
      faceCount: 0,
      confidence: 0,
      faceWidthRatio: 0,
      message: 'Wajah tidak terdeteksi. Arahkan wajah ke bingkai kamera.',
    };
  }

  const top = detections[0];
  const confidence = Number((top?.categories?.[0]?.score ?? 0).toFixed(4));
  const box = top?.boundingBox;
  const faceWidthRatio = box ? Number((box.width / canvas.width).toFixed(4)) : 0;
  const faceHeightRatio = box ? Number((box.height / canvas.height).toFixed(4)) : 0;

  if (detections.length > 1) {
    return {
      status: 'multiple_faces',
      faceCount: detections.length,
      confidence,
      faceWidthRatio,
      message: `Terdeteksi ${detections.length} wajah. Pastikan hanya wajah Anda di dalam bingkai.`,
    };
  }

  if (faceWidthRatio < MIN_FACE_RATIO || faceHeightRatio < MIN_FACE_RATIO) {
    return {
      status: 'too_small',
      faceCount: 1,
      confidence,
      faceWidthRatio,
      message: 'Wajah terlalu jauh. Dekatkan wajah ke kamera agar pola terlihat jelas.',
    };
  }

  return {
    status: 'matched',
    faceCount: 1,
    confidence,
    faceWidthRatio,
    message: 'Pola wajah terdeteksi jelas.',
  };
}
