import type { RequestHandler } from 'express';
import { z } from 'zod';
import { attachLateDurationLabels } from '../peserta/PesertaAttendance.controller.js';
import { issueQuickAttendanceChallenge, submitQuickAttendance } from '../../services/QuickAttendance.service.js';

const quickChallengeSchema = z.object({
  identifier: z.string().trim().min(1, 'Email atau username wajib diisi.').max(254),
  password: z.string().min(1, 'Password wajib diisi.').max(128),
  action: z.enum(['check_in', 'check_out'], {
    message: 'Pilih aksi Presensi Masuk atau Presensi Pulang.',
  }),
});

const quickSubmitSchema = z.object({
  challengeToken: z.string().trim().min(16, 'Token presensi cepat tidak valid.').max(256),
  action: z.enum(['check_in', 'check_out'], {
    message: 'Aksi presensi tidak valid.',
  }),
  photoDataUrl: z.string().min(40, 'Foto bukti wajib diambil melalui kamera.'),
  capturedAt: z.string().optional(),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  accuracyMeters: z.number().finite().min(0),
  lateReason: z.string().trim().max(300, 'Keterangan keterlambatan maksimal 300 karakter.'),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

const QUICK_ATTENDANCE_ERROR_STATUS: Record<string, number> = {
  INVALID_CREDENTIALS: 401,
  INVALID_QUICK_CHALLENGE: 401,
  CHALLENGE_EXPIRED: 401,
  CHALLENGE_ACTION_MISMATCH: 403,
  PARTICIPANT_NOT_ACTIVE: 403,
  INVALID_PHOTO_FORMAT: 400,
  INVALID_PHOTO_SIZE: 400,
  INVALID_PHOTO_SIGNATURE: 400,
  FACE_NOT_DETECTED: 400,
  MULTIPLE_FACES_DETECTED: 400,
  FACE_TOO_SMALL: 400,
  FACE_DETECTOR_UNAVAILABLE: 503,
  LOCATION_ACCURACY_UNACCEPTABLE: 400,
  LOCATION_COORDINATES_REQUIRED: 400,
  OUTSIDE_OFFICE_RADIUS: 400,
  LATE_REASON_REQUIRED: 400,
  ACTIVE_SHIFT_REQUIRED: 409,
  SHIFT_CLOSED_TODAY: 409,
  ABSENCE_LEAVE_CONFLICT: 409,
  ALREADY_CHECKED_IN: 409,
  ALREADY_CHECKED_OUT: 409,
  CHECKIN_REQUIRED: 409,
  CHECKIN_WINDOW_NOT_OPEN: 409,
  CHECKIN_WINDOW_CLOSED: 409,
  CHECKOUT_NOT_STARTED: 409,
  SESSION_ALREADY_CLOSED: 409,
  CHALLENGE_ALREADY_USED: 409,
  IDEMPOTENCY_CONFLICT: 409,
};

function handleDomainError(
  error: unknown,
  response: Parameters<RequestHandler>[1],
  next: Parameters<RequestHandler>[2],
): void {

  if (typeof error === 'object' && error !== null && 'code' in error) {

    const domainError = error as { code?: string; message?: string; isLate?: boolean; lateMinutes?: number; lateSeconds?: number };

    if (domainError.code && domainError.code in QUICK_ATTENDANCE_ERROR_STATUS) {
      response.status(QUICK_ATTENDANCE_ERROR_STATUS[domainError.code]!).json({
        code: domainError.code,
        message: domainError.message ?? 'Presensi cepat gagal diproses.',
        isLate: domainError.isLate,
        lateMinutes: domainError.lateMinutes,
        lateSeconds: domainError.lateSeconds,
      });

      return;

    }
  }
  next(error);
}

export const quickAttendanceChallengeController: RequestHandler = async (request, response, next) => {

  const parsed = quickChallengeSchema.safeParse(request.body);

  if (!parsed.success) {
    const flattened = parsed.error.flatten().fieldErrors;
    const firstMsg = flattened.identifier?.[0] ?? flattened.password?.[0] ?? flattened.action?.[0] ?? 'Input presensi cepat tidak valid.';
    response.status(400).json({ code: 'INVALID_QUICK_ATTENDANCE_INPUT', message: firstMsg });
    return;
  }

  try {
    const challenge = await issueQuickAttendanceChallenge(parsed.data);
    response.status(201).json(challenge);
  } catch (error) {
    handleDomainError(error, response, next);
  }
  
};

export const quickAttendanceSubmitController: RequestHandler = async (request, response, next) => {
  const parsed = quickSubmitSchema.safeParse(request.body);
  if (!parsed.success) {
    const flattened = parsed.error.flatten().fieldErrors;
    const firstMsg =
      flattened.challengeToken?.[0]
      ?? flattened.action?.[0]
      ?? flattened.photoDataUrl?.[0]
      ?? flattened.latitude?.[0]
      ?? flattened.longitude?.[0]
      ?? flattened.accuracyMeters?.[0]
      ?? flattened.lateReason?.[0]
      ?? 'Data presensi cepat tidak valid.';
    response.status(400).json({ code: 'INVALID_ATTENDANCE_INPUT', message: firstMsg });
    return;
  }

  try {
    const headerKey = request.get('idempotency-key');
    const result = await submitQuickAttendance({
      challengeToken: parsed.data.challengeToken,
      action: parsed.data.action,
      photoDataUrl: parsed.data.photoDataUrl,
      capturedAt: parsed.data.capturedAt,
      latitude: parsed.data.latitude,
      longitude: parsed.data.longitude,
      accuracyMeters: parsed.data.accuracyMeters,
      lateReason: parsed.data.lateReason,
      idempotencyKey: headerKey || parsed.data.idempotencyKey,
    });

    response.status(result.replayed ? 200 : 201).json({
      attendance: attachLateDurationLabels(result),
    });
  } catch (error) {
    handleDomainError(error, response, next);
  }
};
