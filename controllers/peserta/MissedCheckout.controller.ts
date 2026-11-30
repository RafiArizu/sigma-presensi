import type { RequestHandler } from 'express';
import { z } from 'zod';
import {
  getParticipantEligibleMissedCheckout,
  submitParticipantMissedCheckout,
} from '../../services/MissedCheckout.service.js';

const missedCheckoutSchema = z.object({
  workDate: z.string().date().optional(),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
});

const MISSED_CHECKOUT_ERROR_MAP: Record<string, string> = {
  ALREADY_CHECKED_OUT: 'Presensi pulang untuk tanggal tersebut sudah tercatat.',
  CHECKIN_REQUIRED: 'Presensi pulang tertinggal tidak dapat dilakukan karena belum ada presensi masuk.',
  NOT_H_PLUS_1: 'Presensi pulang hari berjalan tidak menggunakan endpoint susulan H+1.',
  H_PLUS_1_WINDOW_EXPIRED: 'Batas waktu presensi pulang tertinggal (H+1) sudah berakhir.',
  H_PLUS_1_LEAVE_CONFLICT: 'Tanggal tersebut memiliki pengajuan izin yang telah disetujui.',
  LOCATION_COORDINATES_REQUIRED: 'Lokasi GPS wajib aktif di dalam radius kantor untuk presensi pulang.',
  OUTSIDE_OFFICE_RADIUS: 'Presensi pulang wajib berada di dalam radius lokasi kantor.',
};

export const pesertaMissedCheckoutStatusController: RequestHandler = async (request, response, next) => {
  try {
    const participantUserId = Number(request.session.userId);
    const candidate = await getParticipantEligibleMissedCheckout(participantUserId);
    response.json({ missedCheckout: candidate });
  } catch (error) {
    next(error);
  }
};

export const pesertaMissedCheckoutSubmitController: RequestHandler = async (request, response, next) => {
  const parsed = missedCheckoutSchema.safeParse(request.body ?? {});
  if (!parsed.success) {
    response.status(400).json({
      code: 'INVALID_MISSED_CHECKOUT_INPUT',
      message: 'Data presensi pulang tertinggal tidak valid.',
      details: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  try {
    const participantUserId = Number(request.session.userId);
    const result = await submitParticipantMissedCheckout({
      participantUserId,
      workDate: parsed.data.workDate,
      latitude: parsed.data.latitude ?? null,
      longitude: parsed.data.longitude ?? null,
      actorUserId: participantUserId,
      authorityScope: 'peserta',
    });

    if (!result) {
      response.status(404).json({ code: 'PARTICIPANT_NOT_ACTIVE', message: 'Akun atau penempatan peserta tidak aktif.' });
      return;
    }

    response.json({ attendance: result });
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code?: string }).code
      : undefined;
    if (code && code in MISSED_CHECKOUT_ERROR_MAP) {
      response.status(400).json({ code, message: MISSED_CHECKOUT_ERROR_MAP[code] });
      return;
    }
    next(error);
  }
};
