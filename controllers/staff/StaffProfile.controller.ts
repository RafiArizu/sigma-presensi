import type { RequestHandler } from 'express';
import { z } from 'zod';
import {
  changeStaffPassword,
  getStaffProfile,
  updateStaffProfile,
} from '../../services/StaffProfile.service.js';

const updateStaffProfileSchema = z.object({
  accountName: z.string().trim().min(2, 'Nama akun minimal 2 karakter.').max(150, 'Nama akun maksimal 150 karakter.').optional(),
  email: z.string().trim().min(1, 'Email wajib diisi.').email('Format email tidak valid.').max(254, 'Email maksimal 254 karakter.').optional(),
  phone: z.string().trim().max(32, 'Nomor telepon maksimal 32 karakter.').optional().nullable().or(z.literal('')),
}).refine((value) => (
  value.accountName !== undefined
  || value.email !== undefined
  || value.phone !== undefined
), {
  message: 'Minimal satu field profil harus diisi.',
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Password saat ini wajib diisi.').max(128),
  newPassword: z
    .string()
    .min(8, 'Password baru minimal 8 karakter.')
    .max(128, 'Password baru maksimal 128 karakter.')
    .refine((value) => /\d/.test(value) && /[^A-Za-z0-9\s]/.test(value), {
      message: 'Password baru harus mengandung kombinasi angka dan simbol (contoh: !, @, #, *).',
    }),
  confirmPassword: z.string().min(1, 'Konfirmasi password wajib diisi.').max(128),
}).refine((value) => value.newPassword === value.confirmPassword, {
  message: 'Konfirmasi password tidak cocok dengan password baru.',
  path: ['confirmPassword'],
});

const KNOWN_ERROR_STATUS: Record<string, number> = {
  INVALID_PHONE: 400,
  INVALID_EMAIL: 400,
  INVALID_ACCOUNT_NAME: 400,
  STAFF_EMAIL_EXISTS: 409,
  INVALID_CURRENT_PASSWORD: 400,
  SAME_PASSWORD: 400,
};

function handleProfileError(
  error: unknown,
  response: Parameters<RequestHandler>[1],
  next: Parameters<RequestHandler>[2],
) {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const { code, message } = error as { code?: string; message?: string };
    if (code && code in KNOWN_ERROR_STATUS) {
      response.status(KNOWN_ERROR_STATUS[code]!).json({ code, message: message ?? 'Permintaan tidak dapat diproses.' });
      return;
    }
  }
  next(error);
}

export const staffProfileGetController: RequestHandler = async (req, res, next) => {
  try {
    const profile = await getStaffProfile(Number(req.session.userId));
    if (!profile) {
      res.status(404).json({ code: 'STAFF_NOT_FOUND', message: 'Profil staff presensi tidak ditemukan.' });
      return;
    }
    res.json({ profile });
  } catch (error) {
    next(error);
  }
};

export const staffProfileUpdateController: RequestHandler = async (req, res, next) => {
  const parsed = updateStaffProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    const fields = parsed.error.flatten().fieldErrors;
    const firstMessage =
      fields.accountName?.[0]
      ?? fields.email?.[0]
      ?? fields.phone?.[0]
      ?? 'Data profil staff tidak valid.';
    res.status(400).json({ code: 'INVALID_STAFF_PROFILE_INPUT', message: firstMessage });
    return;
  }

  try {
    const profile = await updateStaffProfile({
      staffUserId: Number(req.session.userId),
      ...(parsed.data.accountName !== undefined ? { accountName: parsed.data.accountName } : {}),
      ...(parsed.data.email !== undefined ? { email: parsed.data.email } : {}),
      ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone } : {}),
    });
    if (!profile) {
      res.status(404).json({ code: 'STAFF_NOT_FOUND', message: 'Profil staff presensi tidak ditemukan.' });
      return;
    }
    res.json({ profile });
  } catch (error) {
    handleProfileError(error, res, next);
  }
};

export const staffPasswordChangeController: RequestHandler = async (req, res, next) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    const fields = parsed.error.flatten().fieldErrors;
    const firstMessage =
      fields.currentPassword?.[0]
      ?? fields.newPassword?.[0]
      ?? fields.confirmPassword?.[0]
      ?? 'Input password tidak valid.';
    res.status(400).json({ code: 'INVALID_PASSWORD_INPUT', message: firstMessage });
    return;
  }

  try {
    const userId = req.session.userId;
    const role = req.session.role ?? 'staff_presensi';
    const result = await changeStaffPassword({
      staffUserId: Number(userId),
      currentPassword: parsed.data.currentPassword,
      newPassword: parsed.data.newPassword,
      currentSessionId: req.sessionID,
    });
    if (!result) {
      res.status(404).json({ code: 'STAFF_NOT_FOUND', message: 'Akun staff presensi tidak ditemukan.' });
      return;
    }

    if (typeof req.session.regenerate === 'function') {
      req.session.regenerate((regenError) => {
        if (regenError) {
          next(regenError);
          return;
        }
        req.session.userId = userId;
        req.session.role = role;
        res.json(result);
      });
      return;
    }

    res.json(result);
  } catch (error) {
    handleProfileError(error, res, next);
  }
};
