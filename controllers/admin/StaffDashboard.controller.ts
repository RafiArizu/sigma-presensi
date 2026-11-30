import type { RequestHandler } from 'express';
import { z } from 'zod';
import { StaffDashboardModel } from '../../models/StaffDashboardModel.js';
import { updateParticipantTodayAttendance } from '../../services/StaffTodayAttendance.service.js';

const participantIdSchema = z.string().regex(/^\d+$/, 'ID peserta tidak valid');

const updateTodayAttendanceSchema = z.object({
  attendanceMode: z.enum(['check_in', 'check_out']).default('check_in'),
  workDate: z.string().date().optional(),
  status: z.enum(['hadir', 'hadir_telat', 'izin', 'tidak_hadir']).optional(),
  lateMinutes: z.coerce.number().int('Menit telat harus bilangan bulat').min(1).max(720).optional(),
  reason: z.string().trim().max(300, 'Keterangan maksimal 300 karakter').optional(),
  leaveType: z.enum(['Izin', 'Sakit', 'Cuti']).optional(),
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

export const staffDashboardStatsController: RequestHandler = async (request, response, next) => {
  try {
    response.json(await StaffDashboardModel.getStats(String(request.session.userId)));
  } catch (error) {
    next(error);
  }
};

export const staffTodayAttendanceUpdateController: RequestHandler = async (request, response, next) => {
  const id = participantIdSchema.safeParse(request.params.participantUserId);
  if (!id.success) {
    response.status(400).json({ code: 'INVALID_PARTICIPANT_ID', message: 'ID peserta tidak valid' });
    return;
  }

  const parsed = updateTodayAttendanceSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      code: 'INVALID_ATTENDANCE_UPDATE',
      message: firstValidationError(parsed.error),
      details: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  try {
    const updated = await updateParticipantTodayAttendance({
      staffUserId: String(request.session.userId),
      participantUserId: Number(id.data),
      ...parsed.data,
    });

    if (!updated) {
      response.status(404).json({ code: 'PARTICIPANT_NOT_FOUND', message: 'Peserta aktif hari ini tidak ditemukan' });
      return;
    }

    response.json({ attendance: updated });
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? (error as { code?: string }).code : undefined;
    if (code === 'LATE_REASON_REQUIRED') {
      response.status(400).json({ code, message: 'Keterangan keterlambatan wajib diisi saat status Hadir (Telat).' });
      return;
    }
    if (code === 'INVALID_LATE_MINUTES') {
      response.status(400).json({ code, message: 'Menit keterlambatan harus antara 1 sampai 720 menit.' });
      return;
    }
    if (code === 'ACTIVE_SHIFT_REQUIRED') {
      response.status(400).json({ code, message: 'Aktifkan 1 shift terlebih dahulu di menu Jadwal dan Lokasi.' });
      return;
    }
    if (code === 'CHECKIN_REQUIRED_FOR_CHECKOUT') {
      response.status(400).json({ code, message: 'Peserta belum tercatat masuk hari ini. Catat Presensi Masuk terlebih dahulu.' });
      return;
    }
    if (code === 'INVALID_CHECKOUT_LOCATION') {
      response.status(400).json({ code, message: 'Lokasi absen pulang wajib dipilih (Di Kantor atau Di Luar Kantor).' });
      return;
    }
    if (code === 'INVALID_ATTENDANCE_UPDATE') {
      response.status(400).json({ code, message: 'Pembaruan tanggal sebelumnya hanya diizinkan untuk presensi pulang susulan H+1.' });
      return;
    }
    if (code === 'CHECKIN_REQUIRED' || code === 'ALREADY_CHECKED_OUT' || code === 'H_PLUS_1_WINDOW_EXPIRED' || code === 'NOT_H_PLUS_1' || code === 'H_PLUS_1_LEAVE_CONFLICT') {
      const message = error instanceof Error && error.message && error.message !== code
        ? error.message
        : 'Presensi pulang susulan hanya berlaku untuk tanggal H+1 yang sudah presensi masuk.';
      response.status(400).json({ code, message });
      return;
    }
    next(error);
  }
};
