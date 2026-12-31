import fs from 'node:fs/promises';
import sharp from 'sharp';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { flushActivityLogs, getActivityLogFilePath } from '../adapters/activityLogger.js';
import {
  closeFaceDetectorSession,
  detectFacesInPhotoBuffer,
  setFaceDetectorForTests,
  verifyAttendanceFacePhoto,
} from '../adapters/faceDetector.js';

describe('Backend ONNX face detector & Pino audit logging', () => {
  afterEach(() => {
    setFaceDetectorForTests(null);
  });

  afterAll(async () => {
    setFaceDetectorForTests(null);
    await closeFaceDetectorSession();
  });

  it('runs real UltraFace ONNX model and rejects a blank photo with FACE_NOT_DETECTED + Pino audit log', async () => {
    const blankJpeg = await sharp({
      create: {
        width: 320,
        height: 240,
        channels: 3,
        background: { r: 210, g: 215, b: 225 },
      },
    })
      .jpeg({ quality: 85 })
      .toBuffer();

    const rawResult = await detectFacesInPhotoBuffer(blankJpeg);
    expect(rawResult.detected).toBe(false);
    expect(rawResult.faceCount).toBe(0);
    expect(rawResult.reason).toBe('FACE_NOT_DETECTED');
    expect(rawResult.model).toBe('ultraface-rfb-320');

    const workDate = '2026-12-31';
    const testUserId = 999888;
    await expect(
      verifyAttendanceFacePhoto({
        buffer: blankJpeg,
        participantUserId: testUserId,
        action: 'check_in',
        source: 'web',
        workDate,
      }),
    ).rejects.toMatchObject({ code: 'FACE_NOT_DETECTED' });

    await flushActivityLogs();
    const auditLogRaw = await fs.readFile(getActivityLogFilePath('audit'), 'utf8');
    const entries = auditLogRaw
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { action?: string; entityType?: string; entityId?: string; safeChanges?: Record<string, unknown> })
      .filter((entry) => entry.entityType === 'attendance_face_detection' && entry.entityId === `${testUserId}:${workDate}:check_in`);

    expect(entries.some((entry) => entry.action === 'face_detection_failed' && entry.safeChanges?.reason === 'FACE_NOT_DETECTED')).toBe(true);
  });

  it('logs face_detection_passed and face_detection_failed outcomes cleanly to Pino', async () => {
    const dummyBuf = Buffer.from('jpeg-placeholder');
    const testUserId = 999889;
    const workDate = '2026-12-31';

    setFaceDetectorForTests(async () => ({
      detected: false,
      faceCount: 2,
      confidence: 0.91,
      faceWidthRatio: 0.32,
      faceHeightRatio: 0.4,
      reason: 'MULTIPLE_FACES_DETECTED',
      durationMs: 12,
      model: 'ultraface-rfb-320',
    }));

    await expect(
      verifyAttendanceFacePhoto({
        buffer: dummyBuf,
        participantUserId: testUserId,
        action: 'check_in',
        source: 'web',
        workDate,
      }),
    ).rejects.toMatchObject({ code: 'MULTIPLE_FACES_DETECTED' });

    setFaceDetectorForTests(async () => ({
      detected: true,
      faceCount: 1,
      confidence: 0.96,
      faceWidthRatio: 0.36,
      faceHeightRatio: 0.44,
      reason: 'FACE_VERIFIED',
      durationMs: 14,
      model: 'ultraface-rfb-320',
    }));

    const passed = await verifyAttendanceFacePhoto({
      buffer: dummyBuf,
      participantUserId: testUserId,
      action: 'check_out',
      source: 'web',
      workDate,
    });
    expect(passed.detected).toBe(true);
    expect(passed.confidence).toBe(0.96);

    await flushActivityLogs();
    const auditLogRaw = await fs.readFile(getActivityLogFilePath('audit'), 'utf8');
    const lines = auditLogRaw
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { action?: string; entityId?: string; safeChanges?: Record<string, unknown> });

    expect(lines.some((entry) => entry.entityId === `${testUserId}:${workDate}:check_in` && entry.action === 'face_detection_failed' && entry.safeChanges?.reason === 'MULTIPLE_FACES_DETECTED')).toBe(true);
    expect(lines.some((entry) => entry.entityId === `${testUserId}:${workDate}:check_out` && entry.action === 'face_detection_passed' && entry.safeChanges?.confidence === 0.96)).toBe(true);
  });
});
