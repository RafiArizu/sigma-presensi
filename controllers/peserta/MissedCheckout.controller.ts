import type { RequestHandler } from 'express';
import { z } from 'zod';
import {
  getParticipantEligibleMissedCheckout,
  submitParticipantMissedCheckout,
} from '../../services/MissedCheckout.service.js';

const missedCheckoutSchema = z.object({
  workDate: z.string().date().optional(),
  photoDataUrl: z.string().min(40, 'Foto bukti wajib diambil melalui kamera.'),
  capturedAt: z.string().optional(),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  accuracyMeters: z.number().finite().min(0).optional(),
});

const MISSED_CHECKOUT_ERROR_MAP: Record<string, string> = {
  PHOTO_REQUIRED: 'Foto bukti wajib diambil melalui kamera untuk presensi pulang susulan.',
  INVALID_PHOTO_FORMAT: 'Format foto tidak didukung. Ambil foto melalui kamera dengan format JPEG/PNG/WebP.',
  INVALID_PHOTO_SIZE: 'Ukuran foto melebihi batas atau berkas rusak.',
  INVALID_PHOTO_SIGNATURE: 'Isi berkas foto bukti tidak valid.',
  FACE_NOT_DETECTED: 'Pola wajah tidak terdeteksi pada foto. Arahkan wajah ke kamera lalu ambil ulang foto.',
  MULTIPLE_FACES_DETECTED: 'Terdeteksi lebih dari satu wajah pada foto. Pastikan hanya wajah Anda di dalam bingkai.',
  FACE_TOO_SMALL: 'Posisi wajah terlalu jauh atau kurang jelas. Dekatkan wajah ke kamera lalu ambil ulang foto.',
  FACE_DETECTOR_UNAVAILABLE: 'Layanan verifikasi deteksi wajah gagal memproses foto. Silakan ambil ulang foto.',
  LOCATION_ACCURACY_UNACCEPTABLE: 'Akurasi lokasi perangkat terlalu rendah. Aktifkan GPS presisi tinggi dan coba lagi.',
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
    const flattened = parsed.error.flatten().fieldErrors;
    const message = flattened.photoDataUrl?.[0]
      ?? flattened.latitude?.[0]
      ?? flattened.longitude?.[0]
      ?? flattened.accuracyMeters?.[0]
      ?? 'Data presensi pulang tertinggal tidak valid.';
    response.status(400).json({
      code: flattened.photoDataUrl ? 'PHOTO_REQUIRED' : 'INVALID_MISSED_CHECKOUT_INPUT',
      message,
      details: flattened,
    });
    return;
  }

  try {
    const participantUserId = Number(request.session.userId);
    const result = await submitParticipantMissedCheckout({
      participantUserId,
      workDate: parsed.data.workDate,
      photoDataUrl: parsed.data.photoDataUrl,
      capturedAt: parsed.data.capturedAt,
      latitude: parsed.data.latitude ?? null,
      longitude: parsed.data.longitude ?? null,
      accuracyMeters: parsed.data.accuracyMeters,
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
      const statusCode = code === 'FACE_DETECTOR_UNAVAILABLE' ? 503 : 400;
      response.status(statusCode).json({ code, message: MISSED_CHECKOUT_ERROR_MAP[code] });
      return;
    }
    next(error);
  }
};
