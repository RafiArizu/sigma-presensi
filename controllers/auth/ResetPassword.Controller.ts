import type { RequestHandler } from 'express';
import { z } from 'zod';
import {
  confirmPasswordReset,
  requestPasswordResetOtp,
  verifyPasswordResetOtp,
} from '../../services/PasswordReset.service.js';

const forgotPasswordSchema = z.object({
  email: z.string().trim().min(1, 'Email akun wajib diisi.').email('Format email tidak valid.').max(254),
});

const verifyOtpSchema = z.object({
  email: z.string().trim().min(1, 'Email akun wajib diisi.').email('Format email tidak valid.').max(254),
  otp: z.string().trim().regex(/^\d{6}$/, 'Kode OTP harus berupa 6 digit angka.'),
});

const confirmResetSchema = z.object({
  resetToken: z.string().trim().regex(/^[a-f0-9]{64}$/i, 'Sesi reset password tidak valid.'),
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
  OTP_INVALID_OR_EXPIRED: 400,
  OTP_ATTEMPTS_EXCEEDED: 429,
  RESET_TOKEN_INVALID: 400,
  WEAK_PASSWORD: 400,
  SAME_PASSWORD: 400,
  EMAIL_NOT_CONFIGURED: 503,
  EMAIL_DELIVERY_FAILED: 503,
};

function handleResetError(
  error: unknown,
  response: Parameters<RequestHandler>[1],
  next: Parameters<RequestHandler>[2],
) {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const { code, message } = error as { code?: string; message?: string };
    const status = code ? KNOWN_ERROR_STATUS[code] : undefined;
    if (status) {
      response.status(status).json({
        code,
        message: message || 'Permintaan reset password tidak dapat diproses.',
      });
      return;
    }
  }
  next(error);
}

export const forgotPasswordController: RequestHandler = async (request, response, next) => {
  const parsed = forgotPasswordSchema.safeParse(request.body);
  if (!parsed.success) {
    const fieldMsg = parsed.error.flatten().fieldErrors.email?.[0] ?? 'Masukkan email yang valid.';
    response.status(400).json({ code: 'INVALID_FORGOT_PASSWORD_INPUT', message: fieldMsg });
    return;
  }

  try {
    const result = await requestPasswordResetOtp(parsed.data.email);
    response.json({
      message: 'Jika email terdaftar sebagai akun peserta aktif, kode OTP telah dikirim ke email Anda.',
      cooldownSeconds: result.cooldownSeconds,
      expiresInSeconds: result.expiresInSeconds,
    });
  } catch (error) {
    handleResetError(error, response, next);
  }
};

export const verifyResetOtpController: RequestHandler = async (request, response, next) => {
  const parsed = verifyOtpSchema.safeParse(request.body);
  if (!parsed.success) {
    const fields = parsed.error.flatten().fieldErrors;
    const message = fields.email?.[0] ?? fields.otp?.[0] ?? 'Email dan kode OTP tidak valid.';
    response.status(400).json({ code: 'INVALID_OTP_INPUT', message });
    return;
  }

  try {
    const result = await verifyPasswordResetOtp(parsed.data.email, parsed.data.otp);
    response.json({
      verified: true,
      resetToken: result.resetToken,
      expiresInSeconds: result.expiresInSeconds,
      message: 'Kode OTP terverifikasi. Silakan buat password baru.',
    });
  } catch (error) {
    handleResetError(error, response, next);
  }
};

export const confirmResetPasswordController: RequestHandler = async (request, response, next) => {
  const parsed = confirmResetSchema.safeParse(request.body);
  if (!parsed.success) {
    const fields = parsed.error.flatten().fieldErrors;
    const message =
      fields.resetToken?.[0]
      ?? fields.newPassword?.[0]
      ?? fields.confirmPassword?.[0]
      ?? 'Input password baru tidak valid.';
    response.status(400).json({ code: 'INVALID_PASSWORD_RESET_INPUT', message });
    return;
  }

  try {
    await confirmPasswordReset({
      resetToken: parsed.data.resetToken,
      newPassword: parsed.data.newPassword,
    });
    response.json({
      reset: true,
      message: 'Password berhasil diperbarui. Silakan login dengan password baru Anda.',
    });
  } catch (error) {
    handleResetError(error, response, next);
  }
};
