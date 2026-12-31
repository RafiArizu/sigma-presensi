import type { RequestHandler } from 'express';
import { z } from 'zod';
import { readPrivateDocument } from '../../adapters/privateDocumentStorage.js';
import { PesertaPortalModel } from '../../models/PesertaPortalModel.js';
import { StaffScheduleModel } from '../../models/StaffScheduleModel.js';
import { attachLateDurationLabels, formatLateDurationSeconds } from './PesertaAttendance.controller.js';
import {
  cancelParticipantLeaveRequest,
  changeParticipantPassword,
  createParticipantLeaveRequest,
  updateParticipantLeaveRequest,
  updateParticipantProfile,
} from '../../services/PesertaLeave.service.js';
import { listParticipantNotifications } from '../../services/Notifications.service.js';

const createLeaveSchema = z.object({
  type: z.enum(['Izin', 'Sakit'], { message: 'Jenis pengajuan harus Izin atau Sakit.' }),
  startDate: z.string().date('Tanggal mulai izin tidak valid.').optional(),
  endDate: z.string().date('Tanggal selesai izin tidak valid.').optional(),
  reason: z.string().trim().min(5, 'Alasan izin minimal 5 karakter.').max(500, 'Alasan izin maksimal 500 karakter.'),
  attachmentDataUrl: z.string().min(20, 'Berkas bukti tidak valid.').optional(),
});

const updateLeaveSchema = z.object({
  type: z.enum(['Izin', 'Sakit'], { message: 'Jenis pengajuan harus Izin atau Sakit.' }),
  reason: z.string().trim().min(5, 'Alasan izin minimal 5 karakter.').max(500, 'Alasan izin maksimal 500 karakter.'),
  attachmentDataUrl: z.string().min(20, 'Berkas bukti tidak valid.').optional(),
  removeAttachment: z.boolean().optional(),
});

const leaveIdSchema = z.string().regex(/^\d+$/, 'ID pengajuan izin tidak valid.');

const updateProfileSchema = z.object({
  accountName: z
    .string()
    .trim()
    .min(2, 'Nama akun minimal 2 karakter.')
    .max(150, 'Nama akun maksimal 150 karakter.')
    .optional(),
  phone: z.string().trim().min(8, 'Nomor telepon minimal 8 digit.').max(32, 'Nomor telepon maksimal 32 karakter.'),
  email: z.string().trim().email('Format email tidak valid.').max(254, 'Email maksimal 254 karakter.').optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().max(128).optional(),
  newPassword: z
    .string()
    .min(8, 'Password baru minimal 8 karakter.')
    .max(128, 'Password baru maksimal 128 karakter.')
    .refine((value) => /\d/.test(value) && /[^A-Za-z0-9\s]/.test(value), {
      message: 'Password baru wajib kombinasi angka dan karakter unik (seperti *, #, !, @).',
    }),
  confirmPassword: z.string().min(1, 'Konfirmasi password wajib diisi.').max(128),
}).refine((value) => value.newPassword === value.confirmPassword, {
  message: 'Konfirmasi password tidak cocok dengan password baru.',
  path: ['confirmPassword'],
});

const KNOWN_ERROR_STATUS: Record<string, number> = {
  INVALID_LEAVE_DATE_RANGE: 400,
  INVALID_DOCUMENT_FORMAT: 400,
  INVALID_DOCUMENT_SIZE: 400,
  INVALID_DOCUMENT_SIGNATURE: 400,
  PARTICIPANT_NOT_ACTIVE: 403,
  LEAVE_OUTSIDE_PLACEMENT_PERIOD: 400,
  OVERLAPPING_LEAVE_REQUEST: 409,
  ATTENDANCE_CONFLICT: 409,
  LEAVE_NOT_CANCELLABLE: 409,
  LEAVE_NOT_EDITABLE: 409,
  LEAVE_VERSION_CONFLICT: 409,
  INVALID_PHONE: 400,
  INVALID_EMAIL: 400,
  EMAIL_ALREADY_USED: 409,
  INVALID_ACCOUNT_NAME: 400,
  INVALID_CURRENT_PASSWORD: 400,
  WEAK_PASSWORD: 400,
  SAME_PASSWORD: 400,
};

function handleDomainError(error: unknown, response: Parameters<RequestHandler>[1], next: Parameters<RequestHandler>[2]) {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const { code, message } = error as { code?: string; message?: string };
    if (code && code in KNOWN_ERROR_STATUS) {
      response.status(KNOWN_ERROR_STATUS[code]!).json({ code, message: message ?? 'Permintaan tidak dapat diproses.' });
      return;
    }
  }
  next(error);
}

export const pesertaDashboardController: RequestHandler = async (request, response, next) => {
  try {
    const participantUserId = Number(request.session.userId);
    const monthParam = typeof request.query.month === 'string' ? request.query.month : undefined;
    const dashboard = await PesertaPortalModel.getDashboardData(participantUserId, monthParam);
    if (!dashboard) {
      response.status(404).json({ code: 'PARTICIPANT_NOT_FOUND', message: 'Data peserta tidak ditemukan.' });
      return;
    }

    let currentLateMinutes = 0;
    let currentLateSeconds = 0;
    const activeShift = dashboard.today.active_shift;
    if (dashboard.today.status === 'Belum Presensi' && dashboard.today.is_open_today && activeShift) {
      const normalizedStart = activeShift.start_shift.length === 5
        ? `${activeShift.start_shift}:00`
        : activeShift.start_shift.slice(0, 8);
      const startMs = new Date(`${dashboard.today.work_date}T${normalizedStart}+07:00`).getTime();
      const deadlineMs = startMs + activeShift.late_tolerance_minutes * 60_000;
      const nowMs = Date.now();
      if (!Number.isNaN(deadlineMs) && nowMs > deadlineMs) {
        currentLateSeconds = Math.max(1, Math.floor((nowMs - startMs) / 1000));
        currentLateMinutes = Math.max(1, Math.floor((nowMs - startMs) / 60_000));
      }
    }

    response.json({
      ...dashboard,
      today: {
        ...attachLateDurationLabels(dashboard.today),
        current_late_minutes: currentLateMinutes,
        current_late_seconds: currentLateSeconds,
        current_late_duration_label: formatLateDurationSeconds(currentLateSeconds),
      },
      days: dashboard.days.map(attachLateDurationLabels),
    });
  } catch (error) {
    next(error);
  }
};

export const pesertaLeaveListController: RequestHandler = async (request, response, next) => {
  try {
    const participantUserId = Number(request.session.userId);
    const [profile, requests, hasAttendanceToday] = await Promise.all([
      PesertaPortalModel.getParticipantProfile(participantUserId),
      PesertaPortalModel.listLeaveRequests(participantUserId),
      PesertaPortalModel.hasAttendanceToday(participantUserId),
    ]);
    if (!profile) {
      response.status(404).json({ code: 'PARTICIPANT_NOT_FOUND', message: 'Data peserta tidak ditemukan.' });
      return;
    }
    response.json({
      placementPeriod: { startDate: profile.mulai_prakerin, endDate: profile.selesai_prakerin },
      hasAttendanceToday,
      requests,
    });
  } catch (error) {
    next(error);
  }
};

export const pesertaLeaveCreateController: RequestHandler = async (request, response, next) => {
  const parsed = createLeaveSchema.safeParse(request.body);
  if (!parsed.success) {
    const flattened = parsed.error.flatten().fieldErrors;
    const firstMsg =
      flattened.type?.[0]
      ?? flattened.startDate?.[0]
      ?? flattened.endDate?.[0]
      ?? flattened.attachmentDataUrl?.[0]
      ?? flattened.reason?.[0]
      ?? 'Data pengajuan izin tidak valid.';
    response.status(400).json({ code: 'INVALID_LEAVE_INPUT', message: firstMsg });
    return;
  }

  try {
    const created = await createParticipantLeaveRequest({
      participantUserId: Number(request.session.userId),
      ...parsed.data,
    });
    response.status(201).json({ request: created });
  } catch (error) {
    handleDomainError(error, response, next);
  }
};

export const pesertaOwnedLeaveDocumentController: RequestHandler = async (request, response, next) => {
  const idParsed = leaveIdSchema.safeParse(request.params.id);
  if (!idParsed.success) {
    response.status(400).json({ code: 'INVALID_LEAVE_ID', message: 'ID pengajuan izin tidak valid.' });
    return;
  }

  try {
    const doc = await PesertaPortalModel.getOwnedLeaveDocument(Number(request.session.userId), Number(idParsed.data));
    if (!doc) {
      response.status(404).json({ code: 'DOCUMENT_NOT_FOUND', message: 'Bukti lampiran tidak ditemukan.' });
      return;
    }

    const buffer = await readPrivateDocument(doc.private_storage_key);
    if (!buffer) {
      response.status(404).json({ code: 'DOCUMENT_FILE_MISSING', message: 'Berkas bukti tidak tersedia.' });
      return;
    }

    response.setHeader('Content-Type', doc.mime_type);
    response.setHeader('Cache-Control', 'private, no-store');
    response.send(buffer);
  } catch (error) {
    next(error);
  }
};

export const pesertaLeaveCancelController: RequestHandler = async (request, response, next) => {
  const idParsed = leaveIdSchema.safeParse(request.params.id);
  if (!idParsed.success) {
    response.status(400).json({ code: 'INVALID_LEAVE_ID', message: 'ID pengajuan izin tidak valid.' });
    return;
  }

  try {
    const result = await cancelParticipantLeaveRequest({
      participantUserId: Number(request.session.userId),
      leaveId: Number(idParsed.data),
    });
    if (!result) {
      response.status(404).json({ code: 'LEAVE_NOT_FOUND', message: 'Pengajuan izin tidak ditemukan.' });
      return;
    }
    response.json(result);
  } catch (error) {
    handleDomainError(error, response, next);
  }
};

export const pesertaLeaveUpdateController: RequestHandler = async (request, response, next) => {
  const idParsed = leaveIdSchema.safeParse(request.params.id);
  if (!idParsed.success) {
    response.status(400).json({ code: 'INVALID_LEAVE_ID', message: 'ID pengajuan izin tidak valid.' });
    return;
  }

  const parsed = updateLeaveSchema.safeParse(request.body);
  if (!parsed.success) {
    const flattened = parsed.error.flatten().fieldErrors as Record<string, string[] | undefined>;
    const firstMsg =
      flattened.type?.[0]
      ?? flattened.attachmentDataUrl?.[0]
      ?? flattened.reason?.[0]
      ?? 'Data pembaruan pengajuan izin tidak valid.';
    response.status(400).json({ code: 'INVALID_LEAVE_INPUT', message: firstMsg });
    return;
  }

  try {
    const updated = await updateParticipantLeaveRequest({
      participantUserId: Number(request.session.userId),
      leaveId: Number(idParsed.data),
      ...parsed.data,
    });
    if (!updated) {
      response.status(404).json({ code: 'LEAVE_NOT_FOUND', message: 'Pengajuan izin tidak ditemukan.' });
      return;
    }
    response.json({ request: updated });
  } catch (error) {
    handleDomainError(error, response, next);
  }
};

export const pesertaProfileGetController: RequestHandler = async (request, response, next) => {
  try {
    const participantUserId = Number(request.session.userId);
    const [profile, activeShift] = await Promise.all([
      PesertaPortalModel.getParticipantProfile(participantUserId),
      StaffScheduleModel.findActiveShift(),
    ]);
    if (!profile) {
      response.status(404).json({ code: 'PARTICIPANT_NOT_FOUND', message: 'Profil peserta tidak ditemukan.' });
      return;
    }
    response.json({ profile, activeShift });
  } catch (error) {
    next(error);
  }
};

export const pesertaScheduleController: RequestHandler = async (request, response, next) => {
  try {
    const participantUserId = Number(request.session.userId);
    const data = await PesertaPortalModel.getParticipantSchedules(participantUserId);
    if (!data) {
      response.status(404).json({ code: 'PARTICIPANT_NOT_FOUND', message: 'Data peserta tidak ditemukan.' });
      return;
    }
    response.json(data);
  } catch (error) {
    next(error);
  }
};

export const pesertaProfileUpdateController: RequestHandler = async (request, response, next) => {
  const parsed = updateProfileSchema.safeParse(request.body);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    if (fieldErrors.accountName?.[0]) {
      response.status(400).json({
        code: 'INVALID_ACCOUNT_NAME',
        message: fieldErrors.accountName[0],
      });
      return;
    }
    if (fieldErrors.phone?.[0]) {
      response.status(400).json({
        code: 'INVALID_PHONE_INPUT',
        message: fieldErrors.phone[0],
      });
      return;
    }
    response.status(400).json({
      code: 'INVALID_EMAIL_INPUT',
      message: fieldErrors.email?.[0] ?? 'Data profil tidak valid.',
    });
    return;
  }

  try {
    const result = await updateParticipantProfile({
      participantUserId: Number(request.session.userId),
      ...(parsed.data.accountName !== undefined ? { accountName: parsed.data.accountName } : {}),
      phone: parsed.data.phone,
      email: parsed.data.email,
    });
    if (!result) {
      response.status(404).json({ code: 'PARTICIPANT_NOT_FOUND', message: 'Profil peserta tidak ditemukan.' });
      return;
    }
    response.json(result);
  } catch (error) {
    handleDomainError(error, response, next);
  }
};

export const pesertaPasswordChangeController: RequestHandler = async (request, response, next) => {
  const parsed = changePasswordSchema.safeParse(request.body);
  if (!parsed.success) {
    const flattened = parsed.error.flatten().fieldErrors;
    const firstMsg = flattened.currentPassword?.[0] ?? flattened.newPassword?.[0] ?? flattened.confirmPassword?.[0] ?? 'Input password tidak valid.';
    response.status(400).json({ code: 'INVALID_PASSWORD_INPUT', message: firstMsg });
    return;
  }

  try {
    const userId = request.session.userId;
    const role = request.session.role ?? 'peserta';
    const result = await changeParticipantPassword({
      participantUserId: Number(userId),
      ...(parsed.data.currentPassword && parsed.data.currentPassword.length > 0
        ? { currentPassword: parsed.data.currentPassword }
        : {}),
      newPassword: parsed.data.newPassword,
      ...(typeof request.sessionID === 'string' ? { currentSessionId: request.sessionID } : {}),
    });
    if (!result) {
      response.status(404).json({ code: 'PARTICIPANT_NOT_FOUND', message: 'Akun peserta tidak ditemukan.' });
      return;
    }

    if (typeof request.session.regenerate === 'function') {
      request.session.regenerate((regenError) => {
        if (regenError) {
          next(regenError);
          return;
        }
        request.session.userId = userId;
        request.session.role = role;
        response.json(result);
      });
      return;
    }

    response.json(result);
  } catch (error) {
    handleDomainError(error, response, next);
  }
};

export const pesertaNotificationsController: RequestHandler = async (request, response, next) => {
  try {
    const payload = await listParticipantNotifications(Number(request.session.userId));
    response.json(payload);
  } catch (error) {
    next(error);
  }
};
