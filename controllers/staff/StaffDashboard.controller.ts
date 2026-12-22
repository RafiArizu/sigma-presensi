import type { RequestHandler } from 'express';
import { z } from 'zod';
import { readPrivatePhoto } from '../../adapters/privatePhotoStorage.js';
import { StaffDashboardModel } from '../../models/StaffDashboardModel.js';
import { updateParticipantTodayAttendance } from '../../services/StaffTodayAttendance.service.js';
import { attachLateDurationLabels } from '../peserta/PesertaAttendance.controller.js';

const participantIdSchema = z.string().regex(/^\d+$/, 'ID peserta tidak valid');
const photoIdSchema = z.string().regex(/^\d+$/, 'ID foto tidak valid');
const isoDateQuerySchema = z.string().date('Format tanggal harus YYYY-MM-DD.');

const updateTodayAttendanceSchema = z.object({
  attendanceMode: z.enum(['check_in', 'check_out']).default('check_in'),
  workDate: z.string().date().optional(),
  status: z.enum(['hadir', 'hadir_telat', 'izin', 'tidak_hadir']).optional(),
  lateMinutes: z.coerce.number().int('Menit telat harus bilangan bulat').min(1).max(180, 'Durasi telat maksimal 3 jam.').optional(),
  reason: z.string().trim().max(300, 'Keterangan maksimal 300 karakter').optional(),
  leaveType: z.enum(['Izin', 'Sakit']).optional(),
  checkoutLocation: z.enum(['in_office', 'outside_office']).optional(),
}).superRefine((value, context) => {
  if (value.attendanceMode === 'check_in') {
    if (!value.status) {
      context.addIssue({ code: 'custom', path: ['status'], message: 'Status presensi masuk wajib dipilih.' });
      return;
    }
    if (value.status === 'hadir_telat') {
      if (!value.lateMinutes || value.lateMinutes < 1) {
        context.addIssue({ code: 'custom', path: ['lateMinutes'], message: 'Menit keterlambatan wajib diisi (minimal 1 menit).' });
      }
      if (!value.reason || value.reason.trim().length === 0) {
        context.addIssue({ code: 'custom', path: ['reason'], message: 'Keterangan keterlambatan wajib diisi saat status Hadir (Telat).' });
      }
    }
  } else if (!value.checkoutLocation) {
    context.addIssue({ code: 'custom', path: ['checkoutLocation'], message: 'Lokasi absen pulang wajib dipilih.' });
  }
});

function firstValidationError(error: z.ZodError): string {
  const flattened = error.flatten().fieldErrors as Record<string, string[] | undefined>;
  for (const key of ['attendanceMode', 'workDate', 'checkoutLocation', 'lateMinutes', 'reason', 'status', 'leaveType']) {
    if (flattened[key]?.[0]) return flattened[key]![0];
  }
  return 'Data pembaruan presensi tidak valid';
}

export const staffDashboardStatsController: RequestHandler = async (req, res, next) => {
  const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : '';
  let targetDate: string | undefined;

  if (rawDate.length > 0) {
    const parsedDate = isoDateQuerySchema.safeParse(rawDate);
    if (!parsedDate.success) {
      res.status(400).json({ code: 'INVALID_DATE_QUERY', message: 'Format tanggal rekap harus YYYY-MM-DD.' });
      return;
    }
    targetDate = parsedDate.data;
  }

  try {
    const stats = await StaffDashboardModel.getStats(String(req.session.userId), targetDate);
    res.json({
      ...stats,
      todayParticipants: stats.todayParticipants.map(attachLateDurationLabels),
    });
  } catch (error) {
    next(error);
  }
};

export const showAttendancePhotoController: RequestHandler = async (req, res, next) => {
  const idParsed = photoIdSchema.safeParse(req.params.photoId);
  if (!idParsed.success) {
    res.status(400).json({ code: 'INVALID_PHOTO_ID', message: 'ID foto tidak valid.' });
    return;
  }

  try {
    const photo = await StaffDashboardModel.findManagedAttendancePhoto(Number(idParsed.data));
    if (!photo) {
      res.status(404).json({ code: 'PHOTO_NOT_FOUND', message: 'Bukti foto presensi tidak ditemukan.' });
      return;
    }

    const file_photo = await readPrivatePhoto(photo.private_storage_key);
    if (!file_photo) {
      res.status(404).json({ code: 'PHOTO_FILE_MISSING', message: 'Berkas foto presensi tidak tersedia.' });
      return;
    }

    res.setHeader('Content-Type', photo.mime_type);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(file_photo);
  } catch (error) {
    next(error);
  }
};

export const staffTodayAttendanceUpdateController: RequestHandler = async (req, res, next) => {

  const id = participantIdSchema.safeParse(req.params.participantUserId);
  if (!id.success) {
    res.status(400).json({ code: 'INVALID_PARTICIPANT_ID', message: 'ID peserta tidak valid' });
    return;
  }

  const parsed = updateTodayAttendanceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      code: 'INVALID_ATTENDANCE_UPDATE',
      message: firstValidationError(parsed.error),
      details: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  try {
    const updated = await updateParticipantTodayAttendance({
      staffUserId: String(req.session.userId),
      participantUserId: Number(id.data),
      ...parsed.data,
    });

    if (!updated) {
      res.status(404).json({ code: 'PARTICIPANT_NOT_FOUND', message: 'Peserta aktif hari ini tidak ditemukan' });
      return;
    }

    res.json({ attendance: updated });

  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? (error as { code?: string }).code : undefined;
    if (code === 'LATE_REASON_REQUIRED') {
      res.status(400).json({ code, message: 'Keterangan keterlambatan wajib diisi saat status Hadir (Telat).' });
      return;
    }
    if (code === 'INVALID_LATE_MINUTES') {
      res.status(400).json({ code, message: 'Menit keterlambatan harus antara 1 sampai 180 menit (maksimal 3 jam).' });
      return;
    }
    if (code === 'ACTIVE_SHIFT_REQUIRED') {
      res.status(400).json({ code, message: 'Aktifkan 1 shift terlebih dahulu di menu Jadwal dan Lokasi.' });
      return;
    }
    if (code === 'CHECKIN_REQUIRED_FOR_CHECKOUT') {
      res.status(400).json({ code, message: 'Peserta belum tercatat masuk hari ini. Catat Presensi Masuk terlebih dahulu.' });
      return;
    }
    if (code === 'INVALID_CHECKOUT_LOCATION') {
      res.status(400).json({ code, message: 'Lokasi absen pulang wajib dipilih (Di Kantor atau Di Luar Kantor).' });
      return;
    }
    if (code === 'FUTURE_DATE_NOT_ALLOWED') {
      res.status(400).json({ code, message: 'Tidak dapat mengelola presensi untuk tanggal yang akan datang.' });
      return;
    }
    if (code === 'INVALID_ATTENDANCE_UPDATE') {
      res.status(400).json({ code, message: 'Data pembaruan presensi tidak valid.' });
      return;
    }
    if (code === 'CHECKIN_REQUIRED' || code === 'ALREADY_CHECKED_OUT' || code === 'H_PLUS_1_WINDOW_EXPIRED' || code === 'NOT_H_PLUS_1' || code === 'H_PLUS_1_LEAVE_CONFLICT') {
      const message = error instanceof Error && error.message && error.message !== code
        ? error.message
        : 'Presensi pulang susulan hanya berlaku untuk tanggal H+1 yang sudah presensi masuk.';
      res.status(400).json({ code, message });
      return;
    }
    next(error);
  }
};
