import type { RequestHandler } from 'express';
import { z } from 'zod';
import { readPrivateDocument } from '../../adapters/privateDocumentStorage.js';
import { StaffLeaveModel } from '../../models/StaffLeaveModel.js';
import { listStaffLeaveRequests, updateStaffLeaveRequest } from '../../services/StaffLeave.service.js';

const leaveIdSchema = z.string().regex(/^\d+$/, 'ID pengajuan izin tidak valid.');

const updateStaffLeaveSchema = z.object({
  status: z.enum(['Menunggu', 'Disetujui', 'Ditolak'], {
    message: 'Status pengajuan harus Menunggu, Disetujui, atau Ditolak.',
  }),
  rejectionReason: z.string().trim().max(500, 'Alasan penolakan maksimal 500 karakter.').optional(),
}).superRefine((value, context) => {
  if (value.status === 'Ditolak' && (!value.rejectionReason || value.rejectionReason.trim().length === 0)) {
    context.addIssue({
      code: 'custom',
      path: ['rejectionReason'],
      message: 'Alasan penolakan wajib diisi saat menolak pengajuan izin.',
    });
  }
});

function firstValidationError(error: z.ZodError): string {
  const flattened = error.flatten().fieldErrors as Record<string, string[] | undefined>;
  return flattened.status?.[0] ?? flattened.rejectionReason?.[0] ?? 'Data pembaruan pengajuan izin tidak valid.';
}

export const staffLeaveListController: RequestHandler = async (_request, response, next) => {
  try {
    const requests = await listStaffLeaveRequests();
    response.json({ requests });
  } catch (error) {
    next(error);
  }
};

export const staffLeaveDocumentController: RequestHandler = async (request, response, next) => {
  const idParsed = leaveIdSchema.safeParse(request.params.id);
  if (!idParsed.success) {
    response.status(400).json({ code: 'INVALID_LEAVE_ID', message: 'ID pengajuan izin tidak valid.' });
    return;
  }

  try {
    const doc = await StaffLeaveModel.findManagedLeaveDocument(Number(idParsed.data));
    if (!doc) {
      response.status(404).json({ code: 'DOCUMENT_NOT_FOUND', message: 'Bukti lampiran izin tidak ditemukan.' });
      return;
    }

    const buffer = await readPrivateDocument(doc.private_storage_key);
    if (!buffer) {
      response.status(404).json({ code: 'DOCUMENT_FILE_MISSING', message: 'Berkas lampiran izin tidak tersedia.' });
      return;
    }

    response.setHeader('Content-Type', doc.mime_type);
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.send(buffer);
  } catch (error) {
    next(error);
  }
};

export const staffLeaveUpdateController: RequestHandler = async (request, response, next) => {
  const idParsed = leaveIdSchema.safeParse(request.params.id);
  if (!idParsed.success) {
    response.status(400).json({ code: 'INVALID_LEAVE_ID', message: 'ID pengajuan izin tidak valid.' });
    return;
  }

  const parsed = updateStaffLeaveSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({
      code: 'INVALID_LEAVE_UPDATE',
      message: firstValidationError(parsed.error),
      details: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  try {
    const updated = await updateStaffLeaveRequest({
      staffUserId: Number(request.session.userId),
      leaveId: Number(idParsed.data),
      status: parsed.data.status,
      rejectionReason: parsed.data.rejectionReason,
    });

    if (!updated) {
      response.status(404).json({ code: 'LEAVE_REQUEST_NOT_FOUND', message: 'Pengajuan izin tidak ditemukan.' });
      return;
    }

    response.json({ request: updated });
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code?: string }).code
      : undefined;
    if (code === 'REJECTION_REASON_REQUIRED') {
      response.status(400).json({
        code,
        message: 'Alasan penolakan wajib diisi saat menolak pengajuan izin.',
      });
      return;
    }
    if (code === 'LEAVE_VERSION_CONFLICT') {
      response.status(409).json({
        code,
        message: 'Pengajuan izin baru saja berubah. Muat ulang halaman.',
      });
      return;
    }
    next(error);
  }
};
