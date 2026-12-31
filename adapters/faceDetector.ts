import path from 'node:path';
import * as ort from 'onnxruntime-node';
import sharp from 'sharp';
import { logActivity, logServerError } from './activityLogger.js';

const MODEL_NAME = 'ultraface-rfb-320';
const MODEL_PATH = path.resolve(process.cwd(), 'adapters', 'models', 'ultraface-rfb-320.onnx');
const INPUT_WIDTH = 320;
const INPUT_HEIGHT = 240;
const IOU_THRESHOLD = 0.35;
const MIN_FACE_RATIO = 0.08;

export type FaceDetectionReason =
  | 'FACE_VERIFIED'
  | 'FACE_NOT_DETECTED'
  | 'MULTIPLE_FACES_DETECTED'
  | 'FACE_TOO_SMALL';

export type FaceBox = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  score: number;
};

export type FaceDetectionResult = {
  detected: boolean;
  faceCount: number;
  confidence: number;
  faceWidthRatio: number;
  faceHeightRatio: number;
  reason: FaceDetectionReason;
  durationMs: number;
  model: string;
};

type CustomFaceDetector = (buffer: Buffer) => Promise<FaceDetectionResult>;

let cachedSessionPromise: Promise<ort.InferenceSession> | null = null;
let testDetectorOverride: CustomFaceDetector | null = null;

function getMinConfidence(): number {
  const configured = Number(process.env.FACE_DETECTOR_MIN_CONFIDENCE ?? 0.72);
  if (!Number.isFinite(configured)) return 0.72;
  return Math.max(0.4, Math.min(0.95, configured));
}

async function getInferenceSession(): Promise<ort.InferenceSession> {
  if (!cachedSessionPromise) {
    cachedSessionPromise = ort.InferenceSession.create(MODEL_PATH, {
      executionProviders: ['cpu'],
      graphOptimizationLevel: 'all',
      intraOpNumThreads: 2,
      logSeverityLevel: 3,
    }).catch((error) => {
      cachedSessionPromise = null;
      throw error;
    });
  }
  return cachedSessionPromise;
}

export function setFaceDetectorForTests(detector: CustomFaceDetector | null): void {
  testDetectorOverride = detector;
}

export async function closeFaceDetectorSession(): Promise<void> {
  if (!cachedSessionPromise) return;
  try {
    const session = await cachedSessionPromise;
    await session.release();
  } catch {
    // Ignore errors during shutdown cleanup.
  } finally {
    cachedSessionPromise = null;
  }
}

function computeIoU(a: FaceBox, b: FaceBox): number {
  const x1 = Math.max(a.x1, b.x1);
  const y1 = Math.max(a.y1, b.y1);
  const x2 = Math.min(a.x2, b.x2);
  const y2 = Math.min(a.y2, b.y2);
  const interW = Math.max(0, x2 - x1);
  const interH = Math.max(0, y2 - y1);
  const interArea = interW * interH;
  if (interArea <= 0) return 0;
  const areaA = Math.max(0, a.x2 - a.x1) * Math.max(0, a.y2 - a.y1);
  const areaB = Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1);
  const unionArea = areaA + areaB - interArea;
  return unionArea > 0 ? interArea / unionArea : 0;
}

function applyNonMaxSuppression(candidates: FaceBox[], iouThreshold: number): FaceBox[] {
  const sorted = [...candidates].sort((a, b) => b.score - a.score);
  const kept: FaceBox[] = [];
  for (const candidate of sorted) {
    const overlapsExisting = kept.some((existing) => computeIoU(existing, candidate) > iouThreshold);
    if (!overlapsExisting) {
      kept.push(candidate);
    }
  }
  return kept;
}

function preprocessRgbToNchw(rawRgb: Buffer): Float32Array {
  const planeSize = INPUT_WIDTH * INPUT_HEIGHT;
  const tensorData = new Float32Array(3 * planeSize);
  for (let i = 0; i < planeSize; i += 1) {
    const rgbOffset = i * 3;
    tensorData[i] = (rawRgb[rgbOffset]! - 127) / 128;
    tensorData[planeSize + i] = (rawRgb[rgbOffset + 1]! - 127) / 128;
    tensorData[2 * planeSize + i] = (rawRgb[rgbOffset + 2]! - 127) / 128;
  }
  return tensorData;
}

export async function detectFacesInPhotoBuffer(buffer: Buffer): Promise<FaceDetectionResult> {
  if (testDetectorOverride) {
    return testDetectorOverride(buffer);
  }

  const startedAt = Date.now();
  const minConfidence = getMinConfidence();

  const rawRgb = await sharp(buffer)
    .rotate()
    .resize(INPUT_WIDTH, INPUT_HEIGHT, { fit: 'fill' })
    .removeAlpha()
    .toColorspace('srgb')
    .raw()
    .toBuffer();

  const inputTensor = new ort.Tensor('float32', preprocessRgbToNchw(rawRgb), [1, 3, INPUT_HEIGHT, INPUT_WIDTH]);
  const session = await getInferenceSession();
  const inputName = session.inputNames[0] ?? 'input';
  const outputs = await session.run({ [inputName]: inputTensor });

  let scoresTensor: ort.Tensor | undefined;
  let boxesTensor: ort.Tensor | undefined;
  for (const name of session.outputNames) {
    const tensor = outputs[name];
    if (!tensor) continue;
    const lastDim = tensor.dims[tensor.dims.length - 1];
    if (lastDim === 2) scoresTensor = tensor;
    if (lastDim === 4) boxesTensor = tensor;
  }

  if (!scoresTensor || !boxesTensor) {
    throw new Error('FACE_DETECTOR_OUTPUT_INVALID');
  }

  const scoresData = scoresTensor.data as Float32Array;
  const boxesData = boxesTensor.data as Float32Array;
  const numPriors = Math.floor(scoresData.length / 2);

  const candidates: FaceBox[] = [];
  for (let i = 0; i < numPriors; i += 1) {
    const faceScore = scoresData[i * 2 + 1] ?? 0;
    if (faceScore < minConfidence) continue;
    const boxOffset = i * 4;
    const x1 = Math.max(0, Math.min(1, boxesData[boxOffset] ?? 0));
    const y1 = Math.max(0, Math.min(1, boxesData[boxOffset + 1] ?? 0));
    const x2 = Math.max(0, Math.min(1, boxesData[boxOffset + 2] ?? 0));
    const y2 = Math.max(0, Math.min(1, boxesData[boxOffset + 3] ?? 0));
    if (x2 > x1 && y2 > y1) {
      candidates.push({ x1, y1, x2, y2, score: faceScore });
    }
  }

  const faces = applyNonMaxSuppression(candidates, IOU_THRESHOLD);
  const durationMs = Date.now() - startedAt;

  if (faces.length === 0) {
    return {
      detected: false,
      faceCount: 0,
      confidence: 0,
      faceWidthRatio: 0,
      faceHeightRatio: 0,
      reason: 'FACE_NOT_DETECTED',
      durationMs,
      model: MODEL_NAME,
    };
  }

  const topFace = faces[0]!;
  const faceWidthRatio = Number((topFace.x2 - topFace.x1).toFixed(4));
  const faceHeightRatio = Number((topFace.y2 - topFace.y1).toFixed(4));

  if (faces.length > 1) {
    return {
      detected: false,
      faceCount: faces.length,
      confidence: Number(topFace.score.toFixed(4)),
      faceWidthRatio,
      faceHeightRatio,
      reason: 'MULTIPLE_FACES_DETECTED',
      durationMs,
      model: MODEL_NAME,
    };
  }

  if (faceWidthRatio < MIN_FACE_RATIO || faceHeightRatio < MIN_FACE_RATIO) {
    return {
      detected: false,
      faceCount: 1,
      confidence: Number(topFace.score.toFixed(4)),
      faceWidthRatio,
      faceHeightRatio,
      reason: 'FACE_TOO_SMALL',
      durationMs,
      model: MODEL_NAME,
    };
  }

  return {
    detected: true,
    faceCount: 1,
    confidence: Number(topFace.score.toFixed(4)),
    faceWidthRatio,
    faceHeightRatio,
    reason: 'FACE_VERIFIED',
    durationMs,
    model: MODEL_NAME,
  };
}

const FACE_FAILURE_MESSAGES: Record<Exclude<FaceDetectionReason, 'FACE_VERIFIED'>, string> = {
  FACE_NOT_DETECTED: 'Pola wajah tidak terdeteksi pada foto. Arahkan wajah ke kamera dengan pencahayaan cukup lalu ambil ulang foto.',
  MULTIPLE_FACES_DETECTED: 'Terdeteksi lebih dari satu wajah pada foto. Pastikan hanya wajah Anda di dalam bingkai lalu ambil ulang foto.',
  FACE_TOO_SMALL: 'Posisi wajah terlalu jauh atau kurang jelas. Dekatkan wajah ke kamera lalu ambil ulang foto.',
};

/**
 * Verifies a single clear human face in the submitted attendance photo buffer
 * and records every detection outcome (passed or failed) to Pino audit logs.
 */
export async function verifyAttendanceFacePhoto(input: {
  buffer: Buffer;
  participantUserId: number;
  action: 'check_in' | 'check_out' | 'missed_checkout';
  source: string;
  workDate: string;
}): Promise<FaceDetectionResult> {
  let result: FaceDetectionResult;
  try {
    result = await detectFacesInPhotoBuffer(input.buffer);
  } catch (error) {
    logServerError(error, {
      scope: 'face_detector',
      actorUserId: input.participantUserId,
    });
    throw Object.assign(new Error('FACE_DETECTOR_UNAVAILABLE'), {
      code: 'FACE_DETECTOR_UNAVAILABLE',
      message: 'Layanan verifikasi deteksi wajah gagal memproses foto. Silakan ambil ulang foto.',
    });
  }

  const authorityScope = input.source === 'quick_login' ? 'quick_login' : 'peserta';
  const entityId = `${input.participantUserId}:${input.workDate}:${input.action}`;

  if (!result.detected) {
    const failureReason = result.reason === 'FACE_VERIFIED' ? 'FACE_NOT_DETECTED' : result.reason;
    logActivity({
      actorUserId: input.participantUserId,
      authorityScope,
      action: 'face_detection_failed',
      entityType: 'attendance_face_detection',
      entityId,
      safeChanges: {
        workDate: input.workDate,
        attendanceAction: input.action,
        source: input.source,
        detected: false,
        reason: failureReason,
        faceCount: result.faceCount,
        confidence: result.confidence,
        faceWidthRatio: result.faceWidthRatio,
        faceHeightRatio: result.faceHeightRatio,
        durationMs: result.durationMs,
        model: result.model,
      },
    });
    throw Object.assign(new Error(failureReason), {
      code: failureReason,
      message: FACE_FAILURE_MESSAGES[failureReason],
    });
  }

  logActivity({
    actorUserId: input.participantUserId,
    authorityScope,
    action: 'face_detection_passed',
    entityType: 'attendance_face_detection',
    entityId,
    safeChanges: {
      workDate: input.workDate,
      attendanceAction: input.action,
      source: input.source,
      detected: true,
      faceCount: result.faceCount,
      confidence: result.confidence,
      faceWidthRatio: result.faceWidthRatio,
      faceHeightRatio: result.faceHeightRatio,
      durationMs: result.durationMs,
      model: result.model,
    },
  });

  return result;
}
