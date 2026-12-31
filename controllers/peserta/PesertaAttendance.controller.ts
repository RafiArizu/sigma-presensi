import type { RequestHandler } from 'express';
import { z } from 'zod';
import { readPrivatePhoto } from '../../adapters/privatePhotoStorage.js';
import { PesertaPortalModel } from '../../models/PesertaPortalModel.js';
import { formatLateDurationSeconds, resolveLateSeconds } from '../../services/AttendancePolicy.service.js';
import { getParticipantEligibleMissedCheckout } from '../../services/MissedCheckout.service.js';
import { submitParticipantAttendance } from '../../services/PesertaAttendance.service.js';

export { formatLateDurationSeconds, resolveLateSeconds };

export function formatLateDuration(totalMinutes: number, _compact = false, totalSeconds?: number | null): string {
  return formatLateDurationSeconds(resolveLateSeconds(totalSeconds, totalMinutes));
}

export function attachLateDurationLabels<
  T extends { late_minutes?: number | null; late_seconds?: number | null },
>(item: T): T & {
  late_seconds: number;
  late_duration_label: string;
  late_duration_compact_label: string;
} {
  const lateSeconds = resolveLateSeconds(item.late_seconds, item.late_minutes);
  const formatted = formatLateDurationSeconds(lateSeconds);
  return {
    ...item,
    late_seconds: lateSeconds,
    late_duration_label: formatted,
    late_duration_compact_label: formatted,
  };
}

const submitAttendanceSchema = z.object({
  photoDataUrl: z.string().min(40, 'Foto bukti wajib diambil melalui kamera.'),
  capturedAt: z.string().optional(),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  accuracyMeters: z.number().finite().min(0),
  lateReason: z.string().trim().max(300, 'Keterangan keterlambatan maksimal 300 karakter.').optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

const photoIdSchema = z.string().regex(/^\d+$/, 'ID foto tidak valid.');

const ATTENDANCE_ERROR_STATUS: Record<string, number> = {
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
  PARTICIPANT_NOT_ACTIVE: 403,
  ABSENCE_LEAVE_CONFLICT: 409,
  ALREADY_CHECKED_IN: 409,
  ALREADY_CHECKED_OUT: 409,
  CHECKIN_REQUIRED: 409,
  CHECKIN_WINDOW_NOT_OPEN: 409,
  CHECKIN_WINDOW_CLOSED: 409,
  CHECKOUT_NOT_STARTED: 409,
  SESSION_ALREADY_CLOSED: 409,
  IDEMPOTENCY_CONFLICT: 409,
};

function handleAttendanceSubmission(action: 'check_in' | 'check_out'): RequestHandler {
  return async (request, response, next) => {
    const parsed = submitAttendanceSchema.safeParse(request.body);
    if (!parsed.success) {
      const flattened = parsed.error.flatten().fieldErrors;
      const firstMsg =
        flattened.photoDataUrl?.[0]
        ?? flattened.latitude?.[0]
        ?? flattened.longitude?.[0]
        ?? flattened.accuracyMeters?.[0]
        ?? flattened.lateReason?.[0]
        ?? 'Data presensi tidak valid.';
      response.status(400).json({ code: 'INVALID_ATTENDANCE_INPUT', message: firstMsg });
      return;
    }

    try {
      const headerKey = request.get('idempotency-key');
      const result = await submitParticipantAttendance({
        participantUserId: Number(request.session.userId),
        action,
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
      if (typeof error === 'object' && error !== null && 'code' in error) {
        const domainError = error as { code?: string; message?: string; isLate?: boolean; lateMinutes?: number; lateSeconds?: number };
        if (domainError.code && domainError.code in ATTENDANCE_ERROR_STATUS) {
          response.status(ATTENDANCE_ERROR_STATUS[domainError.code]!).json({
            code: domainError.code,
            message: domainError.message ?? 'Presensi gagal diproses.',
            isLate: domainError.isLate,
            lateMinutes: domainError.lateMinutes,
            lateSeconds: domainError.lateSeconds,
          });
          return;
        }
      }
      next(error);
    }
  };
}

export const pesertaPresensiOverviewController: RequestHandler = async (request, response, next) => {
  try {
    const participantUserId = Number(request.session.userId);
    const monthParam = typeof request.query.month === 'string' ? request.query.month : undefined;

    const [profile, todayState, missedCheckout, calendarData] = await Promise.all([
      PesertaPortalModel.getParticipantProfile(participantUserId),
      PesertaPortalModel.getTodayState(participantUserId),
      getParticipantEligibleMissedCheckout(participantUserId),
      PesertaPortalModel.getMonthlyCalendarAndHistory(participantUserId, monthParam),
    ]);

    if (!profile || !calendarData) {
      response.status(404).json({ code: 'PARTICIPANT_NOT_FOUND', message: 'Data peserta tidak ditemukan.' });
      return;
    }

    response.json({
      month: calendarData.month,
      today_date: todayState.work_date,
      participant: profile,
      today: attachLateDurationLabels(todayState),
      missedCheckout,
      summary: calendarData.summary,
      history: calendarData.history.map(attachLateDurationLabels),
    });
  } catch (error) {
    next(error);
  }
};

export const pesertaCheckInController = handleAttendanceSubmission('check_in');
export const pesertaCheckOutController = handleAttendanceSubmission('check_out');

export const pesertaOwnedPhotoController: RequestHandler = async (request, response, next) => {
  const idParsed = photoIdSchema.safeParse(request.params.photoId);
  if (!idParsed.success) {
    response.status(400).json({ code: 'INVALID_PHOTO_ID', message: 'ID foto tidak valid.' });
    return;
  }

  try {
    const photo = await PesertaPortalModel.getOwnedPhoto(Number(request.session.userId), Number(idParsed.data));
    if (!photo) {
      response.status(404).json({ code: 'PHOTO_NOT_FOUND', message: 'Bukti foto tidak ditemukan.' });
      return;
    }

    const buffer = await readPrivatePhoto(photo.private_storage_key);
    if (!buffer) {
      response.status(404).json({ code: 'PHOTO_FILE_MISSING', message: 'Berkas bukti foto tidak tersedia.' });
      return;
    }

    response.setHeader('Content-Type', photo.mime_type);
    response.setHeader('Cache-Control', 'private, no-store');
    response.send(buffer);
  } catch (error) {
    next(error);
  }
};
