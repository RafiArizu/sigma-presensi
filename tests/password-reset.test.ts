import fs from 'node:fs/promises';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { flushActivityLogs, getActivityLogFilePath } from '../adapters/activityLogger.js';
import { setEmailSenderForTests, type SendEmailInput } from '../adapters/emailSender.js';
import { pool } from '../config/database.js';
import { db } from '../db/client.js';
import {
  accountTokensInSigmaPresensi as accountTokens,
  pesertaInSigmaPresensi as peserta,
  usersInSigmaPresensi as users,
} from '../db/schema/schema.js';
import {
  confirmResetPasswordController,
  forgotPasswordController,
  verifyResetOtpController,
} from '../controllers/auth/ResetPassword.Controller.js';
import { healthRouter } from '../routes/health.routes.js';
import { DEFAULT_ACCOUNT_PASSWORD } from '../services/accountCredentials.js';
import { hashPassword, verifyPassword } from '../services/password.js';
import { clearOtpAttemptCacheForTests, confirmPasswordReset } from '../services/PasswordReset.service.js';

function runController(
  handler:
    | typeof forgotPasswordController
    | typeof verifyResetOtpController
    | typeof confirmResetPasswordController,
  body: Record<string, unknown>,
) {
  return new Promise<{ statusCode: number; payload: Record<string, unknown> }>((resolve, reject) => {
    let statusCode = 200;
    const res = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(data: Record<string, unknown>) {
        resolve({ statusCode, payload: data });
        return this;
      },
      send(data?: Record<string, unknown>) {
        resolve({ statusCode, payload: data ?? {} });
        return this;
      },
    };
    Promise.resolve(
      handler(
        { body } as never,
        res as never,
        (err?: unknown) => {
          if (err) reject(err);
        },
      ),
    ).catch(reject);
  });
}

function extractOtpFromEmail(email: SendEmailInput): string {
  const match = email.text.match(/Kode OTP Anda:\s*(\d{6})/);
  if (!match?.[1]) {
    throw new Error(`OTP not found in email body:\n${email.text}`);
  }
  return match[1];
}

describe('Auth forgot-password & email OTP reset-password flow', () => {
  const sentEmails: SendEmailInput[] = [];
  const createdUserIds: number[] = [];
  const createdExpressSids: string[] = [];

  beforeEach(() => {
    sentEmails.length = 0;
    clearOtpAttemptCacheForTests();
    setEmailSenderForTests(async (input) => {
      sentEmails.push(input);
      return { mode: 'test', messageId: `test-${sentEmails.length}` };
    });
  });

  afterAll(async () => {
    setEmailSenderForTests(null);
    clearOtpAttemptCacheForTests();
    if (createdExpressSids.length > 0) {
      await pool.query(
        'DELETE FROM public.express_sessions WHERE sid = ANY($1::varchar[])',
        [createdExpressSids],
      );
    }
    if (createdUserIds.length > 0) {
      await db.delete(accountTokens).where(inArray(accountTokens.userId, createdUserIds));
      await db.delete(peserta).where(inArray(peserta.userId, createdUserIds));
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await pool.end();
  });

  it('registers the three auth recovery routes and validates input with Zod', async () => {
    const stack = (
      healthRouter as unknown as { stack: Array<{ route?: { path?: string; methods?: Record<string, boolean> } }> }
    ).stack;
    const postPaths = stack
      .filter((layer) => layer.route?.path && layer.route.methods?.post)
      .map((layer) => layer.route!.path);

    expect(postPaths).toContain('/auth/forgot-password');
    expect(postPaths).toContain('/auth/reset-password/verify-otp');
    expect(postPaths).toContain('/auth/reset-password/confirm');

    const badEmail = await runController(forgotPasswordController, { email: 'bukan-email' });
    expect(badEmail.statusCode).toBe(400);
    expect(badEmail.payload.code).toBe('INVALID_FORGOT_PASSWORD_INPUT');

    const badOtp = await runController(verifyResetOtpController, {
      email: 'peserta@example.com',
      otp: '12AB',
    });
    expect(badOtp.statusCode).toBe(400);
    expect(badOtp.payload.code).toBe('INVALID_OTP_INPUT');

    const badToken = await runController(confirmResetPasswordController, {
      resetToken: 'pendek',
      newPassword: 'Password99!',
      confirmPassword: 'Password99!',
    });
    expect(badToken.statusCode).toBe(400);
    expect(badToken.payload.code).toBe('INVALID_PASSWORD_RESET_INPUT');

    const weakPwd = await runController(confirmResetPasswordController, {
      resetToken: 'a'.repeat(64),
      newPassword: 'password123',
      confirmPassword: 'password123',
    });
    expect(weakPwd.statusCode).toBe(400);
    expect(weakPwd.payload.code).toBe('INVALID_PASSWORD_RESET_INPUT');

    const mismatchPwd = await runController(confirmResetPasswordController, {
      resetToken: 'a'.repeat(64),
      newPassword: 'Password99!',
      confirmPassword: 'Password88!',
    });
    expect(mismatchPwd.statusCode).toBe(400);
    expect(mismatchPwd.payload.code).toBe('INVALID_PASSWORD_RESET_INPUT');
  });

  it('prevents email/role enumeration and blocks self-service OTP for staff_presensi accounts', async () => {
    const unknownRes = await runController(forgotPasswordController, {
      email: `tidak.terdaftar.${Date.now()}@example.com`,
    });
    expect(unknownRes.statusCode).toBe(200);
    expect(unknownRes.payload.cooldownSeconds).toBe(60);
    expect(sentEmails).toHaveLength(0);

    const staffRow = await pool.query<{ email: string }>(
      "SELECT email FROM sigma_presensi.users WHERE role = 'staff_presensi' AND deleted_at IS NULL LIMIT 1",
    );
    if (staffRow.rows[0]?.email) {
      const staffRes = await runController(forgotPasswordController, {
        email: staffRow.rows[0].email,
      });
      expect(staffRes.statusCode).toBe(200);
      expect(staffRes.payload.cooldownSeconds).toBe(60);
      expect(sentEmails).toHaveLength(0);
    }
  });

  it('completes full OTP request, lockout, verify, password update, replay defense, and session revocation', async () => {
    const uniqueSuffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const testEmail = `reset.peserta.${uniqueSuffix}@example.com`;
    const initialPassword = 'OldPassword1!';
    const newPassword = 'NewStrongPassword2#';
    const initialHash = await hashPassword(initialPassword);

    const insertedUser = await db
      .insert(users)
      .values({
        email: testEmail,
        userName: `reset_user_${uniqueSuffix}`,
        namaAkun: 'Peserta Uji Reset',
        passwordHash: initialHash,
        role: 'peserta',
        status: 'active',
      })
      .returning({ id: users.id });

    const userId = insertedUser[0]!.id;
    createdUserIds.push(userId);

    await db.insert(peserta).values({
      userId,
      namaLengkap: 'Peserta Uji Reset',
      noTelp: '+6281234567890',
      jenisInstitutPendidikan: 'Perguruan Tinggi',
      namaInstitutPendidikan: 'Universitas Sigma',
      jenisPrakerin: 'Magang/Kerja Praktik',
      mulaiPrakerin: '2026-01-01',
      selesaiPrakerin: '2026-12-31',
    });

    // Seed an active express session to verify full revocation on reset
    const expressSid = `test-reset-sid-${uniqueSuffix}`;
    createdExpressSids.push(expressSid);
    await pool.query(
      `INSERT INTO public.express_sessions (sid, sess, expire)
       VALUES ($1, $2::json, CURRENT_TIMESTAMP + INTERVAL '1 hour')`,
      [expressSid, JSON.stringify({ userId: String(userId), role: 'peserta' })],
    );

    // 1. Request OTP (subject must NOT leak OTP digits)
    const req1 = await runController(forgotPasswordController, { email: testEmail.toUpperCase() });
    expect(req1.statusCode).toBe(200);
    expect(req1.payload.cooldownSeconds).toBe(60);
    expect(sentEmails).toHaveLength(1);
    const firstOtp = extractOtpFromEmail(sentEmails[0]!);
    expect(sentEmails[0]!.subject).not.toContain(firstOtp);

    // 2. Immediate second request hits silent cooldown with UNIFORM cooldownSeconds (anti-enumeration)
    const reqCooldown = await runController(forgotPasswordController, { email: testEmail });
    expect(reqCooldown.statusCode).toBe(200);
    expect(reqCooldown.payload.cooldownSeconds).toBe(60);
    expect(sentEmails).toHaveLength(1);

    // 3. Five consecutive wrong OTP attempts lock & revoke the active OTP
    const wrongOtp = firstOtp === '000000' ? '999999' : '000000';
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const wrongRes = await runController(verifyResetOtpController, {
        email: testEmail,
        otp: wrongOtp,
      });
      expect(wrongRes.statusCode).toBe(400);
      expect(wrongRes.payload.code).toBe('OTP_INVALID_OR_EXPIRED');
    }
    const lockedRes = await runController(verifyResetOtpController, {
      email: testEmail,
      otp: wrongOtp,
    });
    expect(lockedRes.statusCode).toBe(429);
    expect(lockedRes.payload.code).toBe('OTP_ATTEMPTS_EXCEEDED');

    // Verify failed_attempts persisted in PostgreSQL (survives process restarts)
    const [lockedTokenRow] = await db
      .select({ failedAttempts: accountTokens.failedAttempts, revokedAt: accountTokens.revokedAt })
      .from(accountTokens)
      .where(eq(accountTokens.userId, userId))
      .limit(1);
    expect(lockedTokenRow?.failedAttempts).toBe(5);
    expect(lockedTokenRow?.revokedAt).toBeTruthy();

    // Original OTP must no longer work after lockout
    const revokedOtpRes = await runController(verifyResetOtpController, {
      email: testEmail,
      otp: firstOtp,
    });
    expect(revokedOtpRes.statusCode).toBe(400);
    expect(revokedOtpRes.payload.code).toBe('OTP_INVALID_OR_EXPIRED');

    // 4. Request fresh OTP after lockout succeeds immediately
    const req2 = await runController(forgotPasswordController, { email: testEmail });
    expect(req2.statusCode).toBe(200);
    expect(sentEmails).toHaveLength(2);
    const secondOtp = extractOtpFromEmail(sentEmails[1]!);

    // 5. Verify fresh OTP returns 64-char hex resetToken; replaying same OTP fails
    const verifyRes = await runController(verifyResetOtpController, {
      email: testEmail,
      otp: secondOtp,
    });
    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.payload.verified).toBe(true);
    const resetToken = String(verifyRes.payload.resetToken);
    expect(resetToken).toMatch(/^[a-f0-9]{64}$/i);

    const replayOtp = await runController(verifyResetOtpController, {
      email: testEmail,
      otp: secondOtp,
    });
    expect(replayOtp.statusCode).toBe(400);
    expect(replayOtp.payload.code).toBe('OTP_INVALID_OR_EXPIRED');

    // 6. Confirm reset rejects DEFAULT_ACCOUNT_PASSWORD (controller Zod + service guard) and identical previous password
    const defaultPwdRes = await runController(confirmResetPasswordController, {
      resetToken,
      newPassword: DEFAULT_ACCOUNT_PASSWORD,
      confirmPassword: DEFAULT_ACCOUNT_PASSWORD,
    });
    expect(defaultPwdRes.statusCode).toBe(400);
    expect(defaultPwdRes.payload.code).toBe('INVALID_PASSWORD_RESET_INPUT');
    await expect(
      confirmPasswordReset({ resetToken, newPassword: DEFAULT_ACCOUNT_PASSWORD }),
    ).rejects.toMatchObject({ code: 'WEAK_PASSWORD' });

    const samePwdRes = await runController(confirmResetPasswordController, {
      resetToken,
      newPassword: initialPassword,
      confirmPassword: initialPassword,
    });
    expect(samePwdRes.statusCode).toBe(400);
    expect(samePwdRes.payload.code).toBe('SAME_PASSWORD');

    // 7. Confirm reset with strong new password succeeds (grant token survived rollback above)
    const confirmRes = await runController(confirmResetPasswordController, {
      resetToken,
      newPassword,
      confirmPassword: newPassword,
    });
    expect(confirmRes.statusCode).toBe(200);
    expect(confirmRes.payload.reset).toBe(true);

    // 8. Replaying the consumed resetToken is rejected
    const replayGrant = await runController(confirmResetPasswordController, {
      resetToken,
      newPassword: 'AnotherStrong9!',
      confirmPassword: 'AnotherStrong9!',
    });
    expect(replayGrant.statusCode).toBe(400);
    expect(replayGrant.payload.code).toBe('RESET_TOKEN_INVALID');

    // 9. Verify Argon2id password hash updated and sessions revoked
    const [updatedUser] = await db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    expect(updatedUser?.passwordHash).toBeTruthy();
    expect(await verifyPassword(updatedUser!.passwordHash!, newPassword)).toBe(true);
    expect(await verifyPassword(updatedUser!.passwordHash!, initialPassword)).toBe(false);

    const remainingExpressSessions = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM public.express_sessions
       WHERE sid = $1`,
      [expressSid],
    );
    expect(Number(remainingExpressSessions.rows[0]?.count ?? 0)).toBe(0);

    // 10. Verify Pino audit trail logged recovery events without secrets
    await flushActivityLogs();
    const auditLogRaw = await fs.readFile(getActivityLogFilePath('audit'), 'utf8');
    const userAuditLines = auditLogRaw
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { action?: string; entityId?: string })
      .filter((entry) => entry.entityId === String(userId));
    expect(userAuditLines.map((entry) => entry.action)).toEqual(
      expect.arrayContaining([
        'password_reset_otp_sent',
        'password_reset_otp_locked',
        'password_reset_otp_verified',
        'password_reset_completed',
      ]),
    );
    expect(auditLogRaw).not.toContain(secondOtp);
    expect(auditLogRaw).not.toContain(resetToken);
    expect(auditLogRaw).not.toContain(newPassword);
  });
});
